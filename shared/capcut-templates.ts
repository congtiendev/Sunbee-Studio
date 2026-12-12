import type { VoiceTone } from "./voice-tones.js";
import {
  COVER_BOX_MAX,
  COVER_MIN_WIDTH,
  coverFontById,
} from "./cover-styles.js";
import type { LibraryAsset } from "./types.js";
/**
 * "Mẫu CapCut": a CapCut template rebuilt as a CapCut PC project from its link (`server/modules/capcut-templates/`,
 * rules in skill `capcut-templates`). Only public sources and what is already on this computer: the template's page,
 * its `template-draft-<id>` package (the edit, no media), its preview video, and CapCut PC's own template cache.
 */

/** What a media file of the template is (rules §4). */
export type TemplateMediaKind =
  /** A picture/clip the user replaces (`mutable_config.mutable_materials`). */
  | "slot"
  /** CapCut's plain black picture ("黑"). */
  | "black"
  /** A fixed clip or picture of the template. */
  | "clip"
  /** Music or sound. */
  | "audio";

/** Where a media file of the built project came from. */
export type TemplateMediaSource =
  /** The original file: the template's package (cptboost) or CapCut PC's template cache (`User Data/Resources/templateDraft`). */
  | "cache"
  /** The template's preview video (its sound). */
  | "preview"
  /** A library picture picked for a slot. */
  | "picked"
  /** A free background photo ("Ảnh nền") put where the original is missing. */
  | "free"
  /** Made with ffmpeg: same size and length, numbered (black under a blend mode). */
  | "standin";

export interface CapcutTemplateMedia {
  /** The path inside the template ("video/…", "audio/…"): the key of the media. */
  path: string;
  kind: TemplateMediaKind;
  /** Material type in the edit: "photo", "video", "extract_music", "music"… */
  type: string;
  width?: number;
  height?: number;
  durationMs: number;
  /** Slot number (1-based) for a slot, in the edit's order. */
  slot?: number;
  /** The original is in CapCut PC's template cache. */
  cached: boolean;
}

export interface CapcutTemplateProject {
  /** CapCut draft folder name. */
  folderName: string;
  createdAt: string;
  /** Media path → where the project's file came from. */
  sources: Record<string, TemplateMediaSource>;
  /** How many media files are stand-ins (0 = every fixed file is the original or the preview's sound). */
  standins: number;
  /** Effects/fonts not on this computer yet: CapCut downloads them by id when the project opens. */
  fetchById: number;
  /** The picks + voice it was made with (absent on projects made before 4/12/2026). */
  work?: CapcutTemplateWork;
  note?: string;
}

export interface CapcutTemplateCheck {
  /** Exported MP4 (CapCut's export folder). */
  mp4: string;
  /** Median SSIM of the export against the preview video (~0.93 = the same after CapCut's re-encode). */
  ssimMedian: number | null;
  /** Frames compared. */
  samples: number;
  checkedAt: string;
  note?: string;
}

export interface CapcutTemplate {
  id: string;
  templateId: string;
  /** Its CapCut link ("" for a template made in Sunbee). */
  link: string;
  /** Made by "Tạo template" (no CapCut link): the build and the style it came from. */
  made?: { buildId: string; style: string; styleLabel: string };
  /** Its name: the user's own (renamed in Sunbee, the CapCut project's name too), else CapCut's title. */
  title: string;
  /** CapCut's own title for the template. */
  originalTitle: string;
  description: string;
  /** Served by Sunbee (`/api/capcut-templates/templates/:id/cover`), or "" when the page had none. */
  coverUrl: string;
  /** Served by Sunbee (`…/preview`), or "" when the preview couldn't be downloaded. */
  previewUrl: string;
  /** The preview's sound as a file (the template's own music), "" before it is made. */
  soundUrl: string;
  width: number;
  height: number;
  durationMs: number;
  /** Pictures/clips the user replaces. */
  slots: number;
  media: CapcutTemplateMedia[];
  /** The template's originals are in CapCut PC's cache (that folder name), or null. */
  cacheFolder: string | null;
  /** Where the originals come from: the template's whole package (cptboost), CapCut PC's cache, or none. */
  originals: "package" | "capcut" | null;
  /** The video tracks' segments (the main track's are the places a voice line can start). */
  segments: TemplateSegment[];
  /** The template's own words (its text tracks, not the cover), in the order they show. */
  texts: TemplateText[];
  /** The cover's text layers and own picture; null when the template has no cover of its own. */
  cover: TemplateCoverInfo | null;
  /** The pictures picked for the slots, saved as a draft ("Lưu bản nháp"), or null. */
  draft: CapcutTemplateDraft | null;
  project: CapcutTemplateProject | null;
  check: CapcutTemplateCheck | null;
  createdAt: string;
  updatedAt: string;
}

