import { spawn } from "node:child_process";
import { isSpriteSheetText } from "../../../shared/prompt-lock.js";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../../env.js";
import type { FrameDrawing } from "./shot-layout/drawing.js";
import { canUpscale, upscaled2x } from "../../services/image/upscale.js";
import { lockStillParts } from "./still-lock.js";

/**
 * Sprite sheets: one image holding a subject's animation as a grid of frames
 * ("Sprite sheet 8 khung (4×2): …"). The edit plan plays them frame by frame,
 * so each sheet is cut into its frames once and cached.
 */

export interface SpriteGrid {
  cols: number;
  rows: number;
  /** Frames actually used (the last row may be partly empty). */
  frames: number;
}

/** A sprite sheet by its words — "không phải sprite sheet" is not one (`isSpriteSheetText`). */
export const isSpriteSheet = (description: string) => isSpriteSheetText(description);

/** "8 khung (4×2)", "12 frames (4x3)" → the grid written in the description, if any. */
export function gridFromDescription(description: string): SpriteGrid | null {
  const grid = /(\d+)\s*[×xX*]\s*(\d+)/.exec(description);
  if (!grid) return null;
  const cols = Number(grid[1]);
  const rows = Number(grid[2]);
  if (!(cols >= 1 && rows >= 1 && cols * rows <= 64)) return null;
  const count = /(\d+)\s*(khung|frames?|ô)/i.exec(description);
  const frames = count ? Math.min(cols * rows, Number(count[1])) : cols * rows;
  return { cols, rows, frames: Math.max(1, frames) };
}

/** RGBA pixels of an image via ffmpeg (no image library needed). */
export function readRgba(path: string, width: number, height: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
    const chunks: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      const data = Buffer.concat(chunks);
      if (code !== 0 || data.length < width * height * 4)
        reject(new Error(`ffmpeg can't read ${path} as ${width}×${height} (code ${code}, ${data.length} bytes${err.trim() ? `: ${err.trim().slice(-200)}` : ""})`));
      else resolve(data);
    });
  });
}

/** Number of content runs separated by fully transparent gaps along one axis. */
function runs(empty: boolean[]): number {
  let count = 0;
  let inside = false;
  for (const isEmpty of empty) {
    if (!isEmpty && !inside) count++;
    inside = !isEmpty;
  }
  return count;
}

/**
 * The grid read off the image itself: fully transparent columns/rows between
 * frames. Null when the sheet has no transparent gutters to go by.
 */
export function gridFromImage(path: string, width: number, height: number): Promise<SpriteGrid | null> {
  return memoized(`grid|${path}`, path, () => readGridFromImage(path, width, height));
}

async function readGridFromImage(path: string, width: number, height: number): Promise<SpriteGrid | null> {
  const data = await readRgba(path, width, height);
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
  const emptyCols = Array.from({ length: width }, (_, x) => {
    for (let y = 0; y < height; y += 2) if (alpha(x, y) > 8) return false;
    return true;
  });
  const emptyRows = Array.from({ length: height }, (_, y) => {
    for (let x = 0; x < width; x += 2) if (alpha(x, y) > 8) return false;
    return true;
  });
  const cols = runs(emptyCols);
  const rows = runs(emptyRows);
  if (cols * rows <= 1 || cols * rows > 64) return null;
  return { cols, rows, frames: cols * rows };
}

/** The grids an AI sheet comes in (4+ cells), most cells first: a 4×3 sheet also splits as 2×3, the finest wins. */
const SHEET_GRIDS: [number, number][] = [
  [4, 4],
  [5, 3],
  [4, 3],
  [5, 2],
  [3, 3],
  [4, 2],
  [3, 2],
  [2, 2],
];
/** A cell line is a gutter when at most this share of it is drawn (a fingertip over it, not a body). */
const GUTTER_DRAWN = 0.03;
/** How far from the even split a gutter may lie (share of the cell): AI sheets are not exactly even. */
const GUTTER_REACH = 0.08;
/** Frames of one subject: drawn areas and heights this close to each other. */
const CELL_AREA_RATIO = 1.8;
const CELL_HEIGHT_RATIO = 1.4;

/**
 * The grid of a picture that IS a sprite sheet whatever its words say (V4 s3/1, 24/11/2026: written "Một ảnh đơn",
 * ChatGPT drew a 4×3 sheet of the father, and the build showed all 12 of him at once). It is one only when every
 * line of an even grid (give or take `GUTTER_REACH`) is clear, and the cells hold drawings of about one size — one
 * subject drawn again and again; a single figure always crosses some line. Trailing empty cells (8 frames on a 4×3)
 * are allowed. Null otherwise.
 */
export function sheetGridOfAlpha(alpha: (x: number, y: number) => number, width: number, height: number): SpriteGrid | null {
  const colShare = (x: number, y0: number, y1: number) => {
    let drawn = 0;
    let all = 0;
    for (let y = y0; y < y1; y += 2, all++) if (alpha(x, y) > DRAWN) drawn++;
    return all ? drawn / all : 1;
  };
  const rowShare = (y: number, x0: number, x1: number) => {
    let drawn = 0;
    let all = 0;
    for (let x = x0; x < x1; x += 2, all++) if (alpha(x, y) > DRAWN) drawn++;
    return all ? drawn / all : 1;
  };
  for (const [cols, rows] of SHEET_GRIDS) {
    const cellW = width / cols;
    const cellH = height / rows;
    if (cellW < 48 || cellH < 48) continue;
    // Each inner line: the clearest line near where the even split puts it.
    const gutter = (at: number, cell: number, share: (k: number) => number, limit: number) => {
      const reach = Math.round(cell * GUTTER_REACH);
      let best = { k: Math.round(at), share: 1 };
      for (let k = Math.max(1, Math.round(at) - reach); k <= Math.min(limit - 2, Math.round(at) + reach); k++) {
        const s = share(k);
        if (s < best.share) best = { k, share: s };
      }
      return best;
    };
    const xs = [0];
    let clear = true;
    for (let c = 1; c < cols && clear; c++) {
      const g = gutter(c * cellW, cellW, (x) => colShare(x, 0, height), width);
      clear = g.share <= GUTTER_DRAWN;
      xs.push(g.k);
    }
    xs.push(width);
    const ys = [0];
    for (let r = 1; r < rows && clear; r++) {
      const g = gutter(r * cellH, cellH, (y) => rowShare(y, 0, width), height);
      clear = g.share <= GUTTER_DRAWN;
      ys.push(g.k);
    }
    ys.push(height);
    if (!clear) continue;
    // What each cell holds, row by row.
    const cells: { area: number; height: number }[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let area = 0;
        let top = -1;
        let bottom = -1;
        for (let y = ys[r]!; y < ys[r + 1]!; y += 3) {
          let row = false;
          for (let x = xs[c]!; x < xs[c + 1]!; x += 3) {
            if (alpha(x, y) > DRAWN) {
              area++;
              row = true;
            }
          }
          if (row) {
            if (top < 0) top = y;
            bottom = y;
          }
        }
        const cellArea = ((xs[c + 1]! - xs[c]!) * (ys[r + 1]! - ys[r]!)) / 9;
        cells.push({ area: area >= cellArea * 0.02 ? area : 0, height: top < 0 ? 0 : bottom - top });
      }
    }
    const frames = cells.findIndex((cell) => cell.area === 0);
    const used = frames < 0 ? cells.length : frames;
    // Drawn cells first, the empty ones only at the end, and no more empty than one row's worth.
    if (cells.slice(used).some((cell) => cell.area > 0) || used <= cells.length - cols || used < 4) continue;
    const drawn = cells.slice(0, used);
    const areas = drawn.map((cell) => cell.area);
    const heights = drawn.map((cell) => cell.height);
    if (Math.max(...areas) > Math.min(...areas) * CELL_AREA_RATIO) continue;
    if (Math.max(...heights) > Math.min(...heights) * CELL_HEIGHT_RATIO) continue;
    return { cols, rows, frames: used };
  }
  return null;
}

/** The same read off a picture's file (see `sheetGridOfAlpha`); null when it can't be read. Cached. */
export function sheetGridInImage(path: string, width: number, height: number): Promise<SpriteGrid | null> {
  return memoized(`sheet|${path}`, path, async () => {
    const data = await readRgba(path, width, height).catch(() => null);
    return data ? sheetGridOfAlpha((x, y) => data[(y * width + x) * 4 + 3]!, width, height) : null;
  });
}

/** A frame of one plain colour (a plain background needs no picture): cached by colour and size. */
export async function solidFrame(hex: string, width: number, height: number): Promise<{ path: string; width: number; height: number }> {
  const out = join(dataDir(), "cache", "sprites", `solid_${hex.replace("#", "")}_${width}x${height}.png`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = r!;
      pixels[i + 1] = g!;
      pixels[i + 2] = b!;
      pixels[i + 3] = 255;
    }
    await writePng(out, pixels, width, height);
  }
  return { path: out, width, height };
}

/**
 * A picture meant to be cut out whose "transparent" background is a drawn checkerboard (V1 s3/2, 12/12/2026: the server
 * rack came with grey-and-white squares printed in, laid over the scene as a block): no transparency at its border, and
 * along its border rows/columns the brightness flips between two light greys at a steady step. Pixels only.
 */
