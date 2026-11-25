import { spawn } from "node:child_process";

/**
 * Nothing hanging or standing in a backdrop sits on a person's head (V4 22/11/2026: a hanging lamp rode on the hair of the
 * father and the mother in close-ups, like a hat). The check reads the BACKDROP picture alone: the strip of wall over
 * where the head will be is looked at for anything that isn't wall, and when something is there the person is slid
 * sideways to the nearest spot where the strip is clear. Pure functions over RGBA pixels, so they can be tested.
 */

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, row by row. */
  data: Uint8Array;
}

/** A box on the frame, as shares of its width and height. */
export interface FrameBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Colour distance (RGB) from the wall past which a pixel counts as something on it, not wall. */
const OBJECT_DISTANCE = 62;
/** The head's half-width as a share of its box's width (a bust box is a little wider than the head), plus this margin of the frame. */
const HEAD_HALF_WIDTH = 0.2;
const HEAD_MARGIN = 0.02;
/**
 * Rows looked at: from this far above the head's top (frame shares) down to this far into the head — what touches or
 * crowds the hair. Something higher up with clear wall between it and the head is fine.
 */
const ABOVE_HEAD = 0.04;
const INTO_HEAD = 0.05;
/** A strip is clear when under this share of its pixels are not wall. */
const CLEAR_SHARE = 0.012;
/**
 * …or when what isn't wall is THIN there: a lamp or a frame over the head is a solid patch filling much of the strip's
 * height in its columns; a line across it — straight, or slanting like the ceiling's trim seen in perspective — is a few
 * pixels tall in every column (V4 24/11/2026: four close-ups were reported "lamp on the head" for the ceiling trim).
 * Covered: at least OBJECT_COLUMNS of the strip's columns are something other than wall for TALL_COLUMN of its rows.
 */
const TALL_COLUMN = 0.4;
const OBJECT_COLUMNS = 0.15;
/** Lowerings tried for a person who must stay where they are across the frame (frame heights), nearest first. */
const DROPS = [0.03, 0.06, 0.09, 0.12, 0.15];
/** Slides tried, in frame widths, nearest first. */
const SLIDES = [0.04, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28];

/** The wall: the colour most pixels have (median per channel of a sparse sample). */
export function wallColour(img: Pixels): [number, number, number] {
  const samples: number[][] = [[], [], []];
  const step = Math.max(1, Math.floor(Math.min(img.width, img.height) / 80));
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const i = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) samples[c]!.push(img.data[i + c]!);
    }
  }
  const median = (values: number[]) =>
    values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
  return [median(samples[0]!), median(samples[1]!), median(samples[2]!)];
}

/** Share of the strip (x0..x1, y0..y1, frame shares) that is something other than wall — of its pixels, and of its rows. */
export function objectShare(
  img: Pixels,
  wall: [number, number, number],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): number {
  return objectCoverage(img, wall, x0, x1, y0, y1).pixels;
}

export function objectCoverage(
  img: Pixels,
  wall: [number, number, number],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): { pixels: number; columns: number } {
  const px0 = Math.max(0, Math.floor(x0 * img.width));
  const px1 = Math.min(img.width - 1, Math.ceil(x1 * img.width));
  const py0 = Math.max(0, Math.floor(y0 * img.height));
  const py1 = Math.min(img.height - 1, Math.ceil(y1 * img.height));
  const step = Math.max(1, Math.floor(Math.min(img.width, img.height) / 240));
  let total = 0;
  let objects = 0;
  let columns = 0;
  let tall = 0;
  for (let x = px0; x <= px1; x += step) {
    let rows = 0;
    let inColumn = 0;
    for (let y = py0; y <= py1; y += step) {
      const i = (y * img.width + x) * 4;
      const d = Math.hypot(
        img.data[i]! - wall[0],
        img.data[i + 1]! - wall[1],
        img.data[i + 2]! - wall[2],
      );
      rows++;
      total++;
      if (d > OBJECT_DISTANCE) {
        objects++;
        inColumn++;
      }
    }
    columns++;
    if (rows > 0 && inColumn / rows >= TALL_COLUMN) tall++;
  }
  return {
    pixels: total === 0 ? 0 : objects / total,
    columns: columns === 0 ? 0 : tall / columns,
  };
}

/** Whether something other than wall is over, or at the top of, a head standing in `box`. */
export function headTouchesBackdrop(
  img: Pixels,
  box: FrameBox,
  wall = wallColour(img),
): boolean {
  const cx = box.left + box.width / 2;
  const half = box.width * HEAD_HALF_WIDTH + HEAD_MARGIN;
  const seen = objectCoverage(
    img,
    wall,
    cx - half,
    cx + half,
    box.top - ABOVE_HEAD,
    box.top + INTO_HEAD,
  );
  return seen.pixels > CLEAR_SHARE && seen.columns >= OBJECT_COLUMNS;
}

/**
 * How far to slide the person (a share of the frame's width, + right) so no head sits under something of the backdrop:
 * 0 when it is already clear, the nearest clear slide otherwise, null when none helps. A slide keeps the box inside the frame.
 */
export function headClearanceSlide(img: Pixels, box: FrameBox): number | null {
  const wall = wallColour(img);
  if (!headTouchesBackdrop(img, box, wall)) return 0;
  for (const slide of SLIDES) {
    for (const dx of [slide, -slide]) {
      const moved = { ...box, left: box.left + dx };
      if (moved.left < 0.02 || moved.left + moved.width > 0.98) continue;
      if (!headTouchesBackdrop(img, moved, wall)) return dx;
    }
  }
  return null;
}

/**
 * How far to LOWER a person (a share of the frame's height) so no head sits under something of the backdrop — for one
 * who must stay where they are across the frame (alone, in the middle): 0 when already clear, the nearest clear drop
 * otherwise, null when none helps. A bust cut at the bottom loses a little more of its body under the frame's edge.
 */
export function headClearanceDrop(img: Pixels, box: FrameBox): number | null {
  const wall = wallColour(img);
  if (!headTouchesBackdrop(img, box, wall)) return 0;
  for (const dy of DROPS) {
    if (!headTouchesBackdrop(img, { ...box, top: box.top + dy }, wall))
      return dy;
  }
  return null;
}

/** RGBA pixels of a picture, scaled down to at most 320 px wide (via ffmpeg, like the rest of the build). */
export function readPixels(
  path: string,
  width: number,
  height: number,
): Promise<Pixels> {
  const w = Math.min(320, width);
  const h = Math.max(1, Math.round((height * w) / width));
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v",
      "error",
      "-i",
      path,
      "-vf",
      `scale=${w}:${h}`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-",
    ]);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      const data = Buffer.concat(chunks);
      if (code !== 0 || data.length < w * h * 4)
        reject(new Error(`ffmpeg can't read ${path}`));
      else
        resolve({
          width: w,
          height: h,
          data: new Uint8Array(data.buffer, data.byteOffset, w * h * 4),
        });
    });
  });
}
