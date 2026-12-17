import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createFrameAt } from "../../../../shared/frame-at.js";
import type { Timeline } from "../../../../shared/timeline.js";
import { vietnameseFonts } from "../../../services/capcut/fonts.js";
import { loopEndsOf, soundGraph } from "./audio.js";
import { framesBetween, splitSegments, type Segment } from "./segments.js";
import { wordItems, type FontFiles } from "./text.js";

/**
 * The Timeline as an MP4, without CapCut: every frame is worked out here (`createFrameAt`, the Timeline's own
 * keyframes), drawn by `raster.py` (Python + OpenCV + Pillow) and encoded by ffmpeg (NVENC when the PC has it).
 * The video is cut into parts at shot changes; each part is kept by a hash of everything that makes its pictures, so
 * after a change only the parts it touches are drawn again. Parts are drawn several at a time; the sound is mixed
 * once; the parts and the sound are joined without re-encoding.
 */

/** Bump when the drawing changes in a way the hash of the frames cannot see (the script's own text is hashed too). */
const RENDER_VERSION = 1;

const RASTER = () => resolve(process.cwd(), "server", "modules", "edit-plan", "code-render", "raster.py");
export const python = () => {
  if (process.env.SUNBEE_PYTHON) return process.env.SUNBEE_PYTHON;
  const own = resolve(process.cwd(), "data", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  return existsSync(own) ? own : process.platform === "win32" ? "python" : "python3";
};

export type CodeEncoder = "nvenc" | "x264";

export interface CodeRenderOptions {
  /** Where the MP4 goes. */
  outFile: string;
  /** Where parts and sounds are kept between renders (made if missing). */
  cacheDir: string;
  /** The stretch to render, in Timeline milliseconds (default: all of it). */
  fromMs?: number;
  toMs?: number;
  /** The output's size as a share of the canvas (1 = the canvas, 0.5 = half). Default 1. */
  scale?: number;
  /** Parts drawn at the same time. Default: the cores left after one for the app, at most 6. */
  jobs?: number;
  /** Default: NVENC when ffmpeg can use it, else x264. */
  encoder?: CodeEncoder;
  /** Called as each part is ready (kept or drawn). */
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface CodeRenderResult {
  file: string;
  width: number;
  height: number;
  frames: number;
  encoder: CodeEncoder;
  parts: { total: number; drawn: number; kept: number };
  /** Seconds the pictures took (parts only), and all of it. */
  picturesSeconds: number;
  seconds: number;
}

const sha = (parts: (string | Buffer)[]) => {
  const h = createHash("sha1");
  for (const p of parts) h.update(p);
  return h.digest("hex").slice(0, 20);
};

const stamp = (file: string) => {
  try {
    const s = statSync(file);
    return `${file}:${s.size}:${Math.round(s.mtimeMs)}`;
  } catch {
    return `${file}:missing`;
  }
};

interface Run {
  code: number;
  stderr: string;
}

function finished(child: ChildProcess): Promise<Run> {
  return new Promise((done) => {
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    child.on("error", (e) => done({ code: 1, stderr: String(e) }));
    child.on("close", (code) => done({ code: code ?? 1, stderr }));
  });
}

let nvencKnown: boolean | undefined;
/** Whether ffmpeg can encode with the graphics card (tried once with a tiny clip). */
export async function nvencWorks(): Promise<boolean> {
  nvencKnown ??= (await finished(spawn("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.1", "-c:v", "h264_nvenc", "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"] }))).code === 0;
  return nvencKnown;
}

const ENCODER_ARGS: Record<CodeEncoder, string[]> = {
  // No B-frames: parts are joined without re-encoding, and their timestamps must keep rising across each join.
  nvenc: ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "19", "-b:v", "0", "-bf", "0"],
  x264: ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-bf", "0"],
};