/** One line read aloud over the template, from `startMs` (a segment's start, or any time) until it is said. */
export interface TemplateVoiceLine {
  id: string;
  text: string;
  startMs: number;
  /** The main track's segment it starts with (its index in `segments`), when picked by segment. */
  segment?: number;
  /** Trimmed off the take's start (ms), dragged on the timeline; absent = 0. */
  inMs?: number;
  /** How much of the take plays (ms), from `inMs`; absent = the rest of the take. */
  lengthMs?: number;
}

/** The voice laid over a template (4/12/2026): one voice, one level, its lines. */
export interface TemplateVoice {
  /** The voice profile that reads (Thư viện → Giọng nói). */
  profileId: string;
  /** 0–2 (1 = as read). */
  volume: number;
  /** Reading speed 0.5–2 (pitch kept); absent = 1. A line's `inMs`/`lengthMs` are on the sped-up take. */
  speed?: number;
  /** The tone it is read in (`shared/voice-tones.ts`); absent = natural. */
  tone?: VoiceTone;
  /** The tone's pauses at line ends and commas, scaled 0–2 (0 = one read, no pauses); absent = 1. */
  pause?: number;
  /** How much reverb (0–1); absent = the tone's own. */
  reverb?: number;
  /** Lower the background music while a line is read; absent = on. */
  duck?: boolean;
  /** How far the music goes down (dB, −30…−2); absent = `DUCK_DB`. */
  duckDb?: number;
  lines: TemplateVoiceLine[];
}

/** What the user sets on a template before making the project: the slots' pictures/videos and the voice. */
/** The background music put in place of the template's own sound (4/12/2026). */
export interface TemplateMusic {
  /** A library audio file ("" with `own`). */
  fileId: string;
  /** The template's own sound (its preview's sound), laid where the user dragged/trimmed it. */
  own?: boolean;
  /** 0–2 (1 = as recorded). */
  volume: number;
  /** Its name in the library, for showing. */
  name?: string;
  /** Where it starts on the template's timeline (ms); absent = 0. */
  startMs?: number;
  /** Trimmed off the file's start (ms); absent = 0. */
  inMs?: number;
  /** How much plays (ms of the file), from `inMs`; absent = until the file or the template ends. */
  lengthMs?: number;
  /**
   * Its speed (1 = as recorded; CapCut's segment `speed`, pitch kept): on the timeline it lasts `lengthMs / speed`.
   * Absent = 1.
   */
  speed?: number;
}

/** The music's speed the page offers (the slider); CapCut's own edits are kept within `MUSIC_SPEED_LIMITS`. */
export const MUSIC_SPEED_MIN = 0.5;
export const MUSIC_SPEED_MAX = 2;
const MUSIC_SPEED_LIMITS = [0.1, 10] as const;

/** A music's speed cleaned (two decimals, within CapCut's sane range), 1 when absent or not a number. */
export function musicSpeedOf(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return (
    Math.round(
      Math.min(MUSIC_SPEED_LIMITS[1], Math.max(MUSIC_SPEED_LIMITS[0], n)) * 100,
    ) / 100
  );
}

/** A clip's times cleaned: whole ms, never negative; a length below 100 ms is dropped (= the rest). */
export function clipTimes(value: {
  startMs?: unknown;
  inMs?: unknown;
  lengthMs?: unknown;
}): { startMs?: number; inMs?: number; lengthMs?: number } {
  const ms = (v: unknown) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const startMs = ms(value.startMs);
  const inMs = ms(value.inMs);
  const lengthMs = ms(value.lengthMs);
  return {
    ...(startMs ? { startMs } : {}),
    ...(inMs ? { inMs } : {}),
    ...(lengthMs >= 100 ? { lengthMs } : {}),
  };
}

