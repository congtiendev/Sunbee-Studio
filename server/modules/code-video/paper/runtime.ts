import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { isInsideDir } from "../../../env.js";
import { python } from "../../edit-plan/code-render/render.js";
import { chromePath, kitDir, paperDir, paperEditionOfVideo, skillDir, type PaperEdition } from "./kit.js";

// What the page holds, inside `page.evaluate` (the server is typed without the DOM).
type Hook = {
  ready?: boolean;
  restart: () => void;
  step: (sec: number, fps?: number) => number;
  /** The walking hero's cards that cut into each other (none, or no hero: empty). */
  clips?: () => { a: string; b: string; at: string }[];
  /** Standing cards whose origin is in the frame now (the skill's density check). */
  cards?: () => number;
  /** Skill 0.8.0 (edition 2): the paper sounds the harness logged and the scene's score, as base64 16-bit WAVs. */
  renderAudio?: (sec: number) => Promise<{ paperWavB64: string | null; musicWavB64: string | null; flapCount: number }>;
};
declare const window: { __papercraft?: Hook };
declare const document: { querySelector: (selector: string) => { toDataURL: (type: string, quality: number) => string } | null };

/**
 * Films one paper scene in a headless Chrome. The scene's program was written by the AI, so the page gets only its own
 * folder and the kit, and reaches no network but three.js's CDN (as the skill loads it). Time is the harness's fixed
 * clock: a still at second t and the video's frame at t are the same picture.
 */

export const PAPER_FPS = 30;
/** The harness steps twice a frame: its springs stay as the skill tuned them. */
const STEP_FPS = 60;
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.187.0/";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
/** Scenes filmed at once: each is a Chrome with its own WebGL on one graphics card. */
const AT_ONCE = 2;

