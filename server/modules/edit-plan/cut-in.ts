import type { ClipTransform } from "../../../shared/timeline.js";
import type { AssetBox } from "../../../shared/types.js";
import { readRgba } from "./sprites.js";

/**
 * A CUT-IN on the same person in the same place (14/12/2026, user: "chuyển cảnh như giật cục"): the close shot's
 * backdrop was drawn at the same size as the medium shot's, so only the person grew and seemed to lunge at the camera.
 * A camera moving in enlarges what is behind too: the backdrop is then enlarged round the spot behind the head.
 */

/** Two backdrops this alike at the same size are one framing of one place (measured: 0.89; another framing ≤ 0.3). */
export const SAME_FRAMING = 0.75;
/** How much the backdrop is enlarged on such a cut. */
export const CUT_IN_ZOOM = 1.5;

const COLS = 96;
const ROWS = 54;

interface Picture {
  path: string;
  width: number;
  height: number;
}

/** The picture as a small grey grid (each cell the average of its pixels): layout, not detail. */
async function greyGrid({ path, width, height }: Picture): Promise<Float32Array> {
  const data = await readRgba(path, width, height);
  const sum = new Float32Array(COLS * ROWS);
  const count = new Float32Array(COLS * ROWS);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * ROWS) / height) * COLS;
    for (let x = 0; x < width; x++) {
      const cell = row + Math.floor((x * COLS) / width);
      const at = (y * width + x) * 4;
      sum[cell] = sum[cell]! + (data[at]! * 299 + data[at + 1]! * 587 + data[at + 2]! * 114) / 1000;
      count[cell] = count[cell]! + 1;
    }
  }
  return sum.map((v, i) => v / Math.max(1, count[i]!));
}

/** Correlation of two grids (1 = the same layout). */
export function likeness(a: Float32Array, b: Float32Array): number {
  const mean = (v: Float32Array) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

export async function sameFraming(a: Picture, b: Picture): Promise<boolean> {
  if (a.path === b.path) return true;
  try {
    return likeness(await greyGrid(a), await greyGrid(b)) >= SAME_FRAMING;
  } catch {
    return false; // a picture ffmpeg can't read: cut as planned
  }
}

/** Where a person's head is, roughly, in their box. */
const headOf = (box: AssetBox) => ({ x: box.left + box.width / 2, y: box.top + box.height * 0.15 });

/**
 * The backdrop's transform for the close shot: enlarged `CUT_IN_ZOOM` times so what was behind the head before is behind
 * the head now, never so far that the frame is left bare. `before` and `now` are the person's boxes (frame shares).
 */
export function cutInTransform(before: AssetBox, now: AssetBox): ClipTransform {
  const from = headOf(before);
  const to = headOf(now);
  const within = (v: number) => Math.min(CUT_IN_ZOOM / 2, Math.max(1 - CUT_IN_ZOOM / 2, v));
  const x = within(to.x - CUT_IN_ZOOM * (from.x - 0.5));
  const y = within(to.y - CUT_IN_ZOOM * (from.y - 0.5));
  return { x: x * 2 - 1, y: y * 2 - 1, scale: CUT_IN_ZOOM, rotation: 0, opacity: 1 };
}

/** A box laid over the backdrop as drawn (its moving things), carried along by the cut-in's enlargement. */
export function enlargedBy(box: AssetBox, at: ClipTransform): AssetBox {
  return {
    left: (at.x + 1) / 2 + (box.left - 0.5) * at.scale,
    top: (at.y + 1) / 2 + (box.top - 0.5) * at.scale,
    width: box.width * at.scale,
    height: box.height * at.scale,
  };
}
