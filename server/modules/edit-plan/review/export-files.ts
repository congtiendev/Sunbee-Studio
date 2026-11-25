import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { versionedDraftName } from "../../../services/capcut/paths.js";
import {
  capcutExportDir,
  projectVideosDir,
} from "../../../services/capcut/video-sync.js";

/**
 * The videos a person exported from CapCut for a video of the studio: CapCut names an export after its project
 * ("V17_canh1-10_<video name>.mp4", `versionedDraftName`), and Sunbee copies them into the project's `videos/` folder.
 * The AI's look at an exported video (`export-review.ts`) takes one of these.
 */

export interface ExportFile {
  /** The file's name: what the user picks and the server resolves (never a path from the client). */
  name: string;
  path: string;
  size: number;
  modifiedAt: string;
  /** The V<n> of the project it was exported from. */
  version: number;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The part of an export's name that is the video's: "v4-neu-lich-su-tinh-duc-cua-mo". */
export function exportSlug(timelineName: string): string {
  return versionedDraftName(timelineName, 0).replace(/^V0_/, "");
}

/** The version number when `fileName` is an export of the video with this slug; null when it isn't. */
export function exportVersion(fileName: string, slug: string): number | null {
  const m = new RegExp(
    `^V(\\d+)(?:_canh\\d+-\\d+)?_${escapeRegex(slug)}\\.mp4$`,
    "i",
  ).exec(fileName);
  return m ? Number(m[1]) : null;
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
        if (info.isFile())
          found.set(name, {
            name,
            path: join(dir, name),
            size: info.size,
            modifiedAt: info.mtime.toISOString(),
            version,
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

/** One export by its name (only a name from the list: a path or another file is not found). */
export async function findExport(
  slug: string,
  name: string,
): Promise<ExportFile | null> {
  return (await listExports(slug)).find((file) => file.name === name) ?? null;
}
