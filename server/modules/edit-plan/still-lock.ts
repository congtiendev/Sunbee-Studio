/**
 * Still parts locked to frame 1 (13/12/2026, the user: "quy tắc kích thước phải khớp nhau tuyệt đối tránh bị rung lắc
 * khi ghép sprite"). An AI sheet draws every cell anew: lined up on the head and scaled to one size, the body's outline,
 * clothes and hair still "boil" a pixel or two from frame to frame — played in turn the still body shimmers, the cut-out
 * look. Every frame after the first takes frame 1's pixels wherever it draws the same thing (within a couple of pixels),
 * and keeps its own only where it really moves (mouth, eyes, the acting arm), the seam feathered.
 *
 * Frames are RGBA buffers of one size, already lined up (`cutSpriteFrames`). Pure: no files.
 */

/** A pixel is the same drawing when some pixel of frame 1 within this many px (at 1000 px tall) matches it. */
const SEARCH_PX_AT_1000 = 2.5;
/** Premultiplied colour/alpha difference (0–255) above which two pixels are different drawings. */
const DIFFERENT = 48;
/** Spots of difference smaller than ~6 squares of this side (px at 1000 px tall) are noise, not a move. */
const SPECK_PX_AT_1000 = 3;
/** A frame differing from frame 1 over more than this share of the subject is a new drawing: left whole. */
const REDRAWN_SHARE = 0.3;
/** A moving part's mask grows by this (px at 1000 px tall) so its whole drawing comes along… */
const GROW_PX_AT_1000 = 8;
/** …and its edge fades over this many px into frame 1. */
const FEATHER_PX_AT_1000 = 6;

export interface StillLockResult {
  /** The frames, the first unchanged. */
  frames: Buffer[];
  /** Per frame, the share of the subject kept from the frame itself (0 for the first). */
  moving: number[];
}

export function lockStillParts(frames: Buffer[], width: number, height: number): StillLockResult {
  if (frames.length < 2) return { frames, moving: frames.map(() => 0) };
  const unit = height / 1000;
  const search = Math.max(1, Math.round(SEARCH_PX_AT_1000 * unit));
  const speck = Math.max(1, Math.round(SPECK_PX_AT_1000 * unit));
  const grow = Math.max(1, Math.round(GROW_PX_AT_1000 * unit));
  const feather = Math.max(1, Math.round(FEATHER_PX_AT_1000 * unit));
  const first = frames[0]!;
  const n = width * height;
  const pm = (buf: Buffer, p: number, k: number) => (k === 3 ? buf[p * 4 + 3]! : (buf[p * 4 + k]! * buf[p * 4 + 3]!) / 255);

  const out: Buffer[] = [first];
  const moving: number[] = [0];
  for (let f = 1; f < frames.length; f++) {
    const frame = frames[f]!;
    const diff = new Uint8Array(n);
    let subject = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (frame[p * 4 + 3]! <= 8 && first[p * 4 + 3]! <= 8) continue;
        subject++;
        const same = (q: number) =>
          Math.abs(pm(frame, p, 3) - pm(first, q, 3)) <= DIFFERENT &&
          Math.abs(pm(frame, p, 0) - pm(first, q, 0)) <= DIFFERENT &&
          Math.abs(pm(frame, p, 1) - pm(first, q, 1)) <= DIFFERENT &&
          Math.abs(pm(frame, p, 2) - pm(first, q, 2)) <= DIFFERENT;
        let matched = same(p);
        for (let dy = -search; dy <= search && !matched; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          for (let dx = -search; dx <= search; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= width) continue;
            if (same(yy * width + xx)) {
              matched = true;
              break;
            }
          }
        }
        if (!matched) diff[p] = 1;
      }
    }
    // A redrawn line within `search` px already matched; specks left alone are noise. Never "opened" by thinness: a
    // glasses frame or an eyebrow that moved is a thin line too (13/12/2026: opened, frame 1's glasses stayed beside
    // the new ones). What is left is a real change: grown, feathered — and wherever the frames differ, all the frame's.
    const real = withoutSpecks(diff, width, height, speck * speck * 6);
    let changed = 0;
    for (let p = 0; p < n; p++) changed += real[p]!;
    // Redrawn whole (a head turned, a new pose): nothing of frame 1 fits it — kept as drawn.
    if (subject && changed / subject > REDRAWN_SHARE) {
      out.push(frame);
      moving.push(1);
      continue;
    }
    const weight = blur(dilate(real, width, height, grow), width, height, feather);
    const hard = dilate(real, width, height, search);
    const result = Buffer.alloc(n * 4);
    let kept = 0;
    for (let p = 0; p < n; p++) {
      // In the feather only where the two frames draw the same thing: mixing them there shows no double line.
      const w = hard[p] ? 1 : weight[p]!;
      if (w > 0.5 && (frame[p * 4 + 3]! > 8 || first[p * 4 + 3]! > 8)) kept++;
      const a = pm(first, p, 3) * (1 - w) + pm(frame, p, 3) * w;
      if (a < 1) continue;
      for (let k = 0; k < 3; k++) result[p * 4 + k] = Math.min(255, Math.round(((pm(first, p, k) * (1 - w) + pm(frame, p, k) * w) * 255) / a));
      result[p * 4 + 3] = Math.round(a);
    }
    out.push(result);
    moving.push(subject ? Math.round((kept / subject) * 1000) / 1000 : 0);
  }
  return { frames: out, moving };
}

/** The mask without its 8-connected spots smaller than `minArea` px. */
function withoutSpecks(mask: Uint8Array, width: number, height: number, minArea: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  const spot: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    spot.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      spot.push(p);
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const q = yy * width + xx;
          if (mask[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    if (spot.length >= minArea) for (const p of spot) out[p] = 1;
  }
  return out;
}

/** Min (erode) or max (dilate) over a square of radius r, separable. */
function morph(src: Uint8Array, width: number, height: number, r: number, max: boolean): Uint8Array {
  const pass = (input: Uint8Array, horizontal: boolean) => {
    const output = new Uint8Array(input.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let v = max ? 0 : 1;
        for (let d = -r; d <= r; d++) {
          const xx = horizontal ? x + d : x;
          const yy = horizontal ? y : y + d;
          const inside = xx >= 0 && xx < width && yy >= 0 && yy < height;
          const s = inside ? input[yy * width + xx]! : max ? 0 : 1;
          if (max ? s : !s) {
            v = max ? 1 : 0;
            break;
          }
        }
        output[y * width + x] = v;
      }
    }
    return output;
  };
  return pass(pass(src, true), false);
}
const dilate = (m: Uint8Array, w: number, h: number, r: number) => morph(m, w, h, r, true);

/** A 0/1 mask blurred into weights 0–1 (two box passes each way, running sums). */
function blur(mask: Uint8Array, width: number, height: number, r: number): Float32Array {
  let cur = Float32Array.from(mask);
  const box = (input: Float32Array, horizontal: boolean) => {
    const output = new Float32Array(input.length);
    const len = horizontal ? width : height;
    const lines = horizontal ? height : width;
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => (horizontal ? l * width + i : i * width + l);
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += input[at(Math.min(len - 1, Math.max(0, i)))]!;
      for (let i = 0; i < len; i++) {
        output[at(i)] = sum / (2 * r + 1);
        sum += input[at(Math.min(len - 1, i + r + 1))]! - input[at(Math.max(0, i - r))]!;
      }
    }
    return output;
  };
  for (let k = 0; k < 2; k++) cur = box(box(cur, true), false);
  return cur;
}