/** One part's frames into its own MP4: the lines go to the rasteriser, whose pictures go to the encoder. */
async function drawPart(lines: string[], file: string, size: { width: number; height: number }, fps: number, encoder: CodeEncoder, signal?: AbortSignal): Promise<void> {
  const tmp = `${file}.tmp.mp4`;
  await rm(tmp, { force: true });
  const ffmpeg = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", `${size.width}x${size.height}`, "-r", String(fps), "-i", "-", ...ENCODER_ARGS[encoder], "-pix_fmt", "yuv420p", "-g", String(fps * 2), tmp], { stdio: ["pipe", "ignore", "pipe"] });
  const raster = spawn(python(), ["-I", RASTER(), String(size.width), String(size.height)], { stdio: ["pipe", ffmpeg.stdin, "pipe"] });
  // The rasteriser holds the encoder's input now; this process's own end must close or ffmpeg never sees the last frame.
  // On Linux the pipe is a socket: end() would shut it for the rasteriser too; destroy() only drops this end.
  if (process.platform === "win32") ffmpeg.stdin.end();
  else ffmpeg.stdin.destroy();
  const kill = () => {
    ffmpeg.kill();
    raster.kill();
  };
  signal?.addEventListener("abort", kill, { once: true });
  const ended = Promise.all([finished(ffmpeg), finished(raster)]);
  raster.stdin.on("error", () => undefined);
  for (const line of lines) {
    if (!raster.stdin.write(line + "\n")) await new Promise<void>((r) => raster.stdin.once("drain", () => r()));
  }
  raster.stdin.end();
  const [enc, ras] = await ended;
  signal?.removeEventListener("abort", kill);
  if (signal?.aborted) throw new Error("Đã dừng dựng.");
  if (enc.code !== 0 || ras.code !== 0) {
    await rm(tmp, { force: true });
    throw new Error(`Dựng một đoạn thất bại (ffmpeg ${enc.code}, bộ vẽ ${ras.code}): ${(ras.stderr || enc.stderr).trim().split("\n").slice(-3).join(" | ")}`);
  }
  await rename(tmp, file);
}

