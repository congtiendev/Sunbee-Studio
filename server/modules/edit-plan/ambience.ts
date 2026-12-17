import type { VideoFormat } from "../../../shared/video-format.js";
import { rulesFor } from "../script/edit-skill-rules.js";
import { reviewAmbiencePicks } from "./ambience-picks-review.js";
import { fitsSituation, neededFor, pickForSituation } from "./ambience-situation.js";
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
 * nào"); a scene with no clear place, or no matching recording in the library, gets none. Which recording belongs to
 * which situation is `ambience-situation.ts`: it checks the AI's pick, and chooses by itself for a code film.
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
/** The opening's own taste of the place: this long, this much above the bed. */
const OPENING_MS = 3000;
const OPENING_LIFT_DB = 9;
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
  /** The first scene of the stretch. */
  scene: number;
}

/** The library's place recordings. */
function candidates() {
  return getSystemSoundLibrary().sounds.filter(
    (s) => s.category !== "music" && s.duration >= MIN_AMBIENCE_SEC && (s.category === "nature" || s.category === "ambience" || s.category.startsWith("amb-") || PLACE.test(s.name)) && !NOT_PLACE.test(s.name),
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
  const heard = new Map<number, (typeof options)[number]>();
  const stoodIn: number[] = [];
  /** Scenes whose pick does not belong to their situation (birds over a café): swapped for one that does, or left bare. */
  const misfit = new Set<number>();
  /** The scenes whose place has a sound the library lacks (the AI named the recording it wanted). */
  const lacking = new Set(input.filter((scene) => (cache[keyOf(scene)] ?? "").includes("\u0000")).map((scene) => scene.index));
  for (const scene of scenes) {
    let sound = byId.get(chosen.get(scene.index) ?? "none");
    if (sound && !fitsSituation(sound, scene.setting)) {
      misfit.add(scene.index);
      sound = pickForSituation(scene.setting, options, scene.startMs === 0);
    } else if (!sound && lacking.has(scene.index)) {
      // RULE (12/12/2026, V1: the library had no "daytime living room", every scene got none): a place the library lacks
      // gets the bed its situation allows meanwhile (indoors the room tone of the hour), and the recording is still asked for.
      sound = pickForSituation(scene.setting, options, scene.startMs === 0);
      if (sound) stoodIn.push(scene.index);
    }
    if (sound) heard.set(scene.index, sound);
  }
  const kept = await stretches(scenes, (index) => heard.get(index));
  const names = [...new Set(kept.map((s) => s.name))];
  // What the library lacks, per place: told to the person (they add it by hand), never a silent none.
  const wantedBy = new Map<string, number[]>();
  for (const scene of scenes) {
    const asked = (cache[keyOf(input.find((s) => s.index === scene.index)!)] ?? "").split("\u0000")[1]?.trim();
    const need = asked || (misfit.has(scene.index) ? neededFor(scene.setting) : undefined);
    const fromPick = byId.get(chosen.get(scene.index) ?? "none");
    if (need && (!fromPick || misfit.has(scene.index))) wantedBy.set(need, [...(wantedBy.get(need) ?? []), scene.index]);
  }
  return {
    segments: kept,
    missing: false,
    wanted: [...wantedBy].map(([need, sceneList]) => ({ need, scenes: sceneList })),
    note: kept.length
      ? `Âm nền nơi chốn: ${kept.length} đoạn (${names.join(", ")}), rất nhỏ dưới giọng.${stoodIn.length ? ` Cảnh ${stoodIn.join(", ")} chưa có bản khớp: tạm dùng bản hợp tình huống cho khỏi hở im lặng.` : ""}${misfit.size ? ` Cảnh ${[...misfit].join(", ")}: bản AI chọn không hợp nơi và giờ của cảnh, đã bỏ.` : ""}${reviewed.changes.length ? ` Xem lại theo skill: chỉnh ${reviewed.changes.length} cảnh để một nơi giữ một bản (${[...new Set(reviewed.changes.map((c) => c.why))].join("; ")}).` : ""}`
      : "Âm nền: không cảnh nào có nơi chốn khớp bản âm nền trong thư viện.",
  };
}

/** Consecutive scenes hearing the same recording are one stretch; a stretch too short to be heard is left out. */
async function stretches(scenes: AmbienceScene[], soundOf: (index: number) => ReturnType<typeof candidates>[number] | undefined): Promise<AmbienceSegment[]> {
  const segments: AmbienceSegment[] = [];
  const lufsOf = new Map<string, number | null>();
  for (const scene of [...scenes].sort((a, b) => a.startMs - b.startMs)) {
    const sound = soundOf(scene.index);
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
      scene: scene.index,
    });
  }
  return segments.filter((s) => s.endMs - s.startMs >= MIN_SEGMENT_MS);
}

/**
 * The place sound of a video whose film is already drawn: chosen by each scene's situation alone (no AI call).
 * `recordings` are all the library's place recordings, so a film's own beds can be told from its effects.
 */
export async function situationAmbience(scenes: AmbienceScene[]): Promise<{ segments: AmbienceSegment[]; wanted: { need: string; scenes: number[] }[]; recordings: string[] }> {
  const options = candidates();
  const heard = new Map(scenes.map((s) => [s.index, pickForSituation(s.setting, options, s.startMs === 0)]));
  const wantedBy = new Map<string, number[]>();
  for (const scene of scenes) {
    const need = heard.get(scene.index) ? undefined : neededFor(scene.setting);
    if (need) wantedBy.set(need, [...(wantedBy.get(need) ?? []), scene.index]);
  }
  return {
    segments: await stretches(scenes, (index) => heard.get(index)),
    wanted: [...wantedBy].map(([need, list]) => ({ need, scenes: list })),
    recordings: options.flatMap((s) => {
      const found = findSystemSound(s.id);
      return found ? [systemSoundPath(found)] : [];
    }),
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
  // RULE (V2 s1, 14/12/2026, "mở đầu cảnh tĩnh nên có tiếng chim hoặc tiếng gà gáy"): the video opens on its place —
  // a sound one can recognise (not a room tone) is heard plainly in the first seconds, then settles under the voice.
  if (segment.startMs === 0 && !/room ?tone/i.test(segment.name)) {
    const length = Math.min(OPENING_MS, totalMs);
    clips.push({
      id: `amb-${n}-open`,
      mediaId,
      role: "sfx",
      startMs: 0,
      durationMs: length,
      sourceStartMs: 0,
      volume: Math.round(volume * 10 ** (OPENING_LIFT_DB / 20) * 1000) / 1000,
      fadeInMs: Math.min(100, length),
      fadeOutMs: Math.floor(length / 2),
    });
  }
  return clips;
}
