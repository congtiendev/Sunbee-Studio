import { spawn } from "node:child_process";
import { applyTexts } from "./texts.js";
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
} from "node:fs";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import {
  coverDimOf,
  DUCK_DOWN_MS,
  type CapcutCoverImage,
  DUCK_UP_MS,
  type TemplateCover,
  type TemplateMediaSource,
} from "../../../shared/capcut-templates.js";
import { dataDir } from "../../env.js";
import { defaultCapcutDraftsRoot } from "../../services/capcut/paths.js";
import { probeMedia } from "../../services/capcut/probe.js";
import {
  draftMetaInfo,
  emptyDraftInfo,
  legacyTemplateTmp,
  sideFiles,
} from "../../services/capcut/template.js";
import {
  isBlack,
  isTemplatePath,
  originalIn,
  slotIds,
  type DraftJson,
} from "./media.js";
import { mergeFixedLayers } from "./auto/merge-layers.js";
import { COVER_FONTS, type CoverFont } from "../../../shared/cover-styles.js";
import { readFontInfo, vietnameseFonts } from "../../services/capcut/fonts.js";
import {
  coverDraftOf,
  ensureCoverDraft,
  coverPictureOf,
  layCover,
  type CoverFontTools,
} from "./cover.js";
import { silentProgress, type Progress } from "./progress.js";
import {
  liveDraft,
  patchDraft,
  resolvedPath,
  timelineFiles,
  writeSyncMap,
  type TemplateSyncMap,
} from "./sync.js";

/**
 * Writes a template's edit as a NEW plain CapCut PC draft (skill capcut-templates §5): media from CapCut's template
 * cache, the preview's sound, library pictures for the slots, ffmpeg stand-ins for the rest; effect/blend/font paths
 * from the phone pointed at CapCut PC's copies (or left for CapCut to fetch by id). Only ever creates a folder.
 */

type Obj = DraftJson;

