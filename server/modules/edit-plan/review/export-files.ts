import { readdir, readFile, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { EditReviewExport } from "../../../../shared/edit-plan.js";
import { versionedDraftName } from "../../../services/capcut/paths.js";
import {
  capcutExportDir,
  projectVideosDir,
} from "../../../services/capcut/video-sync.js";

/**
 * The videos a person exported from CapCut for a video of the studio: CapCut names an export after its project
 * ("V17_canh1-10_<video name>.mp4", `versionedDraftName`), and Sunbee copies them into the project's `videos/` folder.
 * The AI's look at an exported video (`export-review.ts`) takes one of these. Sunbee's own renderer names its MP4s the
 * same way with "_code" before ".mp4" (`code-export.ts`), so they are listed, played and looked at beside CapCut's.
 */

export interface ExportFile {
  /** The file's name: what the user picks and the server resolves (never a path from the client). */
  name: string;
  path: string;
  size: number;
  modifiedAt: string;
  /** The V<n> of the project it was exported from. */
  version: number;
  /** The scenes it covers ("canh1-10" in its name); absent for an export of the whole video. */
  fromScene?: number;
  toScene?: number;
  captions?: EditReviewExport["captions"];
  /** What the film was when it was drawn (`filmFingerprint`, the file beside it); absent: drawn before this was kept. */
  madeFrom?: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The part of an export's name that is the video's: "v4-neu-lich-su-tinh-duc-cua-mo". */
export function exportSlug(timelineName: string): string {
  return versionedDraftName(timelineName, 0).replace(/^V0_/, "");
}

/** The version number when `fileName` is an export of the video with this slug; null when it isn't. */
export function exportVersion(fileName: string, slug: string): number | null {
  const m = new RegExp(
    `^V(\\d+)(?:_canh\\d+-\\d+)?_${escapeRegex(slug)}(?:_code)?\\.mp4$`,
    "i",
  ).exec(fileName);
  return m ? Number(m[1]) : null;
}

/** The scenes an export covers, from "V17_canh1-10_<slug>.mp4"; null for a name without a range. */
export function exportRange(
  fileName: string,
  slug: string,
): { fromScene: number; toScene: number } | null {
  const m = new RegExp(
    `^V\\d+_canh(\\d+)-(\\d+)_${escapeRegex(slug)}(?:_code)?\\.mp4$`,
    "i",
  ).exec(fileName);
  return m ? { fromScene: Number(m[1]), toScene: Number(m[2]) } : null;
}

/** The `.srt` beside an export: "<name>.srt". */
const captionsPath = (videoPath: string) =>
  videoPath.replace(/\.mp4$/i, ".srt");
/** The fingerprint of the film a code export was drawn from, beside it: "<name>.from". */
export const madeFromPath = (videoPath: string) =>
  videoPath.replace(/\.mp4$/i, ".from");

export function parseSrt(text: string): NonNullable<ExportFile["captions"]> {
  const ms = (t: string) => {
    const [h, m, s] = t.replace(",", ".").split(":").map(Number);
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  };
  return text.split(/\r?\n\s*\r?\n/).flatMap((block) => {
    const lines = block.trim().split(/\r?\n/);
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at < 0) return [];
    const [from, to] = lines[at].split("-->").map((t) => ms(t.trim()));
    const words = lines.slice(at + 1).join("\n");
    return words && to > from
      ? [{ startMs: from, durationMs: to - from, text: words }]
      : [];
  });
}

/** The video's exports found in the project's `videos/` folder and CapCut's own, newest first. */
export async function listExports(slug: string): Promise<ExportFile[]> {
  const found = new Map<string, ExportFile>();
  // The project's copy first: it stays when CapCut's folder is cleaned.
  for (const dir of [projectVideosDir(), capcutExportDir()]) {
    if (!dir) continue;
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const version = exportVersion(name, slug);
      if (version === null || found.has(name)) continue;
      try {
        const info = await stat(join(dir, name));
        const srt = await readFile(captionsPath(join(dir, name)), "utf8").catch(
          () => "",
        );
        const madeFrom = (await readFile(madeFromPath(join(dir, name)), "utf8").catch(() => "")).trim();
        if (info.isFile())
          found.set(name, {
            ...(srt ? { captions: parseSrt(srt) } : {}),
            ...(madeFrom ? { madeFrom } : {}),
            name,
            path: join(dir, name),
            size: info.size,
            modifiedAt: info.mtime.toISOString(),
            version,
            ...exportRange(name, slug),
          });
      } catch {
        // Gone while listing: not an export any more.
      }
    }
  }
  return [...found.values()].sort(
    (a, b) => b.version - a.version || b.modifiedAt.localeCompare(a.modifiedAt),
  );
}

/**
 * Deletes an export by its name — every copy of it (the project's `videos/` and CapCut's folder), or it would come
 * back in the list from the other one. Only a name from the list: a path or another file is never touched.
 */
export async function deleteExport(
  slug: string,
  name: string,
): Promise<boolean> {
  if (exportVersion(name, slug) === null) return false;
  let deleted = false;
  for (const dir of [projectVideosDir(), capcutExportDir()]) {
    if (!dir) continue;
    try {
      await unlink(join(dir, name));
      deleted = true;
      await unlink(captionsPath(join(dir, name))).catch(() => undefined);
      await unlink(madeFromPath(join(dir, name))).catch(() => undefined);
    } catch {
      // Not in this folder.
    }
  }
  return deleted;
}

/** One export by its name (only a name from the list: a path or another file is not found). */
export async function findExport(
  slug: string,
  name: string,
): Promise<ExportFile | null> {
  return (await listExports(slug)).find((file) => file.name === name) ?? null;
}
