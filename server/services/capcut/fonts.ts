import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { dataDir } from "../../env.js";
import { logger } from "../logger.js";
import type { CapcutCatalogItem } from "./catalog-types.js";
import { CAPCUT_CATALOG } from "./catalog.js";

/**
 * CapCut library fonts as files, and what they can write. A font that lacks
 * Vietnamese letters (ơ, ư, ạ, ằ…) shows boxes or a fallback face in the
 * export, so only fonts whose own character map holds every Vietnamese letter
 * are offered for a video's text. The file comes from CapCut's download cache
 * when it has used the font, else from Google Fonts (the Latin library fonts
 * are Google Fonts families); what was found is cached under
 * `<dataDir>/cache/fonts/`.
 */

/** Every letter Vietnamese writes beyond plain ASCII, lower and upper case. */
const VIETNAMESE =
  "ăâđêôơưĂÂĐÊÔƠƯàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵÀẢÃÁẠẰẲẴẮẶẦẨẪẤẬÈẺẼÉẸỀỂỄẾỆÌỈĨÍỊÒỎÕÓỌỒỔỖỐỘỜỞỠỚỢÙỦŨÚỤỪỬỮỨỰỲỶỸÝỴ";
/** Text measured to compare a face's width with the builder's estimate. */
const WIDTH_SAMPLE = "TUẦN ĐẦU TIÊN Danh sách người từng quen 0123";
/** Bump when what's stored per font changes. */
const SUPPORT_VERSION = 2;

export interface FontFace {
  /** Catalog key ("font:Coiny_Regular"). */
  key: string;
  name: string;
  file: string;
  /** Advance width of {@link WIDTH_SAMPLE} in ems — to scale text-width estimates per face. */
  sampleEms: number;
}

export interface FontInfo {
  family: string;
  /** Code points the font draws. */
  covers: (codePoint: number) => boolean;
  /** Advance width of a string, in ems (unknown glyphs count as 0.6). */
  ems: (text: string) => number;
}

/** Reads a TrueType/OpenType file's family name, character map and advance widths. Null when it isn't one. */
export function readFontInfo(buf: Buffer): FontInfo | null {
  if (buf.length < 12) return null;
  const tag = buf.toString("latin1", 0, 4);
  if (!(buf.readUInt32BE(0) === 0x10000 || tag === "OTTO" || tag === "true")) return null;
  const tables: Record<string, number> = {};
  const count = buf.readUInt16BE(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    tables[buf.toString("latin1", at, at + 4)] = buf.readUInt32BE(at + 8);
  }
  if (tables.cmap === undefined || tables.name === undefined) return null;

  // Family name (Windows Unicode records).
  let family = "";
  const nameAt = tables.name;
  const names = buf.readUInt16BE(nameAt + 2);
  const strings = nameAt + buf.readUInt16BE(nameAt + 4);
  for (let i = 0; i < names && !family; i++) {
    const rec = nameAt + 6 + i * 12;
    if (buf.readUInt16BE(rec) !== 3 || buf.readUInt16BE(rec + 6) !== 1) continue;
    const length = buf.readUInt16BE(rec + 8);
    const offset = buf.readUInt16BE(rec + 10);
    family = Buffer.from(buf.subarray(strings + offset, strings + offset + length)).swap16().toString("utf16le");
  }

  // Character map: code point → glyph (formats 4 and 12).
  const glyphs = new Map<number, number>();
  const cmap = tables.cmap;
  const subtables = buf.readUInt16BE(cmap + 2);
  for (let i = 0; i < subtables; i++) {
    const rec = cmap + 4 + i * 8;
    const platform = buf.readUInt16BE(rec);
    if (platform !== 0 && platform !== 3) continue;
    const at = cmap + buf.readUInt32BE(rec + 4);
    const format = buf.readUInt16BE(at);
    if (format === 4) {
      const segX2 = buf.readUInt16BE(at + 6);
      const ends = at + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const ranges = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = buf.readUInt16BE(ends + s * 2);
        const start = buf.readUInt16BE(starts + s * 2);
        const delta = buf.readInt16BE(deltas + s * 2);
        const range = buf.readUInt16BE(ranges + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const mapped = range === 0 ? c : buf.readUInt16BE(ranges + s * 2 + range + (c - start) * 2);
          const glyph = mapped ? (mapped + delta) & 0xffff : 0;
          if (glyph && !glyphs.has(c)) glyphs.set(c, glyph);
        }
      }
    } else if (format === 12) {
      const groups = buf.readUInt32BE(at + 12);
      for (let k = 0; k < groups; k++) {
        const g = at + 16 + k * 12;
        const start = buf.readUInt32BE(g);
        const end = Math.min(buf.readUInt32BE(g + 4), 0x2ffff);
        const first = buf.readUInt32BE(g + 8);
        for (let c = start; c <= end; c++) if (!glyphs.has(c)) glyphs.set(c, first + (c - start));
      }
    }
  }

  // Advance widths (hmtx), in ems.
  const unitsPerEm = tables.head !== undefined ? buf.readUInt16BE(tables.head + 18) : 1000;
  const metrics = tables.hhea !== undefined ? buf.readUInt16BE(tables.hhea + 34) : 0;
  const advance = (glyph: number) => {
    if (tables.hmtx === undefined || metrics === 0) return 0.6;
    const index = Math.min(glyph, metrics - 1);
    return buf.readUInt16BE(tables.hmtx + index * 4) / unitsPerEm;
  };
  return {
    family,
    covers: (codePoint) => glyphs.has(codePoint),
    ems: (text) => {
      let width = 0;
      for (const ch of text.normalize("NFC")) {
        const glyph = glyphs.get(ch.codePointAt(0)!);
        width += glyph === undefined ? 0.6 : advance(glyph);
      }
      return width;
    },
  };
}

