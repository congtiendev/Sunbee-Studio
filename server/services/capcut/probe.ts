import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../../env.js";

export interface ProbedMedia {
  width?: number;
  height?: number;
  durationMs?: number;
}

const probed = new Map<string, Promise<ProbedMedia>>();

/** A probe is the same for the same file bytes: kept on disk too, so a restarted server doesn't probe everything again. */
async function probeViaDisk(path: string, key: string): Promise<ProbedMedia> {
  const file = join(dataDir(), "cache", "probe", `${createHash("sha1").update(key).digest("hex").slice(0, 24)}.json`);
  try {
    return JSON.parse(await readFile(file, "utf8")) as ProbedMedia;
  } catch {
    // not probed yet (or an unreadable note): probe now
  }
  const result = await probeNow(path);
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(result));
  } catch {
    // the note is only a shortcut
  }
  return result;
}

/**
 * Pixel size and length of a media file via ffprobe (same binary the script step uses). Remembered, keyed by
 * the file's size and modified time (in memory while the server runs, and on disk across restarts): building a
 * plan probes every picture and sound, and a rebuild shouldn't pay for that again.
 */
export async function probeMedia(path: string): Promise<ProbedMedia> {
  const info = await stat(path).catch(() => null);
  const key = info ? `${path}|${info.size}|${info.mtimeMs}` : null;
  const known = key ? probed.get(key) : undefined;
  if (known) return known;
  const run = key ? probeViaDisk(path, key) : probeNow(path);
  if (key) {
    probed.set(key, run);
    // A failure isn't remembered (the file may be fixed or still being written).
    run.catch(() => probed.delete(key));
  }
  return run;
}

function probeNow(path: string): Promise<ProbedMedia> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=width,height,codec_type:format=duration",
      "-of",
      "json",
      path,
    ]);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe failed on ${path}: ${err.trim() || `exit ${code}`}`));
        return;
      }
      const data = JSON.parse(out) as {
        streams?: { width?: number; height?: number; codec_type?: string }[];
        format?: { duration?: string };
      };
      const video = data.streams?.find((stream) => stream.codec_type === "video" && stream.width);
      const seconds = Number(data.format?.duration);
      resolve({
        width: video?.width,
        height: video?.height,
        durationMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : undefined,
      });
    });
  });
}