export function checkerboardBackground(path: string, width: number, height: number): Promise<boolean> {
  return memoized(`checker|${path}`, path, async () => {
    const data = await readRgba(path, width, height).catch(() => null);
    if (!data) return false;
    const at = (x: number, y: number) => (y * width + x) * 4;
    // Any see-through pixel on the border: the background is really transparent.
    for (let x = 0; x < width; x += 2) if (data[at(x, 0) + 3]! < 250 || data[at(x, height - 1) + 3]! < 250) return false;
    for (let y = 0; y < height; y += 2) if (data[at(0, y) + 3]! < 250 || data[at(width - 1, y) + 3]! < 250) return false;
    const luma = (x: number, y: number) => {
      const i = at(x, y);
      return (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
    };
    const grey = (x: number, y: number) => {
      const i = at(x, y);
      return Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!) < 14;
    };
    /** A line along the border: two light grey levels in runs of one steady length. */
    const checkered = (points: [number, number][]) => {
      const values = points.map(([x, y]) => (grey(x, y) ? luma(x, y) : -1));
      if (values.filter((v) => v >= CHECKER_LIGHT).length < values.length * 0.85) return false;
      const lit = values.filter((v) => v >= 0);
      const mid = (Math.min(...lit) + Math.max(...lit)) / 2;
      if (Math.max(...lit) - Math.min(...lit) < CHECKER_STEP) return false;
      const runs: number[] = [];
      let run = 1;
      for (let k = 1; k < values.length; k++) {
        if (values[k]! >= mid === values[k - 1]! >= mid) run++;
        else {
          runs.push(run);
          run = 1;
        }
      }
      const inner = runs.slice(1);
      if (inner.length < 6) return false;
      const mean = inner.reduce((s, r) => s + r, 0) / inner.length;
      const spread = Math.sqrt(inner.reduce((s, r) => s + (r - mean) ** 2, 0) / inner.length);
      return mean >= 4 && spread / mean < 0.3;
    };
    const row = (y: number) => Array.from({ length: width }, (_, x) => [x, y] as [number, number]);
    const col = (x: number) => Array.from({ length: height }, (_, y) => [x, y] as [number, number]);
    // (Several lines in from each edge: a picture may carry a plain margin round the squares.)
    const insets = [0.01, 0.025, 0.04, 0.06, 0.08].map((share) => Math.max(1, Math.round(Math.min(width, height) * share)));
    const sides = [
      (k: number) => row(k),
      (k: number) => row(height - 1 - k),
      (k: number) => col(k),
      (k: number) => col(width - 1 - k),
    ];
    return sides.filter((side) => insets.some((k) => checkered(side(k)))).length >= 2;
  });
}
/** A checkerboard's squares are light (0–255) and differ by at least this much. */
const CHECKER_LIGHT = 150;
const CHECKER_STEP = 10;

/**
 * A soft contact shadow: a black ellipse filling the picture, darkest (`peak` alpha 0–1) in the middle and fading to
 * nothing at its edge (smoothstep). Laid under a figure's feet so it stands on the floor, not pasted on it. Cached.
 */
export async function contactShadow(peak = 0.42, width = 400, height = 80): Promise<{ path: string; width: number; height: number }> {
  const out = join(dataDir(), "cache", "sprites", `contact-shadow_${Math.round(peak * 100)}_${width}x${height}.png`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const pixels = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = (x + 0.5) / (width / 2) - 1;
        const dy = (y + 0.5) / (height / 2) - 1;
        const r = Math.min(1, Math.hypot(dx, dy));
        const t = 1 - r;
        // Darker toward the middle, no hard rim.
        pixels[(y * width + x) * 4 + 3] = Math.round(255 * peak * t * t * (3 - 2 * t));
      }
    }
    await writePng(out, pixels, width, height);
  }
  return { path: out, width, height };
}

