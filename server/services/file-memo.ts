import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../env.js";

/**
 * What was measured about a file (a picture's brightness, a voice's loudness, where it pauses) depends only on
 * its bytes, so the answer is kept on disk beside the caches, keyed by the file's path, size and modified time:
 * a restarted server — or a plan built again after an edit — doesn't run ffmpeg over every file once more.
 *
 * `keep` says whether a result is worth saving (a failed measurement isn't: the file may be fixed, ffmpeg may
 * be back). The value must survive JSON.
 */
export async function fileMemo<T>(
  namespace: string,
  path: string,
  extra: string,
  compute: () => Promise<T>,
  keep: (value: T) => boolean = () => true,
): Promise<T> {
  const info = await stat(path).catch(() => null);
  if (!info) return compute();
  const id = createHash("sha1").update(`${path}|${info.size}|${info.mtimeMs}|${extra}`).digest("hex").slice(0, 24);
  const file = join(dataDir(), "cache", "analysis", namespace, `${id}.json`);
  try {
    return (JSON.parse(await readFile(file, "utf8")) as { value: T }).value;
  } catch {
    // not measured yet (or an unreadable note): measure now
  }
  const value = await compute();
  if (keep(value)) {
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ value }));
    } catch {
      // the note is only a shortcut
    }
  }
  return value;
}
