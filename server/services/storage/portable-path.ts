import path from "node:path";
import { dataDir, isInsideDir } from "../../env.js";

/**
 * Paths kept in the database are relative to `data/` and written with "/" ("system-sounds/comedy/x.mp3"), so a
 * database copied to another machine (another drive, another OS, another checkout) needs no path rewrite.
 * A path outside `data/` stays absolute. Old rows hold absolute paths of the machine that wrote them
 * ("D:\Projects\Sunbee-Studio\data\…", "/home/…/Sunbee-Studio/data/…"): they are read as if relative.
 */

/** What follows "…/Sunbee-Studio/data/" (or "…/data/" when the checkout is named otherwise) in a foreign absolute path. */
const FOREIGN_DATA = /^(?:[A-Za-z]:)?\/(?:.*?\/)?(?:Sunbee-Studio\/)?data\/(.+)$/i;

/** Where a path goes in the database. */
export function storedPath(file: string): string {
  const abs = path.isAbsolute(file) || /^[A-Za-z]:[\\/]/.test(file);
  if (!abs) return file.replace(/\\/g, "/");
  if (isInsideDir(file, dataDir())) return path.relative(dataDir(), file).split(path.sep).join("/");
  // An absolute path of another machine's data folder (a plan or an old row carried over).
  const foreign = FOREIGN_DATA.exec(file.replace(/\\/g, "/"));
  return foreign ? foreign[1] : file;
}

/** The file on this machine for a path read from the database. */
export function loadedPath(stored: string): string {
  const slashed = stored.replace(/\\/g, "/");
  if (!/^(?:[A-Za-z]:)?\//.test(slashed)) return path.join(dataDir(), slashed);
  if (isInsideDir(stored, dataDir())) return path.resolve(stored);
  const foreign = FOREIGN_DATA.exec(slashed);
  return foreign ? path.join(dataDir(), foreign[1]) : stored;
}

/** The same JSON text with every "path" property turned by `convert` (an edit operation names its sound that way). */
export function mapJsonPaths(json: string, convert: (file: string) => string): string {
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, key === "path" && typeof item === "string" ? convert(item) : walk(item)]),
      );
    }
    return value;
  };
  return JSON.stringify(walk(JSON.parse(json)));
}