/** Writes RGBA pixels as a PNG (via ffmpeg, like the reads). */
function writePng(out: string, pixels: Buffer, width: number, height: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      `${width}x${height}`,
      "-i",
      "-",
      "-frames:v",
      "1",
      out,
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg png failed: ${err.trim()}`))));
    child.stdin.end(pixels);
  });
}

/** An inclusive pixel box within a cell. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Which sides of a picture are a straight cut (the subject continues past the frame there). */
export interface CutSides {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

/** What the caller knows about the subject from its words. */
export interface FrameHints {
  /** A character: its frames are lined up on its head (AI sheets draw it a little off from cell to cell). */
  character?: boolean;
  /** Said to be cut off at the bottom ("trung cảnh ngang hông"): its frames share one bottom line even when a hand hangs lower. */
  bust?: boolean;
  /**
   * A character talking or acting where they stand (not walking or coming in): every frame is
   * lined up on the body however far the drawing wandered — an AI sheet that draws one pose a
   * sixth of the cell to the side otherwise makes the figure jump back and forth.
   */
  inPlace?: boolean;
  /**
   * A hand or an arm (a hand holding a phone, a hand laid on a table), drawn coming in from the picture's edge: the
   * sleeve is a narrow flat cut, far under the share a body's cut spans, so its cut is read by how much of that
   * side the drawing touches (`limbCutSides`) — without it the sleeve ends in mid-frame.
   */
  limb?: boolean;
}

/** Opaque enough to be drawing (not the soft fringe of a transparent background). */
const DRAWN = 8;
/** A strip at a cell's edge cut off from the rest by a clear gap, this thin or less, is a neighbour's spill. */
const SPILL_SHARE = 0.12;
/** Share of a side that a straight cut must span to count as one (a bust's chest, not two feet). */
const CUT_EDGE_SHARE = 0.45;
/** A character drawn this far off between frames is a drawing wobble, lined up; further is real movement, left alone. */
const WOBBLE_SHARE = 0.1;

/**
 * Where a cell's own drawing is: the whole cell minus any thin strip along an
 * edge that a fully clear row/column separates from the rest — the bottom of
 * the frame above, the hair of the one below, when the sheet's grid isn't
 * exactly even.
 */
function clipOf(has: (i: number) => boolean, length: number): [number, number] {
  const limit = Math.round(length * SPILL_SHARE);
  let from = 0;
  let to = length - 1;
  let i = 0;
  while (i < limit && !has(i)) i++;
  if (i < limit) {
    let j = i;
    while (j < limit && has(j)) j++;
    if (j < limit && !has(j)) from = j;
  }
  i = length - 1;
  while (i > length - 1 - limit && !has(i)) i--;
  if (i > length - 1 - limit) {
    let j = i;
    while (j > length - 1 - limit && has(j)) j--;
    if (j > length - 1 - limit && !has(j)) to = j;
  }
  return from < to ? [from, to] : [0, length - 1];
}

/** Longest unbroken run of solid pixels along a line. */
function longestRun(solid: (k: number) => boolean, from: number, to: number): number {
  let best = 0;
  let current = 0;
  for (let k = from; k <= to; k++) {
    if (solid(k)) best = Math.max(best, ++current);
    else current = 0;
  }
  return best;
}

/**
 * Which sides of the subject are a straight cut: its outermost line there is
 * one unbroken run of solid pixels spanning a good part of that side, about as
 * long as a few lines further in — feet, a round head or a shadow aren't.
 */
function cutSidesOf(alpha: (x: number, y: number) => number, box: Box): CutSides {
  const solid = (x: number, y: number) => alpha(x, y) > 128;
  const width = box.right - box.left + 1;
  const height = box.bottom - box.top + 1;
  const inset = (n: number) => Math.round(n * 0.04) + 2;
  const row = (y: number) => longestRun((x) => solid(x, y), box.left, box.right);
  const col = (x: number) => longestRun((y) => solid(x, y), box.top, box.bottom);
  // vs a line a little further in: a round edge (head, ball) is a few pixels long against a chord of
  // half its size; a straight cut under hair that curves at the top still runs over half of it.
  // Sides and top: a long straight edge (most of that side — a chair arm is shorter) that a
  // line further in doesn't dwarf; the bottom: the original strict test.
  const cut = (edge: number, inner: number, length: number, ratio = 0.55, share = SIDE_CUT_SHARE) => edge >= length * share && edge >= inner * ratio;
  if (width < 8 || height < 8) return { top: false, bottom: false, left: false, right: false };
  // The edge read across a thin band (~1% in): anti-aliasing softens a straight
  // cut over a few pixels, and the cut can lean a little.
  const band = (n: number) => Math.max(2, Math.round(n * 0.012));
  const edgeOf = (line: (k: number) => number, from: number, step: number, n: number) =>
    Math.max(...Array.from({ length: band(n) + 1 }, (_, k) => line(from + step * k)));
  return {
    // The bottom keeps the original test (its last two rows, strict ratio): a band there catches a chair base or feet.
    bottom: cut(Math.max(row(box.bottom), row(box.bottom - 1)), row(box.bottom - inset(height)), width, 0.8, CUT_EDGE_SHARE),
    top: cut(edgeOf(row, box.top, 1, height), row(box.top + inset(height)), width),
    left: cut(edgeOf(col, box.left, 1, width), col(box.left + inset(width)), height),
    right: cut(edgeOf(col, box.right, -1, width), col(box.right - inset(width)), height),
  };
}

/** A limb's cut runs at least this share of its side (a sleeve is narrow; a round fingertip or a phone's corner is far less). */
const LIMB_CUT_SHARE = 0.08;
/**
 * A second cut side counts when it runs at least this share of the longest one. Low on purpose: a sleeve drawn coming
 * in over a CORNER is cut on both sides, and each straight cut shows in mid-frame unless it is on the frame's edge —
 * the picture goes into that corner (V4 s1/1, 24/11/2026: the sleeve cut 29% along the bottom and 15% up the left,
 * the left taken for a graze, and the phone in hand stood in the middle with its sleeve's cut showing; user: "item ở
 * góc mà lại đặt ở giữa"). A real graze is a few pixels, under `LIMB_CUT_SHARE` anyway.
 */
const LIMB_SECOND_SIDE = 0.25;

/**
 * Which sides of a hand or an arm are cut by the picture's edge: its outermost row/column there is solid over at least
 * `LIMB_CUT_SHARE` of the side (and 6 px). Only the outermost line counts — a rounded tip or a phone's corner is a few
 * pixels long there, a sleeve running off the picture is a run. Opposite sides both cut is a shape, not a limb.
 */
export function limbCutSides(alpha: (x: number, y: number) => number, box: Box): CutSides {
  const solid = (x: number, y: number) => alpha(x, y) > 128;
  const width = box.right - box.left + 1;
  const height = box.bottom - box.top + 1;
  const row = (y: number) => longestRun((x) => solid(x, y), box.left, box.right);
  const col = (x: number) => longestRun((y) => solid(x, y), box.top, box.bottom);
  const share = {
    top: row(box.top) / width,
    bottom: row(box.bottom) / width,
    left: col(box.left) / height,
    right: col(box.right) / height,
  };
  const sides = ["bottom", "top", "left", "right"] as const;
  const cut: CutSides = { top: false, bottom: false, left: false, right: false };
  const run = (side: (typeof sides)[number]) => (side === "top" || side === "bottom" ? row(box[side]) : col(box[side]));
  const strong = sides.filter((side) => share[side] >= LIMB_CUT_SHARE && run(side) >= 6);
  if (strong.length === 0) return cut;
  // A sleeve coming in over a corner is cut on both sides: both go on the frame's edges (the picture sits in that
  // corner). Only a side far shorter than the main cut is a graze.
  const top = Math.max(...strong.map((side) => share[side]));
  for (const side of strong) if (share[side] >= top * LIMB_SECOND_SIDE) cut[side] = true;
  // Straight on both opposite sides is a shape, not a limb.
  if (cut.top && cut.bottom) cut.top = cut.bottom = false;
  if (cut.left && cut.right) cut.left = cut.right = false;
  return cut;
}

/** Horizontal middle of the subject's head: the drawing in the top quarter of its box. */
function headCenter(alpha: (x: number, y: number) => number, box: Box): number {
  const rows = Math.max(1, Math.round((box.bottom - box.top + 1) * 0.25));
  let sum = 0;
  let count = 0;
  for (let y = box.top; y < box.top + rows; y++) {
    for (let x = box.left; x <= box.right; x++) {
      if (alpha(x, y) > 128) {
        sum += x;
        count++;
      }
    }
  }
  return count ? sum / count : (box.left + box.right) / 2;
}

/**
 * Horizontal middle of the body: the drawing between 60% and 90% of its box's height (chest and
 * waist) — it stays put while the head tilts and the hands gesture, so a talking figure is lined
 * up on it, not on its head (lining up the head made the whole body sway when the head moved).
 */
function torsoCenter(alpha: (x: number, y: number) => number, box: Box): number {
  const height = box.bottom - box.top + 1;
  let sum = 0;
  let count = 0;
  for (let y = box.top + Math.round(height * 0.6); y <= box.top + Math.round(height * 0.9); y++) {
    for (let x = box.left; x <= box.right; x++) {
      if (alpha(x, y) > 128) {
        sum += x;
        count++;
      }
    }
  }
  return count ? sum / count : (box.left + box.right) / 2;
}

/** The share of the box's height its leftmost / rightmost column is drawn solid (a straight cut down that side). */
function sideRuns(alpha: (x: number, y: number) => number, box: Box): { left: number; right: number } {
  const height = box.bottom - box.top + 1;
  const run = (x: number, inward: number) => {
    let n = 0;
    for (let y = box.top; y <= box.bottom; y++) if (alpha(x, y) > 128 || alpha(x + inward, y) > 128) n++;
    return n / height;
  };
  return { left: run(box.left, 1), right: run(box.right, -1) };
}

/**
 * The body's cut line: the lowest row (up from the bottom, within its lower
 * 40%) drawn solid across a good part of its width — a hand hanging lower is
 * narrower, and goes past the frame's edge like it would in a real shot.
 */
function cutLineOf(alpha: (x: number, y: number) => number, box: Box): number {
  const width = box.right - box.left + 1;
  const stop = box.bottom - Math.round((box.bottom - box.top + 1) * 0.4);
  for (let y = box.bottom; y >= stop; y--) {
    if (longestRun((x) => alpha(x, y) > 128, box.left, box.right) >= width * CUT_EDGE_SHARE) return y;
  }
  return box.bottom;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/**
 * How much a sheet's frames move: `range` is the largest share of the subject that differs
 * from the first frame (0–1), `shape` the share whose outline changed, `distinct` the frames that differ visibly from the one kept before.
 * A sheet whose frames barely differ plays like a still picture with a flicker.
 */
export interface SpriteMotion {
  range: number;
  /** The same for the outline alone: a face that only blinks and talks keeps it, a moving hand or head changes it. */
  shape: number;
  distinct: number;
  /** Per frame: the share of the subject whose outline differs from the first frame's (a tilted head, a new pose). */
  frameShape?: number[];
  /** Per frame: the same against the frame before it (the first against the last: the loop's seam). */
  frameStep?: number[];
}
/** Sample points across the longer side when comparing frames. */
const MOTION_GRID = 96;
/** A point changes when its brightness moves more than this (0–255) — a line moved, not a shading wobble. */
const MOTION_LUMA = 40;
/** A frame counts as a new drawing when this share of the subject changed from the last one kept. */
const MOTION_DISTINCT = 0.015;

/** Bump when the crop rules change, so cached frames are cut again. */
const CROP_VERSION = 20;

/**
 * Cutting a sheet is deterministic for the same picture, grid and hints, and the cut frames are cached on disk —
 * but finding them again means decoding the whole picture. Results are remembered while the server runs, so a
 * rebuild after a small edit doesn't decode every sheet again. (Callers get their own copy.)
 */
const cutMemo = new Map<string, Promise<unknown>>();

/** The picture files a result points at (`path` / `paths`), to check the cut frames still exist. */
function filesOf(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => filesOf(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "path" && typeof v === "string") out.push(v);
      else if (k === "paths" && Array.isArray(v)) out.push(...v.filter((p): p is string => typeof p === "string"));
      else filesOf(v, out);
    }
  }
  return out;
}

/**
 * The same, kept on disk across restarts: the answer for a picture is fixed by its bytes (size + modified time),
 * the grid and hints (in `key`) and the crop rules, so a restarted server doesn't decode every sheet again.
 * A saved answer is used only while the frames it points at are still there.
 */
async function viaDisk<T>(key: string, sourcePath: string, make: () => Promise<T>): Promise<T> {
  const info = await stat(sourcePath).catch(() => null);
  if (!info) return make();
  const id = createHash("sha1").update(`${CROP_VERSION}|${key}|${info.size}|${info.mtimeMs}`).digest("hex").slice(0, 24);
  const file = join(dataDir(), "cache", "sprites", "_results", `${id}.json`);
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { value: T };
    if (filesOf(saved.value).every((p) => existsSync(p))) return saved.value;
  } catch {
    // nothing saved yet (or unreadable): work it out
  }
  const value = await make();
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ value }));
  } catch {
    // only a shortcut
  }
  return value;
}

function memoized<T>(key: string, sourcePath: string, make: () => Promise<T>): Promise<T> {
  let known = cutMemo.get(key) as Promise<T> | undefined;
  if (!known) {
    known = viaDisk(key, sourcePath, make);
    cutMemo.set(key, known);
    known.catch(() => cutMemo.delete(key));
  }
  return known.then((value) => structuredClone(value));
}
/** A side of the drawing whose outermost column is solid for this share of its height: cut straight there. */
const STRAIGHT_SIDE_SHARE = 0.3;
/** A straight side or top edge must run at least this share of that side to count as a cut. */
const SIDE_CUT_SHARE = 0.6;

/**
 * Cuts a sheet into its frames (equal cells, row by row) and crops them tight
 * to the subject — its size stays true to its placement (cells carry wide
 * empty margins). Anything a neighbouring cell spilled over the line is left
 * out. A character's frames are lined up on its head (and, cut off at the
 * bottom, on its cut), since AI sheets draw it a little off from cell to cell
 * — played in turn, that reads as jitter; bigger moves (standing up) are kept.
 * A subject cut off at the bottom (from its pixels, or `hints.bust`) has every
 * frame's lowest line on the picture's last row: placed on the frame's bottom
 * edge, it never shows a gap. Cached under `<dataDir>/cache/sprites/<key>/`
 * so a rebuild doesn't redo it. A single picture is a 1×1 sheet (with no
 * transparency at all it's used as it is).
 */
export function spriteFrames(
  source: { path: string; width: number; height: number; cacheKey: string },
  grid: SpriteGrid,
  hints: FrameHints = {},
): Promise<{ paths: string[]; width: number; height: number; cut: CutSides; cutBottom: boolean; motion?: SpriteMotion; subjectShare?: number; drawings?: (FrameDrawing | null)[] }> {
  return memoized(`frames|v3|${source.path}|${grid.cols}x${grid.rows}x${grid.frames}|${JSON.stringify(hints)}`, source.path, async () =>
    cutSpriteFrames(await sharpSource(source, grid), grid, hints),
  );
}

/**
 * A cell shorter than this is drawn again at twice the size before it is cut (13/12/2026, the user: "khung hình nhiều mà
 * bé thì zoom lên sẽ vỡ"): an 8-frame 4×2 sheet gives cells ~512 px tall, laid up to ~1000 px on a 1080p frame — blown up
 * that much it was softer than the backdrop. Every measure after this is in shares of the picture, so only sharpness
 * changes. Without the upscaler set up (`canUpscale`) pictures are used as drawn.
 */
const UPSCALE_BELOW_CELL_PX = 900;

async function sharpSource(
  source: { path: string; width: number; height: number; cacheKey: string },
  grid: SpriteGrid,
): Promise<{ path: string; width: number; height: number; cacheKey: string }> {
  if (source.height / grid.rows >= UPSCALE_BELOW_CELL_PX || !canUpscale()) return source;
  const path = await upscaled2x(source.path).catch(() => null);
  if (!path) return source;
  return { path, width: source.width * 2, height: source.height * 2, cacheKey: `${source.cacheKey}_x2` };
}

async function cutSpriteFrames(
  source: { path: string; width: number; height: number; cacheKey: string },
  grid: SpriteGrid,
  hints: FrameHints,
): Promise<{ paths: string[]; width: number; height: number; cut: CutSides; cutBottom: boolean; motion?: SpriteMotion; subjectShare?: number; drawings?: (FrameDrawing | null)[] }> {
  const none: CutSides = { top: false, bottom: false, left: false, right: false };
  const single = grid.cols * grid.rows === 1;
  const asIs = { paths: [source.path], width: source.width, height: source.height, cut: none, cutBottom: false };
  const cellW = Math.floor(source.width / grid.cols);
  const cellH = Math.floor(source.height / grid.rows);
  let data: Buffer;
  try {
    data = await readRgba(source.path, source.width, source.height);
  } catch (err) {
    if (single) return asIs;
    throw new Error(`Can't read the sprite sheet ${source.path}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
  const origin = (i: number) => ({ ox: (i % grid.cols) * cellW, oy: Math.floor(i / grid.cols) * cellH });

  let transparent = false;
  const frames: { clip: Box; box: Box | null; cut: CutSides; head: number; torso: number; sides: { left: number; right: number }; cutLine: number }[] = [];
  for (let i = 0; i < grid.frames; i++) {
    const { ox, oy } = origin(i);
    const alpha = (x: number, y: number) => data[((oy + y) * source.width + ox + x) * 4 + 3]!;
    const rowHas = Array.from({ length: cellH }, (_, y) => {
      for (let x = 0; x < cellW; x++) if (alpha(x, y) > DRAWN) return true;
      return false;
    });
    const colHas = Array.from({ length: cellW }, (_, x) => {
      for (let y = 0; y < cellH; y++) if (alpha(x, y) > DRAWN) return true;
      return false;
    });
    if (rowHas.some((has) => !has) || colHas.some((has) => !has)) transparent = true;
    const [top, bottom] = clipOf((y) => rowHas[y]!, cellH);
    const [left, right] = clipOf((x) => colHas[x]!, cellW);
    const clip = { left, top, right, bottom };
    let box: Box | null = null;
    for (let y = clip.top; y <= clip.bottom; y++) {
      for (let x = clip.left; x <= clip.right; x++) {
        if (alpha(x, y) <= DRAWN) continue;
        if (!box) box = { left: x, top: y, right: x, bottom: y };
        else {
          if (x < box.left) box.left = x;
          if (x > box.right) box.right = x;
          if (y < box.top) box.top = y;
          if (y > box.bottom) box.bottom = y;
        }
      }
    }
    frames.push({
      clip,
      box,
      cut: box ? (hints.limb ? limbCutSides(alpha, box) : cutSidesOf(alpha, box)) : none,
      head: box ? headCenter(alpha, box) : 0,
      torso: box ? torsoCenter(alpha, box) : 0,
      sides: box ? sideRuns(alpha, box) : { left: 0, right: 0 },
      cutLine: box ? cutLineOf(alpha, box) : 0,
    });
  }
  const drawn = frames.filter((f) => f.box !== null);
  if (single && (!transparent || drawn.length === 0)) return asIs;
  // A side is cut when most frames say so.
  const majority = (side: keyof CutSides) => drawn.length > 0 && drawn.filter((f) => f.cut[side]).length * 2 > drawn.length;
  const cut: CutSides = { top: majority("top"), bottom: majority("bottom"), left: majority("left"), right: majority("right") };
  // Straight on both opposite sides is a shape (a card, a screen, a framed photo), not a cut.
  if (cut.top && cut.bottom) cut.top = cut.bottom = false;
  if (cut.left && cut.right) cut.left = cut.right = false;
  const alignBottom = cut.bottom || hints.bust === true;

  // Each frame's shift onto the others: across, the body — a side cut straight (on the frame's edge
  // later) by that side, else the chest — so the figure stands still and only its head and hands
  // move; down, (cut off) the bottom line, or (whole) the head's top.
  // `s` scales the frame about (ax, ay) before the shift (see `registerInPlace`).
  const shifts = frames.map(() => ({ dx: 0, dy: 0, s: 1, ax: 0, ay: 0 }));
  if (drawn.length > 1) {
    const straight = (side: "left" | "right") => drawn.filter((f) => f.sides[side] >= STRAIGHT_SIDE_SHARE).length * 2 > drawn.length;
    const anchor =
      cut.right || straight("right")
        ? (f: (typeof frames)[number]) => f.box!.right
        : cut.left || straight("left")
          ? (f: (typeof frames)[number]) => f.box!.left
          : (f: (typeof frames)[number]) => f.torso;
    const refX = median(drawn.map(anchor));
    const refY = alignBottom ? median(drawn.map((f) => f.cutLine)) : median(drawn.map((f) => f.box!.top));
    frames.forEach((f, i) => {
      if (!f.box) return;
      const dx = Math.round(refX - anchor(f));
      const dy = Math.round(refY - (alignBottom ? f.cutLine : f.box.top));
      // Line up a character's wobble; a cut line always; anything else (or a real move) stays as drawn.
      if (hints.character && (hints.inPlace || Math.abs(dx) <= cellW * WOBBLE_SHARE)) shifts[i]!.dx = dx;
      if (alignBottom || (hints.character && Math.abs(dy) <= cellH * WOBBLE_SHARE)) shifts[i]!.dy = dy;
    });
    // RULE: a character talking or acting in place keeps ONE size and ONE spot on screen — an AI sheet
    // draws each cell a little bigger or off to the side, and played at 8 frames a second that reads as
    // the head pumping and jumping (the user: "giật lag"). Each frame is scaled to the typical drawing
    // height and slid until its outline lies on the reference frame's; only real changes (mouth, eyes,
    // hands) are left to move.
    if (hints.character && hints.inPlace) {
      registerInPlace(frames, shifts, alignBottom, cellW, cellH, (i, x, y) => {
        const { ox, oy } = origin(i);
        return data[((oy + y) * source.width + ox + x) * 4 + 3]!;
      });
      refineInPlace(frames, shifts, alignBottom, cellW, cellH, (i) => {
        const { ox, oy } = origin(i);
        const alpha = new Float32Array(cellW * cellH);
        const ink = new Float32Array(cellW * cellH);
        for (let y = 0; y < cellH; y++) {
          for (let x = 0; x < cellW; x++) {
            const at = ((oy + y) * source.width + ox + x) * 4;
            const a = data[at + 3]!;
            alpha[y * cellW + x] = a;
            // Premultiplied brightness: a line drawn dark reads the same whatever the colour around it.
            ink[y * cellW + x] = ((data[at]! * 299 + data[at + 1]! * 587 + data[at + 2]! * 114) / 1000) * (a / 255);
          }
        }
        return { alpha, ink };
      });
    }
  }
  /** A frame's point (cell px) after its scale and shift. */
  const to = (i: number, x: number, y: number) => {
    const t = shifts[i]!;
    return { x: t.ax + t.s * (x - t.ax) + t.dx, y: t.ay + t.s * (y - t.ay) + t.dy };
  };
  /** The frame's own point (cell px) that lands on a shared-box point. */
  const from = (i: number, x: number, y: number) => {
    const t = shifts[i]!;
    return { x: t.ax + (x - t.dx - t.ax) / t.s, y: t.ay + (y - t.dy - t.ay) / t.s };
  };
  // The picture: every frame's subject, shifted, in one box.
  const placed = frames.map((f, i) => {
    if (!f.box) return null;
    const a = to(i, f.box.left, f.box.top);
    const b = to(i, f.box.right, f.box.bottom);
    return { left: Math.floor(a.x), top: Math.floor(a.y), right: Math.ceil(b.x), bottom: Math.ceil(b.y) };
  });
  const boxes = placed.filter((b): b is Box => b !== null);
  const left = boxes.length ? Math.min(...boxes.map((b) => b.left)) : 0;
  const right = boxes.length ? Math.max(...boxes.map((b) => b.right)) : cellW - 1;
  const top = boxes.length ? Math.min(...boxes.map((b) => b.top)) : 0;
  // RULE (2/12/2026, user: "không tự ý cắt xén ảnh, có thể gây lỗi ảnh"): nothing drawn is cropped away. Cut off at the
  // bottom, the shared cut line was the last row and whatever lay lower was dropped — a hand's sleeve (s1/1 lost 27% of
  // its drawing, s2/2 12%, s3/1 6%), so the hand laid where the scene thumbnail draws it ended in mid-air. The picture
  // now reaches the lowest drawn row; the frames stay lined up on their cut line.
  const cutBottomRow = alignBottom && drawn.length ? Math.round(median(frames.flatMap((f, i) => (f.box ? [to(i, 0, f.cutLine).y] : [])))) : -1;
  const bottom = Math.max(cutBottomRow, boxes.length ? Math.max(...boxes.map((b) => b.bottom)) : cellH - 1);
  const w = right - left + 1;
  const h = bottom - top + 1;

  // How much the frames really move: each frame against the first and against the one before,
  // on a coarse grid over the shared box, as the share of the subject's points that change.
  const pixel = (i: number, x: number, y: number): [number, number] => {
    const { ox, oy } = origin(i);
    const { clip } = frames[i]!;
    const p = from(i, left + x, top + y);
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    if (cx < clip.left || cx > clip.right || cy < clip.top || cy > clip.bottom) return [0, 0];
    const at = ((oy + cy) * source.width + ox + cx) * 4;
    const luma = (data[at]! * 299 + data[at + 1]! * 587 + data[at + 2]! * 114) / 1000;
    return [data[at + 3]!, luma];
  };
  const step = Math.max(1, Math.floor(Math.max(w, h) / MOTION_GRID));
  const difference = (a: number, b: number) => {
    let changed = 0;
    let reshaped = 0;
    let subject = 0;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const [alphaA, lumaA] = pixel(a, x, y);
        const [alphaB, lumaB] = pixel(b, x, y);
        if (alphaA <= DRAWN && alphaB <= DRAWN) continue;
        subject++;
        if (Math.abs(alphaA - alphaB) > 128) {
          changed++;
          reshaped++;
        } else if (alphaA > DRAWN && alphaB > DRAWN && Math.abs(lumaA - lumaB) > MOTION_LUMA) changed++;
      }
    }
    return subject ? { changed: changed / subject, reshaped: reshaped / subject } : { changed: 0, reshaped: 0 };
  };
  let range = 0;
  let shape = 0;
  let distinct = drawn.length ? 1 : 0;
  for (let i = 1, kept = 0; i < grid.frames; i++) {
    if (!frames[i]!.box) continue;
    const fromFirst = difference(0, i);
    range = Math.max(range, fromFirst.changed);
    shape = Math.max(shape, fromFirst.reshaped);
    if (difference(kept, i).changed > MOTION_DISTINCT) {
      distinct++;
      kept = i;
    }
  }
  // Each frame's outline change from the first (0 = the same silhouette: only eyes and mouth differ).
  const frameShape = frames.map((f, i) => (i === 0 ? 0 : f.box ? Math.round(difference(0, i).reshaped * 1000) / 1000 : 1));
  // …and from the frame before it (in play order, the last back to the first): a smooth move changes a little each
  // step; cells drawn in different poses jump.
  const frameStep = frames.map((f, i) => {
    const prev = i === 0 ? frames.length - 1 : i - 1;
    return f.box && frames[prev]!.box ? Math.round(difference(prev, i).reshaped * 1000) / 1000 : 1;
  });
  const motion: SpriteMotion = { range, shape, distinct, frameShape, frameStep };

  const tag = `${alignBottom ? "b" : ""}${hints.character ? "c" : ""}${hints.inPlace ? "p" : ""}`;
  const dir = join(
    dataDir(),
    "cache",
    "sprites",
    `${source.cacheKey}_${grid.cols}x${grid.rows}_v${CROP_VERSION}_${left}-${top}-${w}x${h}${tag ? `_${tag}` : ""}`,
  );
  await mkdir(dir, { recursive: true });
  const render = (i: number): Buffer => {
      const { ox, oy } = origin(i);
      const { clip } = frames[i]!;
      const t = shifts[i]!;
      const pixels = Buffer.alloc(w * h * 4);
      if (t.s === 1 && Number.isInteger(t.dx) && Number.isInteger(t.dy)) {
        for (let y = 0; y < h; y++) {
          const cy = top + y - t.dy;
          if (cy < clip.top || cy > clip.bottom) continue;
          for (let x = 0; x < w; x++) {
            const cx = left + x - t.dx;
            if (cx < clip.left || cx > clip.right) continue;
            const at = ((oy + cy) * source.width + ox + cx) * 4;
            data.copy(pixels, (y * w + x) * 4, at, at + 4);
          }
        }
      } else {
        // Scaled: bilinear on premultiplied colour (no dark fringe at the outline).
        const texel = (cx: number, cy: number, k: number) => {
          if (cx < clip.left || cx > clip.right || cy < clip.top || cy > clip.bottom) return 0;
          const at = ((oy + cy) * source.width + ox + cx) * 4;
          return k === 3 ? data[at + 3]! : (data[at + k]! * data[at + 3]!) / 255;
        };
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = from(i, left + x, top + y);
            const x0 = Math.floor(p.x);
            const y0 = Math.floor(p.y);
            const fx = p.x - x0;
            const fy = p.y - y0;
            const sample = (k: number) =>
              texel(x0, y0, k) * (1 - fx) * (1 - fy) + texel(x0 + 1, y0, k) * fx * (1 - fy) + texel(x0, y0 + 1, k) * (1 - fx) * fy + texel(x0 + 1, y0 + 1, k) * fx * fy;
            const a = sample(3);
            if (a < 1) continue;
            const o = (y * w + x) * 4;
            pixels[o] = Math.min(255, Math.round((sample(0) * 255) / a));
            pixels[o + 1] = Math.min(255, Math.round((sample(1) * 255) / a));
            pixels[o + 2] = Math.min(255, Math.round((sample(2) * 255) / a));
            pixels[o + 3] = Math.round(a);
          }
        }
      }
      return pixels;
  };
  const paths = Array.from({ length: grid.frames }, (_, i) => join(dir, `${i + 1}.png`));
  // RULE (13/12/2026, the user: "kích thước phải khớp nhau tuyệt đối tránh bị rung lắc"): a character acting in place
  // shows frame 1's own pixels wherever a frame draws the same thing — only what really moves is that frame's
  // (`still-lock.ts`), so the redrawn outline never boils.
  const lockStill = hints.character && hints.inPlace && drawn.length > 1;
  if (paths.some((out) => !existsSync(out))) {
    if (lockStill) {
      const locked = lockStillParts(Array.from({ length: grid.frames }, (_, i) => render(i)), w, h);
      for (let i = 0; i < grid.frames; i++) await writePng(paths[i]!, locked.frames[i]!, w, h);
    } else {
      for (let i = 0; i < grid.frames; i++) if (!existsSync(paths[i]!)) await writePng(paths[i]!, render(i), w, h);
    }
  }
  // The typical drawing's height as a share of the picture's (a frame reaching out — sweat drops, a raised
  // arm — makes the shared box taller than the body): beats of one action are matched on it, not on the box.
  const heights = frames.flatMap((f, i) => (f.box ? [to(i, 0, alignBottom ? f.cutLine : f.box.bottom).y - to(i, 0, f.box.top).y] : []));
  const subjectShare = heights.length ? Math.min(1, median(heights) / h) : 1;
  // Where each frame's own drawing lies in the picture (shares of it): a layer measured on its scene thumbnail by one
  // frame's drawing is laid by it (`shot-layout/drawing.ts`).
  const drawings: (FrameDrawing | null)[] = placed.map((p) =>
    p ? { left: (p.left - left) / w, top: (p.top - top) / h, width: (p.right - p.left + 1) / w, height: (p.bottom - p.top + 1) / h } : null,
  );
  return { paths, width: w, height: h, cut, cutBottom: alignBottom, motion, subjectShare, drawings };
}