export async function renderTimeline(timeline: Timeline, asked: CodeRenderOptions): Promise<CodeRenderResult> {
  const began = performance.now();
  // Absolute paths: ffmpeg reads the paths in a join list from the list's own folder.
  const options = { ...asked, outFile: resolve(asked.outFile), cacheDir: resolve(asked.cacheDir) };
  const { fps } = timeline.canvas;
  const fromMs = Math.max(0, options.fromMs ?? 0);
  const toMs = Math.min(timeline.durationMs, options.toMs ?? timeline.durationMs);
  const frames = framesBetween(fromMs, toMs, fps);
  if (frames === 0) throw new Error("Không có gì để dựng trong khoảng này.");
  const scale = options.scale ?? 1;
  const size = { width: Math.round((timeline.canvas.width * scale) / 2) * 2, height: Math.round((timeline.canvas.height * scale) / 2) * 2 };
  const encoder: CodeEncoder = options.encoder ?? ((await nvencWorks()) ? "nvenc" : "x264");
  const jobs = Math.max(1, options.jobs ?? Math.min(6, Math.max(1, (await import("node:os")).availableParallelism() - 1)));
  await mkdir(join(options.cacheDir, "parts"), { recursive: true });
  await mkdir(join(options.cacheDir, "sound"), { recursive: true });

  const faces = await vietnameseFonts().catch(() => []);
  const byKey = new Map(faces.map((f) => [f.key, f.file]));
  const fonts: FontFiles = {
    fileOf: (key) => byKey.get(key),
    subtitle: (faces.find((f) => /nunito.*(bold|extrabold|black)/i.test(f.key)) ?? faces.find((f) => /nunito/i.test(f.key)))?.file,
  };
  const frameAt = createFrameAt(timeline);
  const script = readFileSync(RASTER());
  const stamps = new Map<string, string>();
  const stampOf = (file: string) => stamps.get(file) ?? stamps.set(file, stamp(file)).get(file)!;

  // What each part draws, as the lines the rasteriser reads, and the hash that names its file.
  const segments = splitSegments(timeline, fromMs, toMs);
  const plans = segments.map((segment: Segment) => {
    const lines: string[] = [];
    const used = new Set<string>();
    for (let n = segment.from; n < segment.to; n++) {
      const frame = frameAt(fromMs + Math.round((n * 1000) / fps));
      const items = wordItems(frame.words, size.height, fonts);
      for (const layer of frame.layers) used.add(layer.media.path);
      for (const item of items) for (const line of item.lines) for (const run of line) if (run.font) used.add(run.font);
      lines.push(
        JSON.stringify({
          layers: frame.layers.map((l) => ({ p: l.media.path, fit: l.fit, x: l.x, y: l.y, scale: l.scale, rot: l.rotation, op: l.opacity, fh: l.flipH ? 1 : 0, dim: l.brightness })),
          words: items,
        }),
      );
    }
    const hash = sha([String(RENDER_VERSION), `${size.width}x${size.height}@${fps}`, ENCODER_ARGS[encoder].join(" "), script, lines.join("\n"), [...used].sort().map(stampOf).join("\n")]);
    return { segment, lines, file: join(options.cacheDir, "parts", `${hash}.mp4`) };
  });

  const missing = plans.filter((p) => !existsSync(p.file));
  let done = plans.length - missing.length;
  options.onProgress?.(done, plans.length);
  const picturesBegan = performance.now();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(jobs, missing.length) }, async () => {
      while (next < missing.length) {
        if (options.signal?.aborted) throw new Error("Đã dừng dựng.");
        const plan = missing[next++]!;
        await drawPart(plan.lines, plan.file, size, fps, encoder, options.signal);
        options.onProgress?.(++done, plans.length);
      }
    }),
  );
  const picturesSeconds = (performance.now() - picturesBegan) / 1000;

  // The sound, mixed once and kept by what it is made of.
  const sound = soundGraph(timeline, fromMs, toMs, 1, undefined, await loopEndsOf(timeline));
  let soundFile: string | undefined;
  if (sound.count > 0) {
    soundFile = join(options.cacheDir, "sound", `${sha([sound.filter, String((toMs - fromMs) / 1000), sound.files.map(stampOf).join("\n")])}.m4a`);
    if (!existsSync(soundFile)) {
      const tmp = `${soundFile}.tmp.m4a`;
      const mix = await finished(spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", ...sound.inputs, "-filter_complex", sound.filter, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "-t", String((toMs - fromMs) / 1000), tmp], { stdio: ["ignore", "ignore", "pipe"] }));
      if (mix.code !== 0) throw new Error(`Trộn âm thanh thất bại: ${mix.stderr.trim().split("\n").slice(-3).join(" | ")}`);
      await rename(tmp, soundFile);
    }
  }

  // Joined without re-encoding.
  const list = join(options.cacheDir, `join-${process.pid}-${Date.now()}.txt`);
  await writeFile(list, plans.map((p) => `file '${p.file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  await mkdir(resolve(options.outFile, ".."), { recursive: true });
  const tmpOut = `${options.outFile}.tmp.mp4`;
  const join_ = await finished(spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, ...(soundFile ? ["-i", soundFile] : []), "-map", "0:v", ...(soundFile ? ["-map", "1:a"] : []), "-c", "copy", "-movflags", "+faststart", tmpOut], { stdio: ["ignore", "ignore", "pipe"] }));
  await rm(list, { force: true });
  if (join_.code !== 0) throw new Error(`Ghép các đoạn thất bại: ${join_.stderr.trim().split("\n").slice(-3).join(" | ")}`);
  await rename(tmpOut, options.outFile);

  return {
    file: options.outFile,
    ...size,
    frames,
    encoder,
    parts: { total: plans.length, drawn: missing.length, kept: plans.length - missing.length },
    picturesSeconds,
    seconds: (performance.now() - began) / 1000,
  };
}
