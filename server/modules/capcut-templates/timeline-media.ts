import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * What the editor's timeline draws from the template's own files (4/12/2026, "a professional timeline"): the sound's
 * waveform and frames of the preview for the clips' filmstrips. Both made once with ffmpeg and kept in the template's
 * folder (`waveform.json`, `frames/<ms>.jpg`).
 */

/** Peaks the waveform is drawn with. */
const PEAKS = 1200;
/** Frames are taken on this grid (ms), so nearby asks share a file. */
export const FRAME_STEP_MS = 250;

const running = new Map<string, Promise<unknown>>();
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  const known = running.get(key) as Promise<T> | undefined;
  if (known) return known;
  const job = make().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

/** The sound's peaks (0–1, `PEAKS` of them over its whole length), or [] when it can't be read. */
export function waveformOf(dir: string, sound: string): Promise<number[]> {
  const cache = join(dir, "waveform.json");
  return once(cache, async () => {
    if (existsSync(cache))
      return JSON.parse(await readFile(cache, "utf8")) as number[];
    if (!existsSync(sound)) return [];
    const pcm = await new Promise<Buffer>((resolve) => {
      const chunks: Buffer[] = [];
      const child = spawn(
        "ffmpeg",
        [
          "-v",
          "error",
          "-i",
          sound,
          "-ac",
          "1",
          "-ar",
          "8000",
          "-f",
          "s16le",
          "-",
        ],
        { windowsHide: true },
      );
      child.stdout.on("data", (c: Buffer) => chunks.push(c));
      child.on("error", () => resolve(Buffer.alloc(0)));
      child.on("close", () => resolve(Buffer.concat(chunks)));
    });
    const samples = Math.floor(pcm.length / 2);
    if (!samples) return [];
    const per = Math.max(1, Math.floor(samples / PEAKS));
    const peaks: number[] = [];
    let top = 0;
    for (let i = 0; i < samples; i += per) {
      let max = 0;
      for (let j = i; j < Math.min(samples, i + per); j++)
        max = Math.max(max, Math.abs(pcm.readInt16LE(j * 2)));
      peaks.push(max);
      top = Math.max(top, max);
    }
    const out = peaks.map((p) => Math.round((p / (top || 1)) * 1000) / 1000);
    await writeFile(cache, JSON.stringify(out));
    return out;
  });
}

/** A small frame of the preview at `ms` (on the `FRAME_STEP_MS` grid), or null. */
export function frameOf(
  dir: string,
  preview: string,
  ms: number,
): Promise<string | null> {
  const at = Math.max(0, Math.round(ms / FRAME_STEP_MS) * FRAME_STEP_MS);
  const frames = join(dir, "frames");
  const file = join(frames, `${at}.jpg`);
  return once(file, async () => {
    if (existsSync(file)) return file;
    if (!existsSync(preview)) return null;
    mkdirSync(frames, { recursive: true });
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-ss",
          (at / 1000).toFixed(3),
          "-i",
          preview,
          "-frames:v",
          "1",
          "-vf",
          "scale=-2:120",
          "-q:v",
          "6",
          file,
        ],
        { windowsHide: true },
      );
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    return ok && existsSync(file) ? file : null;
  });
}