export interface CapcutTemplateWork {
  /** Library files (ids) for the slots, in slot order; "" = none picked. */
  photoFileIds: string[];
  voice: TemplateVoice | null;
  /** Background music in place of the template's sound; absent/null = the template's own. */
  music?: TemplateMusic | null;
  /** The project's cover (its picture and words); absent/null = the template's cover with the first slot's picture. */
  cover?: TemplateCover | null;
  /**
   * The template's words changed in its own mould (by text material id): the new words, or null = deleted; absent = as
   * the template wrote it.
   */
  texts?: Record<string, string | null>;
}

/**
 * One of the template's own words (`templateTexts`): its text material, and the layers stacked with it — the same words
 * at the same time (an outline or glow drawn as a second layer) — which an edit changes together (`ids`, keys of the
 * work's `texts`), its words and when it shows.
 */
export interface TemplateText {
  id: string;
  ids: string[];
  words: string;
  startMs: number;
  durationMs: number;
}

/**
 * The cover of the CapCut project (4/12/2026, the user: "put the cover straight into CapCut"): CapCut keeps it as a
 * small draft inside the project (`cover.cover_draft_id` → `materials.drafts[]`): one picture and the template's text
 * layers (font, size, shadow, place). Sunbee lays the picture and the words there; the rest stays the template's.
 */
export interface TemplateCover {
  /** The cover's picture (a library file, a picture or a video's frame); absent = the first slot's picture. */
  fileId?: string;
  /** Each text layer's words, in the template's order; absent/null entry = as the template wrote it. */
  texts?: (string | null)[];
  /**
   * A ready-made text style (`COVER_STYLES` id): the cover's lines get its CapCut fonts, colours, outline, shadow,
   * sizes and places (`texts` are then its lines' words); absent = the template's own text layers as they are.
   */
  style?: string;
  /** How dark a layer lies over the picture so the words read, 0–`COVER_DIM_MAX` (0 = the picture as it is); absent =
   * `COVER_DIM`. */
  dim?: number;
  /**
   * The cover's lines as the user laid them on the page (4/12/2026, the user: "click the cover, add and remove words,
   * move them"): when set, exactly these lines in this order (`texts` is then unused); absent = the style's lines (or
   * the template's layers) where they are.
   */
  layout?: CoverLayoutLine[];
}

/** One line of a cover laid by hand. */
export interface CoverLayoutLine {
  /** Whose look it takes: the index of the style's line, or of the template's text layer. */
  from: number;
  /** Its words; absent = that line's own (typed in the template, or the style's sample). */
  text?: string;
  /** Its centre, 0–1 from the left / top of the frame; absent = where that line sits. */
  x?: number;
  y?: number;
  /** Its size × this; absent = 1 (the page shows it as px of the canvas). */
  scale?: number;
  /** Its box's width, a share of the frame's width (dragged on the stage): longer words go to the next row; absent =
   * as wide as fits (`coverBoxWidth`). */
  width?: number;
  /** Its font (a `COVER_FONTS` resource id: CapCut library fonts that write Vietnamese); absent = that line's own. */
  font?: string;
  /** Its colour ("#rrggbb"); absent = that line's own. */
  color?: string;
  /** Its outline's colour, or "none" for no outline; absent = that line's own. */
  stroke?: string;
  /** Its outline's thickness, a share of the font size (`COVER_STROKE_MIN`–`COVER_STROKE_MAX`); absent = its own. */
  strokeWidth?: number;
  /** Space between its letters, in ems (`COVER_SPACING_MIN`–`MAX`); absent = its own. */
  spacing?: number;
  /** Its glow's colour, or "none" for no glow; absent = that line's own. */
  glow?: string;
}

/** A colour as a laid line keeps it: "#rrggbb" (lower case), "none" where allowed, else undefined. */
function cleanColor(value: unknown, none: boolean): string | undefined {
  if (typeof value !== "string") return undefined;
  if (none && value === "none") return value;
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
}

/** Thinnest and thickest outline a cover line takes (a share of the font size). */
export const COVER_STROKE_MIN = 0.02;
export const COVER_STROKE_MAX = 0.3;

