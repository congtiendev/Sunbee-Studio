import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../../env.js";
import type { Pixels } from "./head-clearance.js";

/**
 * A thing laid over a dark backdrop takes the backdrop's light (V4 scene 10, 24/11/2026: the fruit basket and the plate,
 * drawn in daylight, shone on the moonlit coffee table; the shot plan had said "phủ tối nhẹ lúc dựng cho khớp ánh
 * sáng"). No picture is made again: the builder darkens a copy of the cutout's frames.
 */

/** Mean luminance (0–1) of a picture's pixels — the opaque ones only, for a cutout. */
export function meanLuminance(px: Pixels, opaqueOnly: boolean): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    const a = px.data[i + 3]!;
    if (opaqueOnly && a < 128) continue;
    sum +=
      (0.2126 * px.data[i]! +
        0.7152 * px.data[i + 1]! +
        0.0722 * px.data[i + 2]!) /
      255;
    n += 1;
  }
  return n ? sum / n : 0;
}

/** Mean colour (r, g, b in 0–1) of a picture's pixels — the opaque ones only, for a cutout. */
export function meanColor(
  px: Pixels,
  opaqueOnly: boolean,
): [number, number, number] {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    if (opaqueOnly && px.data[i + 3]! < 128) continue;
    sum[0]! += px.data[i]! / 255;
    sum[1]! += px.data[i + 1]! / 255;
    sum[2]! += px.data[i + 2]! / 255;
    n += 1;
  }
  return n ? [sum[0]! / n, sum[1]! / n, sum[2]! / n] : [0, 0, 0];
}

const lum = ([r, g, b]: [number, number, number]) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Per-channel factors (r, g, b) that bring a thing to a dark backdrop's light — its brightness AND its cast (warm
 * daylight colours under blue moonlight) — or null to leave it. Darkening alone kept the basket warm and bright; cutting
 * each channel to the backdrop's own turned it yellow-green. So: the backdrop's cast laid over the thing (its colour
 * scaled to its brightest channel), then brought to a little above the backdrop's brightness.
 */
export function lightMatch(
  backdrop: [number, number, number],
  item: [number, number, number],
  asked = false,
): [number, number, number] | null {
  if (dimFactor(lum(backdrop), lum(item), asked) === null) return null;
  const top = Math.max(...backdrop) || 1;
  const cast = backdrop.map((c) => c / top) as [number, number, number];
  const tinted = item.map((c, i) => c * cast[i]!) as [number, number, number];
  const k =
    lum(tinted) > 0
      ? Math.min(1, Math.max(0.35, (lum(backdrop) * 1.3) / lum(tinted)))
      : 1;
  const factors = cast.map(
    (c) => Math.round(Math.min(0.95, Math.max(0.25, c * k)) * 100) / 100,
  ) as [number, number, number];
  return factors.every((f) => f >= 0.95) ? null : factors;
}

/** A backdrop darker than this is a dark (night, unlit) place. */
export const DARK_BACKDROP = 0.33;

/**
 * How much to darken a thing (a factor for its colours, 0–1), or null to leave it: only on a dark backdrop, only when
 * it is clearly brighter than the backdrop around it — or when the plan asks for it ("phủ tối").
 */
export function dimFactor(
  backdrop: number,
  item: number,
  asked = false,
): number | null {
  if (item <= 0) return null;
  const dark = backdrop < DARK_BACKDROP;
  if (!asked && (!dark || item - backdrop < 0.2)) return null;
  if (asked && !dark && item - backdrop < 0.1) return null;
  // Toward the backdrop's light, a little brighter than it (the thing still reads), never to black.
  const factor = Math.min(0.85, Math.max(0.35, (backdrop + 0.18) / item));
  return factor < 0.95 ? Math.round(factor * 100) / 100 : null;
}

/** The plan asks for the thing to be darkened to the place's light. */
export const ASKS_DIM =
  /phủ\s+tối|làm\s+tối|tối\s+đi\s+cho\s+khớp|khớp\s+ánh\s+sáng/i;

/** Darkened copies of a cutout's frames (alpha kept), cached by file and factors (one, or r/g/b). */
export async function dimmedFrames(
  paths: string[],
  factor: number | [number, number, number],
): Promise<string[]> {
  const [fr, fg, fb] =
    typeof factor === "number" ? [factor, factor, factor] : factor;
  const dir = join(dataDir(), "cache", "dimmed");
  mkdirSync(dir, { recursive: true });
  return Promise.all(
    paths.map(async (path) => {
      const out = join(
        dir,
        `${createHash("sha1").update(path).digest("hex").slice(0, 16)}_${Math.round(fr * 100)}-${Math.round(fg * 100)}-${Math.round(fb * 100)}.png`,
      );
      if (existsSync(out)) return out;
      await new Promise<void>((resolve, reject) => {
        const child = spawn("ffmpeg", [
          "-v",
          "error",
          "-y",
          "-i",
          path,
          "-vf",
          `format=rgba,colorchannelmixer=rr=${fr}:gg=${fg}:bb=${fb}:aa=1`,
          out,
        ]);
        child.on("error", reject);
        child.on("close", (code) =>
          code === 0
            ? resolve()
            : reject(new Error(`ffmpeg can't darken ${path}`)),
        );
      });
      return out;
    }),
  );
}
