/**
 * Learns CapCut's ready-made video covers ("Thiết kế ảnh bìa" → Mẫu → Ảnh bìa video) as Sunbee cover styles
 * (4/12/2026, the user: "go into CapCut, learn its templates and clone them").
 *
 * CapCut's cover designer is a web page inside CapCut PC; every template it shows is kept in that page's own
 * IndexedDB on this PC (`%LOCALAPPDATA%/CapCut/User Data/CEF/Cache/IndexedDB/https_www.capcut.com_0.indexeddb.leveldb`).
 * This script only reads that local copy (LevelDB log + tables, Snappy blocks, V8-serialised values) — it never calls
 * CapCut's API. Scroll the template list in CapCut first to have more of them kept.
 *
 * Every template's text layers become a style line: place (the layer tree's transforms composed), size, colour,
 * outline, shadow, glow, letter spacing, capitals, italic, rotation and the template's own words as the sample. A
 * font is kept when it writes every Vietnamese letter (its file: CapCut PC's cache, else the template's public font
 * file, kept in `data/cache/cover-fonts/<id>/` for the page's preview and the draft); else the Vietnamese font of the
 * same look stands in (`STAND_IN`). Templates whose words sit on shapes or text boxes are left out (the words alone
 * would not be the design), as are look-alikes. Each style is grouped by its design (`CoverStyleGroup`): the font of
 * its main line and its effects, never its words.
 *
 *   npx tsx scripts/import-capcut-cover-styles.ts [--db <leveldb dir>]
 *
 * Writes `shared/cover-capcut-styles.ts` (generated — rerun, don't edit).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { deserialize } from "node:v8";
import JSZip from "jszip";
import { dataDir } from "../server/env.js";
import { cachedFontFile } from "../server/modules/capcut-templates/draft-writer.js";
import {
  readFontInfo,
  writesVietnamese,
} from "../server/services/capcut/fonts.js";

// CapCut's template data is untyped JSON read field by field.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const DB =
  arg("--db") ??
  join(
    process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
    "CapCut",
    "User Data",
    "CEF",
    "Cache",
    "IndexedDB",
    "https_www.capcut.com_0.indexeddb.leveldb",
  );
const OUT = join(import.meta.dirname, "..", "shared", "cover-capcut-styles.ts");
const FONT_DIR = join(dataDir(), "cache", "cover-fonts");

// ---------------------------------------------------------------- LevelDB (read only)

function varint(b: Buffer, p: number): [number, number] {
  let r = 0;
  let s = 0;
  let x: number;
  do {
    x = b[p++]!;
    r += (x & 0x7f) * 2 ** s;
    s += 7;
  } while (x & 0x80);
  return [r, p];
}

function snappy(src: Buffer): Buffer {
  let [len, p] = varint(src, 0);
  const out = Buffer.alloc(len);
  let o = 0;
  while (p < src.length) {
    const tag = src[p++]!;
    const t = tag & 3;
    if (t === 0) {
      len = tag >> 2;
      if (len >= 60) {
        const n = len - 59;
        len = 0;
        for (let i = 0; i < n; i++) len |= src[p++]! << (8 * i);
      }
      len += 1;
      src.copy(out, o, p, p + len);
      o += len;
      p += len;
      continue;
    }
    let off: number;
    if (t === 1) {
      len = ((tag >> 2) & 7) + 4;
      off = ((tag >> 5) << 8) | src[p++]!;
    } else if (t === 2) {
      len = (tag >> 2) + 1;
      off = src.readUInt16LE(p);
      p += 2;
    } else {
      len = (tag >> 2) + 1;
      off = src.readUInt32LE(p);
      p += 4;
    }
    for (let i = 0; i < len; i++, o++) out[o] = out[o - off]!;
  }
  return out;
}

function blockEntries(b: Buffer): { key: Buffer; val: Buffer }[] {
  const n = b.readUInt32LE(b.length - 4);
  const end = b.length - 4 - 4 * n;
  let p = 0;
  let key = Buffer.alloc(0);
  const res: { key: Buffer; val: Buffer }[] = [];
  while (p < end) {
    let shared: number, own: number, vlen: number;
    [shared, p] = varint(b, p);
    [own, p] = varint(b, p);
    [vlen, p] = varint(b, p);
    key = Buffer.concat([key.subarray(0, shared), b.subarray(p, p + own)]);
    p += own;
    res.push({ key, val: b.subarray(p, p + vlen) });
    p += vlen;
  }
  return res;
}

/** Every value written to the database (tables first, then the log: later writes win). */
function leveldbValues(dir: string): Buffer[] {
  const values: Buffer[] = [];
  // Only the data files (LOCK is held by CapCut while it runs).
  const files = readdirSync(dir)
    .filter((n) => /\.(ldb|log)$/.test(n))
    .sort((a, b) => Number(/\.log$/.test(a)) - Number(/\.log$/.test(b)));
  for (const name of files) {
    const f = readFileSync(join(dir, name));
    if (name.endsWith(".ldb")) {
      const block = (off: number, size: number) =>
        f[off + size] === 1
          ? snappy(f.subarray(off, off + size))
          : f.subarray(off, off + size);
      const foot = f.subarray(f.length - 48);
      // Footer: meta-index handle, then the index block's handle.
      let p = varint(foot, varint(foot, 0)[1])[1];
      const [io, at] = varint(foot, p);
      p = at;
      const [is] = varint(foot, p);
      for (const e of blockEntries(block(io, is))) {
        const [off, q] = varint(e.val, 0);
        const [size] = varint(e.val, q);
        for (const d of blockEntries(block(off, size)))
          if (d.key.length >= 8 && d.key[d.key.length - 8] === 1)
            values.push(d.val);
      }
    } else if (name.endsWith(".log")) {
      const BLOCK = 32768;
      const records: Buffer[] = [];
      let parts: Buffer[] = [];
      for (let b = 0; b < f.length; b += BLOCK) {
        let p = b;
        while (p + 7 <= Math.min(b + BLOCK, f.length)) {
          const len = f.readUInt16LE(p + 4);
          const type = f[p + 6];
          if (!len && !type) break;
          const d = f.subarray(p + 7, p + 7 + len);
          if (type === 1) records.push(d);
          else if (type === 2) parts = [d];
          else if (type === 3) parts.push(d);
          else if (type === 4) records.push(Buffer.concat([...parts, d]));
          p += 7 + len;
        }
      }
      for (const r of records) {
        let p = 12;
        const count = r.readUInt32LE(8);
        for (let i = 0; i < count && p < r.length; i++) {
          const type = r[p++];
          let len: number;
          [len, p] = varint(r, p);
          p += len;
          if (type !== 1) continue;
          [len, p] = varint(r, p);
          values.push(r.subarray(p, p + len));
          p += len;
        }
      }
    }
  }
  return values;
}