/** A frame scaled more than this off the typical height is a real change (a crouch, a lean in), not a drawing wobble. */
const REGISTER_MAX_SCALE = 0.15;
/** Matched by the body's width at the cut instead: a pose can change the height a lot, the shoulders hardly. */
const REGISTER_MAX_WIDTH_SCALE = 0.6;
/** Longest side of the outline masks compared when sliding a frame onto the reference. */
const REGISTER_GRID = 80;
/** How far (share of the cell) a frame is slid looking for its best fit, around where the body line-up put it. */
const REGISTER_REACH = 0.06;

/**
 * Lines every frame of an in-place character up on one reference frame (the one of median height): scaled
 * about its foot/cut line to the reference's drawing height, then slid to where its outline covers the
 * reference's best (most overlap, least spill) — a coarse search on downscaled outlines, around the shift the
 * body line-up already gave. A cut-off figure keeps its cut line (it only slides across).
 */
function registerInPlace(
  frames: { box: Box | null; cutLine: number }[],
  shifts: { dx: number; dy: number; s: number; ax: number; ay: number }[],
  alignBottom: boolean,
  cellW: number,
  cellH: number,
  alphaOf: (frame: number, x: number, y: number) => number,
): void {
  const drawn = frames.map((f, i) => ({ f, i })).filter(({ f }) => f.box);
  if (drawn.length < 2) return;
  const heightOf = (f: { box: Box | null; cutLine: number }) => (alignBottom ? f.cutLine : f.box!.bottom) - f.box!.top;
  const sorted = [...drawn].sort((a, b) => heightOf(a.f) - heightOf(b.f));
  const ref = sorted[Math.floor(sorted.length / 2)]!;
  const refH = heightOf(ref.f);
  // A figure cut at the bottom: how wide its body is just above the cut (arms raised don't change it) — the size of a
  // frame whose height changed with a pose (2/12/2026, s4/3: three girls with raised hands drawn a third smaller in
  // frames 1–2, their height off by more than REGISTER_MAX_SCALE, left as drawn: the group swelled on frame 3).
  const cutWidthOf = (i: number, f: { box: Box | null; cutLine: number }) => {
    const y = Math.max(f.box!.top, f.cutLine - 2);
    let left = -1;
    let right = -1;
    for (let x = f.box!.left; x <= f.box!.right; x++)
      if (alphaOf(i, x, y) > 128) {
        if (left < 0) left = x;
        right = x;
      }
    return left < 0 ? 0 : right - left + 1;
  };
  const refW = alignBottom ? cutWidthOf(ref.i, ref.f) : 0;
  // Scale about the frame's foot (or cut) line, centred on its box.
  for (const { f, i } of drawn) {
    let s = refH / Math.max(1, heightOf(f));
    if (Math.abs(1 - s) > REGISTER_MAX_SCALE) {
      const w = alignBottom ? cutWidthOf(i, f) : 0;
      const byWidth = refW > 0 && w > 0 ? refW / w : 0;
      if (!(byWidth > 0 && Math.abs(1 - byWidth) <= REGISTER_MAX_WIDTH_SCALE)) continue;
      s = byWidth;
    }
    const t = shifts[i]!;
    t.s = s;
    t.ax = (f.box!.left + f.box!.right) / 2;
    t.ay = alignBottom ? f.cutLine : f.box!.bottom;
  }
  // Outline masks on a coarse grid of the cell, in shared (shifted) coordinates.
  const g = Math.max(1, Math.ceil(Math.max(cellW, cellH) / REGISTER_GRID));
  const gw = Math.ceil(cellW / g);
  const gh = Math.ceil(cellH / g);
  const maskOf = (i: number, dx: number, dy: number) => {
    const t = shifts[i]!;
    const mask = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const px = t.ax + (x * g - dx - t.ax) / t.s;
        const py = t.ay + (y * g - dy - t.ay) / t.s;
        const cx = Math.round(px);
        const cy = Math.round(py);
        if (cx >= 0 && cx < cellW && cy >= 0 && cy < cellH && alphaOf(i, cx, cy) > 128) mask[y * gw + x] = 1;
      }
    }
    return mask;
  };
  const refMask = maskOf(ref.i, shifts[ref.i]!.dx, shifts[ref.i]!.dy);
  const reach = Math.max(1, Math.round((Math.max(cellW, cellH) * REGISTER_REACH) / g));
  for (const { i } of drawn) {
    if (i === ref.i) continue;
    const t = shifts[i]!;
    let best = { score: -Infinity, dx: t.dx, dy: t.dy };
    for (let ky = alignBottom ? 0 : -reach; ky <= (alignBottom ? 0 : reach); ky++) {
      for (let kx = -reach; kx <= reach; kx++) {
        const dx = t.dx + kx * g;
        const dy = t.dy + ky * g;
        const mask = maskOf(i, dx, dy);
        let both = 0;
        let either = 0;
        for (let k = 0; k < mask.length; k++) {
          if (mask[k] && refMask[k]) both++;
          if (mask[k] || refMask[k]) either++;
        }
        // Overlap, and a hair of preference for staying near the body line-up.
        const score = (either ? both / either : 0) - 0.002 * (Math.abs(kx) + Math.abs(ky));
        if (score > best.score) best = { score, dx, dy };
      }
    }
    t.dx = best.dx;
    t.dy = best.dy;
  }
}

