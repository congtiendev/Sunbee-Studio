/**
 * Cleans the edges of a transparent cutout / sprite sheet as ChatGPT hands it back: a faint glow or haze around the
 * subject, a light (white/yellow) jagged rim left by its own background removal, and stray specks of colour floating
 * in the transparent area (red dots under sprite frames). Pure pixel work on RGBA data, shared by the browser import
 * and the tests.
 *
 * - alpha floor: pixels below FLOOR alpha become transparent, the rest is stretched back to full range — removes
 *   glows and haze without eating the drawn outline;
 * - light rim: up to RIM_PASSES pixels deep, edge pixels (next to transparency) that are very light are cleared — the
 *   styles here draw a dark outline, so a light pixel on the very edge is leftover background;
 * - specks: connected bits of non-transparent pixels smaller than a tiny share of the picture are cleared.
 */

/** Alpha (0–255) under which a pixel is haze. */
const FLOOR = 90;
/** How many pixels deep a light rim is eaten. */
const RIM_PASSES = 2;
/** A pixel this light (each channel above it) on the edge is rim, not subject. */
const RIM_LIGHT = 205;
/** Specks: smaller than this share of the picture (and never fewer than MIN_SPECK pixels) are cleared. */
const SPECK_SHARE = 0.00003;
const MIN_SPECK = 24;

export interface CleanStats {
  hazeCleared: number;
  rimCleared: number;
  specksCleared: number;
}

export function cleanAlphaEdges(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): CleanStats {
  const stats: CleanStats = { hazeCleared: 0, rimCleared: 0, specksCleared: 0 };
  const n = width * height;

  // 1. alpha floor
  for (let p = 0; p < n; p++) {
    const i = p * 4 + 3;
    const a = data[i]!;
    if (a === 0) continue;
    if (a < FLOOR) {
      data[i] = 0;
      stats.hazeCleared++;
    } else if (a < 255) {
      data[i] = Math.round(((a - FLOOR) / (255 - FLOOR)) * 255);
    }
  }

  // 2. light rim, a few pixels deep
  const opaque = (p: number) => data[p * 4 + 3]! > 0;
  for (let pass = 0; pass < RIM_PASSES; pass++) {
    const clear: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (!opaque(p)) continue;
        const i = p * 4;
        if (
          data[i]! < RIM_LIGHT ||
          data[i + 1]! < RIM_LIGHT ||
          data[i + 2]! < RIM_LIGHT - 40
        )
          continue;
        const edge =
          (x > 0 && !opaque(p - 1)) ||
          (x < width - 1 && !opaque(p + 1)) ||
          (y > 0 && !opaque(p - width)) ||
          (y < height - 1 && !opaque(p + width));
        if (edge) clear.push(p);
      }
    }
    for (const p of clear) data[p * 4 + 3] = 0;
    stats.rimCleared += clear.length;
  }

  // 3. specks: small connected groups of visible pixels (8-neighbourhood)
  const minArea = Math.max(MIN_SPECK, Math.round(n * SPECK_SHARE));
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const group: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || !opaque(start)) continue;
    group.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      group.push(p);
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if ((dx === 0 && dy === 0) || nx < 0 || nx >= width) continue;
          const q = ny * width + nx;
          if (!seen[q] && opaque(q)) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    if (group.length < minArea) {
      for (const p of group) data[p * 4 + 3] = 0;
      stats.specksCleared += group.length;
    }
  }
  return stats;
}