/** The cover templates the designer kept (V8-serialised inside Blink's envelope). */
function templates(dir: string): Obj[] {
  const found: Obj[] = [];
  for (const val of leveldbValues(dir)) {
    for (let s = 0; s < Math.min(val.length - 1, 48); s++) {
      if (val[s] !== 0xff || val[s + 1] !== 0x0f) continue;
      try {
        const obj = deserialize(val.subarray(s)) as Obj;
        if (obj?.templateData?.layer_group) found.push(obj);
      } catch {
        // not a value of this kind
      }
      break;
    }
  }
  return found;
}

// ---------------------------------------------------------------- fonts

/** What a font looks like: decides the stand-in and the style's group. */
type FontKind =
  "plain" | "heavy" | "condensed" | "serif" | "script" | "italic" | "tech";

/** Vietnamese-writing fonts the templates use, by name, and their look. */
const VIETNAMESE_KIND: Record<string, FontKind> = {
  "WorkSans-Medium": "plain",
  "SpaceGrotesk-Medium": "tech",
  "RandomGrotesque-StdMd": "plain",
  "RandomGrotesque-StdBd": "plain",
  "RandomGrotesque-Book": "plain",
  "Fraunces-Black": "serif",
  "Fraunces-SemiBold": "serif",
  "Fraunces-Thin": "serif",
  "Pinyon Script-Regular": "script",
  Anton: "condensed",
  "Playfair Display-Regular": "serif",
  "PlayfairDisplay-Italic": "serif",
  "PlayfairDisplay-Bold": "serif",
  "Inter-SemiBold": "plain",
  "Inter-Black": "heavy",
  Classic: "plain",
  "Montserrat-ExtraBold": "heavy",
  "Montserrat-SemiBold": "plain",
  "Montserrat-Black": "heavy",
  "Montserrat-Rg": "plain",
  Montserrat: "plain",
  "WixMadeforText-Rg": "plain",
  "WixMadeforDisplay-Bd": "plain",
  "WixMadeforDisplay-SB": "plain",
  "Bungee-Regular": "heavy",
  "PublicSans-Italic": "italic",
  "PublicSans-Regular": "plain",
  "Pacifico-Regular": "script",
  "Newsreader 72pt-Md": "serif",
  "Newsreader 72pt-SBIt": "serif",
  "Clear Sans-Bold": "plain",
  "Clear Sans-Regular": "plain",
  "WorkSans-BlackItalic": "italic",
  "WorkSans-Black": "heavy",
  "ZYLAA Flechazo": "tech",
  "Readex Pro-Bold": "plain",
  "Carattere-Regular": "script",
  "Roboto-BlkCn": "condensed",
  "Alata-Regular": "plain",
  "Black Ops One-Regular": "tech",
  "NotoSerif-Regular": "serif",
  "AlegreyaSans-Bold": "plain",
  "Asap-Light": "plain",
  "AsapExpanded-Regular": "plain",
  "IBMPlexSans-Bold": "plain",
  "OpenSans-Semibold": "plain",
  "Bangers-Regular": "condensed",
  AlfaSlabOne: "heavy",
};

