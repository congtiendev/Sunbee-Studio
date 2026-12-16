import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import type {
  NarrationRequest,
  NarrationResult,
  ScriptAnalysisRecord,
  ScriptScene,
  User,
  VoiceoverLine,
} from "../../../shared/types.js";
import { VIDEO_GENRE_WORDS, type VideoFormat, type VideoGenre } from "../../../shared/video-format.js";
import { autoVoice, mergeVoices } from "../../../shared/voice-rules.js";
import {
  PACE_TEMPO,
  cuesWithinBudget,
  sceneVoiceOf,
  voicePlanKey,
  type SceneVoice,
} from "../../../shared/voice-delivery.js";
import { spelledOut, unmarked } from "../../../shared/voice-tones.js";
import { firstAvailableProvider, runTask, taskContextFor } from "../../services/ai/task.js";
import { getDb } from "../../services/db/client.js";
import { logger } from "../../services/logger.js";
import {
  canAccessVideo,
  getVideo,
  updateVideoPipeline,
} from "../../services/db/videos-repo.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { rulesFor } from "../script/edit-skill-rules.js";
import { getScriptAnalysisById, listVersionsForVideo, updateAnalyzedScenes } from "../script/repo.js";
import { getVoiceProfile } from "./repo.js";
import { speakerOf } from "./speaker.js";
import { planDeliveryTask } from "./tasks/plan-delivery.js";

interface LineRow {
  scene_index: number;
  voice_profile_id: string;
  text_hash: string;
  file_id: string;
  duration_ms: number;
}

/**
 * A take ready for the edit: the engine's silence before and after the words
 * cut (it made every scene change a dead gap), and loudness evened out to
 * −16 LUFS with its true peak under −2 dBTP — the mix is the voice, and the
 * effects need headroom under it — so scenes match.
 */
export function finishVoice(
  wav: Buffer,
  { tempo = 1 }: { tempo?: number } = {},
): Promise<Buffer> {
  const trim =
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05";
  // The end is trimmed gentler: a laugh or a sigh closing the line fades out quietly, and cutting it at -45 dB made it
  // stop short (30/11/2026: "đoạn cuối cảnh có cảm xúc … bị cắt ngang").
  const trimEnd =
    "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.15";
  const filters = [
    trim,
    "areverse",
    trimEnd,
    "areverse",
    // A slow scene (`SceneVoice.pace`): slower without lowering the pitch.
    ...(tempo !== 1 ? [`atempo=${tempo}`] : []),
    "loudnorm=I=-16:TP=-2:LRA=11",
  ].join(",");
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-af",
      filters,
      "-ar",
      "44100",
      "-ac",
      "1",
      "-f",
      "wav",
      "pipe:1",
    ]);
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(Buffer.concat(out))
        : reject(new Error(`ffmpeg: ${err.trim() || code}`)),
    );
    child.stdin.end(wav);
  });
}

/**
 * What a scene's audio was made from: its narration and how it is read (mood, pace, cues — a change in either means
 * re-reading it). A scene with no reading plan hashes its words alone, as before plans existed, so old takes stay.
 */
export const narrationHash = (text: string, voice?: SceneVoice) => {
  const plan = voicePlanKey(voice);
  // Words the engine is now given differently (marks left out, shorthand said in full) are read again; other takes stay.
  const written = text.trim();
  const words = `${written}${unmarked(written) === written ? "" : "|unmarked"}${spelledOut(written) === written ? "" : "|spelled"}`;
  return createHash("sha256")
    .update(plan ? `${words}|plan:${plan}` : words)
    .digest("hex")
    .slice(0, 32);
};

/** The hash a scene's take must have to be its current voice. */
export const sceneVoiceHash = (scene: Pick<ScriptScene, "narration" | "voice">) =>
  narrationHash(scene.narration?.trim() ?? "", scene.voice);

/** Every scene of the video that has narration audio, by scene index. */
export function listVoiceoverLines(
  videoId: string,
): Map<number, VoiceoverLine> {
  const rows = getDb()
    .prepare(
      "SELECT scene_index, voice_profile_id, text_hash, file_id, duration_ms FROM voiceover_lines WHERE video_id = ?",
    )
    .all(videoId) as LineRow[];
  return new Map(
    rows.map((row) => [
      row.scene_index,
      {
        sceneIndex: row.scene_index,
        voiceProfileId: row.voice_profile_id,
        textHash: row.text_hash,
        fileId: row.file_id,
        durationMs: row.duration_ms,
      },
    ]),
  );
}