let running = 0;
const waiting: (() => void)[] = [];
async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{display:block;width:100%;height:100%}</style>
<script type="importmap">{"imports":{"three":"${THREE_URL}build/three.module.js","papercraft/":"/kit/"}}</script>
</head><body><script type="module" src="./scene.js"></script></body></html>`;

/** `dir` at `/`, the skill's kit at `/kit/`, on 127.0.0.1 only. */
async function serve(dir: string, edition: PaperEdition) {
  const kit = kitDir(edition);
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const [root, rest] = path.startsWith("/kit/") ? [kit, path.slice(5)] : [dir, path.slice(1)];
    const file = resolve(root, rest);
    if (!isInsideDir(file, root) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

export interface SceneShoot {
  page: Page;
  /** Errors the page raised so far (a broken program). */
  errors: string[];
  /** What the kit or the scene warned about (a camera path that jumps, a hero card cutting another). */
  warnings: string[];
}

/** Opens the scene in `dir` (`scene.js`, `data.js`), built and waiting at t = 0; `work` films it. */
export async function withScene<T>(videoId: string, dir: string, size: { width: number; height: number }, work: (shoot: SceneShoot) => Promise<T>, query = ""): Promise<T> {
  return turn(async () => {
    const executablePath = chromePath();
    if (!executablePath) throw new Error("Máy này chưa có Google Chrome để quay cảnh giấy (đặt SUNBEE_CHROME nếu ở chỗ khác).");
    await writeFile(join(dir, "index.html"), PAGE);
    // The browser's profile stays with the video's work, not in the user's temp folder.
    await mkdir(paperDir(videoId), { recursive: true });
    const profile = await mkdtemp(join(paperDir(videoId), "chrome-"));
    // The kit of the skill copy the video's style is filmed by.
    const server = await serve(dir, paperEditionOfVideo(videoId));
    let context: BrowserContext | null = null;
    try {
      context = await chromium.launchPersistentContext(profile, {
        executablePath,
        headless: true,
        viewport: size,
        // Direct3D is Windows' own: asking for it elsewhere leaves Chrome without WebGL2.
        args: [...(process.platform === "win32" ? ["--use-angle=d3d11"] : []), "--enable-gpu", "--ignore-gpu-blocklist"],
      });
      await context.route("**/*", (route) => {
        const url = route.request().url();
        return url.startsWith(server.origin) || url.startsWith(THREE_URL) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.stack?.split("\n").slice(0, 4).join(" | ") ?? e.message));
      const warnings: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
        else if (m.type() === "warning" && /jump|cut into each other|continuity/i.test(m.text())) warnings.push(m.text().slice(0, 300));
      });
      // A heavy scene builds its world while the page loads: Playwright's 30 s for "load" is too short, so only the
      // navigation is waited for here and `ready` (below) is what says the scene is up.
      await page.goto(`${server.origin}/index.html?capture&size=${size.width}x${size.height}${query}`, { waitUntil: "commit" });
      const ready = () => page.evaluate(() => Boolean(window.__papercraft?.ready));
      const until = Date.now() + 600_000;
      while (!(await ready())) {
        if (errors.length) break;
        if (Date.now() > until) {
          errors.push("Cảnh không dựng xong sau 3 phút (scene.js không gọi H.start(), hoặc in quá nhiều).");
          break;
        }
        await page.waitForTimeout(500);
      }
      return await work({ page, errors, warnings });
    } finally {
      await context?.close().catch(() => {});
      server.close();
      await rm(profile, { recursive: true, force: true }).catch(() => {});
    }
  });
}


/** The hero's cards that cut into each other, as the kit's own check finds them (skill: `capture.py` prints it). */
export const heroClips = (page: Page): Promise<string[]> => page.evaluate(() => (window.__papercraft!.clips?.() ?? []).map((c) => `${c.a} / ${c.b} (${c.at})`));

/** The frames at these times (ms), replayed once from t = 0 as the video reaches them; in the times' own order. */
export async function framesAt(page: Page, times: number[]): Promise<Buffer[]> {
  return (await shootAt(page, times)).frames;
}

/** As {@link framesAt}, with how many standing cards were in frame at each time (-1: the kit can't say). */
export async function shootAt(page: Page, times: number[]): Promise<{ frames: Buffer[]; cards: number[] }> {
  const shot = await page.evaluate(
    ([targets, fps]) => {
      const hook = window.__papercraft!;
      const wanted = targets.map((ms, i) => ({ i, frame: Math.max(1, Math.round((ms * 30) / 1000)) })).sort((a, b) => a.frame - b.frame);
      const out: string[] = new Array(targets.length);
      const cards: number[] = new Array(targets.length);
      hook.restart();
      let frame = 0;
      for (const w of wanted) {
        // One step to the next wanted frame: the same substeps, and the picture drawn only where it is looked at.
        if (w.frame > frame) {
          hook.step((w.frame - frame) / 30, fps);
          frame = w.frame;
        }
        out[w.i] = document.querySelector("canvas")!.toDataURL("image/jpeg", 0.92);
        cards[w.i] = hook.cards?.() ?? -1;
      }
      return { out, cards };
    },
    [times, STEP_FPS] as const,
  );
  return { frames: shot.out.map((url) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64")), cards: shot.cards };
}

/** The middle of a frame three times larger (skill §8: "look at them at 100 % and at 3x crops"). */
export async function zoomCrop(frame: Buffer, workDir: string): Promise<Buffer> {
  const dir = await mkdtemp(join(workDir, "crop-"));
  try {
    await writeFile(join(dir, "in.jpg"), frame);
    await ffmpeg(["-i", join(dir, "in.jpg"), "-vf", "crop=iw/3:ih/3:iw/3:ih/3,scale=iw*3:ih*3:flags=lanczos", "-frames:v", "1", "-q:v", "3", join(dir, "out.jpg")]);
    return await readFile(join(dir, "out.jpg"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const run = (command: string, args: string[]) =>
  new Promise<string>((ok, fail) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString("utf8")));
    child.stderr.on("data", (c: Buffer) => (out = (out + c.toString("utf8")).slice(-4000)));
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? ok(out) : fail(new Error(out.trim().split("\n").slice(-2).join(" | ")))));
  });

/**
 * The finished clip read back (skill: `capture.py` checks the MP4 and saves frames of it to look at): it holds every
 * frame, and frames of it are the stills of the same times. Returns what is wrong (empty = sound).
 */
export async function checkClip(clip: string, durationMs: number, stills: { ms: number; frame: Buffer }[], workDir: string): Promise<string[]> {
  const problems: string[] = [];
  const expected = Math.round((durationMs / 1000) * PAPER_FPS);
  // Some ffprobe builds end the csv line with a comma: read the number at its head.
  const counted = Number.parseInt(await run("ffprobe", ["-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", clip]), 10);
  if (counted !== expected) problems.push(`MP4 có ${counted} khung, phải có ${expected}`);
  const dir = await mkdtemp(join(workDir, "verify-"));
  try {
    for (const [i, still] of stills.entries()) {
      await writeFile(join(dir, `s${i}.jpg`), still.frame);
      // The video's frame n is drawn at (n + 1) / fps; a still at t is frame round(t * fps).
      const n = Math.max(0, Math.round((still.ms * PAPER_FPS) / 1000) - 1);
      const out = await run("ffmpeg", ["-hide_banner", "-i", clip, "-i", join(dir, `s${i}.jpg`), "-filter_complex", `[0:v]select=eq(n\\,${n}),setpts=0[a];[1:v]scale=in_range=full:out_range=tv,format=yuv420p,setpts=0[b];[a][b]psnr`, "-frames:v", "1", "-f", "null", "-"]);
      const psnr = /average:(inf|[\d.]+)/.exec(out)?.[1];
      if (psnr !== "inf" && !(Number(psnr) >= 28)) problems.push(`Khung MP4 tại ${(still.ms / 1000).toFixed(1)} s không khớp ảnh chụp (PSNR ${psnr ?? "?"})`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return problems;
}

const finished = (child: ReturnType<typeof spawn>) =>
  new Promise<void>((ok, fail) => {
    let err = "";
    child.stderr?.on("data", (c: Buffer) => (err = (err + c.toString()).slice(-2000)));
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg: ${err.trim().split("\n").slice(-3).join(" | ") || code}`))));
  });

