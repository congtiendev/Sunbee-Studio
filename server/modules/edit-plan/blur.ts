import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../../env.js";

/**
 * A backdrop the plan calls blurred ("nền cận xoá phông") is blurred on screen, whatever the picture came back as (V4
 * scenes 3–4, 24/11/2026: Tùng's close-up sat on a crisp empty wall and floor, so he read as a head floating in an empty
 * room instead of a man in a chair with the room fallen out of focus). No picture is made again: the builder blurs a
 * copy. Always, not when it measures sharp — a measure of edges let one crisp close-up through among blurred ones.
 */

/** The plan asks for the whole backdrop to be out of focus (not one part of a sharp room: "cửa sổ nhoè ánh đèn"). */
export const ASKS_BLUR =
  /xo[áà]\s*phông|xóa\s*phông|nền\s+(?:cận\s+|trung\s+cận\s+)?(?:mờ|nho[èe]|nhòe)|hậu\s+cảnh\s+(?:mờ|nho[èe]|nhòe)|out\s+of\s+focus/i;

/** Blurred copies of a backdrop's frames, cached by file and strength (sigma as a share of the width). */
export async function blurredFrames(paths: string[], width: number, strength = 0.006): Promise<string[]> {
  const sigma = Math.max(2, Math.round(width * strength * 10) / 10);
  const dir = join(dataDir(), "cache", "blurred");
  mkdirSync(dir, { recursive: true });
  return Promise.all(
    paths.map(async (path) => {
      const out = join(dir, `${createHash("sha1").update(path).digest("hex").slice(0, 16)}_s${sigma}.png`);
      if (existsSync(out)) return out;
      await new Promise<void>((resolve, reject) => {
        const child = spawn("ffmpeg", ["-v", "error", "-y", "-i", path, "-vf", `gblur=sigma=${sigma}`, out]);
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg can't blur ${path}`))));
      });
      return out;
    }),
  );
}
