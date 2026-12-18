import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import type { SystemSound, SystemSoundCategory, SystemSoundLibrary } from "../../../../shared/types.js";
import { dataDir } from "../../../env.js";

/**
 * Sunbee's own system sound library: sound files that live on this machine
 * under `<dataDir>/system-sounds/<category>/`, described by
 * `<dataDir>/system-sounds/catalog.json` (written when the library is
 * imported — the files are too large to ship in the repo). Users browse and
 * preview it directly, and save single sounds into their own library.
 * No catalog file means an empty library — never an error.
 */

/** A catalog entry as stored on disk — `file`/`mime` stay server-side. */
interface CatalogSound extends SystemSound {
  /** Path relative to the system-sounds folder, e.g. `whoosh/deep-woosh.mp3`. */
  file: string;
  mime: string;
}

interface Catalog {
  license: string;
  categories: SystemSoundCategory[];
  sounds: CatalogSound[];
}

function rootDir(): string {
  return join(dataDir(), "system-sounds");
}

let cached: { catalog: Catalog; mtimeMs: number } | null = null;

function load(): Catalog | null {
  const path = join(rootDir(), "catalog.json");
  if (!existsSync(path)) return null;
  // Re-read when the catalog is re-imported while the server runs.
  const { mtimeMs } = statSync(path);
  if (cached?.mtimeMs !== mtimeMs) {
    cached = { catalog: JSON.parse(readFileSync(path, "utf-8")) as Catalog, mtimeMs };
  }
  return cached.catalog;
}

export function getSystemSoundLibrary(): SystemSoundLibrary {
  const catalog = load();
  if (!catalog) return { license: "", categories: [], sounds: [] };
  // List sounds in the categories' own order (whooshes first, music last), then by name.
  const order = new Map(catalog.categories.map((c, index) => [c.id, index]));
  const sounds = catalog.sounds
    .map(({ id, name, category, duration, tags, use, heard }) => ({ id, name, category, duration, tags, ...(use ? { use } : {}), ...(heard?.length ? { heard } : {}) }))
    .sort(
      (a, b) =>
        (order.get(a.category) ?? Infinity) - (order.get(b.category) ?? Infinity) ||
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
    );
  return { license: catalog.license, categories: catalog.categories, sounds };
}

export function findSystemSound(id: string): (CatalogSound & { categoryTitle: string }) | null {
  const catalog = load();
  const sound = catalog?.sounds.find((s) => s.id === id);
  if (!catalog || !sound) return null;
  const categoryTitle = catalog.categories.find((c) => c.id === sound.category)?.title ?? sound.category;
  return { ...sound, categoryTitle };
}

/** Absolute path of a catalog sound's file, refusing anything that escapes the system-sounds folder. */
export function systemSoundPath(sound: CatalogSound): string {
  const root = resolve(rootDir());
  const path = resolve(root, sound.file);
  if (!path.startsWith(root + sep)) throw new Error(`Đường dẫn âm thanh không hợp lệ: ${sound.file}`);
  return path;
}

// ---------- editing the library (admin) ----------

/** What a person can add: audio files only. */
const UPLOAD_TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};

/** The catalog as it is on disk now, to change and write back (never the memoized copy). */
function readForEdit(): Catalog {
  const path = join(rootDir(), "catalog.json");
  if (!existsSync(path)) return { license: "", categories: [], sounds: [] };
  return JSON.parse(readFileSync(path, "utf-8")) as Catalog;
}

/** Writes the catalog whole (a temp file, then renamed over it: a crash never leaves half a catalog). */
function writeCatalog(catalog: Catalog): void {
  for (const category of catalog.categories) {
    category.count = catalog.sounds.filter((s) => s.category === category.id).length;
  }
  mkdirSync(rootDir(), { recursive: true });
  const path = join(rootDir(), "catalog.json");
  const temp = `${path}.tmp`;
  writeFileSync(temp, JSON.stringify(catalog, null, 2));
  renameSync(temp, path);
  cached = null;
}

function toPublic(sound: CatalogSound): SystemSound {
  const { id, name, category, duration, tags } = sound;
  return { id, name, category, duration, tags };
}

/** Changes a sound's name. Its id stays, so edits and picks that point at it keep working. */
export function renameSystemSound(id: string, name: string): SystemSound {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) throw new Error("Tên âm thanh không được để trống.");
  if (clean.length > 120) throw new Error("Tên âm thanh quá dài (tối đa 120 ký tự).");
  const catalog = readForEdit();
  const sound = catalog.sounds.find((s) => s.id === id);
  if (!sound) throw new Error("Không tìm thấy âm thanh.");
  sound.name = clean;
  writeCatalog(catalog);
  return toPublic(sound);
}

/** Removes a sound from the library and deletes its file. (Copies users saved into their own library stay.) */
export function deleteSystemSound(id: string): void {
  const catalog = readForEdit();
  const sound = catalog.sounds.find((s) => s.id === id);
  if (!sound) throw new Error("Không tìm thấy âm thanh.");
  const file = systemSoundPath(sound);
  catalog.sounds = catalog.sounds.filter((s) => s.id !== id);
  writeCatalog(catalog);
  try {
    unlinkSync(file);
  } catch {
    // already gone: the catalog is what matters
  }
}

function slugOf(text: string): string {
  const slug = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "sound";
}

/**
 * Adds an uploaded audio file to a category. The file is laid down first so `measure` (ffprobe, by the
 * caller) can read its length; a file that can't be read is removed again.
 */
export async function addSystemSound(input: {
  category: string;
  name: string;
  filename: string;
  data: Buffer;
  measure: (path: string) => Promise<number | undefined>;
  /** Tags and the "Dùng khi …" line for a track added by a script (the upload form sets neither: its tag is "tải lên"). */
  tags?: string[];
  use?: string;
}): Promise<SystemSound> {
  const ext = extname(input.filename).toLowerCase();
  const mime = UPLOAD_TYPES[ext];
  if (!mime) throw new Error("Chỉ nhận file âm thanh: mp3, wav, m4a, aac, ogg, flac.");
  const catalog = readForEdit();
  if (!catalog.categories.some((c) => c.id === input.category)) throw new Error("Nhóm âm thanh không tồn tại.");
  const name = input.name.trim().replace(/\s+/g, " ") || input.filename.replace(/\.[^.]+$/, "");
  const taken = new Set(catalog.sounds.map((s) => s.id));
  const base = slugOf(name);
  let slug = base;
  for (let n = 2; taken.has(`${input.category}:${slug}`) || existsSync(join(rootDir(), input.category, `${slug}${ext}`)); n++) slug = `${base}-${n}`;
  const file = `${input.category}/${slug}${ext}`;
  const full = resolve(rootDir(), file);
  mkdirSync(resolve(rootDir(), input.category), { recursive: true });
  writeFileSync(full, input.data);
  const duration = await input.measure(full).catch(() => undefined);
  if (!duration) {
    unlinkSync(full);
    throw new Error("Không đọc được file âm thanh này.");
  }
  // Read again: another change may have landed while the file was measured.
  const fresh = readForEdit();
  const sound: CatalogSound = { id: `${input.category}:${slug}`, name, category: input.category, file, mime, duration: Math.round(duration * 10) / 10, tags: input.tags?.length ? input.tags : ["tải lên"], ...(input.use ? { use: input.use } : {}) };
  fresh.sounds.push(sound);
  writeCatalog(fresh);
  return toPublic(sound);
}
