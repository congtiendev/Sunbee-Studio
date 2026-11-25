import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../../env.js";
import { defaultCapcutDraftsRoot } from "../../services/capcut/paths.js";
import { logger } from "../../services/logger.js";
import { listCapcutDrafts, pullFromCapcut } from "./overrides-service.js";

/**
 * A video's CapCut projects are versions: each export is the next number (V1, V2, V3… — in the project's name),
 * and once it's written the older projects of the same video go, so CapCut's list holds one project per video —
 * the user's rule: "mỗi lần xuất version mới thì xóa version cũ đi".
 *
 * An older project someone changed by hand in CapCut (a change Sunbee can read back: a trim, a removed clip, a
 * sound, a text edit…) is kept and named in the export's note — those changes would be lost otherwise; pull them
 * in Step 3, then the next export removes it.
 */

/** Whether CapCut is running (a ".locked" project is only really open then — the mark can outlive a crash). */
export function capcutRunning(): boolean {
  try {
    const out =
      process.platform === "win32"
        ? spawnSync("tasklist", ["/FI", "IMAGENAME eq CapCut.exe", "/NH"], { encoding: "utf8" }).stdout
        : spawnSync("pgrep", ["-x", "CapCut"], { encoding: "utf8" }).stdout;
    return /capcut/i.test(out ?? "");
  } catch {
    return true; // can't tell: be careful
  }
}

/** The last version number given to each video's export (kept in the data dir, not the cache: numbers never repeat). */
const versionsFile = () => join(dataDir(), "capcut-versions.json");

async function readVersions(): Promise<Record<string, number>> {
  try {
    return JSON.parse(await readFile(versionsFile(), "utf8")) as Record<string, number>;
  } catch {
    return {};
  }
}

/** The next version number of a video's export: one past the last given (or past any "V<n>_…" project still there). */
export async function nextDraftVersion(videoId: string): Promise<number> {
  const versions = await readVersions();
  const named = (await listCapcutDrafts(videoId)).map((d) => Number(/^V(\d+)_/.exec(d.folderName)?.[1] ?? 0));
  return Math.max(versions[videoId] ?? 0, ...named) + 1;
}

/** Records that a video's export got this version number. */
export async function recordDraftVersion(videoId: string, version: number): Promise<void> {
  const versions = await readVersions();
  versions[videoId] = Math.max(versions[videoId] ?? 0, version);
  await mkdir(dirname(versionsFile()), { recursive: true });
  await writeFile(versionsFile(), JSON.stringify(versions, null, 2));
}

/**
 * Removes the video's CapCut projects other than `keep` (the one just written), except those with hand changes
 * not to lose. Never throws: what it couldn't remove (CapCut has it open, say) is reported.
 */
export async function removeOlderDrafts(videoId: string, keep: string): Promise<{ removed: string[]; kept: string[] }> {
  const root = defaultCapcutDraftsRoot();
  const removed: string[] = [];
  const kept: string[] = [];
  if (!root || !existsSync(root)) return { removed, kept };
  const capcutOpen = capcutRunning();
  // This video's versions: those whose sync record names it, and the remains of one of its versions that lost the
  // record ("V1_canh1-5_<the same video>"): same name after the version.
  const sameVideo = /^V\d+_(?:canh\d+-\d+_)?(.+)$/.exec(keep)?.[1];
  const leftovers = sameVideo
    ? (await readdir(root, { withFileTypes: true }))
        .filter((e) => e.isDirectory() && e.name !== keep && /^V\d+_/.test(e.name) && /^V\d+_(?:canh\d+-\d+_)?(.+)$/.exec(e.name)?.[1] === sameVideo)
        .map((e) => ({ folderName: e.name, savedAt: null as string | null }))
    : [];
  const drafts = [...(await listCapcutDrafts(videoId)), ...leftovers].filter(
    (d, i, all) => all.findIndex((o) => o.folderName === d.folderName) === i,
  );
  for (const draft of drafts) {
    if (draft.folderName === keep) continue;
    // RULE: never touch a project CapCut has open (it marks it with ".locked"): deleting under it breaks the
    // project the person is looking at — what happened to V1 on 20/11/2026.
    if (capcutOpen && existsSync(join(root, draft.folderName, ".locked"))) {
      kept.push(draft.folderName);
      continue;
    }
    // Opened and changed in CapCut in a way Sunbee can read back: keep it until those changes are pulled in.
    if (draft.savedAt) {
      const changes = await pullFromCapcut(videoId, draft.folderName)
        .then((pull) => pull.changes.length)
        .catch(() => 0);
      if (changes > 0) {
        kept.push(draft.folderName);
        continue;
      }
    }
    try {
      await rm(join(root, draft.folderName), { recursive: true, force: true });
      removed.push(draft.folderName);
    } catch (err) {
      logger.warn("remove old capcut draft", { folder: draft.folderName, error: err instanceof Error ? err.message : String(err) });
      kept.push(draft.folderName);
    }
  }
  return { removed, kept };
}
