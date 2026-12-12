import type { VideoFormat } from "../../../shared/video-format.js";
import { rulesFor } from "../script/edit-skill-rules.js";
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
// 3 (2/12/2026): each pick also says which recording the library lacks (`need`), told to the person instead of a silent none.
const PICKS_VERSION = 3;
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
/** The rules the ambience step reads: the shared sound rules and the video format's own numbers (image when unknown). */
export const ambienceRules = (format?: VideoFormat) => rulesFor("ambience", format ?? "image");

export async function ambienceFor(caller: Caller, scenes: AmbienceScene[], format?: VideoFormat): Promise<{ segments: AmbienceSegment[]; note: string; missing: boolean; wanted: { need: string; scenes: number[] }[] }> {
  const options = candidates();
  if (options.length === 0) {
    return {
      segments: [],
      missing: true,
      wanted: [],
      note: "Thư viện hệ thống chưa có âm nền nơi chốn (văn phòng, phố, mưa, quán…) — thêm vào để video có tầng không khí.",
    };
  }
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) return { segments: [], missing: false, wanted: [], note: "Chưa có API key Claude để AI chọn âm nền theo nơi chốn." };
  const input = scenes.map((s) => ({ index: s.index, setting: s.setting.slice(0, 300), said: s.said.slice(0, 300) }));
  const list = options.map((s) => ({ id: s.id, name: s.name, durationSec: s.duration, ...(s.use ? { use: s.use } : {}) }));
  // Cached per scene (where it is, what's said, the recordings to choose from): scenes already built keep theirs,
  // only new or changed ones are asked about.
  // The place-sound rules are read each time; a change to them is a change to every cached answer.
  const skillRules = ambienceRules(format);
  const base = [PICKS_VERSION, list, itemKey(promptOf(ctx, pickAmbienceTask, "system")), itemKey(skillRules ?? "")];
  const keyOf = ({ index: _index, ...scene }: (typeof input)[number]) => itemKey([...base, scene]);
  const cache = await readItemCache<string>(CACHE_DIR);
  const todo = input.filter((scene) => !(keyOf(scene) in cache));
  if (todo.length > 0) {
    try {
      const picks = (await runTask(pickAmbienceTask, { scenes: todo, options: list, ...(skillRules ? { skillRules } : {}), provider: "claude" }, ctx)).picks;
      // The recording the library lacks rides with the pick in the cache: "<id>\u0000<need>".
      const picked = new Map(picks.map((p) => [p.sceneIndex, p.need?.trim() ? `${p.sound}\u0000${p.need.trim()}` : p.sound]));
      // A scene the answer leaves out has no place sound.
      const added = Object.fromEntries(todo.map((scene) => [keyOf(scene), picked.get(scene.index) ?? "none"]));
      Object.assign(cache, added);
      await addToItemCache(CACHE_DIR, added);
    } catch (err) {
      logger.warn("ambience picks", { error: err instanceof Error ? err.message : String(err) });
      return { segments: [], missing: false, wanted: [], note: `AI chưa chọn được âm nền (${err instanceof Error ? err.message : String(err)}).` };
    }
  }
  // Look back: one place keeps one recording (no flicker between two, no gap inside a stretch of the same place).
  const reviewed = reviewAmbiencePicks(
    new Map(input.map((scene) => [scene.index, (cache[keyOf(scene)] ?? "none").split("\u0000")[0]!])),
    scenes.map((s) => ({ index: s.index, startMs: s.startMs, durationMs: s.durationMs })),
  );
  if (reviewed.changes.length > 0) logger.info("ambience picks reviewed", { changes: reviewed.changes });
  const chosen = reviewed.chosen;
  const byId = new Map(options.map((s) => [s.id, s]));
  const lufsOf = new Map<string, number | null>();
  const segments: AmbienceSegment[] = [];
  const stoodIn: number[] = [];
  /** The scenes whose place has a sound the library lacks (the AI named the recording it wanted). */
  const lacking = new Set(input.filter((scene) => (cache[keyOf(scene)] ?? "").includes("\u0000")).map((scene) => scene.index));
  for (const scene of [...scenes].sort((a, b) => a.startMs - b.startMs)) {
    let sound = byId.get(chosen.get(scene.index) ?? "none");
    // RULE (12/12/2026, V1: the library had no "daytime living room", every scene got none): an indoor scene whose
    // place sound the library lacks gets the plain room tone as its temporary bed (audio-mix §10: never a look-alike
    // recording — only room tone), and the recording it lacks is still asked for. Abstract scenes stay without.
    if (!sound && lacking.has(scene.index)) {
      sound = standInFor(scene.setting, options);
      if (!sound) continue;
      stoodIn.push(scene.index);
    }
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
  // What the library lacks, per place: told to the person (they add it by hand), never a silent none.
  const wantedBy = new Map<string, number[]>();
  for (const scene of input) {
    const need = (cache[keyOf(scene)] ?? "").split("\u0000")[1]?.trim();
    if (need && !byId.get(chosen.get(scene.index) ?? "none")) wantedBy.set(need, [...(wantedBy.get(need) ?? []), scene.index]);
  }
  return {
    segments: kept,
    missing: false,
    wanted: [...wantedBy].map(([need, sceneList]) => ({ need, scenes: sceneList })),
    note: kept.length
      ? `Âm nền nơi chốn: ${kept.length} đoạn (${names.join(", ")}), rất nhỏ dưới giọng.${stoodIn.length ? ` Cảnh ${stoodIn.join(", ")} chưa có bản khớp: tạm dùng room tone gần nhất cho khỏi hở im lặng.` : ""}${reviewed.changes.length ? ` Xem lại theo skill: chỉnh ${reviewed.changes.length} cảnh để một nơi giữ một bản (${[...new Set(reviewed.changes.map((c) => c.why))].join("; ")}).` : ""}`
      : "Âm nền: không cảnh nào có nơi chốn khớp bản âm nền trong thư viện.",
  };
}

/** Words of a place outdoors, of night, of the day. */
const OUTDOOR = /ngoài trời|ngoài sân|sân |vườn|công viên|vỉa hè|ngoài phố|đường phố|con đường|ngõ|chợ|làng|bãi biển|bờ sông|cánh đồng/i;
const NIGHT = /ban đêm|đêm khuya|nửa đêm|khuya|buổi tối|tối muộn/i;

/** The plain bed for an indoor place the library has no recording of: a room tone (the night one at night). Outdoors: none. */
function standInFor<T extends { name: string }>(setting: string, options: T[]): T | undefined {
  const indoors = !OUTDOOR.test(setting) || /trong nhà|trong phòng|phòng /i.test(setting);
  if (!indoors) return undefined;
  const tones = options.filter((s) => /room tone/i.test(s.name));
  return (NIGHT.test(setting) ? tones.find((s) => /đêm|night/i.test(s.name)) : tones.find((s) => !/đêm|night/i.test(s.name))) ?? tones[0];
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
