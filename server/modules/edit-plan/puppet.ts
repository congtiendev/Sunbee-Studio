import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { dataDir } from "../../env.js";
import { canUpscale, upscaled2x } from "../../services/image/upscale.js";

/** `puppet.py` (Python + OpenCV), found from the app's folder like the image tools' script. */
const SCRIPT = () => resolve(process.cwd(), "server", "modules", "edit-plan", "puppet.py");
const PYTHON = () => {
  if (process.env.SUNBEE_PYTHON) return process.env.SUNBEE_PYTHON;
  const own = resolve(process.cwd(), "data", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  return existsSync(own) ? own : process.platform === "win32" ? "python" : "python3";
};

/** A face sheet whose cells are shorter than this is drawn again at twice the size first (its face is laid at body size). */
const SHARP_CELL_PX = 900;

export interface PuppetPicture {
  /** The body with each mouth and eye state pasted on: `m<1–6>e<0|1>` → file. `m1e0` is the body as drawn. */
  frames: Record<string, string>;
}

/**
 * The frames of one puppet body from its face sheet (mouths, the sixth cell's eyes), all the body's own size. Cached under
 * `<dataDir>/cache/puppet/` by both pictures and the script. Throws, with the reason in words, when the sheet can't be
 * laid over the body (another person, another angle, a redrawn face).
 */
export async function puppetFrames(body: string, sheet: { path: string; height: number }): Promise<PuppetPicture> {
  const stamp = (file: string) => {
    const s = statSync(file);
    return `${file}:${s.size}:${Math.round(s.mtimeMs)}`;
  };
  const key = createHash("sha1").update([body, sheet.path, SCRIPT()].map(stamp).join("|")).digest("hex").slice(0, 20);
  const dir = join(dataDir(), "cache", "puppet", key);
  const answerFile = join(dir, "result.json");
  if (existsSync(answerFile)) {
    const known = JSON.parse(readFileSync(answerFile, "utf8")) as Answer;
    if (!known.ok) throw new Error(known.error);
    if (Object.values(known.frames).every((file) => existsSync(file))) return { frames: known.frames };
  }
  const sharp = sheet.height / 2 < SHARP_CELL_PX && canUpscale() ? await upscaled2x(sheet.path).catch(() => null) : null;
  const answer = await run({ body, sheet: sharp ?? sheet.path, out: dir });
  await mkdir(dir, { recursive: true });
  await writeFile(answerFile, JSON.stringify(answer));
  if (!answer.ok) throw new Error(answer.error);
  return { frames: answer.frames };
}

type Answer = { ok: true; frames: Record<string, string> } | { ok: false; error: string };

function run(request: Record<string, unknown>): Promise<Answer> {
  return new Promise((done, fail) => {
    const child = spawn(PYTHON(), ["-X", "utf8", SCRIPT()], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => fail(new Error("Ghép mặt cần Python 3 trên máy (đặt SUNBEE_PYTHON nếu Python ở chỗ khác).")));
    child.on("close", () => {
      try {
        done(JSON.parse(out) as Answer);
      } catch {
        fail(new Error(`Ghép mặt lỗi: ${(err || out).trim().slice(-300) || "không có kết quả"}`));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}