/** How far (cell px, at least) the fine pass slides a frame around the coarse fit; also this share of the cell. */
const REFINE_REACH_PX = 4;
const REFINE_REACH_SHARE = 0.012;
/** A sample point's brightness/alpha difference counts at most this much: a moving mouth or hand can't pull the fit. */
const REFINE_CAP = 48;
/** Relative scale steps tried around the best scale (a redrawn cell a hair bigger), each side. */
const REFINE_SCALE_STEP = 0.004;
const REFINE_SCALE_STEPS = 4;

/**
 * RULE (12/12/2026, the user: "rung lắc khi ghép sprite"): the coarse fit (`registerInPlace`) slides frames on an
 * 80-point outline grid — a step of 6–7 px of a 512 px cell, ~15 px on a 1080p screen — and scales them to the
 * typical HEIGHT, so a raised hand or a lifted tuft shrinks the whole body. Played in turn that is the shake. This
 * pass fits every frame on the drawing itself at full resolution: its lines (brightness and alpha) against the
 * frames' consensus, each point's error capped (`REFINE_CAP`) so what really moves (mouth, eyes, hands) doesn't
 * pull it, over scales near 1 and the height scale, integer offsets then a sub-pixel peak. Twice: on the reference
 * frame, then on the median of all frames fitted. A cut-off figure keeps its cut line (it only slides across).
 */