/** Tightest and widest letter spacing a cover line takes (ems). */
export const COVER_SPACING_MIN = -0.1;
export const COVER_SPACING_MAX = 0.6;

/** Most lines a cover takes. */
export const COVER_MAX_LINES = 12;

/** A cover's laid lines as sent by the page, cleaned; null when there are none to keep. */
export function cleanCoverLayout(value: unknown): CoverLayoutLine[] | null {
  if (!Array.isArray(value)) return null;
  const num = (v: unknown, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.round(Math.min(hi, Math.max(lo, v)) * 10000) / 10000
      : undefined;
  const out: CoverLayoutLine[] = [];
  for (const raw of value.slice(0, COVER_MAX_LINES)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Partial<CoverLayoutLine>;
    const from =
      typeof r.from === "number" && Number.isInteger(r.from) ? r.from : -1;
    if (from < 0 || from >= 20) continue;
    const x = num(r.x, -0.2, 1.2);
    const y = num(r.y, -0.2, 1.2);
    const scale = num(r.scale, 0.05, 10);
    const width = num(r.width, COVER_MIN_WIDTH, COVER_BOX_MAX);
    const font =
      typeof r.font === "string" && coverFontById(r.font) ? r.font : undefined;
    const color = cleanColor(r.color, false);
    const stroke = cleanColor(r.stroke, true);
    const strokeWidth = num(r.strokeWidth, COVER_STROKE_MIN, COVER_STROKE_MAX);
    const spacing = num(r.spacing, COVER_SPACING_MIN, COVER_SPACING_MAX);
    const glow = cleanColor(r.glow, true);
    out.push({
      from,
      ...(typeof r.text === "string" ? { text: r.text.slice(0, 200) } : {}),
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(scale !== undefined && scale !== 1 ? { scale } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(font ? { font } : {}),
      ...(color ? { color } : {}),
      ...(stroke ? { stroke } : {}),
      ...(strokeWidth !== undefined ? { strokeWidth } : {}),
      ...(spacing !== undefined ? { spacing } : {}),
      ...(glow ? { glow } : {}),
    });
  }
  return out;
}

/** How much the cover's picture is darkened under the words (4/12/2026, the user: "a light overlay so the text reads,
 * switchable"): baked into the cover's picture file. */
export const COVER_DIM = 0.35;
export const COVER_DIM_MAX = 0.8;

/** The cover's darkening as laid (0 = none). */
export const coverDimOf = (cover: TemplateCover | null | undefined): number =>
  typeof cover?.dim === "number" && Number.isFinite(cover.dim)
    ? Math.min(COVER_DIM_MAX, Math.max(0, Math.round(cover.dim * 100) / 100))
    : COVER_DIM;

/** One text layer of a template's cover, as the page shows it (placed like CapCut does on the canvas). */
export interface CoverTextLayer {
  /** The template's words. */
  text: string;
  /** The layer's centre on the canvas: 0–1 from the left / top. */
  x: number;
  y: number;
  /** Font size as a share of the canvas width (CapCut's size × the layer's scale). */
  size: number;
  /** "#rrggbb". */
  color: string;
  italic: boolean;
  /** CapCut's resource id of its font (`…/fonts/:id` serves the file when CapCut PC has it), or "". */
  fontId: string;
  /** The font's name ("Montserrat-Bold"), for a stand-in while it loads or when it is missing. */
  fontName: string;
  /** Space between letters, in ems (CapCut's `letter_spacing`). */
  spacing?: number;
  /** A soft dark shadow / an outline as in the template. */
  shadow: boolean;
  outline: boolean;
  rotation: number;
}

/** What a template's cover is made of; null when the template has no cover draft (only a picture can then be set). */
export interface TemplateCoverInfo {
  /** The template's own cover picture (served by Sunbee), or "" when the package has none. */
  pictureUrl: string;
  texts: CoverTextLayer[];
}

export interface CapcutTemplateDraft extends CapcutTemplateWork {
  savedAt: string;
}

/** A saved draft kept as a version ("Lưu bản nháp" adds one), to look at or restore. */
export interface CapcutTemplateVersion {
  id: string;
  /** 1, 2, 3… per template. */
  number: number;
  work: CapcutTemplateWork;
  createdAt: string;
}

/** A segment of the template's video tracks, as the preview lays a slot's pick over the template's own preview. */
export interface TemplateSegment {
  /** 0 = the main track. */
  track: number;
  startMs: number;
  durationMs: number;
  /** The slot it shows (1-based), when it is one. */
  slot?: number;
  /** Where its picture is on the frame, 0–1 of the canvas (left, top, width, height). */
  box: { x: number; y: number; w: number; h: number };
}

export interface CapcutTemplateAddRequest {
  /** A template link (short or full), or the template's id. */
  link: string;
  /** The name it gets in Sunbee (and its CapCut project), asked before it is read; absent = CapCut's title. */
  name?: string;
}

/** A link read just enough to name it (`GET …/peek`): CapCut's title, and the name it has when Sunbee has it already. */
export interface CapcutTemplatePeek {
  templateId: string;
  /** CapCut's title ("" when its page couldn't be read). */
  title: string;
  /** Its name in Sunbee, when it was added before. */
  name: string | null;
}

export interface CapcutTemplateBuildRequest {
  /** Library pictures (file ids) for the slots, in slot order; a missing one gets a numbered stand-in. */
  photoFileIds?: string[];
  /** The voice to lay over the template, or none. */
  voice?: TemplateVoice | null;
  /** Background music in place of the template's sound, or none (the template's own). */
  music?: TemplateMusic | null;
  /** The project's cover (picture + words), or the template's with the first slot's picture. */
  cover?: TemplateCover | null;
  /**
   * The template's words changed in its own mould (by text material id): the new words, or null = deleted; absent = as
   * the template wrote it.
   */
  texts?: Record<string, string | null>;
  /** Open the new project in CapCut (default true). */
  open?: boolean;
  /** The project's name in CapCut (typed when making it; absent = "mau_<template>_<time>"). */
  name?: string;
  /** The cover as the page draws it, for CapCut's list picture and its rendered cover (absent = left as they are). */
  coverImage?: CapcutCoverImage | null;
}

/**
 * The made cover as a picture (4/12/2026, the user: "updated CapCut but the cover didn't change"): CapCut shows a
 * project by `draft_cover.jpg` and keeps its own render of the cover (`cover.web_cover_info`), both drawn only when the
 * cover is edited in CapCut — so the page draws the cover it shows (picture, darkening, words in CapCut's fonts) and
 * the project gets that.
 */
export interface CapcutCoverImage {
  /** A JPEG as a data URL. */
  data: string;
  width: number;
  height: number;
}

/** Largest cover picture taken (bytes of the data URL). */
export const COVER_IMAGE_MAX_CHARS = 8 * 1024 * 1024;

/** A cover picture as sent, or null when it isn't one. */
export function cleanCoverImage(value: unknown): CapcutCoverImage | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<CapcutCoverImage>;
  if (
    typeof v.data !== "string" ||
    !v.data.startsWith("data:image/jpeg;base64,") ||
    v.data.length > COVER_IMAGE_MAX_CHARS
  )
    return null;
  const size = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) && n >= 16 && n <= 8192
      ? Math.round(n)
      : 0;
  const width = size(v.width);
  const height = size(v.height);
  return width && height ? { data: v.data, width, height } : null;
}

