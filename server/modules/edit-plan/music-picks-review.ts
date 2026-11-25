/**
 * The look-back after the AI picks the stretches of a video that need music: the music rules of the editing skill
 * (`SKILL.md` §9, `sound.md` §2 and §4, the script's own prompt for music) applied to what it picked.
 *  - The script's own stretches (`[NHẠC NỀN VÀO/RA]`) stand exactly as written — nothing is reviewed away, only a track is chosen.
 *  - When the AI picks the stretches itself (a video analysed before the script marked them):
 *    1. a stretch's scenes run in order, and it plays at least about 8 seconds (shorter reads as a glitch, not a bed);
 *    2. two stretches never overlap: the earlier stays;
 *    3. "0–2 đoạn" in a video: the two longest stay;
 *    4. music under less than 40% of the video ("thường dưới 40%"): the shortest go until it is.
 */

export const MIN_STRETCH_SEC = 8;
export const MAX_STRETCHES = 2;
export const MAX_SHARE = 0.4;

export interface MusicPickLike {
  need: string;
  fromScene: number;
  toScene: number;
  mood: string;
  track: string;
}

export interface MusicSceneLike {
  index: number;
  startMs: number;
  durationMs: number;
}

export interface MusicReview {
  picks: MusicPickLike[];
  dropped: { fromScene: number; toScene: number; why: string }[];
}

/** The picks with the ones that break a rule taken out. Pure. */
export function reviewMusicPicks(picks: MusicPickLike[], scenes: MusicSceneLike[], totalMs: number, fromScript: boolean): MusicReview {
  if (fromScript) return { picks, dropped: [] };
  const byIndex = new Map(scenes.map((s) => [s.index, s]));
  const dropped: MusicReview["dropped"] = [];
  const spanOf = (p: MusicPickLike) => {
    const a = byIndex.get(Math.min(p.fromScene, p.toScene));
    const b = byIndex.get(Math.max(p.fromScene, p.toScene));
    return a && b ? { start: a.startMs, end: b.startMs + b.durationMs } : null;
  };
  const drop = (p: MusicPickLike, why: string) => dropped.push({ fromScene: p.fromScene, toScene: p.toScene, why });

  // 1. In order, long enough.
  let kept = picks.filter((p) => {
    const span = spanOf(p);
    if (!span) return (drop(p, "đoạn nhạc trỏ tới cảnh không có"), false);
    if ((span.end - span.start) / 1000 < MIN_STRETCH_SEC) return (drop(p, `đoạn nhạc ngắn hơn ${MIN_STRETCH_SEC} s`), false);
    return true;
  });
  // 2. No overlaps: the earlier stays.
  kept = [...kept].sort((x, y) => spanOf(x)!.start - spanOf(y)!.start);
  const clear: MusicPickLike[] = [];
  for (const p of kept) {
    const last = clear.at(-1);
    if (last && spanOf(p)!.start < spanOf(last)!.end) drop(p, "hai đoạn nhạc chồng nhau");
    else clear.push(p);
  }
  kept = clear;
  // 3. At most two: the longest stay.
  const length = (p: MusicPickLike) => spanOf(p)!.end - spanOf(p)!.start;
  if (kept.length > MAX_STRETCHES) {
    const keep = new Set([...kept].sort((x, y) => length(y) - length(x)).slice(0, MAX_STRETCHES));
    kept = kept.filter((p) => (keep.has(p) ? true : (drop(p, `chỉ ${MAX_STRETCHES} đoạn nhạc mỗi video`), false)));
  }
  // 4. Under 40% of the video: the shortest go.
  const covered = () => kept.reduce((sum, p) => sum + length(p), 0);
  while (kept.length > 0 && covered() > totalMs * MAX_SHARE) {
    const shortest = [...kept].sort((x, y) => length(x) - length(y))[0]!;
    drop(shortest, `nhạc quá ${Math.round(MAX_SHARE * 100)}% video`);
    kept = kept.filter((p) => p !== shortest);
  }
  return { picks: kept, dropped };
}