function refineInPlace(
  frames: { box: Box | null; cutLine: number }[],
  shifts: { dx: number; dy: number; s: number; ax: number; ay: number }[],
  alignBottom: boolean,
  cellW: number,
  cellH: number,
  read: (frame: number) => { alpha: Float32Array; ink: Float32Array },
): void {
  const drawn = frames.flatMap((f, i) => (f.box ? [i] : []));
  if (drawn.length < 2) return;
  const cells = new Map(drawn.map((i) => [i, read(i)]));
  /** Frame i's value at a shared point with transform t (bilinear; 0 outside the cell). */
  const sampler = (i: number) => {
    const { alpha, ink } = cells.get(i)!;
    return (t: { dx: number; dy: number; s: number; ax: number; ay: number }, X: number, Y: number, out: Float32Array) => {
      const px = t.ax + (X - t.dx - t.ax) / t.s;
      const py = t.ay + (Y - t.dy - t.ay) / t.s;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = px - x0;
      const fy = py - y0;
      let a = 0;
      let l = 0;
      for (let k = 0; k < 4; k++) {
        const x = x0 + (k & 1);
        const y = y0 + (k >> 1);
        if (x < 0 || y < 0 || x >= cellW || y >= cellH) continue;
        const wgt = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
        a += alpha[y * cellW + x]! * wgt;
        l += ink[y * cellW + x]! * wgt;
      }
      out[0] = a;
      out[1] = l;
    };
  };
  const samplers = new Map(drawn.map((i) => [i, sampler(i)]));
  // Sample points: the shared box of all frames (as the coarse fit placed them), widened by the reach.
  const reach = Math.max(REFINE_REACH_PX, Math.round(Math.max(cellW, cellH) * REFINE_REACH_SHARE));
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const i of drawn) {
    const t = shifts[i]!;
    const b = frames[i]!.box!;
    for (const [x, y] of [
      [b.left, b.top],
      [b.right, b.bottom],
    ] as const) {
      const X = t.ax + t.s * (x - t.ax) + t.dx;
      const Y = t.ay + t.s * (y - t.ay) + t.dy;
      left = Math.min(left, X);
      right = Math.max(right, X);
      top = Math.min(top, Y);
      bottom = Math.max(bottom, Y);
    }
  }
  left = Math.floor(left) - reach;
  top = Math.floor(top) - reach;
  right = Math.ceil(right) + reach;
  bottom = Math.ceil(bottom) + reach;
  const tmp = new Float32Array(2);
  /** The target's points worth comparing: inside or on the edge of the drawing (empty space says nothing). */
  const targetOf = (fill: (X: number, Y: number, out: Float32Array) => void, step: number) => {
    const xs: number[] = [];
    const ys: number[] = [];
    const as: number[] = [];
    const ls: number[] = [];
    for (let Y = top; Y <= bottom; Y += step) {
      for (let X = left; X <= right; X += step) {
        fill(X, Y, tmp);
        // Keep drawn points and a sprinkle of empty ones next to the outline (an outline sliding out of them counts).
        if (tmp[0]! <= 8) {
          fill(X + 3, Y, tmp);
          const r = tmp[0]!;
          fill(X - 3, Y, tmp);
          const l = tmp[0]!;
          fill(X, Y + 3, tmp);
          const d = tmp[0]!;
          fill(X, Y - 3, tmp);
          if (Math.max(r, l, d, tmp[0]!) <= 8) continue;
          fill(X, Y, tmp);
        }
        xs.push(X);
        ys.push(Y);
        as.push(tmp[0]!);
        ls.push(tmp[1]!);
      }
    }
    return { xs, ys, as, ls };
  };
  const cap2 = REFINE_CAP * REFINE_CAP;
  const costOf = (
    target: ReturnType<typeof targetOf>,
    sample: ReturnType<typeof sampler>,
    t: { dx: number; dy: number; s: number; ax: number; ay: number },
    every: number,
  ) => {
    let sum = 0;
    let n = 0;
    for (let k = 0; k < target.xs.length; k += every) {
      sample(t, target.xs[k]!, target.ys[k]!, tmp);
      const da = tmp[0]! - target.as[k]!;
      const dl = tmp[1]! - target.ls[k]!;
      sum += Math.min(cap2, da * da * 0.5) + Math.min(cap2, dl * dl);
      n++;
    }
    return n ? sum / n : Infinity;
  };
  const fit = (i: number, target: ReturnType<typeof targetOf>) => {
    const sample = samplers.get(i)!;
    const base = shifts[i]!;
    const every = Math.max(1, Math.floor(target.xs.length / 6000));
    const ky = alignBottom ? 0 : reach;
    const search = (s: number, cx: number, cy: number, r: number, ryMax: number, stride: number) => {
      let best = { cost: Infinity, dx: cx, dy: cy, s };
      for (let oy = -ryMax; oy <= ryMax; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          const t = { ...base, s, dx: cx + ox, dy: cy + oy };
          const cost = costOf(target, sample, t, stride);
          if (cost < best.cost) best = { cost, dx: t.dx, dy: t.dy, s };
        }
      }
      return best;
    };
    // Scale: the height fit, or none — then finer steps around the better one.
    const heightScale = base.s;
    let best = search(1, base.dx, base.dy, reach, ky, every * 2);
    if (heightScale !== 1) {
      const other = search(heightScale, base.dx, base.dy, reach, ky, every * 2);
      if (other.cost < best.cost) best = other;
    }
    for (let k = -REFINE_SCALE_STEPS; k <= REFINE_SCALE_STEPS; k++) {
      if (k === 0) continue;
      const s = best.s * (1 + k * REFINE_SCALE_STEP);
      const tried = search(s, best.dx, best.dy, 1, alignBottom ? 0 : 1, every * 2);
      if (tried.cost < best.cost) best = tried;
    }
    // Integer peak at full sampling, then a parabola on each axis for the sub-pixel offset.
    best = search(best.s, best.dx, best.dy, 1, alignBottom ? 0 : 1, every);
    const at = (dx: number, dy: number) => costOf(target, sample, { ...base, s: best.s, dx, dy }, every);
    const peak = (minus: number, mid: number, plus: number) => {
      const curve = minus - 2 * mid + plus;
      return curve > 0 ? Math.max(-0.5, Math.min(0.5, (minus - plus) / (2 * curve))) : 0;
    };
    const subX = peak(at(best.dx - 1, best.dy), best.cost, at(best.dx + 1, best.dy));
    const subY = alignBottom ? 0 : peak(at(best.dx, best.dy - 1), best.cost, at(best.dx, best.dy + 1));
    const round = (v: number) => Math.round(v * 100) / 100;
    return { dx: round(best.dx + subX), dy: round(best.dy + subY), s: Math.round(best.s * 10000) / 10000 };
  };
  const apply = (i: number, r: { dx: number; dy: number; s: number }) => {
    const t = shifts[i]!;
    t.dx = r.dx;
    t.dy = r.dy;
    t.s = r.s;
  };
  // Pass 1: onto the reference frame (the coarse fit's, whose transform stays).
  const ref = drawn.reduce((a, b) => (Math.abs(shifts[b]!.s - 1) < Math.abs(shifts[a]!.s - 1) ? b : a), drawn[0]!);
  const refT = { ...shifts[ref]! };
  const refTarget = targetOf((X, Y, out) => samplers.get(ref)!(refT, X, Y, out), 1);
  for (const i of drawn) if (i !== ref) apply(i, fit(i, refTarget));
  // Pass 2: onto the median of every fitted frame (what most frames draw there), the reference included.
  const median2 = (values: number[]) => {
    values.sort((a, b) => a - b);
    const m = values.length >> 1;
    return values.length % 2 ? values[m]! : (values[m - 1]! + values[m]!) / 2;
  };
  const consensus = (X: number, Y: number, out: Float32Array) => {
    const as: number[] = [];
    const ls: number[] = [];
    for (const i of drawn) {
      samplers.get(i)!(shifts[i]!, X, Y, out);
      as.push(out[0]!);
      ls.push(out[1]!);
    }
    out[0] = median2(as);
    out[1] = median2(ls);
  };
  const shared = targetOf(consensus, 1);
  for (const i of drawn) apply(i, fit(i, shared));
  // The whole sheet may have slid together: keep the reference where the coarse fit put it.
  const back = { dx: refT.dx - shifts[ref]!.dx, dy: refT.dy - shifts[ref]!.dy };
  for (const i of drawn) {
    shifts[i]!.dx = Math.round((shifts[i]!.dx + back.dx) * 100) / 100;
    shifts[i]!.dy = Math.round((shifts[i]!.dy + back.dy) * 100) / 100;
  }
}

