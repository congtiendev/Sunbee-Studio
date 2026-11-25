/**
 * Which frames of a shot the reviewer is given besides the main one, and which parts of the frame are enlarged: one
 * still per shot misses motion (a sprite that jumps, a person who pops in) and the fine contact that decides if
 * someone really sits on the sofa (a seat, a pair of feet, a hand on a phone). User 23/11/2026: "chia nhỏ khung ra và
 * đọc".
 */

/** [left, top, width, height], shares of the frame. */
export type Box = [number, number, number, number];

/** Shots at least this long get a frame near their start and one near their end as well as the main one. */
export const EXTRA_FRAMES_FROM_MS = 1800;
/** Enlarged parts of a frame per shot (the biggest people first). */
export const MAX_CROPS = 3;

/** Frames near the start and the end of a shot (none for a short one, or where they'd repeat the main frame). */
export function extraFrames(
  startMs: number,
  endMs: number,
  mainMs: number,
): { label: string; ms: number }[] {
  const duration = endMs - startMs;
  if (duration < EXTRA_FRAMES_FROM_MS) return [];
  const at = (ms: number) => Math.round(ms / 100) / 10;
  const early = startMs + Math.max(150, duration * 0.12);
  const late = endMs - Math.max(150, duration * 0.1);
  const out: { label: string; ms: number }[] = [];
  if (Math.abs(early - mainMs) > 400)
    out.push({ label: `đầu shot (${at(early)} s)`, ms: Math.round(early) });
  if (Math.abs(late - mainMs) > 400 && late > early + 300)
    out.push({ label: `cuối shot (${at(late)} s)`, ms: Math.round(late) });
  return out;
}

/** The part of the frame around a picture's box, with room for what it touches (the seat under it, the table by it). */
export function cropAround(box: Box, pad = 0.3, minSize = 0.24): Box {
  const [l, t, w, h] = box;
  let width = Math.min(1, Math.max(minSize, w * (1 + 2 * pad)));
  let height = Math.min(1, Math.max(minSize, h * (1 + 2 * pad)));
  // The frame is wider than tall: an enlarged part keeps the frame's shape about, so nothing is stretched.
  const cx = l + w / 2;
  const cy = t + h / 2;
  const left = Math.max(0, Math.min(1 - width, cx - width / 2));
  const top = Math.max(0, Math.min(1 - height, cy - height / 2));
  width = Math.min(width, 1 - left);
  height = Math.min(height, 1 - top);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(left), r(top), r(width), r(height)];
}

/** The biggest few boxes (by area), in the order given otherwise. */
export function biggest<T extends { box: Box }>(
  items: T[],
  count = MAX_CROPS,
): T[] {
  const keep = new Set(
    [...items]
      .sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])
      .slice(0, count),
  );
  return items.filter((item) => keep.has(item));
}

/** A shot of the plan, by where it sits in the video. */
export interface ShotRange {
  id: string;
  startMs: number;
  endMs: number;
}

/** The frames of an exported video the AI reads: a few per shot (more for a long one), at most `maxFrames` in all. */
export function exportSampleTimes(
  shots: ShotRange[],
  durationSec: number,
  maxFrames = 48,
): { sec: number; shot: string }[] {
  const frames = (fractions: (s: ShotRange) => number[]) =>
    shots.flatMap((s) =>
      fractions(s).map((f) => ({
        sec:
          Math.round(((s.startMs + (s.endMs - s.startMs) * f) / 1000) * 10) /
          10,
        shot: s.id,
      })),
    );
  const long = (s: ShotRange) =>
    s.endMs - s.startMs < 2600
      ? [0.5]
      : s.endMs - s.startMs < 4500
        ? [0.3, 0.75]
        : [0.2, 0.5, 0.8];
  let picked = frames(long);
  // Too many: one per shot.
  if (picked.length > maxFrames) picked = frames(() => [0.5]);
  // Still too many (a very long video): evenly thinned.
  if (picked.length > maxFrames) {
    const step = picked.length / maxFrames;
    picked = Array.from(
      { length: maxFrames },
      (_, i) => picked[Math.floor(i * step)]!,
    );
  }
  const last = Math.max(0, durationSec - 0.2);
  return picked.filter((p) => p.sec <= last).sort((a, b) => a.sec - b.sec);
}

/** "mm:ss.s" for a moment of the video (the caption on a frame). */
export function clockLabel(sec: number): string {
  const whole = Math.floor(sec);
  const tenth = Math.round((sec - whole) * 10);
  const [carry, t] = tenth === 10 ? [1, 0] : [0, tenth];
  const total = whole + carry;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}.${t}`;
}

/** The moment a caption names (the other way round of `clockLabel`); null when it doesn't start with one. */
export function secOfLabel(label: string): number | null {
  const m = /^(\d+):(\d{2})(?:\.(\d))?/.exec(label.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) + Number(m[3] ?? 0) / 10 : null;
}

/** The shot a moment falls in (null: between shots, or past the last). */
export function shotAt<T extends ShotRange>(shots: T[], sec: number): T | null {
  const ms = sec * 1000;
  return shots.find((s) => s.startMs <= ms && ms < s.endMs) ?? null;
}
