import { rulesFor } from "../script/edit-skill-rules.js";
import { reviewMusicPicks } from "./music-picks-review.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AudioClip, MusicCue } from "../../../shared/timeline.js";
import type { SceneMusic } from "../../../shared/types.js";
import type { VideoFormat } from "../../../shared/video-format.js";
import { dataDir } from "../../env.js";
import { isFreshBuild } from "./fresh-build.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { findSystemSound, getSystemSoundLibrary, systemSoundPath } from "../assets/sound-effects/system-catalog.js";
import { integratedLufs, musicSpanClips } from "./music-bed.js";
import { pickMusicCuesTask } from "./tasks/pick-music.js";

/**
 * Music only where the situation needs it — an emotional scene, a stretch of pictures with few words, the
 * closing — never a bed under the whole video ("nhạc nền chỉ sử dụng trong tình huống cần"). AI names the
 * stretches and why; this places each so it starts and ends naturally:
 * - in on a cut (the first scene's start), from the track's own intro, fading in quickly when the scene
 *   opens on silence and creeping in under the voice otherwise;
 * - out after the stretch's last sentence: a slow fade that starts once the line is finished, never
 *   cutting a word or the music off;
 * - a stretch that runs to the end of the video is back-timed, so the track's own ending lands on the last frame.
 */

type Caller = { id: string; role: string };

/** Bump when what's cached per video changes. */
const PICKS_VERSION = 2;
/** Tracks shorter than this are jingles. */
const MIN_TRACK_SEC = 20;
/** Novelty tracks (ringtones, meme songs, remixes) never carry a scene. */
const NOVELTY = /ringtone|remix|meme|mc stan|ritviz|factsaholic|kazoom|fuzzeke|alfa/i;
/** A cue shorter than this is a sting, not music under a stretch. */
const MIN_CUE_MS = 6000;
/** Fade in when the scene opens on silence (the music is heard arriving) / under the voice (it creeps in). */
const FADE_IN_OPEN_MS = 800;
const FADE_IN_UNDER_VOICE_MS = 2000;
/** A scene opening with this much silence before the first word opens "on silence". */
const OPEN_SILENCE_MS = 1200;
/** After the last sentence: hold this long, then fade out over the rest of the tail. */
const TAIL_HOLD_MS = 300;
const TAIL_MS = 3300;
/** A back-timed track ends on its own; this short fade only guards a trailing click. */
const BACKTIMED_FADE_OUT_MS = 600;
const BACKTIMED_FADE_IN_MS = 2500;
/** Overlapping cues: the earlier one hands over with a fade this long. */
const HANDOVER_FADE_MS = 1500;

export interface MusicCueScene {
  index: number;
  startMs: number;
  durationMs: number;
  said: string;
  setting: string;
  /** A tension bed already plays under it. */
  drone: boolean;
  /** The script's music note for it (absent on scenes analysed before scripts marked music). */
  music?: SceneMusic;
}

/** The stretches the script marks for music: consecutive scenes with `music.use`, one mood each. */
function plannedStretches(sorted: MusicCueScene[]): { fromScene: number; toScene: number; mood: string; reason: string }[] {
  const out: { fromScene: number; toScene: number; mood: string; reason: string }[] = [];
  let open: (typeof out)[number] | null = null;
  for (const scene of sorted) {
    if (!scene.music?.use) {
      open = null;
      continue;
    }
    const mood = scene.music.mood.trim();
    // A new mood starts a new stretch.
    if (open && (!mood || mood === open.mood)) {
      open.toScene = scene.index;
      continue;
    }
    open = { fromScene: scene.index, toScene: scene.index, mood, reason: scene.music.reason.trim() };
    out.push(open);
  }
  return out;
}

/** The video's music cues (none when nothing needs music), with a note for the QA report. */
/** The rules the music step reads: the shared sound rules and the video format's own numbers (image when unknown). */
export const musicRules = (format?: VideoFormat) => rulesFor("music", format ?? "image");

