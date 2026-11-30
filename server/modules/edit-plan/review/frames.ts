import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DECOR_LAYER,
  type ClipTransform,
  type Timeline,
  type TimelineKeyframe,
} from "../../../../shared/timeline.js";

/**
 * Still frames of a built timeline, composited with ffmpeg the way the CapCut writer lays them (geometry, layer order,
 * timing, subtitles and on-screen words) — what the AI's review looks at. Words are drawn in one system font (not the
 * CapCut font); motion, transitions and effects are not drawn. A frame can be a part of the picture enlarged (a crop),
 * drawn from a larger render so it stays sharp.
 */

const W = 960;
export const FONT =
  process.platform === "win32"
    ? "C\\:/Windows/Fonts/arialbd.ttf"
    : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
/** CapCut sets a text's em at this many times its size. */
const EM_PER_SIZE = 1.07;
/** A part of the picture is drawn this many times larger than a whole frame, then cut out. */
const CROP_RENDER_SCALE = 2;
/** The longest side of an enlarged part as sent. */
const CROP_MAX_SIDE = 640;

/** One frame wanted: a moment, and optionally the part of the picture to cut out (shares: left, top, width, height). */
export interface FrameJob {
  ms: number;
  crop?: [number, number, number, number];
}

/** A clip's transform at a moment: its keyframes, linear, each property on its own. */
function transformAt(
  clip: {
    startMs: number;
    transform: ClipTransform;
    keyframes?: TimelineKeyframe[];
  },
  ms: number,
): ClipTransform {
  const rel = ms - clip.startMs;
  const value = { ...clip.transform };
  for (const key of ["x", "y", "scale", "rotation", "opacity"] as const) {
    const points = (clip.keyframes ?? [])
      .filter((k) => k[key] !== undefined)
      .sort((a, b) => a.atMs - b.atMs);
    if (points.length === 0) continue;
    if (rel <= points[0]!.atMs) value[key] = points[0]![key]!;
    else if (rel >= points.at(-1)!.atMs) value[key] = points.at(-1)![key]!;
    else {
      const k = points.findIndex((p) => p.atMs > rel);
      const [a, b] = [points[k - 1]!, points[k]!];
      value[key] =
        a[key]! + ((b[key]! - a[key]!) * (rel - a.atMs)) / (b.atMs - a.atMs);
    }
  }
  return value;
}

/** A clip's brightness at a moment (0 = as drawn, -1..1): the backdrop dimmed while illustrations are on. */
function brightnessAt(clip: { startMs: number; keyframes?: TimelineKeyframe[] }, ms: number): number {
  const rel = ms - clip.startMs;
  const points = (clip.keyframes ?? []).filter((k) => k.brightness !== undefined).sort((a, b) => a.atMs - b.atMs);
  if (points.length === 0) return 0;
  if (rel <= points[0]!.atMs) return points[0]!.brightness!;
  if (rel >= points.at(-1)!.atMs) return points.at(-1)!.brightness!;
  const k = points.findIndex((p) => p.atMs > rel);
  const [a, b] = [points[k - 1]!, points[k]!];
  return a.brightness! + ((b.brightness! - a.brightness!) * (rel - a.atMs)) / (b.atMs - a.atMs);
}

const esc = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\u2019")
    .replace(/%/g, "\\%");

