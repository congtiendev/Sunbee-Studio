/**
 * Pictures drawn twice as big, locally, before they are cut and laid (13/12/2026, the user: "khung hình nhiều mà bé
 * thì zoom lên sẽ vỡ"). A ChatGPT sheet of 8 frames gives cells of ~380×500 px; a person laid ~1000 px tall on a 1080p
 * frame was blown up 1.7–2.8× and came out softer than the backdrop — the cut-out look. Real-ESRGAN's anime model
 * (`realesr-animevideov3`, the ncnn/Vulkan build in `data/tools/realesrgan/`, BSD-3) draws the lines again at twice the
 * size, transparency kept.
 *
 * One run at a time (it takes the GPU); each result kept in `cache/upscaled/` by the file's bytes, so a rebuild never
 * draws it again. Measured 13/12/2026 on this PC: a 1774×887 sheet in ~18 s on the Intel GPU; the RTX 3050's Vulkan
 * driver answers an empty picture with this build, so the device is chosen by `SUNBEE_ESRGAN_GPU` (default 0) and an
 * answer that came out empty is thrown away (the picture is used as it was).
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../../env.js";

const MODEL = "realesr-animevideov3";
/** Bump when how pictures are upscaled changes (model, scale, tiles): the cache key holds it. */
const UPSCALE_VERSION = 1;

/** The program, or null when it isn't set up (then nothing is upscaled). */
function program(): string | null {
  const path = process.env.SUNBEE_ESRGAN ?? join(dataDir(), "tools", "realesrgan", process.platform === "win32" ? "realesrgan-ncnn-vulkan.exe" : "realesrgan-ncnn-vulkan");
  return existsSync(path) ? path : null;
}

/** Whether pictures can be upscaled on this machine. */
export function canUpscale(): boolean {
  return program() !== null;
}

let queue: Promise<unknown> = Promise.resolve();

/** The same picture at twice the size (PNG, transparency kept), or null when it can't be made here. */
export function upscaled2x(path: string): Promise<string | null> {
  const run = queue.then(() => upscaleNow(path));
  queue = run.catch(() => undefined);
  return run;
}

async function upscaleNow(path: string): Promise<string | null> {
  const exe = program();
  if (!exe) return null;
  const bytes = await readFile(path);
  const key = createHash("sha1").update(bytes).update(`|${MODEL}|x2|v${UPSCALE_VERSION}`).digest("hex");
  const dir = join(dataDir(), "cache", "upscaled");
  const out = join(dir, `${key}.png`);
  if (existsSync(out)) return out;
  await mkdir(dir, { recursive: true });
  const partial = join(dir, `${key}.part.png`);
  const ok = await new Promise<boolean>((resolve) => {
    const child = spawn(exe, ["-i", path, "-o", partial, "-n", MODEL, "-s", "2", "-t", "128", "-g", process.env.SUNBEE_ESRGAN_GPU ?? "0", "-f", "png"], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
  if (!ok || !existsSync(partial) || !(await drawnAnything(partial))) {
    await rm(partial, { force: true });
    return null;
  }
  await rename(partial, out);
  return out;
}

/** False for the empty picture a failing GPU answers (every pixel transparent black). */
async function drawnAnything(path: string): Promise<boolean> {
  const { readRgba } = await import("../../modules/edit-plan/sprites.js");
  const head = (await readFile(path)).subarray(0, 24);
  if (head.toString("latin1", 12, 16) !== "IHDR") return false;
  const width = head.readUInt32BE(16);
  const height = head.readUInt32BE(20);
  const data = await readRgba(path, width, height).catch(() => null);
  if (!data) return false;
  const step = Math.max(4, Math.floor(data.length / 4 / 20000)) * 4;
  for (let i = 0; i < data.length; i += step) if (data[i + 3]! > 0 || data[i]! > 0) return true;
  return false;
}