/** A font without Vietnamese letters → the Vietnamese font of the same look (each one looked at side by side). */
const STAND_IN: Record<string, string> = {
  "ZY Earnest": "WorkSans-Medium",
  "NT Somic-Bold": "Montserrat-ExtraBold",
  "Rubik-Bold": "Montserrat-ExtraBold",
  "NT Somic-Medium": "Montserrat",
  HelveticaNeueLTPro55Roman: "WorkSans-Medium",
  "ZY Classical": "Montserrat-Black",
  "ZY Energy": "Montserrat-ExtraBold",
  "Gloock-Regular": "Playfair Display-Regular",
  "Basically A Mono-SemiBold": "SpaceGrotesk-Medium",
  Constane: "Pinyon Script-Regular",
  "ZY Bless": "Montserrat-Black",
  serif: "Fraunces-SemiBold",
  Thesignature: "Pinyon Script-Regular",
  "ZY Fabulous": "Montserrat-ExtraBold",
  "Moche-Regular": "AsapExpanded-Regular",
  "Poppins-Bold": "Montserrat-ExtraBold",
  "ZY Amity": "Montserrat-ExtraBold",
  "Basically A Mono-Regular": "SpaceGrotesk-Medium",
  "Yellowtail-Regular": "Pacifico-Regular",
  "Parisienne-Regular": "Carattere-Regular",
  "ZY Elegant": "Montserrat-ExtraBold",
  "Bebas Neue-Regular": "Anton",
  Shrikhand: "WorkSans-BlackItalic",
  "HelveticaNeueLTPro75-Bd": "Inter-SemiBold",
  "Hubot-Sans-SemiBold Wide": "Montserrat-SemiBold",
  "ZY Flexible": "Montserrat-ExtraBold",
  "ZY Flourishing-Italic": "WorkSans-BlackItalic",
  "SquadaOne-Regular": "Roboto-BlkCn",
  HeyAugust: "Pacifico-Regular",
  "ZY Loose": "Anton",
  "Moche-Bold": "Montserrat-ExtraBold",
  "Guti-Bold": "SpaceGrotesk-Medium",
  "ZY Oliver": "WorkSans-BlackItalic",
  "gearbox-Regular": "Anton",
  "ZY Rainbow": "Anton",
  "ZY Ingenious": "Playfair Display-Regular",
  "sequel100wide-75": "Montserrat-Black",
  "Racing Sans One-Regular": "WorkSans-BlackItalic",
  Classic2: "Classic",
  "ZY Panacea": "Montserrat-Black",
  "ZY Heaven": "Black Ops One-Regular",
  "Bodoni Moda 11pt-MdIt": "PlayfairDisplay-Italic",
  "BlackMango-Regular": "Playfair Display-Regular",
  "Matrix Sans-Video": "SpaceGrotesk-Medium",
  "Climate Crisis-1979": "Montserrat-Black",
  "ZY Steady": "Montserrat-ExtraBold",
  "ZY Panorama": "Montserrat-Rg",
  "Onest-Black": "Montserrat-ExtraBold",
  "Tonnelier-Regular": "Newsreader 72pt-Md",
  "Hubot-Sans-Black Narrow": "Roboto-BlkCn",
  "ZY Majestic": "Montserrat-ExtraBold",
  MonumentExtended: "AsapExpanded-Regular",
  Belizio: "Fraunces-Black",
  "Career-Mediumblack": "Fraunces-SemiBold",
  "Praho-Black": "Fraunces-Black",
  Handwriting: "Pacifico-Regular",
  "Outfit-SemiBold": "Montserrat-SemiBold",
  "ZY Spunk": "Montserrat-Black",
  "ZY Starry": "Montserrat-ExtraBold",
  "Amiamie-Regular": "WorkSans-Medium",
  "Amiamie-Italic": "PublicSans-Italic",
  Beatriz: "Playfair Display-Regular",
  "Sunday Masthead-Rg": "Anton",
  "Spline Sans-Bold": "Inter-SemiBold",
  "Stilu-Bold": "Montserrat-ExtraBold",
  "Lucette-Regular italic": "PlayfairDisplay-Italic",
  LED: "SpaceGrotesk-Medium",
  "DrukWide-Medium": "Montserrat-Black",
  "BebasNeue-Regular": "Anton",
  "Spline Sans-Medium": "WorkSans-Medium",
  "Onest-Regular": "WorkSans-Medium",
  "ZY Alluring-Regular": "Inter-SemiBold",
  "Anta-Regular": "SpaceGrotesk-Medium",
  Larken: "Fraunces-SemiBold",
  "Staatliches-Regular": "Anton",
  "Pixel Code-Medium": "SpaceGrotesk-Medium",
  Dida: "Montserrat-Black",
  "ZY Fervent": "Montserrat-ExtraBold",
  "ZY Frank": "AsapExpanded-Regular",
  "ZY Daisy": "Montserrat-ExtraBold",
  Jumper: "Montserrat-Black",
  "ZY Bliss": "Pacifico-Regular",
  "ZY Elegant-Black": "Montserrat-Black",
  "Rebeqa-Black": "Anton",
  "ZY Jovial": "Montserrat-ExtraBold",
  "GARALAMA-Regular": "Montserrat-ExtraBold",
  "ZY Timing": "Montserrat-Black",
  ZYLantastic: "Montserrat-Black",
  "Bailleul Roman-Italic": "PlayfairDisplay-Italic",
  "Geom-Regular": "WorkSans-Medium",
  Integrity: "Pacifico-Regular",
  "HubotSans-SBNr": "Roboto-BlkCn",
  "Bodoni Moda 16pt-Bd": "PlayfairDisplay-Bold",
  "Geom-Light": "Asap-Light",
  NewYork: "Playfair Display-Regular",
  "ArchivoBlack-Regular": "Montserrat-Black",
  "Amatic-Bold": "Anton",
  "ZY Punctual": "Inter-SemiBold",
  "Courgette-Regular": "Pacifico-Regular",
  "Martian Mono-Wd xBd": "SpaceGrotesk-Medium",
  "Coda-Heavy": "Montserrat-Black",
  NorthwellClean: "Pinyon Script-Regular",
  "Streetwear-Regular": "WorkSans-BlackItalic",
  "HelveticaLTPro-BlackCond": "Roboto-BlkCn",
  Letter: "Carattere-Regular",
  "ZY Eternal": "Montserrat-ExtraBold",
  "Uncut Sans-Regular": "WorkSans-Medium",
  "Metropolis-Bold": "Montserrat-ExtraBold",
  "AnalogueOS-Regular": "WorkSans-Medium",
  Marvin: "Montserrat-ExtraBold",
  "BlackMango-Black": "Fraunces-Black",
  "Corben-Bold": "Fraunces-Black",
  "Red Hat": "SpaceGrotesk-Medium",
  "AbrilFatface-Regular": "Fraunces-Black",
  "ZY Slender": "Montserrat-ExtraBold",
};
const DEFAULT_FONT = "WorkSans-Medium";

