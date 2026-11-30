import { editSkillRules } from "../script/edit-skill-rules.js";
import { reviewAmbiencePicks } from "./ambience-picks-review.js";
import type { AudioClip } from "../../../shared/timeline.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { findSystemSound, getSystemSoundLibrary, systemSoundPath } from "../assets/sound-effects/system-catalog.js";
import { addToItemCache, itemKey, readItemCache } from "./item-cache.js";
import { integratedLufs } from "./music-bed.js";
import { pickAmbienceTask } from "./tasks/pick-ambience.js";

/**
 * The ambience layer: the sound of the PLACE a scene happens in (a city at night, an office, rain), very
 * quiet under the whole scene. Nobody notices it — but switch it off and the video loses its feel; it's
 * the layer beginners leave out. Chosen per scene by AI from where the scene is ("nơi này nghe như thế
 * nào"); a scene with no clear place, or no matching recording in the library, gets none.
 */

type Caller = { id: string; role: string };

/** Bump when what's cached per scene changes. */
const PICKS_VERSION = 2;
const CACHE_DIR = "ambience-picks";
/** A recording shorter than this is an effect, not a bed for a scene. */
const MIN_AMBIENCE_SEC = 20;
/** Names of place recordings (and of what isn't one: tension beds, horror, music). */
const PLACE = /ambien|room ?tone|atmos|background noise|city|street|traffic|rain|office|cafe|coffee|crowd|restaurant|market|forest|birds|night|wind|ocean|waves|classroom|school|hospital/i;
const NOT_PLACE = /horror|suspen|tension|glitch|music|song|beat/i;
/** Ramps at a segment's edges, and the cross-fade between passes of a short recording. */
const EDGE_FADE_MS = 1500;
const LOOP_CROSSFADE_MS = 1500;
/** Boost / cut at most this much to reach the target. */
const MAX_BOOST_DB = 12;
const MAX_CUT_DB = 45;
/** A scene shorter than this gets no ambience of its own (it'd only fade in and out). */
const MIN_SEGMENT_MS = 2500;

export interface AmbienceScene {
  index: number;
  startMs: number;
  durationMs: number;
  /** Where it happens (what's on screen). */
  setting: string;
  said: string;
}

export interface AmbienceSegment {
  id: string;
  name: string;
  path: string;
  durationMs: number;
  lufs: number | null;
  startMs: number;
  endMs: number;
}

/** The library's place recordings. */
function candidates() {
  return getSystemSoundLibrary().sounds.filter(
    (s) => s.category !== "music" && s.duration >= MIN_AMBIENCE_SEC && (s.category === "nature" || s.category === "ambience" || PLACE.test(s.name)) && !NOT_PLACE.test(s.name),
  );
}

/**
 * Each stretch of the video and its ambience: consecutive scenes with the same recording are one stretch.
 * Empty (with a note) when there's no key, no recording or no scene with a clear place.
 */