/**
 * The icons of a sticker sheet ("Sticker sheet 9 ô (3×3): …"), each cell cut
 * on its own and cropped tight to its drawing (stickers differ in shape, so
 * unlike a sprite's frames they don't share one box). Empty cells come back as
 * null. Cached like sprite frames.
 */
export function stickerCells(
  source: { path: string; width: number; height: number; cacheKey: string },
  grid: SpriteGrid,
): Promise<({ path: string; width: number; height: number } | null)[]> {
  return memoized(`cells|${source.path}|${grid.cols}x${grid.rows}x${grid.frames}`, source.path, () => cutStickerCells(source, grid));
}

async function cutStickerCells(
  source: { path: string; width: number; height: number; cacheKey: string },
  grid: SpriteGrid,
): Promise<({ path: string; width: number; height: number } | null)[]> {
  const cellW = Math.floor(source.width / grid.cols);
  const cellH = Math.floor(source.height / grid.rows);
  const data = await readRgba(source.path, source.width, source.height);
  const dir = join(dataDir(), "cache", "sprites", `${source.cacheKey}_cells${grid.cols}x${grid.rows}_v${CROP_VERSION}`);
  await mkdir(dir, { recursive: true });
  const cells: ({ path: string; width: number; height: number } | null)[] = [];
  for (let i = 0; i < grid.frames; i++) {
    const ox = (i % grid.cols) * cellW;
    const oy = Math.floor(i / grid.cols) * cellH;
    const alpha = (x: number, y: number) => data[((oy + y) * source.width + ox + x) * 4 + 3]!;
    const rowHas = (y: number) => {
      for (let x = 0; x < cellW; x++) if (alpha(x, y) > DRAWN) return true;
      return false;
    };
    const colHas = (x: number) => {
      for (let y = 0; y < cellH; y++) if (alpha(x, y) > DRAWN) return true;
      return false;
    };
    const [top, bottom] = clipOf(rowHas, cellH);
    const [left, right] = clipOf(colHas, cellW);
    let box: Box | null = null;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        if (alpha(x, y) <= DRAWN) continue;
        if (!box) box = { left: x, top: y, right: x, bottom: y };
        else {
          if (x < box.left) box.left = x;
          if (x > box.right) box.right = x;
          if (y < box.top) box.top = y;
          if (y > box.bottom) box.bottom = y;
        }
      }
    }
    if (!box) {
      cells.push(null);
      continue;
    }
    const w = box.right - box.left + 1;
    const h = box.bottom - box.top + 1;
    const out = join(dir, `${i + 1}.png`);
    if (!existsSync(out)) {
      const pixels = Buffer.alloc(w * h * 4);
      for (let y = 0; y < h; y++) {
        const from = ((oy + box.top + y) * source.width + ox + box.left) * 4;
        data.copy(pixels, y * w * 4, from, from + w * 4);
      }
      await writePng(out, pixels, w, h);
    }
    cells.push({ path: out, width: w, height: h });
  }
  return cells;
}

/**
 * A real photo shown as a print: a white border around it (a photo with its own
 * transparency is already a cutout and stays as it is). Cached; null when the
 * file can't be read.
 */
export function photoCard(source: {
  path: string;
  width: number;
  height: number;
  cacheKey: string;
}): Promise<{ path: string; width: number; height: number } | null> {
  return memoized(`card|${source.path}`, source.path, () => makePhotoCard(source));
}

