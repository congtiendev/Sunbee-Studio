import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import type { VideoFormat } from "../../../shared/video-format.js";
import { rulesFor } from "../script/edit-skill-rules.js";
import { addToItemCache, itemKey, readItemCache } from "./item-cache.js";
import { reviewSoundPicks, type PickedMoment } from "./sound-picks-review.js";
import { BED_MEANINGS, SOUND_MEANINGS, type LibrarySound, type SoundMeaning } from "./sound-library.js";
import { pickSoundsTask, type SoundMomentItem, type SoundPick } from "./tasks/pick-sounds.js";

type Caller = { id: string; role: string };

/** A moment's sound as the AI chose it: the sound on the moment, its meaning, a riser leading into it. */
export interface MomentSound {
  soundId: string | null;
  meaning: SoundMeaning;
  leadInId: string | null;
  /** What the viewer should feel there (the AI's first answer). */
  feeling: string;
  /** The AI left it silent because the library lacks the sound (its `need`), not because silence is right there. */
  lacking: boolean;
}

/** Bump when what's cached per scene changes. */
// 4 (2/12/2026): each pick also says which sound the library lacks (`need`), told to the person instead of a silent none.
const PICKS_VERSION = 4;
const CACHE_DIR = "sound-picks";

/** Where a moment belongs: its scene, and when that scene starts (seconds into the video). */
export interface MomentScene {
  sceneIndex: number;
  startSec: number;
}

/** How a sound reads, in words: bright or dark, rising or falling. */
function toneOf(s: LibrarySound): string {
  const colour = s.centroidHz >= 3000 ? "sáng" : s.centroidHz < 1200 ? "trầm" : "vừa";
  const shape = s.trend === "up" ? "đi lên" : s.trend === "down" ? "đi xuống" : "đều";
  return `${colour}, ${shape}`;
}

/**
 * Each moment's sound, chosen by AI for what happens and what it means (meme
 * sounds on comedic beats), from the measured library: a map from moment id
 * to a sound id (null: silence) and the meaning it plays. Cached per scene by
 * everything the AI sees for that scene's moments (times taken from the scene's
 * start), so a rebuild asks only about new or changed scenes. Empty when there's
 * no key or the AI fails (the rules apply).
 */
/** The rules the sound step reads: the shared sound rules and the video format's own numbers (image when unknown). */
export const soundRules = (format?: VideoFormat) => rulesFor("sound", format ?? "image");

