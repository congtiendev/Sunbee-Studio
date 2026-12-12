import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { logger } from "../../../services/logger.js";
import { FONT } from "./frames.js";

/**
 * What the AI's look at an exported video needs from the file itself (ffmpeg): how long it is, a few of its frames
 * laid out as one captioned picture, a single frame, and the facts of its sound (silences, loudness).
 */

const TILE_W = 720;
// A few pixels over 16:9 (405): the scaled frame may round up to 406, and a pad can never be smaller than its input.
const TILE_H = 408;
/** Frames per picture (2 × 2). */
export const TILES_PER_SHEET = 4;

function run(
  command: string,
  args: string[],
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", () => resolve({ code: null, stdout, stderr }));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

const esc = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\u2019")
    .replace(/%/g, "\\%");

/** The video's length in seconds (null when ffprobe can't read it). */
export async function probeDuration(file: string): Promise<number | null> {
  const { code, stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    file,
  ]);
  const sec = Number(stdout.trim());
  return code === 0 && Number.isFinite(sec) && sec > 0 ? sec : null;
}

/** Up to four frames of the video as one picture (2 × 2), each captioned; resolves false when ffmpeg failed. */
export async function writeSheet(
  file: string,
  frames: { sec: number; caption: string }[],
  out: string,
): Promise<boolean> {
  if (frames.length === 0 || frames.length > TILES_PER_SHEET) return false;
  await mkdir(dirname(out), { recursive: true });
  const inputs = frames.flatMap((f) => ["-ss", f.sec.toFixed(2), "-i", file]);
  const tiles = frames.map(
    (f, i) =>
      `[${i}:v]scale=${TILE_W}:${TILE_H}:force_original_aspect_ratio=decrease,pad=${TILE_W}:${TILE_H}:(ow-iw)/2:(oh-ih)/2:color=black,drawtext=fontfile='${FONT}':text='${esc(f.caption)}':fontsize=24:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6:x=8:y=8[t${i}]`,
  );
  const layout = ["0_0", "w0_0", "0_h0", "w0_h0"]
    .slice(0, frames.length)
    .join("|");
  const joined =
    frames.length === 1
      ? "[t0]null[out]"
      : `${frames.map((_, i) => `[t${i}]`).join("")}xstack=inputs=${frames.length}:layout=${layout}[out]`;
  const { code, stderr } = await run("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    [...tiles, joined].join(";"),
    "-map",
    "[out]",
    "-frames:v",
    "1",
    "-q:v",
    "3",
    out,
  ]);
  if (code !== 0)
    logger.warn("export review sheet", { error: stderr.slice(0, 400) });
  return code === 0;
}

/** One frame of the video at `sec`, as JPEG; resolves false when ffmpeg failed. */
export async function writeFrame(
  file: string,
  sec: number,
  out: string,
): Promise<boolean> {
  await mkdir(dirname(out), { recursive: true });
  const { code } = await run("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-ss",
    sec.toFixed(2),
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    "scale='min(960,iw)':-2",
    "-q:v",
    "4",
    out,
  ]);
  return code === 0;
}

export interface AudioFacts {
  /** Integrated loudness (LUFS), when ffmpeg measured it. */
  loudnessLufs?: number;
  /** Stretches with (almost) no sound at all, at least `SILENCE_MIN_SEC` long. */
  silences: { fromSec: number; toSec: number }[];
  /** True peak of the whole file (dBTP), when ffmpeg measured it. */
  truePeakDb?: number;
  /** 100 ms windows whose sample peak runs above `HOT_PEAK_DB` (where the export nearly clips). */
  hot?: { atSec: number; peakDb: number }[];
}

/** A window of the exported sound louder than this (dBFS) is a hot spot: the mix's own ceiling (audio-mix §8). */
export const HOT_PEAK_DB = -1;

/** The shortest silence reported. */
export const SILENCE_MIN_SEC = 1.0;

/** Reads the facts out of ffmpeg's report of `silencedetect` and `ebur128` (pure: tested without a video). */
export function parseAudioReport(
  report: string,
  durationSec: number,
): AudioFacts {
  const silences: AudioFacts["silences"] = [];
  let from: number | null = null;
  for (const line of report.split(/\r?\n/)) {
    const start = /silence_start:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (start) from = Math.max(0, Number(start[1]));
    const end = /silence_end:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (end && from !== null) {
      silences.push({ fromSec: from, toSec: Number(end[1]) });
      from = null;
    }
  }
  // A silence that runs to the end of the video has a start and no end.
  if (from !== null && durationSec - from >= SILENCE_MIN_SEC)
    silences.push({ fromSec: from, toSec: durationSec });
  const loud = [...report.matchAll(/\bI:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g)].at(-1);
  const peak = [...report.matchAll(/True peak:\s*Peak:\s*(-?\d+(?:\.\d+)?|-inf)\s+dBFS/g)].at(-1);
  const hot: { atSec: number; peakDb: number }[] = [];
  for (const m of report.matchAll(/pts_time:([\d.]+)[^\n]*\n[^\n]*lavfi\.astats\.Overall\.Peak_level=(-?[\d.]+|-inf)/g)) {
    const db = m[2] === "-inf" ? -120 : Number(m[2]);
    if (db > HOT_PEAK_DB) hot.push({ atSec: Number(m[1]), peakDb: db });
  }
  return {
    ...(loud ? { loudnessLufs: Number(loud[1]) } : {}),
    silences: silences.filter((s) => s.toSec - s.fromSec >= SILENCE_MIN_SEC),
    ...(peak ? { truePeakDb: peak[1] === "-inf" ? -120 : Number(peak[1]) } : {}),
    ...(hot.length ? { hot } : {}),
  };
}

/** The sound of the video: where it is silent and how loud it is. */
export async function audioFacts(
  file: string,
  durationSec: number,
): Promise<AudioFacts> {
  const { stderr } = await run("ffmpeg", [
    "-nostats",
    "-hide_banner",
    "-i",
    file,
    "-vn",
    "-af",
    `silencedetect=noise=-40dB:d=${SILENCE_MIN_SEC},ebur128=framelog=quiet:peak=true,aresample=48000,asetnsamples=n=4800:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level`,
    "-f",
    "null",
    "-",
  ]);
  return parseAudioReport(stderr, durationSec);
}