/** A clip laid with a blend mode has no original: the project is not written (no stand-in fits there). */
/** A picture's extension by its first bytes (library files are kept without one), else null. */
function pictureExt(file: string): string | null {
  const head = Buffer.alloc(12);
  try {
    const fd = openSync(file, "r");
    try {
      readSync(fd, head, 0, 12, 0);
    } finally {
      closeSync(fd);
    }
  } catch {
    return null;
  }
  if (head[0] === 0xff && head[1] === 0xd8) return ".jpg";
  if (head.subarray(0, 4).toString("hex") === "89504e47") return ".png";
  if (head.subarray(0, 4).toString("latin1") === "GIF8") return ".gif";
  if (
    head.subarray(0, 4).toString("latin1") === "RIFF" &&
    head.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return ".webp";
  return null;
}

/** An audio file's extension by its first bytes (library files are kept without one). */
function audioExt(file: string): string {
  const head = Buffer.alloc(12);
  try {
    const fd = openSync(file, "r");
    try {
      readSync(fd, head, 0, 12, 0);
    } finally {
      closeSync(fd);
    }
  } catch {
    return ".mp3";
  }
  const text = head.toString("latin1");
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WAVE") return ".wav";
  if (text.slice(4, 8) === "ftyp") return ".m4a";
  if (text.startsWith("OggS")) return ".ogg";
  if (text.startsWith("fLaC")) return ".flac";
  return ".mp3";
}

/** The name a picked/free file gets in the project's media folder (its own extension, else one from its bytes). */
function laidName(stem: string, file: string): string {
  return `${stem}${extname(file) || pictureExt(file) || ".mp4"}`;
}

/**
 * A picked or free file in place of a template's media: a picture shows for as long as the segment wants, a video is
 * as long as it runs (its size from the file either way).
 */
async function fieldsOf(
  file: string,
  material: Obj,
): Promise<Record<string, unknown>> {
  const probed = await probeMedia(file).catch(() => null);
  const size =
    probed?.width && probed.height
      ? { width: probed.width, height: probed.height }
      : {};
  if (pictureExt(file)) return { ...size, type: "photo", duration: PHOTO_US };
  const durationUs = Math.round((probed?.durationMs ?? 0) * 1000);
  return {
    ...size,
    type: "video",
    duration:
      durationUs > 0 ? durationUs : Number(material.duration) || PHOTO_US,
  };
}

/**
 * A picked picture laid in a slot, cut to the shape of the template's own picture there (5/12/2026, the user: "why
 * doesn't the picture fit 9:16?" — a 3:4 photo in a slot made for a 9:16 one showed CapCut's bars above and below):
 * the middle kept, nothing scaled, so CapCut fills the place as the template's picture did. A picture already that
 * shape (within 1%), a video or an unreadable file is copied as it is.
 */
async function layFilled(
  from: string,
  to: string,
  shape: { width: number; height: number },
): Promise<void> {
  const size = pictureExt(from)
    ? await probeMedia(from).catch(() => null)
    : null;
  const want =
    shape.width > 0 && shape.height > 0 ? shape.width / shape.height : 0;
  if (!size?.width || !size.height || !want) return copyFile(from, to);
  const has = size.width / size.height;
  if (Math.abs(has / want - 1) < 0.01) return copyFile(from, to);
  const width = has > want ? Math.round(size.height * want) : size.width;
  const height = has > want ? size.height : Math.round(size.width / want);
  await ffmpeg([
    "-i",
    from,
    "-vf",
    `crop=${width - (width % 2)}:${height - (height % 2)}`,
    "-q:v",
    "2",
    "-frames:v",
    "1",
    "-y",
    to,
  ]);
}

/**
 * Lays voice files on a new audio track (one segment each, from its start, cut at the template's end; a line starting
 * past the end is left out). Returns how many were laid.
 */
function addVoiceTrack(
  draft: Obj,
  files: {
    path: string;
    startUs: number;
    durationUs: number;
    /** Where in the file it starts (trimmed on the timeline); absent = 0. */
    sourceUs?: number;
    /** The file's whole length, when it is longer than what plays. */
    fileUs?: number;
    /** Played at this speed (`durationUs` is of the file then); absent = 1. */
    speed?: number;
  }[],
  volume: number,
  trackName = "Voice",
): string[] {
  const end = Number(draft.duration) || Infinity;
  const materials = draft.materials as Obj;
  materials.audios ??= [];
  materials.speeds ??= [];
  const segments: Obj[] = [];
  /** Each file's segment id, in the order given ("" for one past the end). */
  const ids: string[] = [];
  for (const [i, file] of files.entries()) {
    const speed = file.speed ?? 1;
    // On the timeline it lasts the file's part / speed, cut at the template's end.
    const durationUs = Math.min(
      Math.round(file.durationUs / speed),
      end - file.startUs,
    );
    if (durationUs <= 0) {
      ids.push("");
      continue;
    }
    const id = randomUUID().toUpperCase();
    const speedId = randomUUID().toUpperCase();
    const segmentId = randomUUID().toUpperCase();
    ids.push(segmentId);
    materials.speeds.push({
      curve_speed: null,
      id: speedId,
      mode: 0,
      speed,
      type: "speed",
    });
    materials.audios.push({
      app_id: 0,
      category_id: "",
      category_name: "local",
      check_flag: 1,
      copyright_limit_type: "none",
      duration: file.fileUs ?? (file.sourceUs ?? 0) + file.durationUs,
      effect_id: "",
      formula_id: "",
      id,
      intensifies_path: "",
      local_material_id: id,
      music_id: id,
      name: `${trackName} ${i + 1}`,
      path: file.path,
      query: "",
      request_id: "",
      resource_id: "",
      search_id: "",
      source_from: "",
      source_platform: 0,
      team_id: "",
      text_id: "",
      tone_type: "",
      type: "extract_music",
      video_id: "",
      wave_points: [],
    });
    segments.push({
      enable_adjust: true,
      enable_color_correct_adjust: false,
      enable_color_curves: true,
      enable_color_match_adjust: false,
      enable_color_wheels: true,
      enable_lut: true,
      enable_smart_color_adjust: false,
      last_nonzero_volume: 1,
      reverse: false,
      track_attribute: 0,
      track_render_index: 0,
      visible: true,
      id: segmentId,
      material_id: id,
      target_timerange: { start: file.startUs, duration: durationUs },
      source_timerange: {
        start: file.sourceUs ?? 0,
        duration: Math.round(durationUs * speed),
      },
      speed,
      // CapCut's "Thay đổi cao độ" off: a faster/slower song keeps its pitch.
      is_tone_modify: false,
      volume,
      extra_material_refs: [speedId],
      common_keyframes: [],
      keyframe_refs: [],
      clip: null,
      hdr_settings: null,
      render_index: 0,
    });
  }
  if (!segments.length) return ids;
  // Lines that overlap go on tracks of their own (a track's segments never overlap).
  const lanes: Obj[][] = [];
  for (const seg of segments.sort(
    (a, b) => a.target_timerange.start - b.target_timerange.start,
  )) {
    const lane = lanes.find((l) => {
      const last = l[l.length - 1].target_timerange;
      return last.start + last.duration <= seg.target_timerange.start;
    });
    if (lane) lane.push(seg);
    else lanes.push([seg]);
  }
  draft.tracks ??= [];
  for (const lane of lanes)
    draft.tracks.push({
      attribute: 0,
      flag: 0,
      id: randomUUID().toUpperCase(),
      is_default_name: false,
      name: trackName,
      segments: lane,
      type: "audio",
    });
  return ids;
}

/** Keeps every segment of a swapped-in video inside that video (from its start when the segment is longer). */
function fitSegments(draft: Obj, swapped: Set<string>): void {
  const byId = new Map(
    ((draft.materials?.videos ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  for (const track of (draft.tracks ?? []) as Obj[])
    for (const seg of (track.segments ?? []) as Obj[]) {
      const id = String(seg.material_id);
      const range = seg.source_timerange as
        { start: number; duration: number } | undefined;
      if (!swapped.has(id) || !range) continue;
      const length = Number(byId.get(id)?.duration) || 0;
      if (length > 0 && range.start + range.duration > length)
        range.start = Math.max(0, length - range.duration);
    }
}

export interface DraftInput {
  draft: Obj;
  folderName: string;
  /** CapCut PC's cache folder of this template, or null. */
  cacheDir: string | null;
  /** The preview video's sound (a file), used when the template's own sound isn't cached. */
  previewAudio: string | null;
  /** Pictures for the slots, in slot order (absolute paths); missing ones get stand-ins. */
  photos: (string | null)[];
  /** Reports each step as it goes (the page's live view). */
  progress?: Progress;
  /**
   * A free background file for a picture (photo) or clip (video, else photo) with no original and none picked, a
   * different one per call; null when there is none. Missing: the numbered stand-ins.
   */
  filler?: (kind: "photo" | "video") => Promise<string | null>;
  /** Voice lines read into files, laid on a track of their own from their start (cut at the template's end). */
  voices?: {
    path: string;
    startMs: number;
    inMs?: number;
    durationMs: number;
    /** The page's line it reads (kept in the sync map). */
    lineId?: string;
  }[];
  /** The voice track's level, 0–2 (1 = as read). */
  voiceVolume?: number;
  /** Background music in place of the template's sound (its file, its level 0–2), or none. */
  music?: {
    path: string;
    volume: number;
    startMs?: number;
    inMs?: number;
    lengthMs?: number;
    /** Its speed (1 = as recorded); `lengthMs` is of the file. */
    speed?: number;
    /** The template's own sound laid as the music. */
    own?: boolean;
  } | null;
  /** Write over the project of this name (made before syncing; its draft id kept so CapCut knows it). */
  replace?: boolean;
  /** The template's own words changed (by text material id: words, or null = deleted). */
  texts?: Record<string, string | null>;
  /** An update: slots (0-based) whose picture is unchanged and the template's fixed clips are not laid again. */
  skipSlots?: Set<number>;
  skipClips?: boolean;
  /** Where a voice is heard (timeline ms, from `duckWindows`): the music is lowered there. */
  duck?: { from: number; to: number }[];
  /** The music's level there (0–1, from `duckLevelOf`). */
  duckLevel?: number;
  /** The cover's words (and which picture the page picked). */
  cover?: TemplateCover | null;
  /** The cover's picture (a file): the picked one, else the first slot's, else the template's own cover picture. */
  coverPicture?: string | null;
  /** An update: the cover as laid last time (its picture file is used again when its source is the same). */
  oldCover?: TemplateSyncMap["cover"];
  /** The cover as the page drew it: CapCut's list picture and its rendered cover (absent = left as they are). */
  coverImage?: CapcutCoverImage | null;
}

/** Where CapCut keeps its render of a project's cover. */
const COVER_ASSET_DIR = join("Resources", "cover", "Asset");

/**
 * The made cover as CapCut shows the project (4/12/2026, the user: "updated CapCut but the cover didn't change"):
 * CapCut draws `draft_cover.jpg` (its list picture) and `cover.web_cover_info` (its render of the cover) only when the
 * cover is edited in CapCut, so the page's drawing of the cover replaces both. The picture goes in `writeDir` (the
 * folder being written: the project itself on an update), its path is `folderPath`'s. Renders nothing points to any
 * more are removed.
 */
async function layCoverImage(
  draft: Obj,
  image: CapcutCoverImage,
  writeDir: string,
  folderPath: string,
): Promise<void> {
  const bytes = Buffer.from(
    image.data.slice(image.data.indexOf(",") + 1),
    "base64",
  );
  if (!bytes.length) return;
  await writeFile(join(writeDir, "draft_cover.jpg"), bytes);
  // Each timeline keeps its own copy, which CapCut copies over the project's when it opens the project.
  for (const entry of await readdir(join(writeDir, "Timelines"), {
    withFileTypes: true,
  }).catch(() => []))
    if (entry.isDirectory())
      await writeFile(
        join(writeDir, "Timelines", entry.name, "draft_cover.jpg"),
        bytes,
      );
  // CapCut keeps its own copy of the list picture in `Resources/cover/<id>.jpg` (named nowhere it can be read) and
  // copies it over `draft_cover.jpg` when the project is closed: that copy is the new cover too.
  const kept = join(writeDir, "Resources", "cover");
  for (const entry of await readdir(kept, { withFileTypes: true }).catch(
    () => [],
  ))
    if (entry.isFile() && /\.(jpe?g|png)$/i.test(entry.name))
      await writeFile(join(kept, entry.name), bytes);
  const cover = draft.cover as Obj | null | undefined;
  if (!cover || typeof cover !== "object") return;
  const name = `${randomUUID()}.jpg`;
  const dir = join(writeDir, COVER_ASSET_DIR);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), bytes);
  cover.web_cover_info = {
    ...((cover.web_cover_info as Obj | undefined) ?? {}),
    materials: [
      {
        id: randomUUID().toUpperCase(),
        path: slash(join(folderPath, COVER_ASSET_DIR, name)),
        file_name: name,
        md5: createHash("md5").update(bytes).digest("hex"),
        thumbnail_width: image.width,
        thumbnail_height: image.height,
        extra_info: "",
      },
    ],
    web_cover_json_path: "",
    origin_image_path: "",
  };
  // CapCut's earlier renders, when nothing in the project names them any more.
  const text = JSON.stringify(draft);
  for (const old of await readdir(dir).catch(() => [] as string[]))
    if (old !== name && /\.(jpe?g|png)$/i.test(old) && !text.includes(old))
      await rm(join(dir, old), { force: true });
}

/** Where a cover's picture came from and whether it was darkened, as kept in the sync map ("" = the template's own). */
const coverKey = (file: string | null, dim: number) =>
  `${file ?? ""}${dim > 0 ? `|dim${dim}` : ""}`;

/** A cover picture made to the canvas' shape (filled, centred), from a picture or a video's frame at 0.5 s; darkened by
 * `dim` (0–1) so the words over it read. */
async function coverPictureFile(
  src: string,
  out: string,
  width: number,
  height: number,
  dim = 0,
): Promise<void> {
  const keep = Math.round((1 - dim) * 1000) / 1000;
  const video = !pictureExt(src);
  await ffmpeg([
    ...(video ? ["-ss", "0.5"] : []),
    "-i",
    src,
    "-vf",
    `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}${dim > 0 ? `,colorchannelmixer=rr=${keep}:gg=${keep}:bb=${keep}` : ""}`,
    "-frames:v",
    "1",
    "-q:v",
    "2",
    out,
  ]);
}

/** Every text material of the draft, the cover's (and any inner draft's) too. */
function allTexts(draft: Obj): Obj[] {
  const out: Obj[] = [...((draft.materials?.texts ?? []) as Obj[])];
  for (const inner of (draft.materials?.drafts ?? []) as Obj[])
    if (inner?.draft) out.push(...allTexts(inner.draft as Obj));
  return out;
}

/**
 * The music with its level lowered under the voice (4/12/2026, the user: "lower the background music when there is a
 * voice"), as one new file: the same ramps as the page's preview (`duckGain`), mapped from timeline time to the file's
 * own time (`startMs` on the timeline = `inMs` in the file; the file's time runs `speed` times as fast).
 */
function duckedMusic(
  src: string,
  out: string,
  windows: { from: number; to: number }[],
  startMs: number,
  inMs: number,
  level: number,
  speed = 1,
): Promise<void> {
  const T = `(${startMs}+(t*1000-${inMs})/${speed})`;
  const parts = windows.map(
    (w) =>
      `min(clip((${T}-${w.from - DUCK_DOWN_MS})/${DUCK_DOWN_MS},0,1),clip((${w.to + DUCK_UP_MS}-${T})/${DUCK_UP_MS},0,1))`,
  );
  const depth = parts.reduce((all, p) => `max(${all},${p})`);
  const filter = `volume='1-${(1 - level).toFixed(4)}*${depth}':eval=frame`;
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      src,
      "-vn",
      "-af",
      filter,
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      out,
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg duck: ${err.trim() || code}`)),
    );
  });
}

export interface DraftResult {
  folderPath: string;
  sources: Record<string, TemplateMediaSource>;
  standins: number;
  fetchById: number;
  durationUs: number;
}

const appData = () =>
  process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
const PHOTO_US = 10_800_000_000;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
// drawtext needs a font file; ":" inside a filter option is escaped as "\:".
const FONT =
  process.platform === "win32"
    ? "fontfile='C\\:/Windows/Fonts/arial.ttf':"
    : "";
const slash = (p: string) => p.replace(/\\/g, "/");

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args]);
    let err = "";
    child.stderr.on("data", (d) => (err += String(d)));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg: ${err.trim() || `exit ${code}`}`)),
    );
  });
}

