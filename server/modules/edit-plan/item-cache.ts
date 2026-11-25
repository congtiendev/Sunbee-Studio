import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../../env.js";
import { isFreshBuild } from "./fresh-build.js";

/**
 * A cache of AI answers kept per item (a scene, a text), not per whole video: a rebuild after a scene was added
 * or changed asks the AI only about what's new, and every scene already built keeps its answer. One JSON map per
 * kind in `data/cache/<dir>/items.json`, keyed by a hash of everything the AI saw for that item.
 */

export const itemKey = (value: unknown): string => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 20);

const fileOf = (dir: string) => join(dataDir(), "cache", dir, "items.json");

async function readRaw<T>(dir: string): Promise<Record<string, T>> {
  try {
    return JSON.parse(await readFile(fileOf(dir), "utf8")) as Record<string, T>;
  } catch {
    return {};
  }
}

/** What the cache holds; nothing in a fresh build (every item is asked again — the answers are saved over the old ones). */
export async function readItemCache<T>(dir: string): Promise<Record<string, T>> {
  return isFreshBuild() ? {} : readRaw<T>(dir);
}

/** Adds answers to the cache (re-read first, so a build running at the same time doesn't lose its own). */
export async function addToItemCache<T>(dir: string, added: Record<string, T>): Promise<void> {
  if (Object.keys(added).length === 0) return;
  const file = fileOf(dir);
  const merged = { ...(await readRaw<T>(dir)), ...added };
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(merged));
}