export const ffmpeg = (args: string[]) => finished(spawn("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] }));

/** The scene's first `durationMs`, every frame, into `outFile` (H.264, no sound). */
export async function filmScene(page: Page, durationMs: number, outFile: string, onProgress?: (share: number) => void): Promise<void> {
  const frames = Math.round((durationMs / 1000) * PAPER_FPS);
  await mkdir(dirname(outFile), { recursive: true });
  const tmp = `${outFile}.tmp.mp4`;
  const ff = spawn(
    "ffmpeg",
    [
      "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(PAPER_FPS), "-i", "-",
      "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
      "-c:v", "libx264", "-crf", "18", "-preset", "medium",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", tmp,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  const done = finished(ff);
  // A failed encoder is reported by `done`; the writes into it only must not crash the server.
  ff.stdin.on("error", () => {});
  /** Wakes a writer waiting for room: the encoder drained, or it is gone. */
  let room: (() => void) | null = null;
  const wake = () => room?.();
  ff.stdin.on("drain", wake);
  ff.once("close", wake);
  await page.evaluate(() => window.__papercraft!.restart());
  for (let i = 0; i < frames && ff.exitCode === null; i++) {
    const url = await page.evaluate((fps) => {
      window.__papercraft!.step(1 / 30, fps);
      return document.querySelector("canvas")!.toDataURL("image/jpeg", 0.95);
    }, STEP_FPS);
    if (!ff.stdin.write(Buffer.from(url.slice(url.indexOf(",") + 1), "base64")) && ff.exitCode === null) {
      await new Promise<void>((ok) => (room = ok));
    }
    if (i % PAPER_FPS === 0) onProgress?.(i / frames);
  }
  ff.stdin.end();
  await done;
  await rename(tmp, outFile);
}

/**
 * Edition 2 (skill 0.8.0 whole, the user 18/12/2026): the scene filmed the way the skill's `capture.py --audio` films it.
 * Lossless PNG frames on the fixed clock (its fallback path: this app drives Chrome from Node, not Playwright for
 * Python), then the page's `renderAudio` (the paper sounds the harness logged as the pieces rose, and the scene's score
 * if it set one), and the skill's own `encode_mp4` makes the MP4: its colour handling, its paper/music mix (music leads,
 * paper 18 dB under it, -16 LUFS; paper alone at the kit's quiet level), nothing of Sunbee's. Returns what it printed.
 */
export async function filmSceneWithSkillSound(page: Page, durationMs: number, outFile: string, onProgress?: (share: number) => void): Promise<string> {
  const frames = Math.round((durationMs / 1000) * PAPER_FPS);
  const dir = dirname(outFile);
  await mkdir(dir, { recursive: true });
  const work = await mkdtemp(join(dir, "frames-"));
  try {
    await page.evaluate(() => window.__papercraft!.restart());
    for (let i = 0; i < frames; i++) {
      const url = await page.evaluate((fps) => {
        window.__papercraft!.step(1 / 30, fps);
        return document.querySelector("canvas")!.toDataURL("image/png", 1);
      }, STEP_FPS);
      await writeFile(join(work, `f_${String(i).padStart(5, "0")}.png`), Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      if (i % PAPER_FPS === 0) onProgress?.((i / frames) * 0.9);
    }
    // The run just filmed logged every flap: rendered once, for the whole clip.
    const audio = await page.evaluate((sec) => window.__papercraft!.renderAudio?.(sec) ?? null, durationMs / 1000);
    const paper = audio?.paperWavB64 ? join(work, "paper.wav") : "";
    const music = audio?.musicWavB64 ? join(work, "music.wav") : "";
    if (paper) await writeFile(paper, Buffer.from(audio!.paperWavB64!, "base64"));
    if (music) await writeFile(music, Buffer.from(audio!.musicWavB64!, "base64"));
    onProgress?.(0.92);
    const printed = await run(python(), [
      "-I",
      "-c",
      [
        "import sys",
        "sys.path.insert(0, sys.argv[1])",
        "import capture",
        "out = capture.encode_mp4(sys.argv[2], None, 30, int(sys.argv[3]), sys.argv[4], paper_wav=sys.argv[5] or None, music_wav=sys.argv[6] or None)",
        "sys.exit(0 if out else 1)",
      ].join("\n"),
      join(skillDir(2), "scripts"),
      work,
      String(frames),
      outFile,
      paper,
      music,
    ]);
    return [`${audio?.flapCount ?? 0} tiếng giấy${music ? " + nhạc của cảnh" : ""}`, ...printed.split("\n").map((l) => l.trim()).filter(Boolean)].join("; ");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The skill's 2 fps contact sheet of frames taken half a second apart: left to right, top to bottom. */
export async function contactSheet(frames: Buffer[], workDir: string, outFile: string, size: { width?: number; columns?: number; quality?: number } = {}): Promise<void> {
  const dir = await mkdtemp(join(workDir, "sheet-"));
  try {
    for (const [i, frame] of frames.entries()) await writeFile(join(dir, `f${String(i).padStart(4, "0")}.jpg`), frame);
    const columns = size.columns ?? 5;
    const tile = `tile=${columns}x${Math.max(1, Math.ceil(frames.length / columns))}:padding=4`;
    await ffmpeg(["-framerate", "2", "-i", join(dir, "f%04d.jpg"), "-vf", `scale=${size.width ?? 384}:-2,${tile}`, "-frames:v", "1", "-q:v", String(size.quality ?? 3), outFile]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const dataUrl = (bytes: Buffer) => `data:image/jpeg;base64,${bytes.toString("base64")}`;