/** CapCut PC's cached copy of an effect/animation/font resource, or "" (CapCut fetches it by id). */
export function cachedEffect(id: string | number | undefined): string {
  if (!id) return "";
  const dir = join(
    appData(),
    "CapCut",
    "User Data",
    "Cache",
    "effect",
    String(id),
  );
  try {
    const sub = readdirSync(dir).find((n) => !n.endsWith("_tmp"));
    return sub ? slash(join(dir, sub)) : "";
  } catch {
    return "";
  }
}

/** Where the cover styles' fonts are (CapCut's copy, else a placeholder CapCut fetches by id) and how wide words are. */
async function coverFontTools(): Promise<CoverFontTools> {
  const files = new Map(
    (await vietnameseFonts().catch(() => [])).map((f) => [f.name, f.file]),
  );
  const infos = new Map<string, ReturnType<typeof readFontInfo>>();
  const infoOf = (font: CoverFont) => {
    if (!infos.has(font.name)) {
      const file =
        files.get(font.name) ??
        cachedFontFile(font.resourceId) ??
        learnedFontFile(font.resourceId);
      let info: ReturnType<typeof readFontInfo>;
      try {
        info = file ? readFontInfo(readFileSync(file)) : null;
      } catch {
        info = null;
      }
      infos.set(font.name, info);
    }
    return infos.get(font.name) ?? null;
  };
  return {
    // The font file itself, as CapCut writes it in its own projects (CapCut's copy, else Sunbee's); neither = a
    // placeholder CapCut fetches by id.
    path: (font) => {
      const file =
        cachedFontFile(font.resourceId) ?? learnedFontFile(font.resourceId);
      return file ? slash(file) : `C:/${font.name}.ttf`;
    },
    // The widest row (a line break starts a new one).
    ems: (font, text) => {
      const info = infoOf(font);
      return info
        ? Math.max(...text.split("\n").map((row) => info.ems(row)))
        : 0;
    },
  };
}

/** A font the cover styles or the template use, as a file: CapCut PC's copy, else the one Sunbee keeps; or null. */
export async function coverFontFile(id: string): Promise<string | null> {
  const cached = cachedFontFile(id) ?? learnedFontFile(id);
  if (cached) return cached;
  const style = Object.values(COVER_FONTS).find((f) => f.resourceId === id);
  if (!style) return null;
  const known = (await vietnameseFonts().catch(() => [])).find(
    (f) => f.name === style.name,
  );
  return known?.file && existsSync(known.file) ? known.file : null;
}

/** A font of the covers learned from CapCut that Sunbee keeps (`scripts/import-capcut-cover-styles.ts` puts it in
 * `data/cache/cover-fonts/<resource id>/`), or null. */
export function learnedFontFile(id: string): string | null {
  if (!/^[\w-]+$/.test(id)) return null;
  const dir = join(dataDir(), "cache", "cover-fonts", id);
  try {
    const name = readdirSync(dir).find((n) => /\.(ttf|otf)$/i.test(n));
    return name ? join(dir, name) : null;
  } catch {
    return null;
  }
}

/** A font CapCut PC keeps (its resource id), as a .ttf/.otf file, or null (for the page's cover preview). */
export function cachedFontFile(id: string): string | null {
  if (!/^[\w-]+$/.test(id)) return null;
  const found = cachedEffect(id);
  if (!found) return null;
  const look = (dir: string, depth: number): string | null => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return /\.(ttf|otf)$/i.test(dir) ? dir : null;
    }
    for (const e of entries)
      if (e.isFile() && /\.(ttf|otf)$/i.test(e.name)) return join(dir, e.name);
    if (depth > 0)
      for (const e of entries)
        if (e.isDirectory()) {
          const inner = look(join(dir, e.name), depth - 1);
          if (inner) return inner;
        }
    return null;
  };
  return look(found, 3);
}

