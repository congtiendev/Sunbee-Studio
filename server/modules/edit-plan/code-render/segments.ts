import { DECOR_LAYER, type Timeline } from "../../../../shared/timeline.js";

/**
 * The video cut into parts that are drawn (and kept) apart: a part is a stretch of frames, `[from, to)` counted from the
 * start of what is rendered. A cut is where the bottom picture changes (a new shot), so a change to one shot only
 * draws that shot again; a cut sooner than `minFrames` after the last one is not a cut (its frames stay in the part running), longer than `maxFrames` are halved evenly (so a
 * long single shot still uses every core).
 */
export interface Segment {
  index: number;
  from: number;
  to: number;
}

export interface SplitOptions {
  /** Default: a second. */
  minFrames?: number;
  /** Default: ten seconds. */
  maxFrames?: number;
}

export function framesBetween(fromMs: number, toMs: number, fps: number): number {
  return Math.max(0, Math.ceil(((toMs - fromMs) / 1000) * fps));
}

export function splitSegments(timeline: Timeline, fromMs: number, toMs: number, options: SplitOptions = {}): Segment[] {
  const { fps } = timeline.canvas;
  const frames = framesBetween(fromMs, toMs, fps);
  if (frames === 0) return [];
  const minFrames = options.minFrames ?? fps;
  const maxFrames = options.maxFrames ?? fps * 10;

  const pictures = timeline.visual.filter((clip) => clip.layer < DECOR_LAYER && timeline.media.some((m) => m.id === clip.mediaId && m.kind === "image"));
  const bottom = Math.min(...pictures.map((clip) => clip.layer));
  const cuts = new Set<number>([0]);
  for (const clip of pictures) {
    if (clip.layer !== bottom) continue;
    const frame = Math.round(((clip.startMs - fromMs) * fps) / 1000);
    if (frame > 0 && frame < frames) cuts.add(frame);
  }
  const starts = [...cuts].sort((a, b) => a - b);

  // A cut too soon after the last cut kept is dropped: what follows it stays in that part (no part under `minFrames`).
  const joined: number[] = [];
  for (const start of starts) {
    const last = joined[joined.length - 1];
    if (last !== undefined && start - last < minFrames) continue;
    joined.push(start);
  }
  if (joined.length > 1 && frames - joined[joined.length - 1]! < minFrames) joined.pop();

  const parts: Segment[] = [];
  joined.forEach((from, i) => {
    const to = joined[i + 1] ?? frames;
    const pieces = Math.max(1, Math.ceil((to - from) / maxFrames));
    const size = Math.ceil((to - from) / pieces);
    for (let p = 0; p < pieces; p++) {
      const a = from + p * size;
      const b = Math.min(to, a + size);
      if (b > a) parts.push({ index: parts.length, from: a, to: b });
    }
  });
  return parts;
}