function saveLine(userId: string, videoId: string, line: VoiceoverLine): void {
  getDb()
    .prepare(
      `INSERT INTO voiceover_lines (video_id, scene_index, user_id, voice_profile_id, text_hash, file_id, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (video_id, scene_index) DO UPDATE SET
         user_id = excluded.user_id, voice_profile_id = excluded.voice_profile_id, text_hash = excluded.text_hash,
         file_id = excluded.file_id, duration_ms = excluded.duration_ms, created_at = excluded.created_at`,
    )
    .run(
      videoId,
      line.sceneIndex,
      userId,
      line.voiceProfileId,
      line.textHash,
      line.fileId,
      line.durationMs,
      new Date().toISOString(),
    );
}

/**
 * Reads the video's narration aloud, one file per scene, in the chosen voice
 * (the local voice engine: a VieNeu built-in voice or a cloned sample). A scene
 * whose text and voice are unchanged keeps its audio. The voice becomes the video's.
 */
export async function generateNarration(
  user: User,
  videoId: string,
  req: NarrationRequest,
  onProgress?: (done: number, total: number) => void,
): Promise<NarrationResult> {
  const admin = user.role === "admin";
  if (!canAccessVideo(user.id, admin, videoId))
    throw new Error("Không tìm thấy video.");
  const video = getVideo(user.id, admin, videoId)!;
  const profile = getVoiceProfile(user.id, req.voiceProfileId);
  if (!profile) throw new Error("Không tìm thấy giọng đọc.");
  // The version the video works from (as the edit plan picks it).
  const pointed = video.scriptVersionId
    ? getScriptAnalysisById(user.id, admin, video.scriptVersionId)
    : null;
  const version =
    pointed?.kind === "analyzed"
      ? pointed
      : listVersionsForVideo(user.id, admin, videoId).find(
          (v) => v.kind === "analyzed" && v.scenes.length > 0,
        );
  if (!version) throw new Error("Video chưa có kịch bản đã phân tích.");

  const speaker = speakerOf(user.id, admin, profile);
  const existing = listVoiceoverLines(videoId);
  const inRange = (scene: ScriptScene) =>
    scene.index >= (req.fromScene ?? -Infinity) &&
    scene.index <= (req.toScene ?? Infinity);
  /** A scene's take is still good: same words, same reading plan, same voice, file there. */
  const keeps = (scene: ScriptScene) => {
    const before = existing.get(scene.index);
    return (
      !req.force &&
      before !== undefined &&
      before.textHash === sceneVoiceHash(scene) &&
      before.voiceProfileId === profile.id &&
      getFileForUser(user.id, admin, before.fileId) !== null
    );
  };
  // How each scene about to be read sounds (mood, pace, cues): planned once, kept on the scene.
  const unplanned = version.scenes.filter(
    (scene) => inRange(scene) && scene.narration?.trim() && !scene.voice && !keeps(scene),
  );
  const allScenes = unplanned.length
    ? await planDeliveries(user, version, unplanned, video.videoGenre, video.videoFormat)
    : version.scenes;
  // The cues the genre's budget keeps, counted over the whole video (so a range read alone gets the same cues).
  const cues = cuesWithinBudget(
    allScenes
      .filter((scene) => scene.narration?.trim())
      .map((scene) => ({ key: scene.index, text: scene.narration!, voice: scene.voice })),
    video.videoGenre,
  );
  const scenes = allScenes.filter(inRange);
  const result: NarrationResult = {
    generated: [],
    kept: [],
    silent: [],
    totalMs: 0,
  };
  for (const [i, scene] of scenes.entries()) {
    const text = scene.narration?.trim() ?? "";
    if (!text) {
      result.silent.push(scene.index);
      continue;
    }
    const textHash = sceneVoiceHash(scene);
    const before = existing.get(scene.index);
    if (before && keeps(scene)) {
      result.kept.push(scene.index);
      result.totalMs += before.durationMs;
      onProgress?.(i + 1, scenes.length);
      continue;
    }
    const wav = await finishVoice(
      await speaker.speak(text, {
        mood: scene.voice?.mood,
        cues: cues.get(scene.index) ?? [],
      }),
      { tempo: PACE_TEMPO[scene.voice?.pace ?? "normal"] },
    );
    const stored = await saveFile(
      user.id,
      "voiceover",
      wav,
      `voice-scene-${scene.index}.wav`,
      "audio/wav",
    );
    const file = getFileForUser(user.id, admin, stored.id)!;
    const durationMs = (await probeMedia(file.absolutePath)).durationMs;
    if (!durationMs)
      throw new Error(`Không đọc được độ dài giọng cảnh ${scene.index}.`);
    saveLine(user.id, videoId, {
      sceneIndex: scene.index,
      voiceProfileId: profile.id,
      textHash,
      fileId: stored.id,
      durationMs,
    });
    result.generated.push(scene.index);
    result.totalMs += durationMs;
    onProgress?.(i + 1, scenes.length);
  }
  updateVideoPipeline(videoId, { voiceProfileId: profile.id });
  return result;
}

