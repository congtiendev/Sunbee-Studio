import { existsSync } from "node:fs";
import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { logger } from "../../services/logger.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- CapCut's JSON is read and written as it is
type Obj = Record<string, any>;

/** Files of a project that may name its folder: CapCut's JSON and its copies (`.tmp`, `.bak`), Sunbee's sync map. */
const TEXT_FILE = /\.(json|tmp|bak)$/i;
/** Larger files are not read for paths (a timeline is ~1 MB). */
const MAX_TEXT_BYTES = 64 * 1024 * 1024;

const forward = (path: string) => path.replaceAll("\\", "/");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The ways a folder's path is written in CapCut's files: with forward slashes, and with backslashes escaped in JSON. */
function pathForms(path: string): string[] {
  const back = forward(path).replaceAll("/", "\\");
  return [forward(path), JSON.stringify(back).slice(1, -1)];
}

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(
    () => [],
  )) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(path)));
    else if (TEXT_FILE.test(entry.name)) out.push(path);
  }
  return out;
}

/**
 * Renames a CapCut PC project (4/12/2026, the user: "rename the project, in CapCut too"), as CapCut keeps a project's
 * folder named as the project: the folder, every path to it in the project's files (CapCut's timelines write
 * `##_draftpath_placeholder_…##` but its meta, older copies and Sunbee's sync map hold the folder's full path), CapCut's
 * name for it (`draft_meta_info.json` → `draft_name`) and its entry in CapCut's list of projects (`root_meta_info.json`).
 * CapCut must not be running: it keeps that list in memory and writes it back. Throws when the folder can't be renamed
 * (a file held open); after that, a file that can't be rewritten is only logged.
 */
export async function renameCapcutProject(
  root: string,
  from: string,
  to: string,
  name: string,
): Promise<void> {
  await rename(from, to);
  const pairs = pathForms(from).map(
    (form, i) =>
      [new RegExp(escape(form), "gi"), pathForms(to)[i]!] as [RegExp, string],
  );
  for (const file of await filesUnder(to)) {
    try {
      if ((await stat(file)).size > MAX_TEXT_BYTES) continue;
      const text = await readFile(file, "utf8");
      let next = text;
      for (const [pattern, value] of pairs)
        next = next.replace(pattern, () => value);
      if (next !== text) await writeFile(file, next, "utf8");
    } catch (error) {
      logger.warn("capcut rename: file not rewritten", { file, error });
    }
  }
  // CapCut's name for the project.
  const metaFile = join(to, "draft_meta_info.json");
  try {
    const meta = JSON.parse(await readFile(metaFile, "utf8")) as Obj;
    meta.draft_name = name;
    meta.draft_fold_path = forward(to);
    await writeFile(metaFile, JSON.stringify(meta), "utf8");
  } catch (error) {
    logger.warn("capcut rename: meta not rewritten", { error });
  }
  // CapCut's list of projects.
  const listFile = join(root, "root_meta_info.json");
  if (!existsSync(listFile)) return;
  try {
    const list = JSON.parse(await readFile(listFile, "utf8")) as Obj;
    const old = forward(from).toLowerCase();
    let changed = false;
    for (const entry of (list.all_draft_store as Obj[] | undefined) ?? []) {
      if (forward(String(entry.draft_fold_path ?? "")).toLowerCase() !== old)
        continue;
      for (const key of ["draft_fold_path", "draft_json_file", "draft_cover"])
        if (typeof entry[key] === "string")
          entry[key] = forward(entry[key]).replace(
            new RegExp(`^${escape(forward(from))}`, "i"),
            forward(to),
          );
      entry.draft_name = name;
      changed = true;
    }
    if (changed) await writeFile(listFile, JSON.stringify(list), "utf8");
  } catch (error) {
    logger.warn("capcut rename: list not rewritten", { error });
  }
}