export async function ambienceFor(caller: Caller, scenes: AmbienceScene[]): Promise<{ segments: AmbienceSegment[]; note: string; missing: boolean }> {
  const options = candidates();
  if (options.length === 0) {
    return {
      segments: [],
      missing: true,
      note: "Thư viện hệ thống chưa có âm nền nơi chốn (văn phòng, phố, mưa, quán…) — thêm vào để video có tầng không khí.",
    };
  }
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) return { segments: [], missing: false, note: "Chưa có API key Claude để AI chọn âm nền theo nơi chốn." };
  const input = scenes.map((s) => ({ index: s.index, setting: s.setting.slice(0, 300), said: s.said.slice(0, 300) }));
  const list = options.map((s) => ({ id: s.id, name: s.name, durationSec: s.duration, ...(s.use ? { use: s.use } : {}) }));
  // Cached per scene (where it is, what's said, the recordings to choose from): scenes already built keep theirs,
  // only new or changed ones are asked about.
  // The place-sound rules are read each time; a change to them is a change to every cached answer.
  const skillRules = editSkillRules("ambience");
  const base = [PICKS_VERSION, list, itemKey(promptOf(ctx, pickAmbienceTask, "system")), itemKey(skillRules ?? "")];
  const keyOf = ({ index: _index, ...scene }: (typeof input)[number]) => itemKey([...base, scene]);
  const cache = await readItemCache<string>(CACHE_DIR);
  const todo = input.filter((scene) => !(keyOf(scene) in cache));
  if (todo.length > 0) {
    try {
      const picks = (await runTask(pickAmbienceTask, { scenes: todo, options: list, ...(skillRules ? { skillRules } : {}), provider: "claude" }, ctx)).picks;
      const picked = new Map(picks.map((p) => [p.sceneIndex, p.sound]));
      // A scene the answer leaves out has no place sound.
      const added = Object.fromEntries(todo.map((scene) => [keyOf(scene), picked.get(scene.index) ?? "none"]));
      Object.assign(cache, added);
      await addToItemCache(CACHE_DIR, added);
    } catch (err) {
      logger.warn("ambience picks", { error: err instanceof Error ? err.message : String(err) });
      return { segments: [], missing: false, note: `AI chưa chọn được âm nền (${err instanceof Error ? err.message : String(err)}).` };
    }
  }
  // Look back: one place keeps one recording (no flicker between two, no gap inside a stretch of the same place).
  const reviewed = reviewAmbiencePicks(
    new Map(input.map((scene) => [scene.index, cache[keyOf(scene)] ?? "none"])),
    scenes.map((s) => ({ index: s.index, startMs: s.startMs, durationMs: s.durationMs })),
  );
  if (reviewed.changes.length > 0) logger.info("ambience picks reviewed", { changes: reviewed.changes });
  const chosen = reviewed.chosen;
  const byId = new Map(options.map((s) => [s.id, s]));
  const lufsOf = new Map<string, number | null>();
  const segments: AmbienceSegment[] = [];
  for (const scene of [...scenes].sort((a, b) => a.startMs - b.startMs)) {
    const sound = byId.get(chosen.get(scene.index) ?? "none");
    if (!sound) continue;
    const last = segments.at(-1);
    // The same place going on: one stretch, no fade between scenes.
    if (last && last.id === sound.id && scene.startMs - last.endMs < 200) {
      last.endMs = scene.startMs + scene.durationMs;
      continue;
    }
    const found = findSystemSound(sound.id);
    if (!found) continue;
    const path = systemSoundPath(found);
    if (!lufsOf.has(sound.id)) lufsOf.set(sound.id, await integratedLufs(path, Math.min(sound.duration, 60)));
    segments.push({
      id: sound.id,
      name: sound.name,
      path,
      durationMs: Math.round(sound.duration * 1000),
      lufs: lufsOf.get(sound.id) ?? null,
      startMs: scene.startMs,
      endMs: scene.startMs + scene.durationMs,
    });
  }
  const kept = segments.filter((s) => s.endMs - s.startMs >= MIN_SEGMENT_MS);
  const names = [...new Set(kept.map((s) => s.name))];
  return {
    segments: kept,
    missing: false,
    note: kept.length
      ? `Âm nền nơi chốn: ${kept.length} đoạn (${names.join(", ")}), rất nhỏ dưới giọng.${reviewed.changes.length ? ` Xem lại theo skill: chỉnh ${reviewed.changes.length} cảnh để một nơi giữ một bản (${[...new Set(reviewed.changes.map((c) => c.why))].join("; ")}).` : ""}`
      : "Âm nền: không cảnh nào có nơi chốn khớp bản âm nền trong thư viện.",
  };
}

/** A stretch's clips, levelled to `targetLufs` (a short recording loops with cross-fades), faded in and out. */
export function ambienceClips(segment: AmbienceSegment, mediaId: string, targetLufs: number, n: number): AudioClip[] {
  const gainDb = segment.lufs === null ? -36 : Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, targetLufs - segment.lufs));
  const volume = Math.round(10 ** (gainDb / 20) * 1000) / 1000;
  const totalMs = segment.endMs - segment.startMs;
  const passMs = Math.max(MIN_AMBIENCE_SEC * 1000, segment.durationMs);
  const clips: AudioClip[] = [];
  let at = 0;
  for (let pass = 0; at < totalMs; pass++) {
    const last = at + passMs >= totalMs;
    const length = last ? totalMs - at : passMs;
    clips.push({
      id: `amb-${n}-${pass + 1}`,
      mediaId,
      role: "sfx",
      startMs: segment.startMs + at,
      durationMs: length,
      sourceStartMs: 0,
      volume,
      fadeInMs: Math.min(pass === 0 ? EDGE_FADE_MS : LOOP_CROSSFADE_MS, Math.floor(length / 3)),
      fadeOutMs: Math.min(last ? EDGE_FADE_MS : LOOP_CROSSFADE_MS, Math.floor(length / 3)),
    });
    at = last ? totalMs : at + length - LOOP_CROSSFADE_MS;
  }
  return clips;
}