/**
 * A project name as typed, fit for a CapCut draft folder: Windows' forbidden marks and control characters dropped,
 * spaces evened, at most 80 characters, no dot or space at the end; "" when nothing is left.
 */
export function projectNameOf(value: unknown): string {
  if (typeof value !== "string") return "";
  return (
    value
      // oxlint-disable-next-line no-control-regex -- control characters are what is removed
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80)
      .replace(/[. ]+$/, "")
  );
}

export interface CapcutTemplateBuildResponse {
  template: CapcutTemplate;
  opened: boolean;
  note: string;
  /** An update: the work as written, with the edits taken from CapCut first, and what those were. */
  work?: CapcutTemplateWork;
  changes?: string[];
}

/** What was changed in CapCut on Sunbee's parts of the project (`POST …/pull`), and the work with them taken in. */
export interface CapcutTemplatePull {
  work: CapcutTemplateWork;
  /** One line per change, for the person ("Lời 2: dời sang 00:03"). */
  changes: string[];
  /** CapCut holds the project open now (an update has to wait until it is closed). */
  open: boolean;
  /** The project can be synced (made after 4/12/2026, still in CapCut's folder). */
  syncable: boolean;
}

/** A job the page shows live while it runs: reading a link, making the project, exporting + comparing. */
export type CapcutTemplateJob =
  "add" | "build" | "update" | "check" | "render" | "auto";