/** CapCut PC's own resources (Apps/<newest version>/Resources), or null. */
function appResources(): string | null {
  const apps = join(appData(), "CapCut", "Apps");
  try {
    const version = readdirSync(apps)
      .filter((n) => /^\d+\./.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .pop();
    return version ? join(apps, version, "Resources") : null;
  } catch {
    return null;
  }
}

/** A resource path from the phone: relative (iOS package), or absolute on Android (`/storage/…`) / iOS (`/var/…`) —
 * which Windows also calls absolute, so `isTemplatePath` alone misses them. */
const isPhonePath = (p: unknown): p is string =>
  isTemplatePath(p) ||
  (typeof p === "string" && /^\/(storage|sdcard|var|private|data)\//.test(p));

/** A phone's colour adjustment (`…/AdjustResource.bundle/<name>` on iOS, `inner_resource/<name>` on Android) → CapCut
 * PC's copy in Resources/DefaultAdjustBundle (curves and wheels have folders of their own), or "". */
export function adjustPath(phonePath: string): string {
  const resources = appResources();
  if (!resources) return "";
  const name = phonePath.split("/").pop() ?? "";
  const own: Record<string, string> = {
    color_curves: "Curves",
    logWheel: "LogWheel",
    primaryWheel: "PrimaryWheel",
  };
  if (own[name]) return slash(join(resources, own[name]));
  const bundle = join(resources, "DefaultAdjustBundle");
  const names = [
    name,
    name === "lightSensation" ? "light_sensation" : "",
    `${name}_gles3`,
  ];
  for (const n of names)
    if (n && existsSync(join(bundle, n))) return slash(join(bundle, n));
  return "";
}
const isPhoneAdjust = (p: unknown): p is string =>
  isPhonePath(p) && /AdjustResource\.bundle\/|(^|\/)inner_resource\//.test(p);

/** A resource's cached copy: CapCut keeps it under its `effect_id` when that differs from the resource id. */
const cachedResource = (o: Obj): string =>
  cachedEffect(o.effect_id) ||
  cachedEffect(
    o.resource_id || o.font_resource_id || o.font_id || o.effect_id || o.id,
  );

/** Blend modes ship with CapCut (Apps/<version>/Resources/MixMode, listed in MixMode.json), not in the cache. */
export function mixModes(): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const resources = appResources();
    if (!resources) return map;
    const dir = join(resources, "MixMode");
    const list = JSON.parse(readFileSync(join(dir, "MixMode.json"), "utf8"))
      .resourceList as Obj[];
    for (const m of list)
      map.set(String(m.resourceId), slash(join(dir, m.path)));
  } catch {
    // no MixMode list: blend paths stay empty and CapCut fetches them
  }
  return map;
}

/** The template's audio is replaced by the preview's sound: one track over the whole edit, the clips muted. */
function soundFromPreview(
  draft: Obj,
  file: string,
  fileUs: number,
  as: {
    name: string;
    volume: number;
    /** Where it starts on the timeline, where in the file, how long of the file (µs); absent = from 0 to the end. */
    startUs?: number;
    sourceUs?: number;
    durationUs?: number;
    /** Played at this speed; absent = 1. */
    speed?: number;
  } = {
    name: "Tiếng video xem trước",
    volume: 1,
  },
): { segmentId: string | null; durationUs: number } | null {
  const audios = (draft.materials.audios ?? []) as Obj[];
  const replaced = new Set(
    audios.filter((a) => isTemplatePath(a.path)).map((a) => String(a.id)),
  );
  const tracks = (draft.tracks ?? []) as Obj[];
  const firstTrack = tracks.find((t) => t.type === "audio");
  const firstSegment = firstTrack?.segments?.find((s: Obj) =>
    replaced.has(String(s.material_id)),
  );
  const firstMaterial = audios.find((a) => replaced.has(String(a.id)));
  if (!firstTrack || !firstSegment || !firstMaterial) return null;
  for (const t of tracks) {
    if (t.type === "audio")
      t.segments = (t.segments as Obj[]).filter(
        (s) => !replaced.has(String(s.material_id)),
      );
    if (t.type === "video") for (const s of t.segments as Obj[]) s.volume = 0;
  }
  draft.tracks = tracks.filter(
    (t) => t.type !== "audio" || t.segments.length > 0,
  );
  draft.materials.audios = audios.filter((a) => !replaced.has(String(a.id)));
  const startUs = as.startUs ?? 0;
  const sourceUs = as.sourceUs ?? 0;
  const speed = as.speed ?? 1;
  const durationUs =
    as.durationUs ??
    Math.min(
      fileUs - sourceUs,
      ((Number(draft.duration) || fileUs) - startUs) * speed,
    );
  if (durationUs <= 0) return { segmentId: null, durationUs: 0 };
  const targetUs = Math.round(durationUs / speed);
  // Its own speed material (the template segment's may be shared): CapCut reads the segment's speed and it.
  const speedRefs = new Set(
    ((draft.materials.speeds ?? []) as Obj[]).map((m) => String(m.id)),
  );
  const speedId = randomUUID().toUpperCase();
  (draft.materials.speeds ??= []).push({
    curve_speed: null,
    id: speedId,
    mode: 0,
    speed,
    type: "speed",
  });
  const materialId = randomUUID().toUpperCase();
  const segmentId = randomUUID().toUpperCase();
  draft.materials.audios.push({
    ...structuredClone(firstMaterial),
    id: materialId,
    music_id: materialId,
    path: file,
    duration: fileUs,
    name: as.name,
    type: "extract_music",
    local_material_id: "",
  });
  draft.tracks.push({
    ...structuredClone(firstTrack),
    id: randomUUID().toUpperCase(),
    segments: [
      {
        ...structuredClone(firstSegment),
        id: segmentId,
        material_id: materialId,
        source_timerange: {
          start: sourceUs,
          duration: Math.round(targetUs * speed),
        },
        target_timerange: { start: startUs, duration: targetUs },
        speed,
        is_tone_modify: false,
        extra_material_refs: [
          ...refsOf(firstSegment).filter((r) => !speedRefs.has(r)),
          speedId,
        ],
        volume: as.volume,
        // The preview already has the template's fades: none on top.
        keyframe_refs: [],
        common_keyframes: [],
      },
    ],
  });
  return { segmentId, durationUs: targetUs };
}

/** Ids of every material a segment points to besides its own (speed, fades, effects…). */
const refsOf = (segment: Obj): string[] =>
  Array.isArray(segment.extra_material_refs)
    ? segment.extra_material_refs.map(String)
    : [];

interface Composed {
  draft: Obj;
  sources: Record<string, TemplateMediaSource>;
  standins: number;
  fetchById: number;
  /** Materials now holding a video of their own length. */
  swapped: Set<string>;
  sync: Omit<TemplateSyncMap, "version" | "writtenAt">;
  /** The cover's picture made for this draft (under `temp`), or null when none was made. */
  coverFile: string | null;
}

/**
 * The template's edit with the page's work laid in (`input`), its media written under `temp` for the project at
 * `folderPath` (in `Resources/<mediaName>`): what a new project is, and what an update takes Sunbee's parts from.
 */