/** Scenes asked about in one call. */
const DELIVERY_BATCH = 12;
/** How long a reading waits for the AI's plan (the desktop queue may have no worker): then it reads without one. */
const DELIVERY_WAIT_MS = 180_000;

/**
 * Plans how the given scenes are read and keeps the plans on the version's scenes: the rules work it out from the words
 * of every scene (`autoVoice` — the script carries no cues, so this never fails), and the AI's plan
 * (`voiceover.planDelivery`), for the scenes it answers in time, goes on top with the rules' cues merged in. Returns the
 * version's scenes with the plans.
 */
async function planDeliveries(
  user: User,
  version: ScriptAnalysisRecord,
  scenes: ScriptScene[],
  genre: VideoGenre | undefined,
  format: VideoFormat | undefined,
): Promise<ScriptScene[]> {
  const ai = await aiDeliveries(user, version, scenes, genre, format);
  // Saved onto the version as it is now (the scenes may have been edited meanwhile), by scene id.
  const admin = user.role === "admin";
  const current = getScriptAnalysisById(user.id, admin, version.id);
  if (current?.kind !== "analyzed") return version.scenes;
  const asked = new Map(scenes.map((s) => [s.id, s.index]));
  const next = current.scenes.map((scene) => {
    const index = asked.get(scene.id);
    if (index === undefined || scene.voice || !scene.narration?.trim()) return scene;
    const rules = autoVoice(scene.narration, { genre, role: scene.narrativeRole, hero: scene.heroMoment });
    return { ...scene, voice: mergeVoices(ai.get(index), rules) };
  });
  return updateAnalyzedScenes(user.id, admin, version.id, next)?.scenes ?? version.scenes;
}

/**
 * The rules the reading is planned with: the shared numbers, the video's own format's (a code video's are not an image
 * video's) and the voice's section. A video from before formats is an image video.
 */
export const deliveryRules = (format: VideoFormat | undefined): string | null => rulesFor("voice", format ?? "image");

/** The AI's plans of the scenes it answered in time (by scene index); none without a provider, a worker or on error. */
async function aiDeliveries(
  user: User,
  version: ScriptAnalysisRecord,
  scenes: ScriptScene[],
  genre: VideoGenre | undefined,
  format: VideoFormat | undefined,
): Promise<Map<number, SceneVoice>> {
  const plans = new Map<number, SceneVoice>();
  const ctx = taskContextFor(user.id);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop") return plans;
  const skillRules = deliveryRules(format);
  const order = version.scenes.map((s) => s.index);
  const batches: ScriptScene[][] = [];
  for (let k = 0; k < scenes.length; k += DELIVERY_BATCH) batches.push(scenes.slice(k, k + DELIVERY_BATCH));
  const asked = Promise.all(
    batches.map(async (batch) => {
      const prev = version.scenes[order.indexOf(batch[0]!.index) - 1];
      const answer = await runTask(
        planDeliveryTask,
        {
          scenes: batch.map((scene) => ({
            index: scene.index,
            role: scene.narrativeRole,
            hero: scene.heroMoment,
            narration: scene.narration!.trim(),
            direction: scene.voiceDirection ?? "",
          })),
          ...(prev?.narration
            ? { before: `cảnh ${prev.index}${prev.voice ? ` (${prev.voice.mood})` : ""}: ${prev.narration.trim()}` }
            : {}),
          ...(genre ? { videoGenre: VIDEO_GENRE_WORDS[genre] } : {}),
          ...(skillRules ? { skillRules } : {}),
          provider: provider ?? "claude",
        },
        ctx,
      );
      for (const item of answer.scenes) {
        const voice = sceneVoiceOf(item);
        if (voice) plans.set(item.index, { ...voice, by: "ai" });
      }
    }),
  );
  // Batches that answered in time count; the others read by the rules alone.
  await Promise.race([
    asked.catch((err: unknown) =>
      logger.warn("voice delivery plan failed, the rules read", {
        versionId: version.id,
        error: err instanceof Error ? err.message : String(err),
      }),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, DELIVERY_WAIT_MS)),
  ]);
  return new Map(plans);
}
