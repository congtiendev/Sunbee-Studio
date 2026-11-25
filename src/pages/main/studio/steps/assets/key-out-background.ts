/**
 * Turns a subject drawn on a flat key colour — green (#00FF00) or magenta (#FF00FF) — into a real transparent PNG.
 *
 * ChatGPT's image tool can't write an alpha channel, so it draws a cutout / sprite sheet on a flat colour and is
 * meant to remove it. When it hands the image back still on the colour, this does the removal at import (runs in the
 * browser on a canvas, no library): the colour is told apart by the four corners all sharing one key colour; each pixel's
 * share of that colour is taken out (anti-aliased edges keep a partial alpha, their colour un-mixed from the key) and
 * any leftover tint is removed. An image that already has transparency, or whose corners aren't a key colour, is left
 * as it is.
 */

import { cleanAlphaEdges } from "./alpha-clean";

/** A pixel counts as key colour when this much more green (or magenta) than its other channels. */
const MIN_KEY_STRENGTH = 150;
/** Corners must agree within this per channel. */
const CORNER_TOLERANCE = 40;
/** Below this alpha a pixel is cleared (leftover noise of the background). */
const CLEAR_ALPHA = 0.04;
/** An image with less of its area keyed than this isn't a cutout on a colour (e.g. a green meadow scene). */
const MIN_KEYED_SHARE = 0.1;

export interface KeyResult {
  file: File;
  /** False when nothing was removed (already transparent, or no key-colour background found). */
  keyed: boolean;
}

type Key = "green" | "magenta";

/** How much the pixel leans to the key colour: positive means key-coloured, ≤ 0 means a normal colour. */
function leanOf(key: Key, r: number, g: number, b: number): number {
  return key === "green" ? g - Math.max(r, b) : Math.min(r, b) - g;
}

function keyOf(r: number, g: number, b: number): Key | null {
  if (g - Math.max(r, b) >= MIN_KEY_STRENGTH) return "green";
  if (Math.min(r, b) - g >= MIN_KEY_STRENGTH) return "magenta";
  return null;
}

export async function keyOutBackground(file: File): Promise<KeyResult> {
  const unchanged: KeyResult = { file, keyed: false };
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return unchanged;
    ctx.drawImage(bitmap, 0, 0);
    const image = ctx.getImageData(0, 0, width, height);
    const { data } = image;

    const corner = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!] as const;
    };
    const corners = [
      corner(0, 0),
      corner(width - 1, 0),
      corner(0, height - 1),
      corner(width - 1, height - 1),
    ];
    // Already transparent: only its edges are cleaned (glow, light rim, stray specks).
    if (corners.some((c) => c[3] < 250)) {
      const stats = cleanAlphaEdges(data, width, height);
      if (stats.hazeCleared + stats.rimCleared + stats.specksCleared === 0)
        return unchanged;
      return await saved(ctx, canvas, image, file);
    }
    const key = keyOf(corners[0]![0], corners[0]![1], corners[0]![2]);
    if (!key) return unchanged;
    const same = corners.every(
      (c) =>
        Math.abs(c[0] - corners[0]![0]) <= CORNER_TOLERANCE &&
        Math.abs(c[1] - corners[0]![1]) <= CORNER_TOLERANCE &&
        Math.abs(c[2] - corners[0]![2]) <= CORNER_TOLERANCE,
    );
    if (!same) return unchanged;
    // The key colour as it really is in this image (a slightly off green), averaged over the corners.
    const kr = corners.reduce((s, c) => s + c[0], 0) / 4;
    const kg = corners.reduce((s, c) => s + c[1], 0) / 4;
    const kb = corners.reduce((s, c) => s + c[2], 0) / 4;
    const keyLean = leanOf(key, kr, kg, kb);

    let cleared = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const lean = leanOf(key, r, g, b);
      if (lean <= 0) continue; // an ordinary colour: opaque, untouched
      const alpha = Math.max(0, Math.min(1, 1 - lean / keyLean));
      if (alpha < CLEAR_ALPHA) {
        data[i + 3] = 0;
        cleared++;
        continue;
      }
      // Un-mix the key colour from the edge pixel, then take any tint still leaning to the key out of it.
      let nr = (r - (1 - alpha) * kr) / alpha;
      let ng = (g - (1 - alpha) * kg) / alpha;
      let nb = (b - (1 - alpha) * kb) / alpha;
      nr = Math.max(0, Math.min(255, nr));
      ng = Math.max(0, Math.min(255, ng));
      nb = Math.max(0, Math.min(255, nb));
      const excess = leanOf(key, nr, ng, nb);
      if (excess > 0) {
        if (key === "green") ng -= excess;
        else {
          nr -= excess;
          nb -= excess;
        }
      }
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
      data[i + 3] = Math.round(alpha * 255);
    }
    if (cleared / (width * height) < MIN_KEYED_SHARE) return unchanged;
    cleanAlphaEdges(data, width, height);
    return await saved(ctx, canvas, image, file);
  } finally {
    bitmap.close();
  }
}

/** Writes the edited pixels back and returns them as a PNG file (the original when the canvas can't encode). */
async function saved(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  image: ImageData,
  file: File,
): Promise<KeyResult> {
  ctx.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) return { file, keyed: false };
  const name = file.name.replace(/\.[^.]+$/, "") + ".png";
  return { file: new File([blob], name, { type: "image/png" }), keyed: true };
}
