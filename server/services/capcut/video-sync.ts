import { existsSync, watch, type FSWatcher } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { dataDir } from "../../env.js";
import { logger } from "../logger.js";

/**
 * Copies the videos CapCut exports into the project's `videos/` folder (git-ignored). CapCut writes its exports to
 * the folder its export dialog remembers — by default `%LOCALAPPDATA%\CapCut\Videos` — and cannot be told another
 * one, so the new files are copied over as they appear. The originals stay where CapCut put them; a file is copied
 * only when it is done being written and is not already there with the same size.
 *
 * Only exports made after the server started are copied (`SUNBEE_VIDEOS_BACKFILL=1` copies the older ones too).
 * Only runs when the target folder exists (the developer's checkout has it; an installed app does not), or when
 * `SUNBEE_VIDEOS_DIR` names one.
 */

/** Where CapCut puts exported videos. */
export function capcutExportDir(): string | null {
  const override = process.env.SUNBEE_CAPCUT_VIDEOS;
  if (override) return override;
  if (process.platform !== "win32") return null;
  return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "CapCut", "Videos");
}

/** Where Sunbee keeps finished videos: `SUNBEE_VIDEOS_DIR`, else data/videos (it may not exist yet). */
export const videosFolder = () => process.env.SUNBEE_VIDEOS_DIR || join(dataDir(), "videos");

/** The project's video folder, when there is one. */
export function projectVideosDir(): string | null {
  // In data/ with the rest of Sunbee's data (moved from the project's root, 25/11/2026: "lưu 1 nơi thôi").
  const dir = videosFolder();
  return existsSync(dir) ? dir : null;
}

const VIDEO_FILE = /\.(mp4|mov|mkv)$/i;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a file stopped growing (CapCut is still writing an export that grows between two looks). */
async function settled(file: string, waitMs: number): Promise<boolean> {
  const before = await stat(file).catch(() => null);
  if (!before) return false;
  await sleep(waitMs);
  const after = await stat(file).catch(() => null);
  return after !== null && after.size === before.size && after.mtimeMs === before.mtimeMs && after.size > 0;
}

/**
 * Copies the videos of `source` that `target` doesn't have (or has with another size) and returns their names.
 * Written under a temporary name and renamed, so a half-copied file never looks like a finished video.
 */
export async function copyNewVideos(source: string, target: string, settleMs = 2000, sinceMs = 0): Promise<string[]> {
  const copied: string[] = [];
  const entries = await readdir(source, { withFileTypes: true }).catch(() => []);
  await mkdir(target, { recursive: true });
  for (const entry of entries) {
    if (!entry.isFile() || !VIDEO_FILE.test(entry.name)) continue;
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    const have = await stat(to).catch(() => null);
    const info = await stat(from).catch(() => null);
    const size = info?.size;
    if (!info || size === undefined || info.mtimeMs < sinceMs || (have && have.size === size)) continue;
    if (!(await settled(from, settleMs))) continue;
    const part = `${to}.part`;
    try {
      await copyFile(from, part);
      await rename(part, to);
      copied.push(entry.name);
    } catch (err) {
      await rm(part, { force: true }).catch(() => undefined);
      logger.warn("video sync: copy failed", { file: entry.name, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return copied;
}

/** Watches CapCut's export folder and keeps the project's `videos/` copy up to date. Returns a stop function. */
export function startVideoSync(): () => void {
  const source = capcutExportDir();
  const target = projectVideosDir();
  if (!source || !target || !existsSync(source)) return () => undefined;
  // Only exports made from now on (a minute of slack): the older ones are not copied behind the user's back, unless asked.
  const since = process.env.SUNBEE_VIDEOS_BACKFILL === "1" ? 0 : Date.now() - 60_000;
  let running = false;
  let again = false;
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const copied = await copyNewVideos(source, target, 2000, since);
        if (copied.length) logger.info("video sync: copied exported videos", { files: copied, to: target });
      } while (again);
    } catch (err) {
      logger.warn("video sync failed", { error: err instanceof Error ? err.message : String(err) });
    } finally {
      running = false;
    }
  };
  let timer: NodeJS.Timeout | undefined;
  let watcher: FSWatcher | undefined;
  try {
    // An export writes a file for a while: ask again a few seconds after the last change.
    watcher = watch(source, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), 4000);
    });
    watcher.on("error", () => undefined);
  } catch (err) {
    logger.warn("video sync: cannot watch", { error: err instanceof Error ? err.message : String(err) });
  }
  void run();
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}