/**
 * Handwritten fonts without Vietnamese marks kept for their look (4/12/2026, the user: "a handwritten font like this"):
 * the style keeps the font, and words with marks are written in its stand-in (`STAND_IN`, `CoverFont.standIn`).
 */
const LATIN_SCRIPT = new Set([
  "Thesignature",
  "Constane",
  "Parisienne-Regular",
  "Letter",
  "NorthwellClean",
  "Yellowtail-Regular",
  "HeyAugust",
  "Courgette-Regular",
  "Handwriting",
  "ZY Bliss",
  "Integrity",
]);

interface FontRef {
  resourceId: string;
  name: string;
  url?: string;
  /** A font without Vietnamese marks: the resource id of the font words with marks are written in. */
  standIn?: string;
}

function fontFileIn(dir: string): string | null {
  if (!existsSync(dir)) return null;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isFile() && /\.(ttf|otf)$/i.test(e.name)) return p;
    if (e.isDirectory()) {
      const inner = fontFileIn(p);
      if (inner) return inner;
    }
  }
  return null;
}

/** The font's file: CapCut PC's copy, else Sunbee's, else its public font file fetched into Sunbee's. */
async function fontFile(font: FontRef): Promise<string | null> {
  const cached = cachedFontFile(font.resourceId);
  if (cached) return cached;
  const dir = join(FONT_DIR, font.resourceId);
  const kept = fontFileIn(dir);
  if (kept || !font.url) return kept;
  try {
    const res = await fetch(font.url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    mkdirSync(dir, { recursive: true });
    if (buf.subarray(0, 2).toString() === "PK") {
      const zip = await JSZip.loadAsync(buf);
      for (const entry of Object.values(zip.files)) {
        if (entry.dir || !/\.(ttf|otf)$/i.test(entry.name)) continue;
        const name = entry.name.split("/").pop()!;
        writeFileSync(join(dir, name), await entry.async("nodebuffer"));
        break;
      }
    } else if (
      // A bare TrueType / OpenType file.
      ["00010000", "4f54544f", "74727565"].includes(
        buf.subarray(0, 4).toString("hex"),
      )
    ) {
      writeFileSync(
        join(dir, `${font.name.replace(/[^\w.-]+/g, "_")}.ttf`),
        buf,
      );
    }
  } catch {
    return null;
  }
  return fontFileIn(dir);
}

// ---------------------------------------------------------------- templates → styles

interface Line {
  font: FontRef;
  kind: FontKind;
  size: number;
  x: number;
  y: number;
  color: string;
  italic?: boolean;
  upper?: boolean;
  stroke?: { color: string; width: number };
  shadow?: boolean;
  glow?: string;
  rotation?: number;
  spacing?: number;
  align?: "left" | "right";
  creator?: boolean;
  sample: string;
}

const hex = (rgb: number[], unit = 255) =>
  `#${rgb
    .slice(0, 3)
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, v / unit)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const round = (v: number, step = 0.001) =>
  Number((Math.round(v / step) * step).toFixed(4));
const CREATOR = /^(?:creator|edit(?:ed)?\s+by|editor|by)\b/i;
/** Web outline width → Sunbee's share of the font size (CapCut writes width = share × 0.75). */
const strokeShare = (w: number) =>
  round(Math.min(0.3, Math.max(0.02, w / 0.75)), 0.005);
/** Measured on the templates: a rich text's size × 3.88 = its em in canvas pixels (plain texts: size × scale × 1080/250). */
const RICH_EM = 3.88;

interface Frame {
  x: number;
  y: number;
  scale: number;
  rot: number;
}

function compose(parent: Frame, layout: Obj | undefined): Frame {
  const [tx = 0, ty = 0] = (layout?.translate as number[]) ?? [];
  const s = Number(layout?.scale?.[0] ?? 1) || 1;
  const r = Number(layout?.rotate?.[2] ?? 0) || 0;
  const a = (-parent.rot * Math.PI) / 180;
  return {
    x: parent.x + parent.scale * (tx * Math.cos(a) - ty * Math.sin(a)),
    y: parent.y + parent.scale * (tx * Math.sin(a) + ty * Math.cos(a)),
    scale: parent.scale * s,
    rot: parent.rot + r,
  };
}

async function linesOf(t: Obj): Promise<{ lines: Line[]; skip?: string }> {
  const canvas = t.templateData.canvas ?? {};
  const W = Number(canvas.width_v2) || 1080;
  const H = Number(canvas.height_v2) || 1920;
  const fonts = new Map<string, FontRef>(
    ((t.materials?.effects as Obj[]) ?? []).map((e) => [
      String(e.resourceId),
      { resourceId: String(e.resourceId), name: String(e.name), url: e.url },
    ]),
  );
  const lines: Line[] = [];
  let skip: string | undefined;
  const walk = async (node: Obj, frame: Frame) => {
    if (node.visibility === false) return;
    const here = compose(frame, node.layout);
    for (const el of (node.elements as Obj[]) ?? []) {
      if (el.key === "svg") skip = "shape";
      if (el.background) skip = "text box";
      let style: Obj | null = null;
      let text = "";
      let em = 0;
      if (el.key === "text" && el.font_size_v2) {
        text = String(el.text_v2 ?? "");
        em = Number(el.font_size_v2) * Number(el.scale?.[0] ?? 1) * (W / 250);
        style = {
          fontId: String(el.font_resource_id),
          color: hex(el.text_color ?? [255, 255, 255]),
          stroke:
            el.outline && el.outline_width > 0
              ? {
                  color: hex(el.outline_color ?? [0, 0, 0]),
                  width: strokeShare(Number(el.outline_width)),
                }
              : undefined,
          shadow: Boolean(el.shadow) && (el.shadow_color?.[3] ?? 0) >= 50,
          glow: el.glow
            ? hex(el.glow_color ?? el.text_color ?? [255, 255, 255])
            : undefined,
          spacing: Number(el.char_spacing) || 0,
          italic: Number(el.italic_degree) > 0,
          upper: Boolean(el.upper_case),
        };
      } else if (el.key === "text_v2" && el.text_params?.richText) {
        let rich: Obj;
        try {
          rich = JSON.parse(el.text_params.richText);
        } catch {
          continue;
        }
        text = String(rich.text ?? "");
        const styles = (rich.styles as Obj[]) ?? [];
        // The style covering most of the words speaks for the line.
        const main = styles.reduce<Obj | null>(
          (best, s) =>
            !best ||
            (s.range?.[1] ?? 0) - (s.range?.[0] ?? 0) >
              (best.range?.[1] ?? 0) - (best.range?.[0] ?? 0)
              ? s
              : best,
          null,
        );
        if (!main) continue;
        em = Number(main.size) * RICH_EM;
        const fill = main.fill?.content?.solid?.color ?? [1, 1, 1];
        const stroke = (main.strokes as Obj[])?.find((s) => s.enable !== false);
        const shadow = (main.shadows as Obj[])?.find((s) => s.enable !== false);
        style = {
          fontId: String(main.font?.id ?? ""),
          color: hex(fill, 1),
          stroke:
            stroke && Number(stroke.width) > 0
              ? {
                  color: hex(stroke.content?.solid?.color ?? [0, 0, 0], 1),
                  width: strokeShare(Number(stroke.width)),
                }
              : undefined,
          shadow:
            Boolean(shadow) && (shadow?.content?.solid?.alpha ?? 1) >= 0.2,
          spacing: Number(el.text_params.letterSpacing) || 0,
          italic:
            Boolean(main.italic) || Number(el.text_params.italicDegree) > 0,
          upper: Boolean(el.upper_case),
        };
      }
      if (!style) continue;
      const sample = text.replace(/\r/g, "").trim();
      if (!sample) continue;
      const original = fonts.get(style.fontId) ?? {
        resourceId: style.fontId,
        name: "?",
      };
      const font = await vietnameseFont(original);
      const rotation = (((here.rot % 360) + 540) % 360) - 180 || 0;
      // Words lined up left / right sit against that edge of their box (less its padding): the line is anchored there.
      const alignCode = Number(
        el.key === "text" ? el.align_type : el.text_params?.typeSettingAlign,
      );
      const align =
        alignCode === 0 ? "left" : alignCode === 2 ? "right" : undefined;
      const [boxW = 0, boxH = 0] = (el.extend_size as number[]) ?? [];
      const wordsH = Number((el.compact_size as number[])?.[1] ?? boxH);
      const pad = Math.max(0, (boxH - wordsH) / 2);
      const dx = !align ? 0 : (align === "left" ? -1 : 1) * (boxW / 2 - pad);
      const turn = (-here.rot * Math.PI) / 180;
      const cx = here.x + here.scale * dx * Math.cos(turn);
      const cy = here.y + here.scale * dx * Math.sin(turn);
      lines.push({
        font: font.font,
        kind: font.kind,
        size: round((em * here.scale) / W),
        // An edge-anchored line keeps that edge inside the frame (a stand-in font may be wider than the original).
        x: round(
          align === "left"
            ? Math.max(0.03, 0.5 + cx / W)
            : align === "right"
              ? Math.min(0.97, 0.5 + cx / W)
              : 0.5 + cx / W,
        ),
        y: round(0.5 - cy / H),
        color: style.color,
        ...(style.italic ? { italic: true } : {}),
        ...(style.upper ? { upper: true } : {}),
        ...(style.stroke ? { stroke: style.stroke } : {}),
        ...(style.shadow ? { shadow: true } : {}),
        ...(style.glow ? { glow: style.glow } : {}),
        ...(Math.abs(rotation) >= 1 ? { rotation: Math.round(rotation) } : {}),
        ...(style.spacing ? { spacing: round(style.spacing, 0.005) } : {}),
        ...(align ? { align } : {}),
        ...(CREATOR.test(sample) ? { creator: true } : {}),
        sample,
      });
    }
    for (const child of (node.child as Obj[]) ?? []) await walk(child, here);
  };
  await walk(t.templateData.layer_group, { x: 0, y: 0, scale: 1, rot: 0 });
  return { lines, skip };
}

/** The Vietnamese fonts met so far (name → font). */
const vietnamese = new Map<string, FontRef>();
/** Fonts already looked at (resource id → writes Vietnamese), kept between runs: a font that doesn't is not kept. */
const CHECKED = join(FONT_DIR, "checked.json");
const checked = new Map<string, boolean>(
  Object.entries(
    existsSync(CHECKED)
      ? (JSON.parse(readFileSync(CHECKED, "utf8")) as Record<string, boolean>)
      : {},
  ),
);

async function writes(font: FontRef): Promise<boolean> {
  const known = checked.get(font.resourceId);
  if (known === false) return false;
  if (
    known &&
    (cachedFontFile(font.resourceId) ||
      fontFileIn(join(FONT_DIR, font.resourceId)))
  )
    return true;
  const file = await fontFile(font);
  let ok: boolean;
  try {
    const info = file ? readFontInfo(readFileSync(file)) : null;
    ok = info ? writesVietnamese(info) : false;
  } catch {
    ok = false;
  }
  if (!ok && !LATIN_SCRIPT.has(font.name))
    rmSync(join(FONT_DIR, font.resourceId), { recursive: true, force: true });
  checked.set(font.resourceId, ok);
  mkdirSync(FONT_DIR, { recursive: true });
  writeFileSync(CHECKED, JSON.stringify(Object.fromEntries(checked), null, 1));
  return ok;
}

/** Every font the templates use, so stand-ins can be found by name before the styles are made. */
async function learnFonts(all: Obj[]) {
  for (const t of all)
    for (const e of (t.materials?.effects as Obj[]) ?? []) {
      const font = {
        resourceId: String(e.resourceId),
        name: String(e.name),
        url: e.url,
      };
      // Fonts only (the other effects are blurs, filters…).
      if (e.extra?.font_md5 === undefined && e.sdkExtra?.panel !== "fonts")
        continue;
      if (!vietnamese.has(font.name) && (await writes(font)))
        vietnamese.set(font.name, {
          resourceId: font.resourceId,
          name: font.name,
        });
    }
}

async function vietnameseFont(
  original: FontRef,
): Promise<{ font: FontRef; kind: FontKind }> {
  const kindOf = (name: string): FontKind => VIETNAMESE_KIND[name] ?? "plain";
  if (original.name !== "?" && (await writes(original)))
    return {
      font: { resourceId: original.resourceId, name: original.name },
      kind: kindOf(original.name),
    };
  const stand = STAND_IN[original.name] ?? DEFAULT_FONT;
  const font = vietnamese.get(stand) ?? vietnamese.get(DEFAULT_FONT);
  if (!font) throw new Error(`no Vietnamese font for ${original.name}`);
  // A handwritten font kept for its look (its file kept for the preview), its stand-in for words with marks.
  if (LATIN_SCRIPT.has(original.name) && (await fontFile(original)))
    return {
      font: {
        resourceId: original.resourceId,
        name: original.name,
        standIn: font.resourceId,
      },
      kind: "script",
    };
  return { font, kind: kindOf(font.name) };
}

type Group = "minimal" | "bold" | "elegant" | "script" | "sporty" | "neon";

/** A style's design group: its main line's font and effects (never its words). */
function groupOf(lines: Line[]): Group {
  const main = lines.reduce((a, b) => (b.size > a.size ? b : a));
  if (lines.some((l) => l.glow) || main.kind === "tech") return "neon";
  if (main.kind === "script") return "script";
  if (main.kind === "serif") return "elegant";
  if (main.kind === "italic") return "sporty";
  if (
    main.kind === "heavy" ||
    main.kind === "condensed" ||
    (main.upper && main.size >= 0.1)
  )
    return "bold";
  return "minimal";
}

const look = (lines: Line[]) =>
  lines
    .map((l) =>
      [
        // A kept handwritten font counts as its stand-in: the style's id stays what it was before it was kept.
        l.font.standIn ?? l.font.resourceId,
        l.color,
        l.stroke?.color ?? "",
        l.glow ?? "",
        round(l.x, 0.05).toFixed(2),
        round(l.y, 0.05).toFixed(2),
        round(l.size, 0.02).toFixed(2),
      ].join(":"),
    )
    .sort()
    .join("|");

async function main() {
  if (!existsSync(DB))
    throw new Error(`CapCut's cover designer data not found: ${DB}`);
  const all = templates(DB);
  console.log(`templates kept by CapCut: ${all.length}`);
  await learnFonts(all);
  console.log(`Vietnamese fonts among them: ${vietnamese.size}`);

  const seen = new Set<string>();
  const styles: { id: string; group: Group; label: string; lines: Line[] }[] =
    [];
  const skipped = new Map<string, number>();
  for (const t of all) {
    const { lines, skip } = await linesOf(t);
    const why =
      skip ??
      (!lines.length
        ? "no words"
        : lines.length > 12
          ? "too many lines"
          : undefined);
    if (why) {
      skipped.set(why, (skipped.get(why) ?? 0) + 1);
      continue;
    }
    const key = look(lines);
    if (seen.has(key)) {
      skipped.set("look-alike", (skipped.get("look-alike") ?? 0) + 1);
      continue;
    }
    seen.add(key);
    const id = `cc${createHash("md5").update(key).digest("hex").slice(0, 8)}`;
    // Its words in reading order (rows of about a tenth of the frame, left to right), as the card's name.
    const label = [...lines]
      .sort((a, b) => Math.round(a.y * 10) - Math.round(b.y * 10) || a.x - b.x)
      .map((l) => l.sample.replace(/\s+/g, " ").trim())
      .join(" ")
      .slice(0, 48)
      .trim();
    styles.push({ id, group: groupOf(lines), label, lines });
  }
  const order: Group[] = [
    "minimal",
    "bold",
    "elegant",
    "script",
    "sporty",
    "neon",
  ];
  styles.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  console.log(`styles: ${styles.length}`, Object.fromEntries(skipped));
  console.log(
    Object.fromEntries(
      order.map((g) => [g, styles.filter((s) => s.group === g).length]),
    ),
  );

  // Fonts used, keyed by a readable name.
  const used = new Map<string, FontRef>();
  for (const s of styles)
    for (const l of s.lines) used.set(l.font.resourceId, l.font);
  const keyOf = new Map<string, string>();
  const taken = new Set<string>();
  for (const f of used.values()) {
    let key = f.name
      .replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) =>
        c ? c.toUpperCase() : "",
      )
      .replace(/^[^A-Za-z]+/, "");
    key = key.charAt(0).toLowerCase() + key.slice(1);
    while (taken.has(key)) key += "2";
    taken.add(key);
    keyOf.set(f.resourceId, key);
  }
  const q = (s: string) => JSON.stringify(s);
  const lineTs = (l: Line) => {
    const parts = [
      `font: F.${keyOf.get(l.font.resourceId)}`,
      `size: ${l.size}`,
      `x: ${l.x}`,
      `y: ${l.y}`,
      `color: ${q(l.color)}`,
    ];
    if (l.italic) parts.push("italic: true");
    if (l.upper) parts.push("upper: true");
    if (l.stroke)
      parts.push(
        `stroke: { color: ${q(l.stroke.color)}, width: ${l.stroke.width} }`,
      );
    if (l.shadow) parts.push("shadow: true");
    if (l.glow) parts.push(`glow: ${q(l.glow)}`);
    if (l.rotation) parts.push(`rotation: ${l.rotation}`);
    if (l.spacing) parts.push(`spacing: ${l.spacing}`);
    if (l.align) parts.push(`align: ${q(l.align)}`);
    if (l.creator) parts.push("creator: true");
    parts.push(`sample: ${q(l.sample)}`);
    return `      { ${parts.join(", ")} },`;
  };
  const out = [
    "// Generated by scripts/import-capcut-cover-styles.ts from CapCut's cover templates — rerun it, don't edit.",
    'import type { CoverFont, CoverStyle } from "./cover-styles.js";',
    "",
    "/** Fonts the cloned covers use: each writes every Vietnamese letter (checked on its file), or has a stand-in that does. */",
    "export const CAPCUT_COVER_FONTS = {",
    ...[...used.values()].map(
      (f) =>
        `  ${keyOf.get(f.resourceId)}: { resourceId: ${q(f.resourceId)}, name: ${q(f.name)}${f.standIn ? `, standIn: ${q(f.standIn)}` : ""} },`,
    ),
    "} satisfies Record<string, CoverFont>;",
    "",
    "const F = CAPCUT_COVER_FONTS;",
    "",
    `/** ${styles.length} of CapCut's video covers, cloned (words, place, size, colour, outline, shadow, glow, spacing). */`,
    "export const CAPCUT_COVER_STYLES: CoverStyle[] = [",
    ...styles.map((s) =>
      [
        `  {`,
        `    id: ${q(s.id)},`,
        `    group: ${q(s.group)},`,
        `    label: ${q(s.label)},`,
        `    lines: [`,
        ...s.lines.map(lineTs),
        `    ],`,
        `  },`,
      ].join("\n"),
    ),
    "];",
    "",
  ].join("\n");
  writeFileSync(OUT, out);
  console.log(`wrote ${OUT}`);
}

await main();