export async function musicCuesFor(
  caller: Caller,
  scenes: MusicCueScene[],
  speech: { startMs: number; endMs: number }[],
  totalMs: number,
  targetLufs: number,
  videoGenre?: string,
  format?: VideoFormat,
): Promise<{ cues: MusicCue[]; note: string; missing: boolean }> {
  const tracks = getSystemSoundLibrary().sounds.filter((s) => s.category === "music" && s.duration >= MIN_TRACK_SEC && !NOVELTY.test(s.name));
  if (tracks.length === 0) return { cues: [], missing: true, note: "Thư viện hệ thống chưa có nhạc nền." };
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) return { cues: [], missing: false, note: "Chưa có API key Claude để AI chọn đoạn cần nhạc — video không có nhạc nền." };
  const sorted = [...scenes].sort((a, b) => a.startMs - b.startMs);
  // The script marks where music goes (scenes analysed since it does): follow it; AI only picks the tracks.
  const fromScript = sorted.some((s) => s.music);
  const planned = fromScript ? plannedStretches(sorted) : [];
  if (fromScript && planned.length === 0) {
    return { cues: [], missing: false, note: "Nhạc nền: kịch bản không ghi đoạn nào chèn nhạc — video chỉ có giọng và hiệu ứng âm thanh." };
  }
  const input = sorted.map((s) => ({
    index: s.index,
    startSec: Math.round(s.startMs / 100) / 10,
    durationSec: Math.round(s.durationMs / 100) / 10,
    said: s.said.slice(0, 300),
    setting: s.setting.slice(0, 200),
    drone: s.drone,
  }));
  const options = tracks.map((t) => ({ id: t.id, name: t.name, durationSec: t.duration, ...(t.use ? { use: t.use } : {}) }));
  // The music rules are read each time; a change to them is a change to the cached answer.
  const skillRules = musicRules(format);
  const key = createHash("sha1")
    .update(JSON.stringify([PICKS_VERSION, input, planned, options, promptOf(ctx, pickMusicCuesTask, "system"), videoGenre ?? null, skillRules ?? ""]))
    .digest("hex")
    .slice(0, 16);
  const dir = join(dataDir(), "cache", "music-cues");
  const file = join(dir, `${key}.json`);
  let picks: { need: string; fromScene: number; toScene: number; mood: string; track: string }[];
  try {
    if (isFreshBuild()) throw new Error("fresh build: asked again");
    picks = JSON.parse(await readFile(file, "utf8")) as typeof picks;
  } catch {
    try {
      picks = (await runTask(pickMusicCuesTask, { scenes: input, tracks: options, ...(planned.length ? { planned } : {}), ...(videoGenre ? { videoGenre } : {}), ...(skillRules ? { skillRules } : {}), provider: "claude" }, ctx)).cues;
      // The script's stretches stand as written: each takes the track AI chose for the pick overlapping it most.
      if (planned.length) {
        const overlap = (p: (typeof planned)[number], c: (typeof picks)[number]) =>
          Math.min(p.toScene, Math.max(c.fromScene, c.toScene)) - Math.max(p.fromScene, Math.min(c.fromScene, c.toScene));
        picks = planned.flatMap((p) => {
          const best = [...picks].sort((a, b) => overlap(p, b) - overlap(p, a))[0];
          return best ? [{ need: p.reason || best.need, fromScene: p.fromScene, toScene: p.toScene, mood: p.mood || best.mood, track: best.track }] : [];
        });
      }
      await mkdir(dir, { recursive: true });
      await writeFile(file, JSON.stringify(picks, null, 1));
    } catch (err) {
      logger.warn("music cues", { error: err instanceof Error ? err.message : String(err) });
      return { cues: [], missing: false, note: `AI chưa chọn được đoạn nhạc nền (${err instanceof Error ? err.message : String(err)}) — video không có nhạc nền.` };
    }
  }

  // Look back: what the AI picked checked against the music rules (the script's own stretches stand as written).
  const reviewed = reviewMusicPicks(picks, sorted, totalMs, planned.length > 0);
  picks = reviewed.picks;
  if (reviewed.dropped.length > 0) logger.info("music picks reviewed", { dropped: reviewed.dropped });

  const byIndex = new Map(sorted.map((s) => [s.index, s]));
  const words = [...speech].sort((a, b) => a.startMs - b.startMs);
  const lufsOf = new Map<string, number | null>();
  const cues: MusicCue[] = [];
  for (const pick of picks) {
    const a = byIndex.get(Math.min(pick.fromScene, pick.toScene));
    const b = byIndex.get(Math.max(pick.fromScene, pick.toScene));
    const sound = tracks.find((t) => t.id === pick.track);
    const found = sound && findSystemSound(sound.id);
    if (!a || !b || !sound || !found) continue;
    const path = systemSoundPath(found);
    const trackMs = Math.round(sound.duration * 1000);
    const startMs = a.startMs;
    const stretchEnd = b.startMs + b.durationMs;
    // In: on the cut. Quick when the scene opens on silence, slow under a voice already speaking.
    const firstWord = words.find((w) => w.endMs > startMs);
    const openSilence = firstWord ? firstWord.startMs - startMs : Infinity;
    // Out: after the stretch's last sentence (not mid-word), or on the track's own ending at the video's end.
    const lastWord = words.filter((w) => w.startMs < stretchEnd && w.endMs > startMs).at(-1);
    const toTheEnd = stretchEnd >= totalMs - 200;
    let endMs = toTheEnd ? totalMs : Math.min(totalMs, (lastWord ? Math.max(lastWord.endMs, startMs) : stretchEnd) + TAIL_MS);
    if (endMs - startMs < MIN_CUE_MS) continue;
    const backTimed = toTheEnd && trackMs >= endMs - startMs;
    const sourceStartMs = backTimed ? trackMs - (endMs - startMs) : 0;
    endMs = Math.round(endMs);
    if (!lufsOf.has(path)) lufsOf.set(path, await integratedLufs(path, Math.min(sound.duration, 60), Math.max(0, sourceStartMs / 1000)));
    cues.push({
      name: sound.name,
      path,
      durationMs: trackMs,
      lufs: lufsOf.get(path) ?? null,
      targetLufs,
      startMs,
      endMs,
      sourceStartMs,
      fadeInMs: backTimed ? BACKTIMED_FADE_IN_MS : openSilence >= OPEN_SILENCE_MS ? FADE_IN_OPEN_MS : FADE_IN_UNDER_VOICE_MS,
      fadeOutMs: backTimed ? BACKTIMED_FADE_OUT_MS : TAIL_MS - TAIL_HOLD_MS,
      need: pick.need,
      mood: pick.mood,
    });
  }
  // One at a time: an earlier cue running into the next hands over with a fade.
  cues.sort((x, y) => x.startMs - y.startMs);
  for (let i = 1; i < cues.length; i++) {
    const prev = cues[i - 1]!;
    if (prev.endMs > cues[i]!.startMs) {
      prev.endMs = cues[i]!.startMs + HANDOVER_FADE_MS / 2;
      prev.fadeOutMs = HANDOVER_FADE_MS;
    }
  }
  const kept = cues.filter((c) => c.endMs - c.startMs >= MIN_CUE_MS);
  const covered = kept.reduce((sum, c) => sum + c.endMs - c.startMs, 0);
  const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
  return {
    cues: kept,
    missing: false,
    note: kept.length
      ? `Nhạc nền ${fromScript ? "theo ghi chú kịch bản" : "AI chọn"}: ${kept.length} đoạn cần (${Math.round((covered / Math.max(1, totalMs)) * 100)}% video): ` +
        kept.map((c) => `${sec(c.startMs)}–${sec(c.endMs)} ${c.name} — ${c.need}`).join("; ") +
        "." +
        (reviewed.dropped.length ? ` Xem lại theo skill: bỏ ${reviewed.dropped.length} (${[...new Set(reviewed.dropped.map((d) => d.why))].join("; ")}).` : "")
      : "Nhạc nền: AI thấy không đoạn nào cần nhạc — video chỉ có giọng và hiệu ứng âm thanh.",
  };
}

/** A cue's clips: its track over its span, ducked under the voice, swelling a little in its pauses. */
export function musicCueClips(
  cue: MusicCue,
  mediaId: string,
  pauses: { startMs: number; endMs: number }[],
  dips: { startMs: number; endMs: number }[],
  n: number,
): AudioClip[] {
  return musicSpanClips(
    { id: cue.path, name: cue.name, path: cue.path, durationMs: cue.durationMs, lufs: cue.lufs, reason: cue.need },
    mediaId,
    { startMs: cue.startMs, endMs: cue.endMs, sourceStartMs: cue.sourceStartMs, fadeInMs: cue.fadeInMs, fadeOutMs: cue.fadeOutMs, idPrefix: `music-c${n}` },
    pauses,
    cue.targetLufs,
    dips,
  );
}