async function makePhotoCard(source: {
  path: string;
  width: number;
  height: number;
  cacheKey: string;
}): Promise<{ path: string; width: number; height: number } | null> {
  let data: Buffer;
  try {
    data = await readRgba(source.path, source.width, source.height);
  } catch {
    return null;
  }
  for (let i = 3; i < data.length; i += 4 * 97) if (data[i]! <= DRAWN) return null;
  const border = Math.max(4, Math.round(Math.min(source.width, source.height) * 0.03));
  const width = source.width + border * 2;
  const height = source.height + border * 2;
  const out = join(dataDir(), "cache", "sprites", `${source.cacheKey}_card_v1.png`);
  if (!existsSync(out)) {
    await mkdir(join(dataDir(), "cache", "sprites"), { recursive: true });
    const pixels = Buffer.alloc(width * height * 4, 255);
    for (let y = 0; y < source.height; y++) {
      data.copy(pixels, ((y + border) * width + border) * 4, y * source.width * 4, (y + 1) * source.width * 4);
    }
    await writePng(out, pixels, width, height);
  }
  return { path: out, width, height };
}

/** A drawn desk strip runs across nearly the whole picture; a person's own cut (a torso, a bust) is far narrower. */
const DESK_STRIP_SHARE = 0.86;

/**
 * What the bottom of a picture of a person is, read off its first frame (cell): "desk" when a drawn strip runs across
 * nearly the whole width there (the sprite brought its own desk), "body" when the person ends in a straight cut of their
 * own (a torso, cut at the waist), null when the bottom isn't a straight cut (a whole body, a rounded shape). Used to seat a
 * presenter on the backdrop's desk: a sprite with no desk of its own ends at the desk's FAR edge, one with a desk at the
 * NEAR edge (V4 27/11/2026: a presenter whose desk had been erased by hand — the note didn't say "bỏ …" — sat on the near
 * edge with the torso over the desk top; one with a desk sat on the far edge, floating with a gap).
 */
export async function bottomCutKind(
  path: string,
  width: number,
  height: number,
  grid: SpriteGrid = { cols: 1, rows: 1, frames: 1 },
): Promise<"desk" | "body" | null> {
  let data: Buffer;
  try {
    data = await readRgba(path, width, height);
  } catch {
    return null;
  }
  const cellW = Math.floor(width / grid.cols);
  const cellH = Math.floor(height / grid.rows);
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
  let bottom = -1;
  for (let y = cellH - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < cellW; x++) if (alpha(x, y) > DRAWN) { bottom = y; break; }
  if (bottom < 0) return null;
  // The widest solid run over the last few drawn rows (an outline's antialiasing can thin the very last one).
  const rows = Math.max(3, Math.round(cellH * 0.04));
  let widest = 0;
  for (let y = bottom; y > bottom - rows && y >= 0; y--) widest = Math.max(widest, longestRun((x) => alpha(x, y) > 128, 0, cellW - 1));
  const share = widest / cellW;
  if (share >= DESK_STRIP_SHARE) return "desk";
  // A straight cut of the person's own: a solid run of at least a sixth of the picture on its last row(s), near the
  // picture's bottom (a whole body ends in two feet — short runs — or well above the edge).
  return share >= 0.17 && bottom >= cellH - Math.max(4, cellH * 0.03) ? "body" : null;
}

/**
 * How tall a sprite's own drawn desk strip is, as a share of its frame (cell) height: the rows up from the drawing's
 * bottom that run across nearly the whole width. 0 when there is none. Seated behind the backdrop's desk, the strip's TOP
 * goes on the desk's far edge and the backdrop's desk is laid over it (`lowerPart`).
 */
export async function deskStripShare(
  path: string,
  width: number,
  height: number,
  grid: SpriteGrid = { cols: 1, rows: 1, frames: 1 },
): Promise<number> {
  let data: Buffer;
  try {
    data = await readRgba(path, width, height);
  } catch {
    return 0;
  }
  const cellW = Math.floor(width / grid.cols);
  const cellH = Math.floor(height / grid.rows);
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
  const full = (y: number) => longestRun((x) => alpha(x, y) > 128, 0, cellW - 1) / cellW >= DESK_STRIP_SHARE * 0.9;
  let y = cellH - 1;
  while (y >= 0 && longestRun((x) => alpha(x, y) > DRAWN, 0, cellW - 1) === 0) y--;
  if (y < 0) return 0;
  // (Under the strip a sprite may draw the desk's little legs — short runs: the strip is the full-width band above them,
  // within the frame's lowest fifth.)
  const lowest = Math.max(0, y - Math.round(cellH * 0.2));
  while (y >= lowest && !full(y)) y--;
  if (y < lowest) return 0;
  while (y >= 0 && full(y)) y--;
  return Math.max(0, (cellH - 1 - y) / cellH);
}

/**
 * The backdrop with everything above `fromY` (a share of its own height) made transparent: laid over a person sitting
 * behind the backdrop's desk, the desk is in front of them — their own drawn desk strip and what's below the desk's far
 * edge go behind it (V4 27/11/2026, user: "nhân vật vẫn lơ lửng khỏi mép": a sprite's thin desk strip sat above the
 * backdrop's desk top). Cached by picture and cut row.
 */
export async function lowerPart(path: string, width: number, height: number, fromY: number): Promise<{ path: string; width: number; height: number }> {
  const pixels = Buffer.from(await readRgba(path, width, height));
  // The desk's far edge as drawn: the darkest outline row near where the AI read it (its reading is a little off — V4 s14/2
  // test: it was above the edge, and the chair standing behind the desk was copied over the person). Looked for in the
  // middle half of the picture, from 3% above to 4% below the reading.
  const guess = Math.round(fromY * height);
  const lum = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return 0.299 * pixels[i]! + 0.587 * pixels[i + 1]! + 0.114 * pixels[i + 2]!;
  };
  let cut = Math.max(0, Math.min(height - 1, guess));
  let best = -1;
  for (let y = Math.max(1, guess - Math.round(height * 0.03)); y <= Math.min(height - 2, guess + Math.round(height * 0.04)); y++) {
    let dark = 0;
    for (let x = Math.round(width * 0.25); x < Math.round(width * 0.75); x++) if (lum(x, y) < 80) dark++;
    if (dark > best) {
      best = dark;
      cut = y;
    }
  }
  // (No outline found — a share under 30% dark — keeps the reading.)
  if (best < width * 0.5 * 0.3) cut = Math.max(0, Math.min(height, guess));
  const key = createHash("sha1").update(path).digest("hex").slice(0, 16);
  const out = join(dataDir(), "cache", "sprites", `lower3_${key}_${cut}.png`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    // From the outline down, wholly there; above it, nothing (the outline itself is the clean edge over the person).
    for (let y = 0; y < cut; y++) for (let x = 0; x < width; x++) pixels[(y * width + x) * 4 + 3] = 0;
    await writePng(out, pixels, width, height);
  }
  return { path: out, width, height };
}

/**
 * A copy of a person's picture with the desk it draws under them taken out, frame by frame: in each cell, the full-width
 * band at the bottom (the desk strip) and what hangs under it (the desk's little legs) become transparent — the person,
 * their hands resting on it included, stays. Seated at the backdrop's desk's far edge, the real desk is then the only one
 * and is in front of them, with their hands on it (V4 28/11/2026, user: "nhân vật cần đặt tay lên mặt bàn, nó đang bị giấu
 * sau mặt bàn… cắt theo viền chứ không phải một đường thẳng" — the desk laid over the person hid the hands). Null when no
 * cell has such a band. Cached by picture.
 */
export async function withoutDeskStrip(
  path: string,
  width: number,
  height: number,
  grid: SpriteGrid = { cols: 1, rows: 1, frames: 1 },
): Promise<{ path: string; width: number; height: number } | null> {
  const key = createHash("sha1").update(`${path}|${grid.cols}x${grid.rows}`).digest("hex").slice(0, 16);
  const out = join(dataDir(), "cache", "sprites", `nodesk_${key}.png`);
  if (existsSync(out)) return { path: out, width, height };
  let data: Buffer;
  try {
    data = Buffer.from(await readRgba(path, width, height));
  } catch {
    return null;
  }
  const cellW = Math.floor(width / grid.cols);
  const cellH = Math.floor(height / grid.rows);
  let changed = false;
  for (let cell = 0; cell < grid.cols * grid.rows; cell++) {
    const ox = (cell % grid.cols) * cellW;
    const oy = Math.floor(cell / grid.cols) * cellH;
    const alpha = (x: number, y: number) => data[((oy + y) * width + ox + x) * 4 + 3]!;
    const full = (y: number) => longestRun((x) => alpha(x, y) > 128, 0, cellW - 1) / cellW >= DESK_STRIP_SHARE * 0.9;
    let y = cellH - 1;
    while (y >= 0 && longestRun((x) => alpha(x, y) > DRAWN, 0, cellW - 1) === 0) y--;
    if (y < 0) continue;
    const lowest = Math.max(0, y - Math.round(cellH * 0.2));
    while (y >= lowest && !full(y)) y--;
    if (y < lowest) continue;
    while (y >= 0 && full(y)) y--;
    // Rows y+1 … bottom of this cell: the strip and what hangs under it.
    for (let row = y + 1; row < cellH; row++)
      for (let x = 0; x < cellW; x++) data[((oy + row) * width + ox + x) * 4 + 3] = 0;
    changed = true;
  }
  if (!changed) return null;
  await mkdir(dirname(out), { recursive: true });
  await writePng(out, data, width, height);
  return { path: out, width, height };
}