/** The steps of each job, in order (the server reports each one's state as it really goes). */
export const TEMPLATE_JOB_STEPS = {
  add: [
    "resolve",
    "page",
    "edit",
    "preview",
    "sound",
    "package",
    "cache",
    "save",
  ],
  build: [
    "package",
    "cache",
    "slots",
    "clips",
    "sound",
    "voice",
    "effects",
    "write",
    "open",
  ],
  /** The project updated in place: CapCut's edits taken in first, then Sunbee's parts laid again. */
  update: [
    "pull",
    "package",
    "cache",
    "slots",
    "clips",
    "sound",
    "voice",
    "effects",
    "write",
  ],
  check: ["export", "compare"],
  /** Build without opening, then CapCut's own export shown on the page. */
  render: [
    "pull",
    "package",
    "cache",
    "slots",
    "clips",
    "sound",
    "voice",
    "effects",
    "write",
    "export",
    "compare",
  ],
  /** "Tạo template": the song's beats, then each style laid on them, written and exported. */
  auto: ["beats", "plan", "write"],
} as const satisfies Record<CapcutTemplateJob, readonly string[]>;

export type CapcutTemplateStepKey =
  (typeof TEMPLATE_JOB_STEPS)[CapcutTemplateJob][number];

export interface CapcutTemplateLiveStep {
  key: CapcutTemplateStepKey;
  state: "waiting" | "working" | "done" | "skipped" | "failed";
  /** A short note of what it found or is at ("3/13", "720×1280"…). */
  detail?: string;
}

/** `GET /api/capcut-templates/live`: the user's job under way (or just ended), or null. */
export interface CapcutTemplateLive {
  job: CapcutTemplateJob;
  /** The template row the job works on (null while a link is still being read). */
  templateRowId: string | null;
  title: string;
  steps: CapcutTemplateLiveStep[];
  /** The job is over (each step's last state stays). */
  done: boolean;
  error?: string;
  startedAt: string;
}

/** A template id: 15–20 digits. */
export const TEMPLATE_ID_PATTERN = /^\d{15,20}$/;

/**
 * The template link inside whatever was pasted — CapCut's share text ("Tôi tìm thấy mẫu tuyệt vời này… https://www.capcut.com/tv2/ZSsqRHXx1/ Hồ
 * trên núi") included: the first capcut.com link, without the punctuation stuck to its end; else a bare template id;
 * else the text as it was (trimmed).
 */
export function templateLinkIn(text: string): string {
  const url = /https?:\/\/[^\s"'<>]*capcut\.com[^\s"'<>]*/i.exec(text)?.[0];
  if (url) return url.replace(/[.,;:!?)\]}»"']+$/, "");
  const id = /(?<!\d)\d{15,20}(?!\d)/.exec(text)?.[0];
  return id ?? text.trim();
}

/** How far the music goes down while a voice line is read (dB, the default and the range the user may pick). */
/**
 * How a voice level 0–2 is heard (4/12/2026, the user: "200% and the level doesn't change"): a take is already evened
 * to `TAKE_LUFS` with its peaks at −1 dBFS, so doubling it only fed the limiter (+1 dB heard). Up to 100% the voice
 * itself is lowered; past 100% the voice stays at 100% and the music (or the template's sound) goes down by as much
 * — 200% = the voice 6 dB further above the music. One rule for the preview and the project.
 */
export function voiceBalance(volume: number | undefined): {
  voice: number;
  music: number;
} {
  const level = Math.min(2, Math.max(0, volume ?? 1));
  return { voice: Math.min(1, level), music: 1 / Math.max(1, level) };
}

export const DUCK_DB = -9;
export const DUCK_DB_MIN = -30;
export const DUCK_DB_MAX = -2;
/** How long the music takes to go down / come back (ms). */
export const DUCK_DOWN_MS = 200;
export const DUCK_UP_MS = 400;

