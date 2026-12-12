import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AudioClip } from "../../../shared/timeline.js";
import { dataDir } from "../../env.js";
import { logger } from "../../services/logger.js";

/**
 * The whole mix measured as it will play: every voice, music, effect and ambience clip mixed by ffmpeg
 * (offsets, volumes, fades, volume keyframes, speed), then its loudness, true peak and where it runs hot.
 * Each layer is levelled on its own; only the sum shows a pile-up that clips ("có một chỗ âm thanh hơi
 * bị vỡ" — the layers were fine, the stack wasn't).
 */

/** Bump when what's measured changes. */
const MIX_VERSION = 1;
/** The mix is read in windows this long for its hot spots. */
const WINDOW_MS = 100;

export interface MixMeasure {
  /** Integrated loudness (LUFS) and true peak (dBTP) of the whole mix. */
  lufs: number;
  truePeakDb: number;
  /** Windows (start, ms) whose sample peak is above `hotDb`. */
  hot: { atMs: number; peakDb: number }[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** A clip's chain: trimmed by the input, then speed, level, fades, keyframed level, and its place in time. */
function chain(clip: AudioClip, input: number): string {
  const delay = Math.max(0, Math.round(clip.startMs));
  return `[${input}:a]${[...clipLevels(clip), `adelay=${delay}|${delay}`].join(",")}[a${input}]`;
}

/**
 * A trimmed clip's sound made as it plays (speed, level, fades, keyframed level), as ffmpeg filters — shared by the
 * mix check and the MP4 a code video's timeline makes, so the film plays exactly the mix that was measured.
 */
export function clipLevels(clip: AudioClip): string[] {
  const parts = ["aformat=sample_rates=48000:channel_layouts=stereo"];
  const speed = clip.speed && clip.speed !== 1 ? clip.speed : 1;
  if (speed !== 1) parts.push(`atempo=${r3(Math.min(2, Math.max(0.5, speed)))}`);
  parts.push(`volume=${r3(clip.volume)}`);
  const len = clip.durationMs / 1000;
  if (clip.fadeInMs) parts.push(`afade=t=in:st=0:d=${r3(Math.min(len, clip.fadeInMs / 1000))}`);
  if (clip.fadeOutMs) parts.push(`afade=t=out:st=${r3(Math.max(0, len - clip.fadeOutMs / 1000))}:d=${r3(Math.min(len, clip.fadeOutMs / 1000))}`);
  const keys = clip.volumeKeyframes ?? [];
  if (keys.length > 1) {
    // Piecewise linear, as a sum of one term per segment (flat, however many keyframes).
    const terms: string[] = [];
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1]!;
      const b = keys[i]!;
      const t0 = r3(a.atMs / 1000);
      const t1 = r3(b.atMs / 1000);
      if (t1 <= t0) continue;
      terms.push(`between(t,${t0},${t1})*(${r3(a.volume)}+${r3(b.volume - a.volume)}*(t-${t0})/${r3(t1 - t0)})`);
    }
    // Before the first keyframe and after the last one the level holds.
    terms.push(`lt(t,${r3(keys[0]!.atMs / 1000)})*${r3(keys[0]!.volume)}`, `gt(t,${r3(keys.at(-1)!.atMs / 1000)})*${r3(keys.at(-1)!.volume)}`);
    if (terms.length) parts.push(`volume='min(${r3(Math.max(...keys.map((k) => k.volume)))},${terms.join("+")})':eval=frame`);
  }
  return parts;
}

function run(args: string[]): Promise<{ code: number | null; err: string }> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", args);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", (e) => resolve({ code: -1, err: String(e) }));
    child.on("close", (code) => resolve({ code, err }));
  });
}

/**
 * Mixes `audio` (each clip's file from `pathOf`) over `totalMs` and measures it. Cached by everything that
 * changes the sum. Null when ffmpeg can't mix it (missing files, an old ffmpeg).
 */
export async function measureMix(audio: AudioClip[], pathOf: (mediaId: string) => string | undefined, totalMs: number, hotDb: number): Promise<MixMeasure | null> {
  const clips = audio.filter((c) => c.durationMs > 0 && c.volume > 0 && pathOf(c.mediaId));
  if (clips.length === 0 || totalMs <= 0) return null;
  const graph = [
    ...clips.map((c, i) => chain(c, i)),
    `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,atrim=0:${r3(totalMs / 1000)},` +
      `ebur128=peak=true,asetnsamples=n=${(48000 * WINDOW_MS) / 1000}:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level[out]`,
  ].join(";\n");
  const inputs = clips.flatMap((c) => {
    const speed = c.speed && c.speed !== 1 ? c.speed : 1;
    return ["-ss", String(r3(c.sourceStartMs / 1000)), "-t", String(r3((c.durationMs * speed) / 1000)), "-i", pathOf(c.mediaId)!];
  });
  const key = createHash("sha1").update(JSON.stringify([MIX_VERSION, graph, inputs, hotDb])).digest("hex").slice(0, 16);
  const dir = join(dataDir(), "cache", "mix-check");
  const cacheFile = join(dir, `${key}.json`);
  try {
    return JSON.parse(await readFile(cacheFile, "utf8")) as MixMeasure;
  } catch {
    // not measured yet
  }
  await mkdir(dir, { recursive: true });
  // The graph goes in a file: a hundred clips overflow a command line.
  const graphFile = join(dir, `${key}.txt`);
  await writeFile(graphFile, graph);
  const tail = ["-map", "[out]", "-f", "null", "-"];
  let result = await run(["-hide_banner", "-nostats", ...inputs, "-/filter_complex", graphFile, ...tail]);
  // ffmpeg before 7 reads a graph file with the older option.
  if (result.code !== 0 && /Unrecognized option|Option not found/i.test(result.err)) {
    result = await run(["-hide_banner", "-nostats", ...inputs, "-filter_complex_script", graphFile, ...tail]);
  }
  if (result.code !== 0) {
    logger.warn("mix check", { error: result.err.slice(-600) });
    return null;
  }
  const summary = result.err.slice(result.err.lastIndexOf("Summary:"));
  const lufs = /I:\s*(-?[\d.]+) LUFS/.exec(summary);
  const peak = /True peak:\s*Peak:\s*(-?[\d.]+|-inf) dBFS/.exec(summary);
  if (!lufs || !peak) return null;
  const hot: MixMeasure["hot"] = [];
  for (const m of result.err.matchAll(/pts_time:([\d.]+)[^\n]*\n[^\n]*lavfi\.astats\.Overall\.Peak_level=(-?[\d.]+|-inf)/g)) {
    const db = m[2] === "-inf" ? -120 : Number(m[2]);
    if (db > hotDb) hot.push({ atMs: Math.round(Number(m[1]) * 1000), peakDb: db });
  }
  const out: MixMeasure = { lufs: Number(lufs[1]), truePeakDb: peak[1] === "-inf" ? -120 : Number(peak[1]), hot };
  await writeFile(cacheFile, JSON.stringify(out));
  return out;
}