/** Whether a font draws every Vietnamese letter. */
export function writesVietnamese(info: FontInfo): boolean {
  return Array.from(VIETNAMESE).every((ch) => info.covers(ch.codePointAt(0)!));
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** "Coiny-Regular" / "Grandstander_Regular" → "coiny" / "grandstander": the family part of a catalog name. */
const familyOf = (name: string) => squash(name.split(/[-_]/)[0] ?? name);

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(path)));
    else if (/\.(ttf|otf)$/i.test(entry.name)) out.push(path);
  }
  return out;
}

/** Font files CapCut has downloaded, by squashed family name. */
async function capcutCachedFonts(): Promise<Map<string, string>> {
  const root =
    process.platform === "win32"
      ? join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "CapCut", "User Data", "Cache", "effect")
      : join(homedir(), "Movies", "CapCut", "User Data", "Cache", "effect");
  const found = new Map<string, string>();
  for (const file of await filesUnder(root)) {
    try {
      const info = readFontInfo(await readFile(file));
      if (info?.family && !found.has(squash(info.family))) found.set(squash(info.family), file);
    } catch {
      // unreadable: skip
    }
  }
  return found;
}

/** "PlayfairDisplay_Bold" → "Playfair Display", "OldStandardTT_Regular" → "Old Standard TT": the family as Google Fonts names it. */
export function googleFamilyOf(name: string): string {
  const head = name.split(/[-_]/)[0] ?? name;
  return head.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

/** The font's weight from its catalog name ("…_Bold" → 700). */
function weightOf(name: string): number | null {
  const style = (name.split(/[-_]/)[1] ?? "").toLowerCase();
  const weights: Record<string, number> = { thin: 100, extralight: 200, light: 300, regular: 400, rg: 400, medium: 500, md: 500, semibold: 600, bold: 700, extrabold: 800, black: 900, blk: 900, heavy: 900 };
  return Object.entries(weights).find(([word]) => style.startsWith(word))?.[1] ?? null;
}

/**
 * The family's file from Google Fonts (its CSS API names a TrueType file when
 * the client isn't a browser), saved under `dir`; null when Google has none.
 */
async function googleFont(name: string, dir: string): Promise<string | null> {
  const family = googleFamilyOf(name);
  const weight = weightOf(name);
  const urls = [
    ...(weight && weight !== 400 ? [`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}`] : []),
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}`,
  ];
  for (const url of urls) {
    const css = await fetch(url, { headers: { "User-Agent": "sunbee-studio" } }).catch(() => null);
    if (!css?.ok) continue;
    const src = /url\((https:[^)]+\.(?:ttf|otf))\)/i.exec(await css.text())?.[1];
    if (!src) continue;
    const file = await fetch(src).catch(() => null);
    if (!file?.ok) continue;
    const path = join(dir, `${squash(name)}${src.match(/\.(ttf|otf)$/i)![0].toLowerCase()}`);
    await writeFile(path, Buffer.from(await file.arrayBuffer()));
    return path;
  }
  return null;
}

/** A font that couldn't be found is looked for again after this long. */
const RETRY_MISSING_MS = 7 * 24 * 3600 * 1000;

interface SupportCache {
  version: number;
  fonts: Record<string, { file: string | null; vietnamese: boolean; sampleEms: number; checkedAt?: number }>;
}

let pending: Promise<FontFace[]> | null = null;

/**
 * The catalog's fonts that write Vietnamese, with their files. Latin-named
 * fonts only (the CJK library fonts are Chinese faces). Looked up once, then
 * read from the cache; a font that couldn't be found is retried next time.
 */
export function vietnameseFonts(): Promise<FontFace[]> {
  pending ??= findVietnameseFonts().finally(() => {
    pending = null;
  });
  return pending;
}

async function findVietnameseFonts(): Promise<FontFace[]> {
  const dir = join(dataDir(), "cache", "fonts");
  await mkdir(dir, { recursive: true });
  const cacheFile = join(dir, "support.json");
  let cache: SupportCache = { version: SUPPORT_VERSION, fonts: {} };
  try {
    const read = JSON.parse(await readFile(cacheFile, "utf8")) as SupportCache;
    if (read.version === SUPPORT_VERSION) cache = read;
  } catch {
    // first run
  }
  const latin = CAPCUT_CATALOG.fonts.filter((font: CapcutCatalogItem) => /^[\x20-\x7e]+$/.test(font.name));
  let cached: Map<string, string> | null = null;
  let changed = false;
  for (const font of latin) {
    const known = cache.fonts[font.key];
    if (known && (known.file ? existsSync(known.file) : Date.now() - (known.checkedAt ?? 0) < RETRY_MISSING_MS)) continue;
    cached ??= await capcutCachedFonts();
    const family = familyOf(font.name);
    const inCapcut = cached.get(squash(font.name)) ?? cached.get(family) ?? [...cached].find(([name]) => name.startsWith(family))?.[1];
    const file = inCapcut ?? (await googleFont(font.name, dir).catch(() => null));
    let vietnamese = false;
    let sampleEms = 0;
    if (file) {
      const info = readFontInfo(await readFile(file));
      vietnamese = info ? writesVietnamese(info) : false;
      sampleEms = info ? info.ems(WIDTH_SAMPLE) : 0;
    }
    // Not found: remembered as such, looked for again after RETRY_MISSING_MS.
    cache.fonts[font.key] = { file, vietnamese, sampleEms, checkedAt: Date.now() };
    changed = true;
  }
  if (changed) {
    await writeFile(cacheFile, JSON.stringify(cache, null, 1));
    logger.info("capcut fonts", { checked: Object.keys(cache.fonts).length, vietnamese: Object.values(cache.fonts).filter((f) => f.vietnamese).length });
  }
  return latin
    .filter((font) => cache.fonts[font.key]?.vietnamese)
    .map((font) => ({ key: font.key, name: font.name, file: cache.fonts[font.key]!.file!, sampleEms: cache.fonts[font.key]!.sampleEms }));
}

/** {@link WIDTH_SAMPLE} as the builder's width estimate measures it, to scale per face. */
export const FONT_WIDTH_SAMPLE = WIDTH_SAMPLE;