/** The stretches where a voice is heard (timeline ms), overlapping ones joined. */
export function duckWindows(
  spans: { startMs: number; lengthMs: number }[],
): { from: number; to: number }[] {
  const sorted = spans
    .filter((s) => s.lengthMs > 0)
    .map((s) => ({ from: s.startMs, to: s.startMs + s.lengthMs }))
    .sort((a, b) => a.from - b.from);
  const out: { from: number; to: number }[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    // Two lines closer than the ramps stay ducked in between (no pumping).
    if (last && w.from <= last.to + DUCK_DOWN_MS + DUCK_UP_MS)
      last.to = Math.max(last.to, w.to);
    else out.push({ ...w });
  }
  return out;
}

/** A ducking depth kept in range, whole dB (the default when absent or wrong). */
export function duckDbOf(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || value === undefined || value === null)
    return DUCK_DB;
  return Math.min(DUCK_DB_MAX, Math.max(DUCK_DB_MIN, n));
}

/** The music's level while ducked (0–1) for a depth in dB. */
export const duckLevelOf = (db: number) => 10 ** (db / 20);

/** The music's level (level…1) at timeline time `ms`: down a little before each window, back up after it. */
export function duckGain(
  ms: number,
  windows: { from: number; to: number }[],
  level = duckLevelOf(DUCK_DB),
) {
  let depth = 0;
  for (const w of windows) {
    const down = Math.min(
      1,
      Math.max(0, (ms - (w.from - DUCK_DOWN_MS)) / DUCK_DOWN_MS),
    );
    const up = Math.min(1, Math.max(0, (w.to + DUCK_UP_MS - ms) / DUCK_UP_MS));
    depth = Math.max(depth, Math.min(down, up));
  }
  return 1 - (1 - level) * depth;
}

// ---- Instagram: a post's pictures for the slot picker (4/12/2026) ----

/** One picture or clip of an Instagram post, as listed for ticking ("Ảnh từ Instagram"). */
export interface InstagramItem {
  /** Its place in the post, from 0 (a carousel's order). */
  index: number;
  kind: "image" | "video";
  width: number;
  height: number;
  /** The library item when it was downloaded already (picked again instead of fetched twice). */
  asset?: LibraryAsset;
}

/** A post read from its link: its pictures, never downloaded until ticked. */
export interface InstagramPost {
  code: string;
  url: string;
  author?: string;
  items: InstagramItem[];
}

/** The library folder Instagram pictures are kept in. */
export const INSTAGRAM_LIBRARY_CATEGORY = "Instagram";

/** A post's short code from its link (`/p/…`, `/reel/…`, `/tv/…`, with or without the author's name); null otherwise. */
export function instagramCodeOf(link: string): string | null {
  const m =
    /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]{5,40})/i.exec(
      link.trim(),
    );
  return m ? m[1] : null;
}

/**
 * "Đăng làm mẫu" in CapCut (5/12/2026, the user: "fill the name and description when publishing, AI writes them"):
 * CapCut's form takes a name of at most `PUBLISH_NAME_MAX` and a description of at most `PUBLISH_DESCRIPTION_MAX`,
 * counting every Vietnamese mark as a character of its own ("Hưng Yên" = 10, measured on CapCut's form) — so the
 * length is that of the decomposed text (`publishLength`).
 */
export const PUBLISH_NAME_MAX = 10;
export const PUBLISH_DESCRIPTION_MAX = 60;

export interface CapcutPublishInfo {
  name: string;
  description: string;
}

/** A text's length as CapCut's publish form counts it (marks apart). */
export function publishLength(text: string): number {
  return text.normalize("NFD").length;
}

/** What breaks CapCut's limits in a name/description ([] = it fits). */
export function publishProblems(info: CapcutPublishInfo): string[] {
  const out: string[] = [];
  const name = info.name.trim();
  const description = info.description.trim();
  if (!name) out.push("Thiếu tên mẫu.");
  else if (publishLength(name) > PUBLISH_NAME_MAX)
    out.push(
      `Tên "${name}" dài ${publishLength(name)} ký tự (dấu tính riêng), tối đa ${PUBLISH_NAME_MAX}.`,
    );
  if (!description) out.push("Thiếu mô tả.");
  else if (publishLength(description) > PUBLISH_DESCRIPTION_MAX)
    out.push(
      `Mô tả dài ${publishLength(description)} ký tự (dấu tính riêng), tối đa ${PUBLISH_DESCRIPTION_MAX}.`,
    );
  if (/[\r\n]/.test(name) || /[\r\n]/.test(description))
    out.push("Tên và mô tả viết trên một dòng.");
  return out;
}

