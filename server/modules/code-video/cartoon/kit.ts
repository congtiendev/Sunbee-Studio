import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { DEFAULT_FRAME_RATIO } from "../../../../shared/frame-ratio.js";
import { TIMELINE_CANVAS } from "../../../../shared/timeline.js";
import type { FrameRatio } from "../../../../shared/types.js";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dataDir } from "../../../env.js";
import { python } from "../../edit-plan/code-render/render.js";

/**
 * The drawing kit of "Hoạt hình" (`kit/`, hand-written Python: people, rooms, props, acting, camera, render; its
 * `GUIDE.md` is what the AI writes a scene by). A video works in its own folder `data/cache/cartoon-film/<video>/` that
 * holds a copy of the kit, its scenes' files (`sceneN.py`), voices (`voice/`), the drawing cache (`parts/`) and the
 * clips (`parts/clean/sceneN.mp4`: the picture only — voice, sounds and subtitles come from "Dựng").
 */

export const KIT_DIR = fileURLToPath(new URL("./kit/", import.meta.url));
/** The code's root (the kit finds the painter under it). */
const CODE_ROOT = resolve(KIT_DIR, "..", "..", "..", "..", "..");

export const cartoonDir = (videoId: string) => resolve(dataDir(), "cache", "cartoon-film", videoId.replace(/[^\w-]/g, ""));
export const sceneFile = (videoId: string, index: number) => join(cartoonDir(videoId), `scene${index}.py`);
export const clipFile = (videoId: string, index: number) => join(cartoonDir(videoId), "parts", "clean", `scene${index}.mp4`);
export const sheetFile = (videoId: string, index: number) => join(cartoonDir(videoId), `scene${index}_sheet.jpg`);
export const voiceFile = (videoId: string, index: number) => join(cartoonDir(videoId), "voice", `scene${index}.wav`);

/** Whether this machine can draw: Python with the drawing libraries, the kit and the painter. */
export const cartoonReady = (): boolean => existsSync(join(KIT_DIR, "lib.py")) && existsSync(join(CODE_ROOT, "server", "modules", "code-video", "painter", "cartoon.py"));

const isKitFile = (name: string) => name.endsWith(".py") || name === "GUIDE.md" || name === "SHARED.md";

/** What the kit is, for knowing when a video's copy is old (names, sizes and content). */
async function kitStamp(): Promise<string> {
  const hash = createHash("sha1");
  for (const name of (await readdir(KIT_DIR)).filter(isKitFile).sort()) hash.update(name).update(await readFile(join(KIT_DIR, name)));
  const assets = join(KIT_DIR, "assets");
  for (const name of (await readdir(assets)).sort()) hash.update(name).update(String((await stat(join(assets, name))).size));
  return hash.digest("hex");
}

/** The video's folder with the current kit in it (copied again when the kit changed; its own scene files stay). */
export async function prepare(videoId: string): Promise<string> {
  const dir = cartoonDir(videoId);
  await mkdir(join(dir, "voice"), { recursive: true });
  await mkdir(join(dir, "parts", "clean"), { recursive: true });
  const stamp = await kitStamp();
  const stampFile = join(dir, ".kit-stamp");
  if ((await readFile(stampFile, "utf8").catch(() => "")) !== stamp) {
    for (const name of (await readdir(KIT_DIR)).filter(isKitFile)) await copyFile(join(KIT_DIR, name), join(dir, name));
    for (const name of await readdir(join(KIT_DIR, "assets"))) await copyFile(join(KIT_DIR, "assets", name), join(dir, "parts", name));
    await writeFile(stampFile, stamp);
  }
  return dir;
}

export interface KitResult {
  ok: boolean;
  out: string;
  err: string;
}

/** The kit's frame for a video's shape, "1080x1920" (width x height): the film is drawn in that shape, not cut from a wide one. */
export const kitFrameOf = (ratio: FrameRatio): string => `${TIMELINE_CANVAS[ratio].width}x${TIMELINE_CANVAS[ratio].height}`;

/** Runs `python <args>` in the video's folder (e.g. `["scene3.py", "check"]`); never throws, the caller reads `ok`. */
export function runKit(videoId: string, args: string[], timeoutMs: number, frame: string = kitFrameOf(DEFAULT_FRAME_RATIO)): Promise<KitResult> {
  return new Promise((done) => {
    const child = spawn(python(), ["-X", "utf8", ...args], {
      cwd: cartoonDir(videoId),
      env: { ...process.env, PYTHONIOENCODING: "utf-8", SUNBEE_ROOT: CODE_ROOT, SUNBEE_DATA: dataDir(), KIT_FRAME: frame, KIT_POOL: process.env.KIT_POOL ?? "4" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    const timer = setTimeout(() => {
      err += `\nQuá ${Math.round(timeoutMs / 1000)} giây, đã dừng.`;
      child.kill();
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      done({ ok: false, out, err: err + String(e) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ ok: code === 0, out, err });
    });
  });
}

/** The tail of a long output (the Python error is at its end). */
export const tail = (text: string, chars = 3000) => (text.length > chars ? text.slice(-chars) : text);