async function composeDraft(
  input: DraftInput,
  folderPath: string,
  mediaName: string,
  temp: string,
): Promise<Composed> {
  const draft = structuredClone(input.draft);
  const mediaDir = (base: string) => join(base, "Resources", mediaName);
  const finalPath = (name: string) => slash(join(mediaDir(folderPath), name));
  const sources: Record<string, TemplateMediaSource> = {};
  const slots = slotIds(draft);
  /** Fields set on a material replaced by a picked/free file, replayed on the other materials of the same path. */
  const laidAs = new Map<string, Record<string, unknown>>();
  /** Materials now holding a video of their own length (their segments are kept inside it at the end). */
  const swapped = new Set<string>();
  const progress = input.progress ?? silentProgress;
  let standins = 0;

  {
    await mkdir(mediaDir(temp), { recursive: true });
    /** Each slot (0-based, by its template file) and what was laid in it. */
    const slotOfPath = new Map<string, number>();
    const slotSync: TemplateSyncMap["slots"] = [];
    const slotEntry = (slot: number) => {
      let entry = slotSync.find((e) => e.slot === slot);
      if (!entry) {
        entry = { slot, materialIds: [], path: "", source: null };
        slotSync.push(entry);
      }
      return entry;
    };
    let music: TemplateSyncMap["music"] = null;
    let clipsMuted = false;
    const voiceSync: TemplateSyncMap["voices"] = [];
    const made = new Map<string, string>(); // template path → file name in the draft
    let pictureNo = 0;
    let clipNo = 0;

    // Two passes over the pictures and clips: the slots (the user's pictures) first, then the template's fixed ones.
    const videos = (draft.materials.videos as Obj[]).filter((v) =>
      isTemplatePath(v.path),
    );
    const passes = [
      {
        key: "slots" as const,
        list: videos.filter((v) => slots.has(String(v.id))),
      },
      {
        key: "clips" as const,
        list: videos.filter((v) => !slots.has(String(v.id))),
      },
    ];
    for (const pass of passes) {
      if (pass.key === "clips" && input.skipClips) {
        progress.step("clips", "skipped", "giữ như trong CapCut");
        continue;
      }
      const total = new Set(pass.list.map((v) => v.path as string)).size;
      let doneCount = 0;
      let fromCache = 0;
      progress.step(
        pass.key,
        total ? "working" : "skipped",
        total ? `0/${total}` : undefined,
      );
      for (const v of pass.list) {
        const isSlot = slots.has(String(v.id));
        if (isSlot && !slotOfPath.has(v.path))
          slotOfPath.set(v.path, slotOfPath.size);
        const slotIndex = isSlot ? slotOfPath.get(v.path)! : -1;
        if (isSlot) slotEntry(slotIndex).materialIds.push(String(v.id));
        // An update lays again only what changed (the rest of the project is CapCut's, kept as it is).
        if (isSlot ? input.skipSlots?.has(slotIndex) : input.skipClips)
          continue;
        const known = made.get(v.path);
        if (known) {
          Object.assign(v, laidAs.get(v.path) ?? {});
          if (laidAs.get(v.path)?.type === "video") swapped.add(String(v.id));
          v.path = finalPath(known);
          v.media_path = "";
          continue;
        }
        const key = v.path as string;
        const picked = isSlot ? (input.photos[slotIndex] ?? null) : null;
        // CapCut's black picture too: the template's own file when the package has it (same bytes as the original).
        const original =
          !picked && input.cacheDir ? originalIn(input.cacheDir, key) : null;
        let name: string;
        if (picked || original) {
          const from = (picked ?? original)!;
          name = picked
            ? laidName(`slot_${made.size + 1}`, from)
            : `original_${made.size + 1}${extname(from) || ".png"}`;
          // The template's picture's shape, before the picked one's size replaces it.
          if (picked)
            await layFilled(from, join(mediaDir(temp), name), {
              width: Number(v.width) || 0,
              height: Number(v.height) || 0,
            });
          else await copyFile(from, join(mediaDir(temp), name));
          if (picked) {
            const fields = await fieldsOf(join(mediaDir(temp), name), v);
            Object.assign(v, fields);
            laidAs.set(key, fields);
            if (fields.type === "video") swapped.add(String(v.id));
          } else {
            const size = await probeMedia(from).catch(() => null);
            if (size?.width && size.height)
              Object.assign(v, { width: size.width, height: size.height });
          }
          sources[key] = picked ? "picked" : "cache";
        } else {
          const w = even(v.width || 720);
          const h = even(v.height || 1280);
          const black = isBlack(v);
          // Missing (4/12/2026, the user: "just put a picture or a video in"): a free background video for a clip, a
          // free photo for a picture (or when no video can be had), each place its own; overlays too.
          const filler = black
            ? null
            : await input
                .filler?.(v.type === "photo" ? "photo" : "video")
                .catch(() => null);
          if (filler) {
            name = laidName(`free_${made.size + 1}`, filler);
            await layFilled(filler, join(mediaDir(temp), name), {
              width: Number(v.width) || 0,
              height: Number(v.height) || 0,
            });
            const fields = await fieldsOf(join(mediaDir(temp), name), v);
            Object.assign(v, fields);
            laidAs.set(key, fields);
            if (fields.type === "video") swapped.add(String(v.id));
            if (!isSlot) standins++;
            sources[key] = "free";
          } else if (v.type === "photo" || black) {
            name = black ? `black_${w}x${h}.png` : `picture_${++pictureNo}.png`;
            const label = black
              ? []
              : [
                  "-vf",
                  `drawtext=${FONT}text='${isSlot ? `O ${slotIndex + 1}` : pictureNo}':fontcolor=white:fontsize=${Math.round(h / 8)}:x=(w-tw)/2:y=(h-th)/2`,
                ];
            await ffmpeg([
              "-f",
              "lavfi",
              "-i",
              `color=c=${black ? "black" : "0x555555"}:s=${w}x${h}`,
              ...label,
              "-frames:v",
              "1",
              join(mediaDir(temp), name),
            ]);
            // A slot is the user's picture anyway: its stand-in doesn't make the project less like the template.
            if (!black && !isSlot) standins++;
            sources[key] = "standin";
          } else {
            name = `clip_${++clipNo}.mp4`;
            const seconds = Math.max(0.1, (v.duration || 1_000_000) / 1e6);
            await ffmpeg([
              "-f",
              "lavfi",
              "-i",
              `color=c=0x334455:s=${w}x${h}:r=30:d=${seconds}`,
              "-vf",
              `drawtext=${FONT}text='V${clipNo}':fontcolor=white:fontsize=${Math.round(h / 8)}:x=(w-tw)/2:y=(h-th)/2`,
              "-c:v",
              "libx264",
              "-pix_fmt",
              "yuv420p",
              join(mediaDir(temp), name),
            ]);
            standins++;
            sources[key] = "standin";
          }
        }
        made.set(key, name);
        v.path = finalPath(name);
        v.media_path = "";
        if (isSlot)
          Object.assign(slotEntry(slotIndex), {
            path: v.path,
            source: picked,
            filled: true,
          });
        if (sources[key] === "cache") fromCache++;
        progress.step(pass.key, "working", `${++doneCount}/${total}`);
      }
      if (total)
        progress.step(
          pass.key,
          "done",
          pass.key === "clips" ? `${fromCache}/${total} gốc` : `${total} ô`,
        );
    }

    // Sound: every file cached → the originals; else the preview's sound for all of it (never both: it would double).
    const audios = (draft.materials.audios ?? []) as Obj[];
    const templateAudios = audios.filter((a) => isTemplatePath(a.path));
    const cachedAudio = new Map(
      templateAudios.map((a) => [
        a.path as string,
        input.cacheDir ? originalIn(input.cacheDir, a.path) : null,
      ]),
    );
    const allCached = templateAudios.every((a) => cachedAudio.get(a.path));
    progress.step(
      "sound",
      templateAudios.length || input.music ? "working" : "skipped",
    );
    if (input.music) {
      // The user's background music in place of the template's sound (4/12/2026), at its level, for the whole edit.
      const duck = input.duck ?? [];
      const speed = input.music.speed ?? 1;
      const name = duck.length
        ? "music_ducked.m4a"
        : `music${extname(input.music.path) || audioExt(input.music.path)}`;
      if (duck.length)
        await duckedMusic(
          input.music.path,
          join(mediaDir(temp), name),
          duck,
          input.music.startMs ?? 0,
          input.music.inMs ?? 0,
          input.duckLevel ?? 1,
          speed,
        );
      else await copyFile(input.music.path, join(mediaDir(temp), name));
      const probed = await probeMedia(input.music.path).catch(() => null);
      const end = Number(draft.duration) || Infinity;
      const fileUs = Math.round((probed?.durationMs ?? 0) * 1000) || end;
      // Where the user laid it on the timeline: its start, what was trimmed off its head, its length (of the file:
      // at `speed` it lasts length / speed on the timeline, so up to the template's end × speed of the file).
      const startUs = Math.min((input.music.startMs ?? 0) * 1000, end);
      const sourceUs = Math.min((input.music.inMs ?? 0) * 1000, fileUs);
      const length = Math.max(
        0,
        Math.min(
          fileUs - sourceUs,
          (end - startUs) * speed,
          input.music.lengthMs ? input.music.lengthMs * 1000 : Infinity,
        ),
      );
      for (const a of templateAudios) sources[a.path] = "picked";
      clipsMuted = true;
      const swappedIn = soundFromPreview(draft, finalPath(name), fileUs, {
        name: "Nhạc nền",
        volume: input.music.volume,
        startUs,
        sourceUs,
        durationUs: length,
        speed,
      });
      const segmentId =
        swappedIn?.segmentId ??
        (!swappedIn && length > 0
          ? addVoiceTrack(
              draft,
              [
                {
                  path: finalPath(name),
                  startUs,
                  durationUs: length,
                  sourceUs,
                  fileUs,
                  speed,
                },
              ],
              input.music.volume,
              "Music",
            )[0]
          : null);
      if (segmentId)
        music = {
          segmentId,
          own: input.music.own === true,
          startMs: Math.round(startUs / 1000),
          inMs: Math.round(sourceUs / 1000),
          lengthMs: Math.round(length / 1000),
          volume: input.music.volume,
          ...(speed !== 1 ? { speed } : {}),
        };
      // The template's clips keep their own sound muted under the new music.
      for (const t of (draft.tracks ?? []) as Obj[])
        if (t.type === "video")
          for (const s of t.segments as Obj[]) s.volume = 0;
    } else if (templateAudios.length > 0 && allCached) {
      for (const a of templateAudios) {
        const key = a.path as string;
        const from = cachedAudio.get(key)!;
        const name = made.get(key) ?? `sound_${made.size + 1}${extname(from)}`;
        if (!made.has(key)) await copyFile(from, join(mediaDir(temp), name));
        made.set(key, name);
        a.path = finalPath(name);
        sources[key] = "cache";
      }
    } else if (templateAudios.length > 0 && input.previewAudio) {
      const name = `preview_sound${extname(input.previewAudio) || ".m4a"}`;
      await copyFile(input.previewAudio, join(mediaDir(temp), name));
      const probed = await probeMedia(input.previewAudio).catch(() => null);
      const fileUs = Math.round(
        (probed?.durationMs ?? Number(draft.duration) / 1000) * 1000,
      );
      for (const a of templateAudios) sources[a.path] = "preview";
      const laid = soundFromPreview(draft, finalPath(name), fileUs);
      clipsMuted = laid !== null;
      if (laid?.segmentId)
        music = {
          segmentId: laid.segmentId,
          own: true,
          startMs: 0,
          inMs: 0,
          lengthMs: Math.round(laid.durationUs / 1000),
          volume: 1,
        };
    } else {
      for (const a of templateAudios) {
        const key = a.path as string;
        const name = `sound_${made.size + 1}.m4a`;
        const seconds = Math.max(1, (a.duration || 1_000_000) / 1e6);
        await ffmpeg([
          "-f",
          "lavfi",
          "-i",
          "anullsrc=r=44100:cl=stereo",
          "-t",
          String(seconds),
          "-c:a",
          "aac",
          join(mediaDir(temp), name),
        ]);
        made.set(key, name);
        a.path = finalPath(name);
        sources[key] = "standin";
        standins++;
      }
    }

    if (input.music) progress.step("sound", "done", "nhạc nền đã chọn");
    else if (templateAudios.length) {
      const how = Object.values(sources).includes("preview")
        ? "từ video xem trước"
        : allCached
          ? "bản gốc"
          : "câm";
      progress.step("sound", "done", how);
    }

    // The voice (4/12/2026): its own audio track over the template's sound, each line from its start.
    const voices = input.voices ?? [];
    if (voices.length) {
      const laid: Parameters<typeof addVoiceTrack>[1] = [];
      for (const [i, take] of voices.entries()) {
        const name = `voice_${i + 1}${extname(take.path) || ".wav"}`;
        await copyFile(take.path, join(mediaDir(temp), name));
        laid.push({
          path: finalPath(name),
          startUs: take.startMs * 1000,
          durationUs: take.durationMs * 1000,
          sourceUs: (take.inMs ?? 0) * 1000,
        });
      }
      const ids = addVoiceTrack(draft, laid, input.voiceVolume ?? 1);
      const endMs = (Number(draft.duration) || Infinity) / 1000;
      voices.forEach((take, i) => {
        if (ids[i])
          voiceSync.push({
            lineId: take.lineId ?? "",
            segmentId: ids[i],
            startMs: take.startMs,
            inMs: take.inMs ?? 0,
            lengthMs: Math.round(
              Math.min(take.durationMs, endMs - take.startMs),
            ),
            volume: input.voiceVolume ?? 1,
          });
      });
      progress.step("voice", "done", `${ids.filter(Boolean).length} lời`);
    } else progress.step("voice", "skipped");

    // The cover (4/12/2026): its picture made to the canvas' shape, its words in the template's own text layers.
    let coverSync: TemplateSyncMap["cover"] = null;
    let coverFile: string | null = null;
    // A template with no cover of its own gets one when a cover is set on the page (none set: the project stays without).
    if (input.cover) ensureCoverDraft(draft);
    const coverDraft = coverDraftOf(draft);
    if (coverDraft) {
      const photo = coverPictureOf(coverDraft.sub);
      const source =
        input.coverPicture ??
        input.photos.find((p): p is string => !!p) ??
        null;
      const own =
        !source && photo && input.cacheDir && isTemplatePath(photo.path)
          ? originalIn(input.cacheDir, photo.path)
          : null;
      const dim = coverDimOf(input.cover);
      const from = source ?? own;
      let picture: { path: string; width: number; height: number } | null =
        null;
      if (from) {
        const canvas = draft.canvas_config ?? {};
        const w0 = Number(canvas.width) || 720;
        const h0 = Number(canvas.height) || 1280;
        const k = Math.max(1, 1080 / Math.min(w0, h0));
        const width = even(w0 * k);
        const height = even(h0 * k);
        const reuse =
          input.oldCover &&
          input.oldCover.source === coverKey(source, dim) &&
          input.oldCover.path &&
          existsSync(resolvedPath(input.oldCover.path, folderPath))
            ? input.oldCover.path
            : null;
        if (reuse) picture = { path: reuse, width, height };
        else {
          const name = `cover_${Date.now()}.jpg`;
          coverFile = join(mediaDir(temp), name);
          await coverPictureFile(from, coverFile, width, height, dim).catch(
            () => {
              coverFile = null;
            },
          );
          if (coverFile) picture = { path: finalPath(name), width, height };
        }
      }
      const laid = layCover(
        draft,
        picture,
        input.cover,
        input.cover?.style || input.cover?.layout?.some((l) => l.font)
          ? await coverFontTools()
          : undefined,
      );
      if (laid)
        coverSync = {
          ...laid,
          path: picture?.path ?? "",
          source: coverKey(source, dim),
        };
    }

    // Effects, animations, transitions, fonts: the phone's cache paths → CapCut PC's copies (or "": fetched by id).
    progress.step("effects", "working");
    const blends = mixModes();
    let repointed = 0;
    let fetchById = 0;
    // `media`: inside the videos/audios lists, laid above — only the template's relative resource paths there
    // (an Android picture `/storage/…` is media, not a resource).
    const walk = (node: unknown, media = false): void => {
      if (Array.isArray(node)) return node.forEach((n) => walk(n, media));
      if (!node || typeof node !== "object") return;
      const o = node as Obj;
      for (const key of ["path", "font_path"]) {
        if (media) {
          if (isTemplatePath(o[key]) && !/^(video|audio)\//.test(o[key])) {
            const found = cachedResource(o);
            o[key] = found;
            if (found) repointed++;
            else fetchById++;
          }
          continue;
        }
        if (key === "path" && isPhoneAdjust(o.path)) {
          o.path = adjustPath(o.path);
          if (o.path) repointed++;
          else fetchById++;
          continue;
        }
        if (isPhonePath(o[key]) && !/^(video|audio)\//.test(o[key])) {
          const id =
            o.resource_id ||
            o.effect_id ||
            o.font_resource_id ||
            o.font_id ||
            o.id;
          const found =
            (o.type === "mix_mode" && blends.get(String(id))) ||
            cachedResource(o);
          o[key] = found;
          if (found) repointed++;
          else fetchById++;
          continue;
        }
        // A resource the template left without a path: CapCut fetches it by id when the project opens, and an
        // export started before that ends goes out without it — point it at the cached copy when there is one.
        if (
          key === "path" &&
          o.path === "" &&
          /^\d{6,}$/.test(String(o.effect_id || o.resource_id || ""))
        ) {
          const found =
            (o.type === "mix_mode" &&
              blends.get(String(o.resource_id || o.effect_id))) ||
            cachedResource(o);
          if (found) {
            o.path = found;
            repointed++;
          } else fetchById++;
        }
      }
      for (const value of Object.values(o)) walk(value, media);
    };
    for (const [list, value] of Object.entries(draft.materials as Obj))
      walk(value, list === "videos" || list === "audios");
    // Text styles keep their font and text style ("effectStyle") inside the content string, as package paths
    // (`text/<md5>/font.ttf`, `textEffect/<md5>`), the cover's words too. A font that isn't found drops the whole
    // line from CapCut's export without a word, so anything that isn't a file here goes to the cached copy.
    for (const t of allTexts(draft)) {
      try {
        const content = JSON.parse(t.content);
        for (const s of content.styles ?? []) {
          for (const r of [s.font, s.effectStyle] as (Obj | undefined)[]) {
            // Only the template's own paths: Sunbee's cover fonts are files here or `C:/<name>.ttf` placeholders
            // CapCut fetches by id — left as they are.
            if (!r?.id || !(isPhonePath(r.path) || r.path === "")) continue;
            const found = cachedEffect(r.id);
            if (found || r.path !== "") r.path = found;
            if (found) repointed++;
            else fetchById++;
          }
        }
        t.content = JSON.stringify(content);
      } catch {
        // not JSON: left as it is
      }
    }

    progress.step(
      "effects",
      "done",
      fetchById
        ? `${repointed} có sẵn · ${fetchById} CapCut tự tải`
        : `${repointed} có sẵn`,
    );

    fitSegments(draft, swapped);
    // The template's own words, as the user changed them (in the template's mould) or deleted.
    applyTexts(draft, input.texts);
    const audioTracks = ((draft.tracks ?? []) as Obj[]).filter(
      (t) => t.type === "audio",
    );
    return {
      draft,
      sources,
      standins,
      fetchById,
      swapped,
      sync: {
        audio: {
          segments: audioTracks.flatMap((t) =>
            (t.segments as Obj[]).map((seg) => String(seg.id)),
          ),
          tracks: audioTracks.map((t) => String(t.id)),
          materials: ((draft.materials.audios ?? []) as Obj[]).map((a) =>
            String(a.id),
          ),
        },
        voices: voiceSync,
        clipsMuted,
        music,
        slots: slotSync.sort((a, b) => a.slot - b.slot),
        cover: coverSync,
        ...(input.texts ? { texts: input.texts } : {}),
      },
      coverFile,
    };
  }
}

