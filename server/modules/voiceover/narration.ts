import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import type {
  NarrationRequest,
  NarrationResult,
  User,
  VoiceoverLine,
} from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";
import {
  canAccessVideo,
  getVideo,
  updateVideoPipeline,
} from "../../services/db/videos-repo.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { createLocalVoiceEngine } from "../../services/voice/providers/local-engine.js";
import { getScriptAnalysisById, listVersionsForVideo } from "../script/repo.js";
import { getVoiceProfile } from "./repo.js";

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
export function finishVoice(wav: Buffer): Promise<Buffer> {
  const trim =
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05";
  const filters = [
    trim,
    "areverse",
    trim,
    "areverse",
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

/** What a scene's audio was made from: its narration + the voice (a change in either means re-reading it). */
export const narrationHash = (text: string) =>
  createHash("sha256").update(text.trim()).digest("hex").slice(0, 32);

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

  let samplePath: string | undefined;
  if (profile.sampleFileId) {
    samplePath = getFileForUser(
      user.id,
      admin,
      profile.sampleFileId,
    )?.absolutePath;
    if (!samplePath)
      throw new Error("Không tìm thấy mẫu giọng của giọng đọc này.");
  }
  const engine = createLocalVoiceEngine();
  const existing = listVoiceoverLines(videoId);
  const scenes = version.scenes.filter(
    (scene) =>
      scene.index >= (req.fromScene ?? -Infinity) &&
      scene.index <= (req.toScene ?? Infinity),
  );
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
    const textHash = narrationHash(text);
    const before = existing.get(scene.index);
    if (
      !req.force &&
      before &&
      before.textHash === textHash &&
      before.voiceProfileId === profile.id &&
      getFileForUser(user.id, admin, before.fileId)
    ) {
      result.kept.push(scene.index);
      result.totalMs += before.durationMs;
      onProgress?.(i + 1, scenes.length);
      continue;
    }
    const wav = await finishVoice(
      await engine.synthesize({
        text,
        presetVoiceId: profile.presetVoiceId,
        sampleAudioPath: samplePath,
        language: "vi",
      }),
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