export async function soundPicksFor(
  caller: Caller,
  moments: SoundMomentItem[],
  library: LibrarySound[],
  sceneOf: ReadonlyMap<string, MomentScene>,
  videoGenre?: string,
  /** How close two meme accents may come (closer in a comedy video). */
  memeGapMs?: number,
  format?: VideoFormat,
): Promise<{ picks: Map<string, MomentSound>; note: string; wanted: string[] }> {
  const empty = (note: string) => ({ picks: new Map<string, MomentSound>(), note, wanted: [] as string[] });
  // No breath or sigh sounds (the user, 17/12/2026: "bỏ hết tiếng thở dài đi, lỗi quá"): they read as hiss or a vacuum cleaner whatever the
  // level, so the picker is never offered one; a moment that only wanted a sigh stays silent.
  const sounds = library.filter((s) => s.meanings.length > 0 && !s.meanings.every((m) => m === "breath"));
  if (moments.length === 0 || sounds.length === 0) return empty("");
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) return empty("Chưa có API key Claude để AI chọn âm thanh — dùng quy tắc theo nghĩa.");
  const options = sounds.map((s) => ({
    id: s.id,
    name: s.name,
    meanings: s.meanings,
    activeMs: s.activeMs,
    tone: toneOf(s),
    ...(s.heard ? { heard: s.heard } : {}),
    ...(s.use ? { use: s.use } : {}),
  }));
  const meanings = Object.entries(SOUND_MEANINGS).map(([key, m]) => ({ key, vi: m.vi }));
  // The moments grouped by scene; each group is keyed as the AI sees it, but by position in the scene and time
  // from the scene's start — so a scene keeps its sounds when the scenes before it change length.
  const groups = new Map<number, { startSec: number; moments: SoundMomentItem[] }>();
  for (const moment of moments) {
    const scene = sceneOf.get(moment.id) ?? { sceneIndex: -1, startSec: 0 };
    const group = groups.get(scene.sceneIndex) ?? { startSec: scene.startSec, moments: [] };
    group.moments.push(moment);
    groups.set(scene.sceneIndex, group);
  }
  // The sound rules are read each time; a change to them is a change to every cached answer.
  const skillRules = soundRules(format);
  const base = [PICKS_VERSION, options, itemKey(promptOf(ctx, pickSoundsTask, "system")), videoGenre ?? null, itemKey(skillRules ?? "")];
  const keyOf = (group: { startSec: number; moments: SoundMomentItem[] }) =>
    itemKey([...base, group.moments.map(({ id: _id, atSec, ...m }) => ({ ...m, atSec: Math.round((atSec - group.startSec) * 10) / 10 }))]);
  type Cached = Omit<SoundPick, "id">[];
  const cache = await readItemCache<Cached>(CACHE_DIR);
  const todo = [...groups.values()].filter((group) => !(keyOf(group) in cache));
  if (todo.length > 0) {
    try {
      const asked = todo.flatMap((group) => group.moments);
      const answered = (await runTask(pickSoundsTask, { moments: asked, sounds: options, meanings, ...(videoGenre ? { videoGenre } : {}), ...(skillRules ? { skillRules } : {}), provider }, ctx)).picks;
      const byId = new Map(answered.map((pick) => [pick.id, pick]));
      const added: Record<string, Cached> = {};
      for (const group of todo) {
        // Kept in the scene's moment order; a moment the answer left out is silence.
        added[keyOf(group)] = group.moments.map((m) => {
          const { id: _id, ...pick } = byId.get(m.id) ?? { id: m.id, feeling: "", size: "small" as const, sound: "none", meaning: "none", leadIn: "none" };
          return pick;
        });
      }
      Object.assign(cache, added);
      await addToItemCache(CACHE_DIR, added);
    } catch (err) {
      logger.warn("sound picks", { error: err instanceof Error ? err.message : String(err) });
      return empty(`AI chưa chọn được âm thanh (${err instanceof Error ? err.message : String(err)}) — dùng quy tắc theo nghĩa.`);
    }
  }
  const picks: SoundPick[] = [...groups.values()].flatMap((group) =>
    (cache[keyOf(group)] ?? []).map((pick, n) => ({ ...pick, id: group.moments[n]!.id })),
  );
  const known = new Set(sounds.map((s) => s.id));
  const risers = new Set(sounds.filter((s) => s.meanings.includes("riser")).map((s) => s.id));
  const out = new Map<string, MomentSound>();
  for (const pick of picks) {
    if (!(pick.meaning in SOUND_MEANINGS)) continue;
    out.set(pick.id, {
      soundId: known.has(pick.sound) ? pick.sound : null,
      meaning: pick.meaning as SoundMeaning,
      leadInId: pick.leadIn && risers.has(pick.leadIn) ? pick.leadIn : null,
      feeling: pick.feeling ?? "",
      lacking: !known.has(pick.sound) && !!pick.need?.trim(),
    });
  }
  // Look back: what breaks the sound skill's checklist is dropped (silence is better than a wrong sound).
  const atOf = new Map(moments.map((m) => [m.id, m.atSec]));
  const sizeOf = new Map(picks.map((p) => [p.id, p.size]));
  const reviewed = reviewSoundPicks(
    [...out].map(([id, p]): PickedMoment => ({ id, atSec: atOf.get(id) ?? 0, size: sizeOf.get(id) ?? "medium", soundId: p.soundId, meaning: p.meaning, leadInId: p.leadInId })),
    memeGapMs,
  );
  for (const m of reviewed.moments) {
    const p = out.get(m.id);
    if (p) out.set(m.id, { ...p, soundId: m.soundId, leadInId: m.leadInId });
  }
  if (reviewed.review.dropped.length > 0) logger.info("sound picks reviewed", { dropped: reviewed.review.dropped.map((d) => `${d.id} ${d.what}: ${d.why}`) });
  const used = [...out.values()].filter((p) => p.soundId);
  const memes = used.filter((p) => SOUND_MEANINGS[p.meaning].comedy).length;
  const leadIns = [...out.values()].filter((p) => p.leadInId).length;
  const beds = used.filter((p) => BED_MEANINGS.has(p.meaning)).length;
  // Sounds the library lacks: told to the person (they add them by hand), never a silent none.
  const wanted = [...new Set(picks.filter((p) => p.need?.trim() && !known.has(p.sound)).map((p) => p.need!.trim()))];
  return {
    picks: out,
    wanted,
    note: `Âm thanh (AI chọn theo cảm giác → nghĩa): ${used.length}/${moments.length} khoảnh khắc có âm, ${memes} âm meme, ${leadIns} riser dẫn vào, ${beds} nền dưới cảnh.${reviewed.review.dropped.length ? ` Xem lại theo skill: bỏ ${reviewed.review.dropped.length} (${[...new Set(reviewed.review.dropped.map((d) => d.why))].join("; ")}).` : ""}`,
  };
}