/**
 * CapCut PC's "Cover" box on the timeline shows the timeline's own copy of the cover (`Timelines/<id>/draft_cover.jpg`;
 * the timeline's id is the draft's). CapCut makes `Timelines/<id>/` when it first opens a project, copying the
 * project's files but not that picture — and Sunbee opens CapCut right after writing, so the box stayed empty until an
 * update wrote the copy (8/12/2026, "Lang thang Hà Nội"; "Template 08-12 10h36" showed its cover once it had one). Only
 * into timelines CapCut made itself (`Timelines/project.json` there): a `Timelines` folder without it makes CapCut
 * refuse the project — "Không thể dùng dự án … đường dẫn của dự án không đúng" (8/12/2026, "Lang thang Thái Bình", a
 * new project written with the picture alone there). A new project gets it on its first update after CapCut opened it.
 */
async function coverForTimeline(dir: string, draftId: string): Promise<void> {
  const cover = join(dir, "draft_cover.jpg");
  if (!draftId || !existsSync(cover)) return;
  if (!existsSync(join(dir, "Timelines", "project.json"))) return;
  const timeline = join(dir, "Timelines", draftId);
  if (!existsSync(timeline)) return;
  await copyFile(cover, join(timeline, "draft_cover.jpg"));
}

export async function writeTemplateDraft(
  input: DraftInput,
): Promise<DraftResult> {
  const root = defaultCapcutDraftsRoot();
  if (!root || !existsSync(root))
    throw new Error("Không tìm thấy thư mục bản nháp của CapCut trên máy.");
  const folderPath = join(root, input.folderName);
  if (existsSync(folderPath) && !input.replace)
    throw new Error(`CapCut đã có dự án tên ${input.folderName}.`);
  const temp = join(root, `.sunbee-template-${randomUUID()}`);
  const progress = input.progress ?? silentProgress;
  try {
    const { draft, sources, standins, fetchById, sync, coverFile } =
      await composeDraft(input, folderPath, "template-media", temp);
    // Fixed overlay tracks (beat pulses, flashes) laid as one segment each: "Đăng làm mẫu" lists every picture/video
    // segment as a clip to replace (8/12/2026: 2 photos, 49 clips to untick on the phone). Not on an update: CapCut's
    // own project keeps the layers it was made with.
    await mergeFixedLayers(draft, { at: folderPath, into: temp });
    progress.step("write", "working");
    // The project's picture in CapCut's list: the cover as the page drew it, else its picture alone.
    if (input.coverImage)
      await layCoverImage(draft, input.coverImage, temp, folderPath);
    else if (coverFile)
      await copyFile(coverFile, join(temp, "draft_cover.jpg"));
    draft.id = randomUUID().toUpperCase();
    const info = JSON.stringify(draft);
    const now = Date.now();
    const durationUs = Number(draft.duration) || 0;
    const files: Record<string, string> = {
      "draft_info.json": info,
      "draft_info.json.bak": JSON.stringify(emptyDraftInfo(), null, 4),
      "template-2.tmp": JSON.stringify(emptyDraftInfo()),
      "template.tmp": JSON.stringify(legacyTemplateTmp()),
      "draft_meta_info.json": JSON.stringify(
        draftMetaInfo({
          draftId: randomUUID().toUpperCase(),
          folderName: input.folderName,
          draftsRoot: root,
          folderPath,
          createdUs: now * 1000,
          durationUs,
          timelineSize: Buffer.byteLength(info),
        }),
      ),
      ...sideFiles(Math.floor(now / 1000)),
    };
    for (const [relative, text] of Object.entries(files)) {
      const path = join(temp, relative);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, "utf8");
    }
    await writeSyncMap(temp, {
      version: 1,
      writtenAt: new Date().toISOString(),
      ...sync,
    });
    await coverForTimeline(temp, String(draft.id));
    if (input.replace && existsSync(folderPath)) {
      // The old project out of the way only once the new one is whole; CapCut's id for it kept.
      try {
        const meta = JSON.parse(
          readFileSync(join(folderPath, "draft_meta_info.json"), "utf8"),
        ) as Obj;
        const fresh = JSON.parse(
          readFileSync(join(temp, "draft_meta_info.json"), "utf8"),
        ) as Obj;
        if (typeof meta.draft_id === "string" && meta.draft_id) {
          fresh.draft_id = meta.draft_id;
          await writeFile(
            join(temp, "draft_meta_info.json"),
            JSON.stringify(fresh),
            "utf8",
          );
        }
      } catch {
        // no readable meta: the new one's own id
      }
      const old = join(root, `.sunbee-old-${randomUUID()}`);
      await rename(folderPath, old);
      await rename(temp, folderPath);
      await rm(old, { recursive: true, force: true });
    } else await rename(temp, folderPath);
    progress.step("write", "done", input.folderName);
    return { folderPath, sources, standins, fetchById, durationUs };
  } catch (error) {
    await rm(temp, { recursive: true, force: true });
    throw error;
  }
}