/** One frame of the timeline at `ms`, written to `file` (JPEG). Resolves false when ffmpeg failed. */
export function renderFrame(
  timeline: Timeline,
  ms: number,
  file: string,
  crop?: FrameJob["crop"],
): Promise<boolean> {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const live = (c: { startMs: number; durationMs: number }) =>
    c.startMs <= ms && ms < c.startMs + c.durationMs;
  // The frame keeps the video's own shape (a vertical video is not squeezed into 16:9).
  const wide = crop ? W * CROP_RENDER_SCALE : W;
  const high = Math.round(
    (wide * timeline.canvas.height) / timeline.canvas.width,
  );
  const inputs = [
    "-f",
    "lavfi",
    "-i",
    `color=c=0x202020:s=${wide}x${high}:d=1`,
  ];
  const chain: string[] = [];
  let last = "[0:v]";
  timeline.visual
    // The AI looks at the shots: decoration over them (the swarm of cursors) would only be "found" as a fault.
    .filter((c) => live(c) && c.layer < DECOR_LAYER)
    .sort((a, b) => a.layer - b.layer)
    .forEach((c, i) => {
      const m = media.get(c.mediaId);
      if (!m) return;
      inputs.push("-i", m.path);
      const tr = transformAt(c, ms);
      const mw = m.width ?? wide;
      const mh = m.height ?? high;
      const fit =
        c.fit === "cover"
          ? Math.max(wide / mw, high / mh)
          : Math.min(wide / mw, high / mh);
      const w = Math.max(2, Math.round(mw * fit * tr.scale));
      const h = Math.max(2, Math.round(mh * fit * tr.scale));
      const rad = (tr.rotation * Math.PI) / 180;
      const rot = tr.rotation
        ? `,rotate=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})`
        : "";
      const n = inputs.filter((x) => x === "-i").length - 1;
      // Dimmed (a brightness keyframe): the colours scaled down, as the editor shows it.
      const dim = Math.max(0, Math.min(2, 1 + brightnessAt(c, ms))).toFixed(3);
      const lit = dim === "1.000" ? "" : `rr=${dim}:gg=${dim}:bb=${dim}:`;
      chain.push(
        `[${n}:v]format=rgba,scale=${w}:${h}${c.flip?.horizontal ? ",hflip" : ""}${rot},colorchannelmixer=${lit}aa=${Math.max(0, Math.min(1, tr.opacity)).toFixed(3)}[l${i}]`,
      );
      chain.push(
        `${last}[l${i}]overlay=x=${Math.round(((tr.x + 1) / 2) * wide)}-overlay_w/2:y=${Math.round(((tr.y + 1) / 2) * high)}-overlay_h/2[v${i}]`,
      );
      last = `[v${i}]`;
    });
  const words = [
    ...(timeline.texts ?? [])
      .filter(live)
      .map((x) => ({ text: x.text, tr: transformAt(x, ms), style: x.style })),
    ...timeline.subtitles.filter(live).map((s) => ({
      text: s.text,
      tr: {
        ...timeline.subtitleStyle,
        x: 0,
        scale: 1,
        rotation: 0,
        opacity: 1,
      } as ClipTransform,
      style: timeline.subtitleStyle,
    })),
  ];
  let k = 0;
  for (const { text, tr, style } of words) {
    const size = Math.max(
      6,
      Math.round(EM_PER_SIZE * style.size * high * tr.scale),
    );
    const lines = text.split(/\r?\n/);
    lines.forEach((line, li) => {
      if (!line.trim()) return;
      const y = Math.round(
        ((tr.y + 1) / 2) * high + (li - (lines.length - 1) / 2) * size * 1.25,
      );
      const cx = Math.round(((tr.x + 1) / 2) * wide);
      chain.push(
        `${last}drawtext=fontfile='${FONT}':text='${esc(line)}':fontsize=${size}:fontcolor=${style.color.replace("#", "0x")}@${tr.opacity.toFixed(2)}:borderw=${Math.max(1, Math.round((style.strokeWidth ?? 0.08) * size * 0.5))}:bordercolor=${(style.strokeColor ?? "#000000").replace("#", "0x")}:x=${cx}-text_w/2:y=${y}-(ascent-descent)/2[t${k}]`,
      );
      last = `[t${k++}]`;
    });
  }
  if (crop) {
    const [cl, ct, cw, ch] = crop;
    const x = Math.max(0, Math.min(wide - 2, Math.round(cl * wide)));
    const y = Math.max(0, Math.min(high - 2, Math.round(ct * high)));
    const w = Math.max(2, Math.min(wide - x, Math.round(cw * wide)));
    const h = Math.max(2, Math.min(high - y, Math.round(ch * high)));
    // Even sides (JPEG), no larger than the sent size.
    chain.push(
      `${last}crop=${w}:${h}:${x}:${y},scale='min(${CROP_MAX_SIDE},iw)':'min(${CROP_MAX_SIDE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2[out]`,
    );
  } else chain.push(`${last}null[out]`);
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      ...inputs,
      "-filter_complex",
      chain.join(";"),
      "-map",
      "[out]",
      "-frames:v",
      "1",
      "-q:v",
      "4",
      file,
    ]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

/** Frames (a moment, or a moment with a part to enlarge) as JPEG data URLs (null where one could not be drawn), a few at a time. */
export async function framesAsDataUrls(
  timeline: Timeline,
  jobs: (number | FrameJob)[],
  dir: string,
): Promise<(string | null)[]> {
  await mkdir(dir, { recursive: true });
  const out: (string | null)[] = new Array(jobs.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < jobs.length) {
        const i = next++;
        const job =
          typeof jobs[i] === "number"
            ? { ms: jobs[i] as number }
            : (jobs[i] as FrameJob);
        const file = join(
          dir,
          `f${i}-${Math.round(job.ms)}${job.crop ? "-crop" : ""}.jpg`,
        );
        if (await renderFrame(timeline, job.ms, file, job.crop)) {
          out[i] =
            `data:image/jpeg;base64,${(await readFile(file)).toString("base64")}`;
        }
      }
    }),
  );
  return out;
}