// ---------- "Tạo template": 2 photos + a song → CapCut projects in learned styles ----------

/** The ratios a made template can take (canvas width:height). */
export const AUTO_RATIOS = ["9:16", "1:1", "4:5", "3:4", "16:9"] as const;
export type AutoRatio = (typeof AUTO_RATIOS)[number];
/**
 * The shortest a made template may be (seconds). No longest (8/12/2026, the user: "drop the 60-second limit"): the song
 * bounds it — the server plays no more than the song has from the cut's start (`planSong`).
 */
export const AUTO_SECONDS_MIN = 8;
/** Lyric lines a made template may show. */
export const AUTO_LINES_MAX = 16;

/** A style learned from a template's timeline (`data/capcut-styles/<key>`), offered by "Tạo template". */
export interface AutoTemplateStyle {
  key: string;
  /** The template's name ("TÌNH KA REMIX"). */
  label: string;
  /** The learned template's own length and tempo, for the card. */
  seconds: number;
  bpm: number | null;
  /** Share of the video before the cut to the second photo (0–1). */
  cutShare: number;
  /** Photos the style lays (today always 2). */
  photos: number;
  /** The style shows lyric lines (texts) when given. */
  lyrics: boolean;
}

/** `POST /api/capcut-templates/auto`: what the user gives. */
export interface AutoTemplateRequest {
  /** The project's name (each style adds its own label when several are picked). */
  name: string;
  /** Library file ids of the photos, in order (photo 1 = the intro, photo 2 = the drop). */
  photoFileIds: string[];
  /** Library file id of the song. */
  musicFileId: string;
  seconds: number;
  ratio: AutoRatio;
  /** Style keys; one project per style. */
  styles: string[];
  /** Lyric lines (optional; none = the style's texts are left out). */
  lines?: string[];
  /** Where to start in the song (seconds); absent = picked from the song so the drop lands on the cut. */
  songStart?: number;
}

/** One made template: its CapCut project and CapCut's own export. */
export interface AutoTemplateBuild {
  id: string;
  name: string;
  style: string;
  styleLabel: string;
  folderName: string;
  seconds: number;
  ratio: AutoRatio;
  /** Where the song starts (s) and where the cut to photo 2 falls in the video (s). */
  songStart: number;
  cutAt: number;
  bpm: number;
  /** CapCut's export exists (`GET /auto/:id/video`). */
  hasVideo: boolean;
  note?: string;
  /** The template it was taken in as (a `capcut_templates` row, opened at `?template=…`). */
  templateRowId?: string;
  createdAt: string;
}

/** `POST /api/capcut-templates/auto`'s answer. */
export interface AutoTemplateResponse {
  builds: AutoTemplateBuild[];
}

/** What is wrong with a request ([] = it can be made). */
export function autoRequestProblems(
  req: Partial<AutoTemplateRequest>,
): string[] {
  const out: string[] = [];
  if (!req.name?.trim()) out.push("Thiếu tên dự án.");
  if (
    !Array.isArray(req.photoFileIds) ||
    req.photoFileIds.filter(Boolean).length !== 2
  )
    out.push("Chọn đủ 2 ảnh.");
  if (!req.musicFileId) out.push("Chọn bài nhạc.");
  const s = Number(req.seconds);
  if (!Number.isFinite(s) || s < AUTO_SECONDS_MIN)
    out.push(`Độ dài ít nhất ${AUTO_SECONDS_MIN} giây.`);
  if (!AUTO_RATIOS.includes(req.ratio as AutoRatio))
    out.push("Tỉ lệ khung không hợp lệ.");
  if (!Array.isArray(req.styles) || req.styles.length === 0)
    out.push("Chọn ít nhất một kiểu.");
  if ((req.lines?.length ?? 0) > AUTO_LINES_MAX)
    out.push(`Tối đa ${AUTO_LINES_MAX} dòng chữ.`);
  return out;
}