/**
 * CapCut lists every audio/video file a project used in its media panel (`draft_meta_info.json` → `draft_materials`) and
 * asks to "link" any of them that is gone when the project opens (4/12/2026, the user's screenshot: "Liên kết tệp phương
 * tiện" for the voice takes of earlier updates). Entries for Sunbee's own media folders (`Resources/template-media…`)
 * whose file is gone are dropped; every other entry stays as CapCut wrote it.
 */
export async function pruneImportedMedia(folderPath: string): Promise<number> {
  const file = join(folderPath, "draft_meta_info.json");
  let meta: Obj;
  try {
    meta = JSON.parse(await readFile(file, "utf8")) as Obj;
  } catch {
    return 0;
  }
  const where = (path: unknown): string | null => {
    const raw = typeof path === "string" ? path.replaceAll("\\", "/") : "";
    if (!/(^|\/)Resources\/template-media[^/]*\//.test(raw)) return null;
    if (raw.startsWith("./")) return join(folderPath, raw.slice(2));
    return resolvedPath(raw, folderPath);
  };
  let dropped = 0;
  for (const group of (meta.draft_materials as Obj[] | undefined) ?? []) {
    if (!Array.isArray(group.value)) continue;
    group.value = (group.value as Obj[]).filter((item) => {
      const path = where(item.file_Path);
      if (path === null || existsSync(path)) return true;
      dropped++;
      return false;
    });
  }
  if (dropped) await writeFile(file, JSON.stringify(meta), "utf8");
  return dropped;
}

/**
 * Updates a project Sunbee made, in place (4/12/2026, two-way sync): the page's work is laid fresh, then only Sunbee's
 * parts of the project as CapCut last saved it are swapped for the new (`patchDraft`) — every other change made in
 * CapCut stays. Its new media go in a folder of their own; folders nothing points to any more are removed. The caller
 * makes sure CapCut doesn't hold the project open.
 */
export async function updateTemplateDraft(
  input: DraftInput & { folderPath: string; old: TemplateSyncMap },
): Promise<DraftResult> {
  const { folderPath, old } = input;
  const live = await liveDraft(folderPath);
  const files = await timelineFiles(folderPath);
  if (!live || !files.length)
    throw new Error("Không đọc được dự án CapCut cần cập nhật.");
  const mediaName = `template-media-${Date.now()}`;
  const temp = join(dirname(folderPath), `.sunbee-template-${randomUUID()}`);
  const progress = input.progress ?? silentProgress;
  try {
    const fresh = await composeDraft(
      { ...input, oldCover: old.cover },
      folderPath,
      mediaName,
      temp,
    );
    progress.step("write", "working");
    if (!input.coverImage && fresh.coverFile)
      await copyFile(
        fresh.coverFile,
        join(folderPath, "draft_cover.jpg"),
      ).catch(() => undefined);
    const next: TemplateSyncMap = {
      version: 1,
      writtenAt: new Date().toISOString(),
      ...fresh.sync,
      // A slot not laid again keeps what it had.
      slots: fresh.sync.slots.map((slot) =>
        input.skipSlots?.has(slot.slot)
          ? (old.slots.find((s) => s.slot === slot.slot) ?? slot)
          : slot,
      ),
    };
    const base = structuredClone(live.draft);
    patchDraft(base, fresh.draft, old, next, fresh.swapped);
    if (input.coverImage) {
      await layCoverImage(base, input.coverImage, folderPath, folderPath);
      // A project CapCut never opened has no timeline folder yet: its copy laid now.
      await coverForTimeline(folderPath, String(base.id ?? ""));
    }
    const media = join(temp, "Resources", mediaName);
    if (existsSync(media)) {
      await mkdir(join(folderPath, "Resources"), { recursive: true });
      await rename(media, join(folderPath, "Resources", mediaName));
    }
    const text = JSON.stringify(base);
    for (const f of files) await writeFile(f.file, text, "utf8");
    await writeSyncMap(folderPath, next);
    // Media folders the project no longer points to (an earlier update's voice takes, music…).
    for (const entry of await readdir(join(folderPath, "Resources"), {
      withFileTypes: true,
    }).catch(() => []))
      if (
        entry.isDirectory() &&
        entry.name.startsWith("template-media") &&
        !text.includes(`/Resources/${entry.name}/`)
      )
        await rm(join(folderPath, "Resources", entry.name), {
          recursive: true,
          force: true,
        });
    await pruneImportedMedia(folderPath);
    progress.step("write", "done", basename(folderPath));
    return {
      folderPath,
      sources: fresh.sources,
      standins: fresh.standins,
      fetchById: fresh.fetchById,
      durationUs: Number(base.duration) || 0,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
