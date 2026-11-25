import { listEditOps } from "./overrides-repo.js";
import { namedIn } from "../../../shared/prompt-lock.js";
import { spawn } from "node:child_process";
import type {
  EditPlanDiagnostic,
  EditPlanResponse,
  EditPlanScene,
  EditPlanWarning,
} from "../../../shared/edit-plan.js";
import {
  MIN_CLIP_MS,
  IDENTITY_TRANSFORM,
  type AudioClip,
  type CapcutRef,
  type ClipTransform,
  type SubtitleCue,
  type TextClip,
  type Timeline,
  type TimelineMedia,
  type VisualClip,
} from "../../../shared/timeline.js";
import {
  isEditorText,
  isRealBackground,
  isRealPhoto,
  isRealPhotoItem,
  solidBackdropColor,
} from "../../../shared/types.js";
import {
  descriptionKey,
  isBackgroundPicture,
  realBackgroundShareOf,
} from "../../../shared/real-backgrounds.js";
import { realItemShare } from "../../../shared/real-items.js";
import { isPrintPhoto } from "./photo-roles.js";
import type {
  AssetBox,
  RequiredAsset,
  SceneResource,
  SceneShot,
  ScriptAnalysisRecord,
  ShotTransitionType,
  User,
} from "../../../shared/types.js";
import { capcutRef } from "../../services/capcut/lookup.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { type RevealAnimation } from "../../../shared/edit-recipe.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { listSceneResources, setSceneResource } from "../assets/repo.js";
import { listVoiceoverLines, narrationHash } from "../voiceover/narration.js";
import {
  animateLayer,
  avoidOverlap,
  badCoverFit,
  cameraKnots,
  driftKnots,
  fitInside,
  halfExtents,
  parsePlacement,
  placementFromBox,
  placementScale,
  restOn,
  pushInKnots,
  withBreath,
  screenArea,
  TEXT_SAFE_EDGE,
  type LayerIntro,
} from "./layout.js";
import { isSetPieceText } from "./set-piece.js";
import { namedEntryEdges } from "./entry-edge.js";
import { ASKS_BLUR, blurredFrames } from "./blur.js";
import { ASKS_DIM, dimmedFrames, lightMatch, meanColor } from "./dim.js";
import { isStickerSheet } from "./sticker-sheets.js";
import {
  gridFromDescription,
  gridFromImage,
  sheetGridInImage,
  isSpriteSheet,
  photoCard,
  spriteFrames,
  stickerCells,
  type CutSides,
  type SpriteMotion,
  solidFrame,
} from "./sprites.js";
import { headClearanceDrop, headClearanceSlide, readPixels } from "./head-clearance.js";
import { shotsToKeep } from "./shot-trim.js";
import {
  ITEM_MAX_HEIGHT,
  itemNoun,
  longestSide,
  scaleBox,
  sizeAgainst,
} from "./item-size.js";
import { memeMeaningFor } from "./meme-sounds.js";
import {
  CONTINUE_GAP_MS,
  contrastOf,
  isHeadingText,
  luminance,
  OUTLINE_MIN_CONTRAST,
  OUTRO_MS,
  speechText,
  valueAt,
} from "./text-motion.js";
import { textFontsFor } from "./text-fonts.js";
import { fileMemo } from "../../services/file-memo.js";
import { comicPlanned, type SoundEvent } from "./audio-levels.js";
import { finishPlan, type Diag } from "./finish-plan.js";
import type { PlanSetup } from "./plan-setup.js";
import { layerBoxesFor } from "./layer-boxes.js";
import { elementTagsFor, stickerKey, type ElementTag } from "./element-tags.js";
import {
  APPEAR_MEANING,
  REACTION_MEANING,
  type SoundMeaning,
} from "./sound-library.js";
import { reportBuild } from "./fresh-build.js";
import { entranceOf, toneOf } from "./entrances.js";
import {
  cameraGainFor,
  composeKnots,
  crossfadeEndingAt,
  fadeOutEndingAt,
  WALK_MAX_SHARE,
  WALK_MS,
  walkOutEnding,
  wholeFrameLook,
} from "./layout.js";
import { exitsFrame, walkDistance, walksIn } from "./walking.js";

type Caller = Pick<User, "id" | "role">;

/** Only these scenes (inclusive, by `index`); either end open. The timeline starts at the first one. */
export interface SceneRange {
  fromScene?: number;
  toScene?: number;
}

/** A subtitle line longer than this is split (at a comma, else a space): one comfortable line on screen. */
const MAX_SUBTITLE_CHARS = 42;

interface LocalImage {
  fileId: string;
  path: string;
  width: number;
  height: number;
}

/** A picture as the timeline uses it: one still, or a sprite sheet's frames (all the same size). */
interface Media {
  paths: string[];
  width: number;
  height: number;
  /** Ends in a cut along its bottom row (a bust, a hand from below): it belongs on the frame's bottom edge. */
  cutBottom?: boolean;
  /** Sides drawn as a straight cut (read off the pixels): each belongs on that edge of the frame. */
  cut?: CutSides;
  /** A real photo framed as a print (white border): it leans a little when placed. */
  photo?: boolean;
  /** How much a sprite sheet's frames move (read off the pixels). */
  motion?: SpriteMotion;
  /** A sprite sheet: its typical drawing's height as a share of the picture's (the shared box can be taller). */
  subjectShare?: number;
  /** Editor text (no picture): the words and look; width/height are its box at a 100 px text size. */
  text?: {
    value: string;
    align: "left" | "center";
    color: string;
    stroke: string;
  };
}

/** Words that lead into the next one ("các bạn", "những người", "một tí"): a subtitle never ends on them. */
const LEADS_INTO_NEXT = new Set(
  "các những mỗi một mấy vài cái chiếc con sự việc cuộc rất quá hơi đã sẽ đang bị được không chưa".split(
    " ",
  ),
);
/** Words that start a phrase: a subtitle may begin with them. */
const PHRASE_STARTERS = new Set(
  "là thì mà và nhưng của cho với khi để như từ trong trên dưới về rồi nên vì nếu hay hoặc được bị đã sẽ đang cũng không chỉ có ai gì nào kiểu lúc mình tôi bạn anh em nó họ ta chúng mọi còn chứ thế vậy đâu sao".split(
    " ",
  ),
);
/** Rough share of the text size one character takes across (bold sans). */
const CHAR_WIDTH = 0.55;
/**
 * How wide a line of bold sans text is, in text sizes: capitals and wide
 * letters take more than CHAR_WIDTH, spaces and punctuation less — "BẠN ĐI
 * LÀM" counted as lower-case came out a third too narrow, and the icon set
 * beside it landed on its last letter.
 */
export function textWidth(line: string): number {
  let width = 0;
  for (const ch of line.normalize("NFC")) {
    const base = ch.normalize("NFD")[0]!;
    if (/\s/.test(ch)) width += 0.28;
    else if (/[.,:;!'"“”‘’|()\-–…]/.test(ch)) width += 0.3;
    else if (/[MWmw]/.test(base)) width += 0.85;
    else if (/[A-Z]/.test(base) || ch === "Đ") width += 0.72;
    else if (/[0-9]/.test(ch)) width += 0.58;
    else if (/[iljtfr]/.test(base)) width += 0.32;
    else width += 0.6;
  }
  return Math.max(width, CHAR_WIDTH);
}
const LINE_HEIGHT = 1.3;
/** Smallest on-screen text (share of the frame's height): smaller can't be read on a phone. */
const MIN_TEXT_SIZE = 0.045;
/**
 * A line that's a sentence (more than a few words) supports the picture: at most this size
 * (about 2/3 of a heading's) — big sentences pull the eye off the presenter and the item.
 */
const SENTENCE_MAX_SIZE = 0.055;
/** More words than this: a sentence, not a heading. */
const HEADING_MAX_WORDS = 4;
/** Headings (all capitals) never smaller than this. */
const MIN_HEADING_SIZE = 0.075;

/**
 * The video's text palette — every word on screen uses these, so titles,
 * labels and key words look like one design: dark red (titles, key words) or
 * dark brown (plain lines) with a white outline on light pictures, white with
 * a dark outline on dark ones; a few accents kept for meaning (green tick, blue).
 */
const TEXT_PALETTE = {
  title: { color: "#8b1a1a", stroke: "#ffffff" },
  body: { color: "#2b1d14", stroke: "#ffffff" },
  light: { color: "#ffffff", stroke: "#2b1d14" },
  gold: { color: "#f2b705", stroke: "#2b1d14" },
  blue: { color: "#1f4e9c", stroke: "#ffffff" },
  green: { color: "#2e7d32", stroke: "#ffffff" },
} as const;
type TextColours = { color: string; stroke: string };

/** The palette colour a text graphic's description asks for (any red → the title red, any brown/black → body). */
function textColours(description: string): TextColours {
  const d = description.toLowerCase();
  if (/chữ (?:màu )?trắng|màu trắng/.test(d)) return TEXT_PALETTE.light;
  if (/vàng/.test(d)) return TEXT_PALETTE.gold;
  if (/xanh dương|xanh lam|xanh nước biển/.test(d)) return TEXT_PALETTE.blue;
  if (/xanh lá|xanh lục/.test(d)) return TEXT_PALETTE.green;
  if (/đỏ/.test(d)) return TEXT_PALETTE.title;
  if (/đen|nâu/.test(d)) return TEXT_PALETTE.body;
  return TEXT_PALETTE.title;
}

const luminanceCache = new Map<string, Promise<number>>();
/** A picture's average brightness, 0 (black) – 1 (white). */
function imageLuminance(path: string): Promise<number> {
  let cached = luminanceCache.get(path);
  if (!cached) {
    cached = fileMemo(
      "luminance",
      path,
      "",
      () =>
        new Promise<number>((resolve) => {
          const child = spawn("ffmpeg", [
            "-loglevel",
            "error",
            "-i",
            path,
            "-frames:v",
            "1",
            "-vf",
            "scale=1:1,format=gray",
            "-f",
            "rawvideo",
            "pipe:1",
          ]);
          const out: Buffer[] = [];
          child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
          child.on("error", () => resolve(1));
          child.on("close", () =>
            resolve(out.length ? Buffer.concat(out)[0]! / 255 : 1),
          );
        }),
    );
    luminanceCache.set(path, cached);
  }
  return cached;
}
const floorCache = new Map<string, Promise<number | null>>();
/**
 * Where a backdrop's floor starts (0 = top, 1 = bottom), or null when it shows
 * none: the plain band along the bottom (tiles, carpet, grass) below the last
 * row of furniture — read off the picture as the rows whose left-to-right
 * detail stays as low as the very bottom's.
 */
function floorLine(path: string): Promise<number | null> {
  let cached = floorCache.get(path);
  if (!cached) {
    const W = 96;
    const H = 54;
    cached = fileMemo(
      "floor",
      path,
      `${W}x${H}`,
      () =>
        new Promise<number | null>((resolve) => {
          const child = spawn("ffmpeg", [
            "-loglevel",
            "error",
            "-i",
            path,
            "-frames:v",
            "1",
            "-vf",
            `scale=${W}:${H},format=gray`,
            "-f",
            "rawvideo",
            "pipe:1",
          ]);
          const out: Buffer[] = [];
          child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
          child.on("error", () => resolve(null));
          child.on("close", () => {
            const px = Buffer.concat(out);
            if (px.length < W * H) return resolve(null);
            const detail = Array.from({ length: H }, (_, y) => {
              let sum = 0;
              for (let x = 1; x < W; x++)
                sum += Math.abs(px[y * W + x]! - px[y * W + x - 1]!);
              return sum;
            });
            const base = [...detail.slice(-4)].sort((a, b) => a - b)[1]!;
            let y = H - 1;
            while (y > 0 && detail[y - 1]! <= Math.max(base * 1.8, 1)) y--;
            // A floor worth standing on: at least a twelfth of the frame, not the whole of it.
            resolve(H - y >= H / 12 && y > H / 3 ? y / H : null);
          });
        }),
    );
    floorCache.set(path, cached);
  }
  return cached;
}

/** Below this average brightness a backdrop counts as dark (night scenes, space, dark rooms). */
const DARK_BACKDROP = 0.42;

const pausesCache = new Map<
  string,
  Promise<{ startMs: number; endMs: number }[]>
>();
/** Where a voice file pauses (the reader breathing at a comma or full stop). */
function speechPauses(
  path: string,
): Promise<{ startMs: number; endMs: number }[]> {
  let cached = pausesCache.get(path);
  if (!cached) {
    cached = fileMemo(
      "pauses",
      path,
      "-35dB:0.12",
      () =>
        new Promise<{ startMs: number; endMs: number }[]>((resolve) => {
          const child = spawn("ffmpeg", [
            "-hide_banner",
            "-nostats",
            "-i",
            path,
            "-af",
            "silencedetect=noise=-35dB:d=0.12",
            "-f",
            "null",
            "-",
          ]);
          let err = "";
          child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
          child.on("error", () => resolve([]));
          child.on("close", () => {
            const starts = [...err.matchAll(/silence_start: ([\d.]+)/g)].map(
              (m) => Math.round(Number(m[1]) * 1000),
            );
            const ends = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) =>
              Math.round(Number(m[1]) * 1000),
            );
            resolve(
              starts.map((startMs, i) => ({
                startMs,
                endMs: ends[i] ?? startMs,
              })),
            );
          });
        }),
    );
    pausesCache.set(path, cached);
  }
  return cached;
}

/**
 * Subtitle lines timed on the voice. The reader pauses at punctuation — long
 * at a full stop, short at a comma — so the line ends that close a sentence
 * or clause are matched, in order, to the pauses (a dynamic-programming
 * alignment favouring long pauses near where the text's length puts them).
 * Cuts inside a sentence share the time between the matched pauses around
 * them by length. Returns each line's [start, end] within the voice.
 */
export function alignLines(
  lines: string[],
  voiceMs: number,
  pauses: { startMs: number; endMs: number }[],
): [number, number][] {
  const total = Math.max(
    1,
    lines.reduce((n, line) => n + line.length, 0),
  );
  const ends: number[] = []; // characters up to the end of each line but the last
  lines
    .slice(0, -1)
    .reduce((n, line) => (ends.push(n + line.length), n + line.length), 0);
  const inner = pauses.filter(
    (p) => p.startMs > 150 && p.endMs < voiceMs - 150,
  );
  // Line ends that close a sentence (weight 3) or a clause (weight 2); others have no pause to find.
  const anchors = ends
    .map((chars, i) => ({
      i,
      estimate: (voiceMs * chars) / total,
      weight: /[.!?…]["”'»)]*$/.test(lines[i]!)
        ? 3
        : /[,;:]$/.test(lines[i]!)
          ? 2
          : 0,
    }))
    .filter((a) => a.weight > 0);
  // best[a][p]: lowest cost aligning anchors ≥ a with pauses ≥ p; a match costs its distance minus the pause's length × weight.
  const A = anchors.length;
  const P = inner.length;
  const best = Array.from({ length: A + 1 }, () =>
    new Array<number>(P + 1).fill(0),
  );
  const take = Array.from({ length: A + 1 }, () =>
    new Array<0 | 1 | 2>(P + 1).fill(0),
  ); // 0 skip anchor, 1 skip pause, 2 match
  for (let a = A - 1; a >= 0; a--) {
    for (let p = P; p >= 0; p--) {
      let cost = best[a + 1]![p]!;
      let how: 0 | 1 | 2 = 0;
      if (p < P) {
        if (best[a]![p + 1]! < cost) [cost, how] = [best[a]![p + 1]!, 1];
        const pause = inner[p]!;
        const match =
          Math.abs((pause.startMs + pause.endMs) / 2 - anchors[a]!.estimate) -
          anchors[a]!.weight * (pause.endMs - pause.startMs);
        if (match < 0 && match + best[a + 1]![p + 1]! < cost)
          [cost, how] = [match + best[a + 1]![p + 1]!, 2];
      }
      best[a]![p] = cost;
      take[a]![p] = how;
    }
  }
  const fixed = new Map<number, number>(); // line index → cut time
  for (let a = 0, p = 0; a < A;) {
    const how = p < P ? take[a]![p]! : 0;
    if (how === 2)
      fixed.set(
        anchors[a]!.i,
        Math.round((inner[p]!.startMs + inner[p]!.endMs) / 2),
      );
    if (how !== 1) a++;
    if (how !== 0) p++;
  }
  // Every other cut: between the fixed cuts around it, by characters.
  const known = [
    { i: -1, chars: 0, at: 0 },
    ...[...fixed].map(([i, at]) => ({ i, chars: ends[i]!, at })),
    { i: lines.length - 1, chars: total, at: voiceMs },
  ];
  const cuts = ends.map((chars, i) => {
    if (fixed.has(i)) return fixed.get(i)!;
    const after = known.findIndex((k) => k.i > i);
    const [lo, hi] = [known[after - 1]!, known[after]!];
    return Math.round(
      lo.at +
        ((hi.at - lo.at) * (chars - lo.chars)) /
          Math.max(1, hi.chars - lo.chars),
    );
  });
  const bounds = [0, ...cuts, voiceMs];
  return lines.map((_, i) => [bounds[i]!, bounds[i + 1]!]);
}

/**
 * When the voice says a phrase: `at(phrase, from, to)` finds it in the
 * narration — whole, else its first three or two words (a sticker's "ổ khoá
 * vàng" is said as "ổ khoá") — and returns the moment it starts, within the
 * lines' timing ({@link alignLines}), only if that falls in [from, to).
 */
export function speechClock(lines: string[], times: [number, number][]) {
  let text = "";
  const spans = lines.map((line, i) => {
    const part = speechText(line);
    const start = text ? text.length + 1 : 0;
    text = text ? `${text} ${part}` : part;
    return { start, end: start + part.length, time: times[i]! };
  });
  const timeOf = (index: number) => {
    const span = spans.find((s) => index <= s.end) ?? spans.at(-1)!;
    const [t0, t1] = span.time;
    return Math.round(
      t0 +
        ((t1 - t0) * Math.max(0, index - span.start)) /
          Math.max(1, span.end - span.start),
    );
  };
  return (phrase: string, from: number, to: number): number | null => {
    if (!text) return null;
    const words = speechText(phrase).split(" ").filter(Boolean);
    for (const n of new Set([
      words.length,
      Math.min(3, words.length),
      Math.min(2, words.length),
    ])) {
      const needle = words.slice(0, n).join(" ");
      if (needle.length < 4) continue;
      for (
        let i = text.indexOf(needle);
        i >= 0;
        i = text.indexOf(needle, i + 1)
      ) {
        const whole =
          (i === 0 || text[i - 1] === " ") &&
          (i + needle.length === text.length ||
            text[i + needle.length] === " ");
        const at = timeOf(i);
        if (whole && at >= from && at < to) return at;
      }
    }
    return null;
  };
}
/**
 * When the voice says each word of a phrase: `at(phrase, from, to)` finds the
 * whole phrase in the narration (its first word in [from, to)) and returns
 * every word's moment. Vietnamese words are single syllables said at a fairly
 * even pace, so within a line (pause to pause, {@link alignLines}) each word
 * gets an equal share of the line's time.
 */
export function speechWords(lines: string[], times: [number, number][]) {
  const words: { word: string; at: number }[] = [];
  lines.forEach((line, i) => {
    const [t0, t1] = times[i]!;
    const own = speechText(line).split(" ").filter(Boolean);
    own.forEach((word, k) =>
      words.push({
        word,
        at: Math.round(t0 + ((t1 - t0) * k) / Math.max(1, own.length)),
      }),
    );
  });
  return (phrase: string, from: number, to: number): number[] | null => {
    const wanted = speechText(phrase).split(" ").filter(Boolean);
    if (wanted.length === 0) return null;
    for (let i = 0; i + wanted.length <= words.length; i++) {
      if (words[i]!.at < from || words[i]!.at >= to) continue;
      if (wanted.every((w, k) => words[i + k]!.word === w))
        return wanted.map((_, k) => words[i + k]!.at);
    }
    return null;
  };
}
/** Outline thickness (share of the text size): thicker, the letters of a heavy face run together. */
const OUTLINE_THICK = 0.12;
const OUTLINE_THIN = 0.07;
/** A text rising into place travels about one line (in canvas units per unit of text size: 2 × 1.25 em × 1.07 × 0.9). */
const RISE_LINES = 2.4;
/** Anything that comes on in a shot stays at least this long (or half the shot) before the cut. */
const MIN_ON_SCREEN_MS = 1000;
/** An element comes on this much (3 frames) before its word, so it's readable as the word lands. */
const SPOKEN_LEAD_MS = 100;
/** No shot is cut shorter than this when its cut moves to a pause. */
const MIN_SHOT_MS = 700;
/** A shot change moves to the nearest voice pause within half the shot's length (and this much at most). */
const CUT_TO_PAUSE_MS = 2000;
/** On-screen text ends above the subtitles' band (they sit at y ≈ 0.82). */
const SUBTITLE_BAND_TOP = 0.64;

/** Editor text as layout media: a box the size the words take at 100 px. */
function textMedia(asset: RequiredAsset): Media {
  // Every highlighted word on the picture reads like the video's titles: all caps, one look.
  const value = asset.text!.trim().toLocaleUpperCase("vi");
  const lines = value.split("\n");
  const longest = Math.max(
    ...lines.map((line) => textWidth(line) / CHAR_WIDTH),
    1,
  );
  const list =
    lines.length > 1 && lines.some((line) => /^\s*[•\-–*·\d]/.test(line));
  const align =
    list ||
    /căn (?:lề )?trái/i.test(`${asset.description} ${asset.placement ?? ""}`)
      ? "left"
      : "center";
  return {
    paths: [],
    width: Math.round(longest * CHAR_WIDTH * 100),
    height: Math.round(lines.length * LINE_HEIGHT * 100),
    text: { value, align, ...textColours(asset.description) },
  };
}

/** Words that don't tell two things apart ("icon", colours, sizes, linking words). */
const SUBJECT_FILLER = new Set(
  "icon biểu tượng hình ảnh một các những cái chiếc có của và với trên dưới cạnh bên nhỏ to lớn màu đang bị được đứng riêng nền trong suốt rất hơi".split(
    " ",
  ),
);
/** The words that name a thing ("Ổ khoá vàng đóng chặt" → ổ, khoá, vàng, đóng, chặt). */
function subjectWords(text: string): string[] {
  return text
    .toLocaleLowerCase("vi")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word && !SUBJECT_FILLER.has(word));
}
/**
 * Whether a sticker label names the same thing as a picture's description.
 * Vietnamese puts the thing first ("ổ khoá vàng", "bàn tay đặt lên trái
 * tim"), so the label's head — its first two naming words — must appear side
 * by side in the description ("ổ khoá" in "Ổ khoá vàng đóng chặt"); a word
 * shared further on ("trái tim", "gạch chéo") isn't the same thing.
 */
function sameSubject(label: string, description: string): boolean {
  const named = subjectWords(label);
  if (named.length === 0) return false;
  const text = ` ${subjectWords(description).join(" ")} `;
  // "dấu chấm hỏi" ≠ "dấu chấm than": these heads need their third word.
  const size = named[0] === "dấu" && named[1] === "chấm" ? 3 : 2;
  return text.includes(` ${named.slice(0, size).join(" ")} `);
}

/** "Sprite sheet 12 khung (4×3): nhà cửa, ô tô…" → what it shows. */
const SPRITE_PREFIX = /^\s*sprite sheet[^:]*:\s*/i;

/**
 * The picture a shot is about: the one its description names first ("Không
 * gian đen đầy sao, Trái Đất xanh lam khựng lại giữa khung; nhà cửa… văng ra"
 * → the Earth, not the larger sprite of debris). It's on screen from the cut;
 * the rest come on after it.
 */
function namedFirst(
  subject: string,
  assets: RequiredAsset[],
): RequiredAsset | null {
  const text = ` ${subjectWords(subject).join(" ")} `;
  let best: RequiredAsset | null = null;
  let bestAt = Infinity;
  for (const asset of assets) {
    if (
      asset.type === "graphic" ||
      asset.layer !== "cutout" ||
      isStickerSheet(asset)
    )
      continue;
    const head = subjectWords(asset.description.replace(SPRITE_PREFIX, ""))
      .slice(0, 2)
      .join(" ");
    const at = head ? text.indexOf(` ${head} `) : -1;
    if (at >= 0 && at < bestAt) [best, bestAt] = [asset, at];
  }
  return best;
}

/** A shot whose plan asks the camera to move in (a parallax cutaway, "đẩy máy vào…", a zoom). */
const PUSH_IN =
  /parallax|2[.,]5\s*d|zoom|đẩy máy|đẩy vào|dí sát|phóng to dần|cận dần|lao vào|tiến sát|push[- ]?in/i;
/** How far a push-in goes (scale gain: 8–12%, never a crop into half a face), and over what share of the shot (the rest come on after). */
const PUSH_IN_GAIN = 0.1;
const PUSH_IN_SHARE = 0.45;

/** "dòng 2" — a line of a list; "dưới dòng 1" alone means the line after it. Lower-cased placement in. */
function listLineOf(placement: string): number {
  const refs = [
    ...placement.matchAll(
      /(dưới|trên|sau|cạnh|trái|phải)?\s*(?:của\s+)?dòng\s*(\d+)/g,
    ),
  ];
  const own = refs.find((m) => !m[1]);
  if (own) return Number(own[2]);
  const below = refs.find((m) => m[1] === "dưới");
  return below ? Number(below[2]) + 1 : 0;
}
/** Lines of a list on screen at once. */
const LIST_PAGE = 2;
const BESIDE_LINE = /bên\s+(trái|phải)\s+(?:của\s+)?dòng\s*(\d+)/;

/**
 * A list in a shot ("dưới chữ LƯU Ý, căn trái thành cột, dòng 1…", icons
 * "bên trái dòng 2") laid out as one: the lines in a left-aligned column under
 * the title, all the same size and evenly spaced, each icon right beside its
 * line at its height — not each line placed on its own and nudged apart.
 * A line shown in an earlier shot keeps its place and sets the others'.
 *
 * Never a slide full of text: {@link LIST_PAGE} lines at a time — the next
 * ones take the same rows, and the ones before (with their icons) go when the
 * first of them comes on. Returns the lines (left-aligned text) and, for each
 * line and icon, its page.
 */
function stackList(
  items: { asset: RequiredAsset; media: Media }[],
  bases: ClipTransform[],
  held: boolean[],
  canvas: { width: number; height: number },
  bottom: number,
  /** The plan's on-screen box of an item, when it has one: a column laid out by numbers is kept as it is, no pages. */
  boxOf: (i: number) => AssetBox | undefined = () => undefined,
): {
  lines: Set<number>;
  pageOf: Map<number, number>;
  lineNo: Map<number, number>;
  iconLine: Map<number, number>;
} {
  const pageOf = new Map<number, number>();
  const iconLine = new Map<number, number>();
  // RULE: with boxes, a list is read off the layout itself — two or more lines of words sharing a left edge,
  // one under another — and an icon goes with the line in its row (it comes on with it). Nothing is moved.
  const boxedText = items
    .map((_, i) => i)
    .filter((i) => items[i]!.media.text && boxOf(i));
  if (
    boxedText.length >= 2 &&
    boxedText.length === items.filter((c) => c.media.text).length
  ) {
    const column = boxedText.filter((i) => {
      const a = boxOf(i)!;
      return boxedText.some(
        (j) =>
          j !== i &&
          Math.abs(boxOf(j)!.left - a.left) <= 0.03 &&
          Math.abs(boxOf(j)!.top - a.top) >= a.height * 0.6,
      );
    });
    if (column.length >= 2) {
      const ordered = [...column].sort((a, b) => boxOf(a)!.top - boxOf(b)!.top);
      const lineNo = new Map(ordered.map((i, k) => [i, k + 1]));
      items.forEach((c, i) => {
        const box = boxOf(i);
        if (c.media.text || !box) return;
        const mid = box.top + box.height / 2;
        const line = ordered.find((j) => {
          const b = boxOf(j)!;
          return mid >= b.top && mid <= b.top + b.height;
        });
        if (line === undefined) return;
        iconLine.set(i, line);
        if (held[line]) held[i] = true;
      });
      return { lines: new Set(ordered), pageOf, lineNo, iconLine };
    }
  }
  const placementOf = (i: number) =>
    (items[i]!.asset.placement ?? "").normalize("NFC").toLowerCase();
  const lineNo = new Map<number, number>();
  items.forEach(({ asset }, i) => {
    if (asset.type !== "graphic" || BESIDE_LINE.test(placementOf(i))) return;
    const n = listLineOf(placementOf(i));
    if (n > 0) lineNo.set(i, n);
  });
  // …or by the line above: "Dưới dòng “Ai từng quen ai”, căn trái cùng cột" is the
  // line after that one; "Dưới chữ “LƯU Ý”" starts a list under a title.
  const words = (i: number) =>
    speechText(
      items[i]!.asset.text ?? quotedText(items[i]!.asset.description) ?? "",
    );
  const under = new Map<number, { ref: number; line: boolean }>();
  items.forEach(({ asset }, i) => {
    if (asset.type !== "graphic" || lineNo.has(i)) return;
    const m = /dưới\s+(dòng|chữ)\s*[“"]([^”"]+)[”"]/.exec(placementOf(i));
    const quoted = m ? speechText(m[2]!) : "";
    const ref = quoted
      ? items.findIndex(
          (c, k) =>
            k !== i && c.asset.type === "graphic" && words(k).includes(quoted),
        )
      : -1;
    if (ref >= 0) under.set(i, { ref, line: m![1] === "dòng" });
  });
  const numberOf = (i: number, seen = new Set<number>()): number => {
    if (lineNo.has(i)) return lineNo.get(i)!;
    const u = under.get(i);
    if (!u || seen.has(i)) return 1; // the top of a chain is line 1
    seen.add(i);
    return u.line ? numberOf(u.ref, seen) + 1 : 1;
  };
  const inChain = new Set<number>();
  for (const [i, u] of under) {
    inChain.add(i);
    if (u.line) inChain.add(u.ref);
  }
  for (const i of inChain) if (!lineNo.has(i)) lineNo.set(i, numberOf(i));
  const lines = [...lineNo.keys()];
  if (lines.length < 2)
    return { lines: new Set(), pageOf, lineNo: new Map(), iconLine };
  if (lines.every((i) => boxOf(i))) {
    // Only the order they build in, and which icon goes with which line (it comes on with it).
    items.forEach((_, i) => {
      const m =
        items[i]!.asset.type !== "graphic"
          ? BESIDE_LINE.exec(placementOf(i))
          : null;
      const line = m
        ? lines.find((j) => lineNo.get(j) === Number(m[2]))
        : undefined;
      if (line !== undefined) {
        iconLine.set(i, line);
        if (held[line]) held[i] = true;
      }
    });
    return { lines: new Set(lines), pageOf, lineNo, iconLine };
  }
  const rowOf = (n: number) => (n - 1) % LIST_PAGE;
  const ext = (i: number) => halfExtents(bases[i]!, items[i]!.media, canvas);
  const heldLines = lines
    .filter((i) => held[i])
    .sort((a, b) => lineNo.get(a)! - lineNo.get(b)!);
  const heights = lines.map((i) => ext(i).hh).sort((a, b) => a - b);
  const hh = heldLines.length
    ? ext(heldLines[0]!).hh
    : heights[Math.floor(heights.length / 2)]!;
  for (const i of lines)
    if (!held[i])
      bases[i] = {
        ...bases[i]!,
        rotation: 0,
        scale: (bases[i]!.scale * hh) / ext(i).hh,
      };
  // Icons beside a line: a bit taller than the text.
  const icons = items
    .map((_, i) => ({ i, m: BESIDE_LINE.exec(placementOf(i)) }))
    .filter((x) => x.m && items[x.i]!.asset.type !== "graphic");
  for (const { i } of icons)
    bases[i] = {
      ...bases[i]!,
      rotation: 0,
      scale: (bases[i]!.scale * hh * 1.35) / ext(i).hh,
    };
  const gap = 0.03;
  const iconW = Math.max(
    0,
    ...icons.filter((x) => x.m![1] === "trái").map((x) => ext(x.i).hw * 2),
  );
  const firstY = Math.min(...lines.map((i) => bases[i]!.y));
  // The title: text above the lines (the nearest such).
  const title = items
    .map((_, i) => i)
    .filter(
      (i) =>
        items[i]!.asset.type === "graphic" &&
        !lineNo.has(i) &&
        bases[i]!.y < firstY,
    )
    .sort((a, b) => bases[b]!.y - bases[a]!.y)[0];
  let row = hh * 2 * 1.45;
  let left: number;
  let top: number;
  if (heldLines.length) {
    const a = heldLines[0]!;
    const b = heldLines.at(-1)!;
    const rows = rowOf(lineNo.get(b)!) - rowOf(lineNo.get(a)!);
    if (rows > 0) row = (bases[b]!.y - bases[a]!.y) / rows;
    left = bases[a]!.x - ext(a).hw;
    top = bases[a]!.y - rowOf(lineNo.get(a)!) * row;
  } else {
    const leftmost =
      title !== undefined
        ? bases[title]!.x - ext(title).hw
        : Math.min(...lines.map((i) => bases[i]!.x - ext(i).hw));
    left = Math.max(leftmost, -0.92 + (iconW ? iconW + gap : 0));
    top =
      title !== undefined
        ? bases[title]!.y + ext(title).hh + gap * 2 + hh
        : firstY;
    const last = Math.min(LIST_PAGE, Math.max(...lineNo.values()));
    if (last > 1 && top + (last - 1) * row + hh > bottom)
      row = Math.max(hh * 2 * 1.1, (bottom - hh - top) / (last - 1));
  }
  const yOf = (n: number) => top + rowOf(n) * row;
  for (const i of lines) {
    pageOf.set(i, Math.floor((lineNo.get(i)! - 1) / LIST_PAGE));
    if (!held[i])
      bases[i] = { ...bases[i]!, x: left + ext(i).hw, y: yOf(lineNo.get(i)!) };
  }
  for (const { i, m } of icons) {
    const n = Number(m![2]);
    const line = lines.find((j) => lineNo.get(j) === n);
    const right = line !== undefined ? left + ext(line).hw * 2 : left;
    const half = ext(i).hw;
    bases[i] = {
      ...bases[i]!,
      x: m![1] === "trái" ? left - gap - half : right + gap + half,
      y: yOf(n),
    };
    // Beside a line already on screen: it was there with it, so it stays — no second entrance.
    if (line !== undefined && held[line]) held[i] = true;
    if (line !== undefined) iconLine.set(i, line);
    pageOf.set(i, Math.floor((n - 1) / LIST_PAGE));
  }
  return { lines: new Set(lines), pageOf, lineNo, iconLine };
}

/** A sprite of things coming out of something ("văng ra khỏi bề mặt Trái Đất, từ sát mép hành tinh"). */
const EMERGES =
  /ra khỏi|từ (?:sát )?mép|bung ra|bắn ra|văng ra|trồi lên từ|chui ra|tuôn ra/i;

const maskCache = new Map<
  string,
  Promise<{
    w: number;
    h: number;
    opaque: (x: number, y: number) => boolean;
  } | null>
>();
/** Which pixels of a picture are solid (alpha), at about 200 px on its long side. */
function alphaMask(path: string, width: number, height: number) {
  let cached = maskCache.get(path);
  if (!cached) {
    const k = 200 / Math.max(width, height);
    const w = Math.max(8, Math.round(width * k));
    const h = Math.max(8, Math.round(height * k));
    // Kept on disk as one byte per point (solid or not), then read back as the same lookup.
    cached = fileMemo(
      "alpha-mask",
      path,
      `${w}x${h}`,
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn("ffmpeg", [
            "-loglevel",
            "error",
            "-i",
            path,
            "-vf",
            `scale=${w}:${h},format=rgba`,
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "pipe:1",
          ]);
          const out: Buffer[] = [];
          child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
          child.on("error", () => resolve(null));
          child.on("close", () => {
            const px = Buffer.concat(out);
            if (px.length < w * h * 4) return resolve(null);
            const solid = Buffer.alloc(w * h);
            for (let i = 0; i < w * h; i++)
              solid[i] = px[i * 4 + 3]! > 128 ? 1 : 0;
            resolve(solid.toString("base64"));
          });
        }),
      (value) => value !== null,
    ).then((packed) => {
      if (!packed) return null;
      const solid = Buffer.from(packed, "base64");
      return {
        w,
        h,
        opaque: (x: number, y: number) =>
          x >= 0 && y >= 0 && x < w && y < h && solid[y * w + x] === 1,
      };
    });
    maskCache.set(path, cached);
  }
  return cached;
}

/** A speech/thought bubble (its tail points at whoever is talking or thinking). */
const BUBBLE =
  /bong bóng|bóng thoại|khung thoại|bong bóng chat|speech bubble|thought bubble/i;

/**
 * Which way a bubble's tail points: -1 left, 1 right, 0 can't tell — the
 * lowest point of the drawing is the tail's tip, off to one side (the round
 * body's bottom is centred).
 */
async function tailSide(
  path: string,
  width: number,
  height: number,
): Promise<-1 | 0 | 1> {
  const m = await alphaMask(path, width, height);
  if (!m) return 0;
  let top = -1;
  let bottom = -1;
  let left = m.w;
  let right = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        if (top < 0) top = y;
        bottom = y;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
  if (top < 0 || right <= left) return 0;
  // Its very lowest rows: the tail tip (the round body bottoms out above it, centred).
  const from = bottom - Math.max(1, Math.round((bottom - top + 1) * 0.05));
  let sum = 0;
  let n = 0;
  for (let y = from; y <= bottom; y++)
    for (let x = left; x <= right; x++)
      if (m.opaque(x, y)) {
        sum += x;
        n++;
      }
  if (!n) return 0;
  const lean = (sum / n - (left + right) / 2) / (right - left + 1);
  return lean > 0.15 ? 1 : lean < -0.15 ? -1 : 0;
}

/**
 * Which way a figure faces or points: -1 left, 1 right, 0 square-on — its outline sticks out (an
 * arm, a pointing hand, a turned head) on that side of its body's mass.
 */
async function facingOf(media: {
  paths: string[];
  width: number;
  height: number;
}): Promise<-1 | 0 | 1> {
  const m = await alphaMask(media.paths.at(-1)!, media.width, media.height);
  if (!m) return 0;
  let left = m.w;
  let right = -1;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        sum += x;
        n++;
      }
  if (!n || right <= left) return 0;
  const lean = (sum / n - (left + right) / 2) / (right - left + 1);
  // Mass right of the outline's middle: the outline reaches out on the left.
  return lean > FACING_LEAN ? -1 : lean < -FACING_LEAN ? 1 : 0;
}

/**
 * A figure cut straight down one side inside its picture (a bust sliced at the shoulder, with
 * transparent margin around it): -1 left, 1 right, 0 none — the outermost column of the drawing
 * is solid for a long straight run. Such a figure belongs on that edge of the frame.
 */
async function straightSideOf(media: {
  paths: string[];
  width: number;
  height: number;
}): Promise<-1 | 0 | 1> {
  const m = await alphaMask(media.paths.at(-1)!, media.width, media.height);
  if (!m) return 0;
  let left = m.w;
  let right = -1;
  let top = m.h;
  let bottom = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right <= left || bottom <= top) return 0;
  const run = (x: number) => {
    let n = 0;
    for (let y = top; y <= bottom; y++)
      if (m.opaque(x, y) || m.opaque(x + (x === left ? 1 : -1), y)) n++;
    return n / (bottom - top + 1);
  };
  const l = run(left);
  const r = run(right);
  if (Math.max(l, r) < STRAIGHT_CUT_SHARE) return 0;
  return r >= l ? 1 : -1;
}

/**
 * Where the drawing actually is inside its picture (its transparent margin left out), as
 * fractions 0–1 of the picture — so a cut edge can sit flush on the frame and a head's top is
 * the drawn top, not the picture's.
 */
async function drawnBoxOf(media: {
  paths: string[];
  width: number;
  height: number;
}): Promise<{ left: number; right: number; top: number; bottom: number }> {
  const m = await alphaMask(media.paths.at(-1)!, media.width, media.height);
  if (!m) return { left: 0, right: 1, top: 0, bottom: 1 };
  let left = m.w;
  let right = -1;
  let top = m.h;
  let bottom = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < left || bottom < top)
    return { left: 0, right: 1, top: 0, bottom: 1 };
  return {
    left: left / m.w,
    right: (right + 1) / m.w,
    top: top / m.h,
    bottom: (bottom + 1) / m.h,
  };
}

/** A round subject's disc (the Earth, a ball, a clock face), as fractions of its picture: centre and radius (of the width). */
async function discOf(
  path: string,
  width: number,
  height: number,
): Promise<{ cx: number; cy: number; r: number } | null> {
  const m = await alphaMask(path, width, height);
  if (!m) return null;
  const col = Math.floor(m.w / 2);
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < m.h; y++)
    if (m.opaque(col, y)) [top, bottom] = [top < 0 ? y : top, y];
  if (top < 0) return null;
  const cy = Math.round((top + bottom) / 2);
  let left = -1;
  let right = -1;
  for (let x = 0; x < m.w; x++)
    if (m.opaque(x, cy)) [left, right] = [left < 0 ? x : left, x];
  const rPx = (bottom - top + 1) / 2;
  return {
    cx: (left + right + 1) / 2 / m.w,
    cy: (top + bottom + 1) / 2 / m.h,
    r: rPx / m.w,
  };
}

/** The circle closest to some points (least squares), or null. */
function fitCircle(
  points: [number, number][],
): { u: number; v: number; r: number } | null {
  if (points.length < 3) return null;
  // x² + y² + Dx + Ey + F = 0, solved by its normal equations.
  let [sxx, sxy, syy, sx, sy, sxz, syz, sz] = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const [x, y] of points) {
    const z = x * x + y * y;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
    sx += x;
    sy += y;
    sxz += x * z;
    syz += y * z;
    sz += z;
  }
  const n = points.length;
  const A = [
    [sxx, sxy, sx],
    [sxy, syy, sy],
    [sx, sy, n],
  ];
  const b = [-sxz, -syz, -sz];
  const det = (m: number[][]) =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
    m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
    m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const d = det(A);
  if (Math.abs(d) < 1e-9) return null;
  const col = (k: number) =>
    A.map((row, i) => row.map((v, j) => (j === k ? b[i]! : v)));
  const [D, E, F] = [det(col(0)) / d, det(col(1)) / d, det(col(2)) / d];
  const u = -D / 2;
  const v = -E / 2;
  const r2 = u * u + v * v - F;
  return r2 > 0 ? { u, v, r: Math.sqrt(r2) } : null;
}

/**
 * The piece of a round thing filling a corner of a sprite frame (the edge of the
 * planet the debris flies off): the circle it's part of, as fractions of the
 * frame. Its outline is read column by column and row by row from the corner,
 * fitted with a circle, and fitted again without what sits on it (trees, houses
 * stand above the curve).
 */
async function cornerArc(
  path: string,
  width: number,
  height: number,
): Promise<{ cx: number; cy: number; r: number } | null> {
  const m = await alphaMask(path, width, height);
  if (!m) return null;
  // The empty band a sprite cell keeps around its drawing (and soft, half-transparent edges).
  const MARGIN = Math.round(Math.min(m.w, m.h) * 0.12);
  for (const [sx, sy] of [
    [0, 1],
    [1, 1],
    [0, 0],
    [1, 0],
  ] as const) {
    // Corner-relative: u along the edge away from the corner, v up the side.
    const solid = (u: number, v: number) =>
      m.opaque(sx ? m.w - 1 - u : u, sy ? m.h - 1 - v : v);
    const runFrom = (fixed: number, alongU: boolean) => {
      let k = 0;
      while (k < MARGIN && !(alongU ? solid(k, fixed) : solid(fixed, k))) k++;
      if (k === MARGIN) return -1;
      while (alongU ? solid(k, fixed) : solid(fixed, k)) k++;
      return k;
    };
    const points: [number, number][] = [];
    for (let u = 0; u < m.w / 2; u++) {
      const top = runFrom(u, false);
      if (top < 0) {
        if (points.length) break;
        continue;
      }
      points.push([u, top]);
    }
    const fromColumns = points.length;
    for (let v = 0; v < m.h / 2; v++) {
      const reach = runFrom(v, true);
      if (reach < 0) {
        if (points.length > fromColumns) break;
        continue;
      }
      points.push([reach, v]);
    }
    if (points.length < 12) continue;
    let fit = fitCircle(points);
    for (let pass = 0; pass < 2 && fit; pass++) {
      const f = fit;
      const off = points.map(([x, y]) =>
        Math.abs(Math.hypot(x - f.u, y - f.v) - f.r),
      );
      const limit = [...off].sort((a, b) => a - b)[
        Math.floor(off.length * 0.75)
      ]!;
      fit = fitCircle(points.filter((_, i) => off[i]! <= limit));
    }
    // A real piece of something round: its centre lies off the drawing, past the edge it's cut by.
    if (!fit || (fit.u > MARGIN && fit.v > MARGIN) || fit.r < 10) continue;
    return {
      cx: (sx ? m.w - 1 - fit.u : fit.u) / m.w,
      cy: (sy ? m.h - 1 - fit.v : fit.v) / m.h,
      r: fit.r / m.w,
    };
  }
  return null;
}

/** A shot that puts people at different distances on purpose: sizes stay as planned. */
const DEPTH_STAGING = /tiền cảnh|hậu cảnh|phía xa|ở xa|gần máy|sát máy|xa máy/i;
/** Feet this far (canvas units) onto the floor past where it starts: in front of the furniture, not on its base line. */
const FLOOR_MARGIN = 0.06;
/** Several people in one picture (a crowd, a couple): not one person's height. */
const PEOPLE_GROUP = /đám đông|đám |cặp đôi|bố mẹ|cả nhà|nhóm người|mọi người/i;
/** A person who comes into the shot (rather than being there at the cut). */
const ENTERS =
  /bước vào|đi vào|chạy vào|nhảy vào|lao vào|ló vào|thò vào|trượt vào|bay vào|xuất hiện từ/i;

/** A layer as laid down in a shot: where, how it came on, and its clips (a sprite has one per frame). */
interface LaidLayer {
  /** A person: their layer breathes (its own knots on top of the camera's). */
  person: boolean;
  base: ClipTransform;
  media: Media;
  intro?: LayerIntro;
  capcutIntro: CapcutRef | null;
  clips: { clip: VisualClip; from: number; to: number; first: boolean }[];
}

/**
 * A picture placed relative to something particular ("cạnh khe hở giữa hai ngón",
 * "đúng hướng ngón trỏ chỉ tới", "đè lên ảnh"): it stays where it was put, out of
 * the content zone's layout.
 */
const RELATIONAL_PLACEMENT =
  /cạnh|ngay (?:dưới|trên|bên)|đúng hướng|chỉ tới|trên đầu|quanh|trùng|đè lên|nằm trên|dưới (?:ảnh|khung|icon|bóng|chữ)|trên (?:ảnh|quả|khung)|bên (?:trái|phải) (?:người|nhân vật|mặt)|ngang (?:tầm tay|vai|ngực)|tay (?:chỉ|cầm)/i;
/** Tilts of expressive graphics by the head. */
const ARC_TILT = [-6, 4, -3, 7, -5];
/**
 * An expressive graphic (it goes round the presenter's head, not into the layout): a speech or
 * thought bubble, an emoji, a face, a question or exclamation mark drawn as a picture, sweat.
 */
const EXPRESSIVE =
  /bong bóng|bóng (?:thoại|nghĩ)|khung thoại|suy nghĩ|cảm xúc|emoji|biểu tượng cảm xúc|mặt (?:cười|giận|buồn|khóc|đỏ|ngạc)|dấu (?:chấm )?hỏi|dấu chấm than|\?{1,3}|!{1,3}|tim đập|mồ hôi/i;
/** Other people's words (comments, chats, an argument): content, not the speaker's own feeling. */
const OTHERS_WORDS = /bình luận|chat|tin nhắn|cãi|comment|nhóm|đám đông/i;
/** A symbol that goes with a line of text (⚠ by "LƯU Ý"), inline and text-sized — not a picture of its own. */
const TEXT_SYMBOL =
  /biển cảnh báo|tam giác cảnh báo|dấu chấm than (?:trong|đỏ|vàng)|dấu tích|dấu x|dấu cộng|dấu trừ|ngôi sao nhỏ/i;
/** Half-height (canvas units) of an expressive graphic by the head; a bigger one balancing a hero item. */
const EXPRESSIVE_HH = 0.12;
const EXPRESSIVE_BALANCE_HH = 0.24;
/** A hero item's largest half-size (canvas units): it fills its free area, but never past this. */
const HERO_HW = 0.42;
const HERO_HH = 0.45;
/** Two flanking items: each at most this half-size. */
const FLANK_HW = 0.3;
const FLANK_HH = 0.36;
/** Where a presenter stands beside one hero item (|x|, canvas units). */
const SIDE_X = 0.56;
/** A figure whose outline sticks out this far (share of its width) to one side faces or points that way. */
const FACING_LEAN = 0.06;
/** A title this short (words) is centred at the top even in a split layout: it's a caption, not a column head. */
const SHORT_TITLE_WORDS = 3;
/** A figure's outermost column solid for this share of its height: cut straight down that side. */
const STRAIGHT_CUT_SHARE = 0.3;

/**
 * Whether a line of on-screen text only repeats the narration: its words come in
 * the narration in the same order (a word or two between is still the same
 * phrase — "trí tưởng tượng phong phú" in "trí tưởng tượng hơi phong phú").
 * Headings (all capitals, or described as a title) count as more than that.
 */
export function repeatsNarration(
  text: string,
  asset: RequiredAsset,
  narration: string,
): boolean {
  if (isHeadingText(text)) return false;
  // A quote, a title, or words that must be seen (not just heard) stay even when said.
  if (
    /[“”"«»]/.test(text) ||
    /tiêu đề|đề mục|heading|trích dẫn|nguyên văn/i.test(asset.description)
  )
    return false;
  const words = speechText(text).split(" ").filter(Boolean);
  const said = speechText(narration).split(" ").filter(Boolean);
  if (words.length === 0 || said.length === 0) return false;
  for (let start = 0; start < said.length; start++) {
    if (said[start] !== words[0]) continue;
    let at = start;
    let k = 1;
    for (; k < words.length; k++) {
      const next = said.indexOf(words[k]!, at + 1);
      if (next < 0 || next - at > 3) break;
      at = next;
    }
    if (k === words.length) return true;
  }
  return false;
}

/** The narrator / presenter of the video (vs. people in a situation). */
const PRESENTER = /người dẫn/i;
/** A whole-figure presenter alone in an explaining shot: at least this share of the frame's height… */
const PRESENTER_FULL_HEIGHT = 0.62;
/** …but a picture is never shown bigger than this many times its own pixels (it goes soft). */
const MAX_UPSCALE = 1.8;
/** A waist-up presenter alone on plain paper: at least this share of the frame's height. */
const PLAIN_BUST_HEIGHT = 0.72;
/** Gap (canvas units) between a heading's bottom and the head of the person under it. */
const HEADING_GAP = 0.05;
/** Where a whole figure stands on a backdrop with no floor: just above the subtitles. */
const PLAIN_FLOOR_Y = 0.76;
/** What a change ends on: "nhảy từ “14” → “13” → “12”" → 12; "đổi thành đỏ" → đỏ. */
export function changeTarget(description: string): string | null {
  const arrows = [...description.matchAll(/→\s*[“"]?([\p{L}\p{N}]+)/gu)];
  if (arrows.length) return arrows.at(-1)![1]!;
  const into = /(?:thành|chuyển sang|đổi sang)\s+[“"]?([\p{L}\p{N}]+)/u.exec(
    description,
  );
  return into ? into[1]! : null;
}
/**
 * The words a one-off sheet ends on when its last frame shows them ("…khung cuối dòng xám "Lượt tra cứu…: 47 – Người
 * tra: Trần Thị Linh" nằm giữa màn hình"): a reveal the voice reads out. V4 scene 5, 24/11/2026: the phone scrolled to
 * "47 / Người tra: Trần Thị Linh" while the voice was still saying "ông bố kéo xuống dưới, đọc to" — the punchline was
 * on screen before it was said.
 */
export function lastFrameQuote(description: string): string | null {
  const m = /khung\s+cuối[^“"”]{0,80}[“"]([^“"”]{4,})[”"]/iu.exec(description.normalize("NFC"));
  return m ? m[1]!.trim() : null;
}
/**
 * Where (word index in `said`) the voice starts reading a quote: the first two words in a row that are also two words in
 * a row of the quote (a single common word would match anywhere). -1 when it is never read.
 */
export function quoteSaidIndex(said: readonly string[], quote: string): number {
  const words = speechText(quote).split(" ").filter(Boolean);
  const pairs = new Set(words.slice(1).map((w, j) => `${words[j]} ${w}`));
  for (let k = 0; k + 1 < said.length; k++)
    if (pairs.has(`${said[k]} ${said[k + 1]}`)) return k;
  return -1;
}
/**
 * Text re-broken into `n` lines of about equal width, by meaning: never inside a
 * quote, preferably after punctuation or before a word that starts a phrase.
 */
export function balancedLines(text: string, n: number): string {
  const words = text.split(" ");
  if (n <= 1 || words.length < 2) return text;
  const target = textWidth(text) / n;
  const bare = (w: string) =>
    w.toLocaleLowerCase("vi").replace(/[^\p{L}]/gu, "");
  const quotesBefore = (k: number) =>
    (words.slice(0, k).join(" ").match(/[“”"]/g) ?? []).length;
  const breakCost = (k: number) => {
    if (quotesBefore(k) % 2 === 1) return 1000;
    if (/[,;:.!?…”"]$/.test(words[k - 1]!)) return 0;
    if (LEADS_INTO_NEXT.has(bare(words[k - 1]!))) return 400;
    return PHRASE_STARTERS.has(bare(words[k]!)) ? 20 : 120;
  };
  // best[j][k]: the cheapest way to put the first k words on j lines.
  const best = Array.from({ length: n + 1 }, () =>
    Array.from({ length: words.length + 1 }, () => ({
      cost: Infinity,
      prev: -1,
    })),
  );
  best[0]![0] = { cost: 0, prev: -1 };
  for (let j = 1; j <= n; j++) {
    for (let k = 1; k <= words.length; k++) {
      for (let from = j - 1; from < k; from++) {
        if (best[j - 1]![from]!.cost === Infinity) continue;
        const width = textWidth(words.slice(from, k).join(" "));
        const cost =
          best[j - 1]![from]!.cost +
          ((width - target) / target) ** 2 * 100 +
          (from > 0 ? breakCost(from) : 0);
        if (cost < best[j]![k]!.cost) best[j]![k] = { cost, prev: from };
      }
    }
  }
  const cuts: number[] = [];
  for (let j = n, k = words.length; j > 0; k = best[j]![k]!.prev, j--)
    cuts.unshift(k);
  const lines: string[] = [];
  let from = 0;
  for (const to of cuts) {
    lines.push(words.slice(from, to).join(" "));
    from = to;
  }
  return lines.filter(Boolean).join("\n");
}

/** Widest a block of on-screen text may get (share of the frame's width: the 12–88% band). */
const TEXT_BAND_WIDTH = 0.76;
/** Inside the safe area: 6% from the left/right edges (canvas units). */
const SAFE_X = 0.88;
/** Pictures keep at least 3% of the frame between them and the presenter (canvas units). */
const ITEM_GAP = 0.06;
/** Pictures in a grid: at most this big (half-size, canvas units) and this far apart — a set of icons, never touching. */
const GRID_HW = 0.2;
const GRID_HH = 0.24;
const GRID_GAP = 0.1;
/** A shot with two or more people (a scene to take in) holds at least this long… */
const CROWD_MIN_MS = 2000;
/** …and one whose camera tells a little story (wide → the subject → the detail coming out of it) this long. */
const STORY_MIN_MS = 2800;
/** That story: the subject starts this small, and the camera ends this close on the detail. */
const STORY_FROM = 0.72;
const STORY_TO = 1.6;
/** Chaos (a phone ringing off the hook): a small quick shake — shift (canvas units), degrees, step. */
const JITTER_SHIFT = 0.008;
const JITTER_DEG = 2.5;
const JITTER_STEP_MS = 70;
/** A spinning thing (a loading ring) turns once in this long, keyframed every SPIN_STEP_MS (a quarter turn or less: no backwards look). */
const SPIN_TURN_MS = 1200;
const SPIN_STEP_MS = 150;
/** People stand clear of the backdrop's focal thing (a campfire): this far (canvas units) either side of it. */
const FOCUS_HW = 0.24;
/** People side by side keep at least this much air between them. */
const PEOPLE_GAP = 0.03;
/** A presenter wider than this (a close bust) fills the frame: the layout never moves them. */
const MAX_MOVABLE_SPEAKER_HW = 0.42;
/** A cutout covering more of the frame than this is the shot's backdrop: it stays where it is (a card is less). */
const BACKDROP_AREA = 0.35;
/** A portrait in a diagram (a node), the unknown/shared person, and the lines between them. */
const PORTRAIT = /ảnh đại diện|chân dung|avatar/i;
const MYSTERY = /mờ|bí ẩn|ẩn danh|chung|\?\?\?/i;
const CONNECTOR = /mũi tên|đường nối|đường kẻ nối/i;
/** T06 preset (canvas units): nodes below at ±SPREAD, the shared one above; node half-height. */
const DIAGRAM_SPREAD = 0.44;
const DIAGRAM_LOW_Y = 0.3;
const DIAGRAM_HIGH_Y = -0.32;
const DIAGRAM_NODE_HH = 0.22;
/** Most a picture with words to read is zoomed (scale gain): 5%. */
const READABLE_ZOOM = 0.05;
/** Earlier items of a list step back to this opacity, over this long, when the next is said. */
const DIM_OPACITY = 0.55;
const DIM_MS = 250;
/**
 * How each planned visible transition is made (a CapCut built-in on the background track), how long it
 * lasts (the transitions guide: crash zoom 4–8 frames, whip pan 6–10, dissolve 12–24, a morph 1.2–3 s,
 * fade to black 15–30, a paper wipe 6–8) and the sound with it. Cuts, push-ins and match cuts need none.
 */
const PLANNED_TRANSITIONS: Partial<
  Record<ShotTransitionType, { key: string; ms: number; sound?: SoundMeaning }>
> = {
  crashZoom: { key: "transition:Pull_in", ms: 200, sound: "whoosh" },
  whipPan: { key: "transition:Horizontal_Blur", ms: 267, sound: "whoosh" },
  dissolve: { key: "transition:Dissolve", ms: 600 },
  morph: { key: "transition:Dissolve", ms: 1300 },
  fadeBlack: { key: "transition:Black_Fade", ms: 700 },
  maskWipe: { key: "transition:Wipe_Left", ms: 500, sound: "whoosh" },
  paperWipe: { key: "transition:Page_Turning", ms: 233, sound: "paper" },
};
/** About how long one spoken word takes (a comic accent after a phrase lands after its last word). */
const PLANNED_WORD_MS = 250;
/** A chapter transition lasts 7 frames. */
const CHAPTER_TRANSITION_MS = 233;
/** A comic accent lands this long after the punchline's last word (3 frames). */
const PUNCHLINE_AFTER_MS = 100;
/** A cue's first word may be estimated up to this long before its shot's cut. */
const CUE_EARLY_MS = 400;

/** A stand-in picture (made while the real one is missing). */
const PLACEHOLDER = /ảnh tạm|placeholder/i;

/** A picture with words to read in it stays up at least this long (a simple UI: 1.2–1.8 s)… */
const READ_MIN_MS = 1600;
/** …a diagram or chart at least this long (it has to be followed, not just seen). */
const DIAGRAM_MIN_MS = 2200;
/** A diagram, chart or graph: read before the cut. */
const DIAGRAM = /sơ đồ|biểu đồ|đồ thị|mũi tên nối|đường nối/i;
/** A new picture holds at least this long before the next (it has to be understood, not just seen)… */
const MIN_PICTURE_MS = 1500;
/**
 * How long a new picture should stay up: at least this, a picture with words to read longer, a
 * diagram, people or a camera story longer still. Reached only by lengthening the reader's pause
 * at the cut — a cut never moves off the words it goes with (that puts pictures out of step with the voice).
 */
// (The user's numbers: every new picture ≥1.5 s, words to read 2 s, diagrams/people/camera stories 2.5 s;
// a beat of tension or a reaction is held so it lands — "trong quá trình kể cần có ngắt nghỉ".)
// 22/11/2026 (V4 exported: "tốc độ hơi nhanh, người xem chưa kịp nhìn"): raised to 1.8 / 2.6 / 2.8 / 2.2 s; the first
// raise (2.2 / 3 / 3.2 / 2.6 s everywhere) was "chậm quá ở một số nơi" — so the slow-down goes to the shots that carry a
// sound effect (below), the rest stay brisk.
const MIN_HOLD_MS = 1800;
const READ_HOLD_MS = 2600;
const BUSY_HOLD_MS = 2800;
/** A reaction, a shock, a point of view held on the thing that matters (the phone loading): long enough to feel. */
const BEAT_HOLD_MS = 2200;
/**
 * A shot that carries a planned sound effect holds longer ("chỗ nào gắn sound effect mới cần giảm tốc độ video"): the
 * picture has to be seen while the sound plays and its tail rings out, and a big one (a hit, a shock) needs more.
 */
const SOUND_HOLD_MS = 2600;
const SOUND_BIG_HOLD_MS = 3000;
/**
 * When the voice moves on before a picture has held long enough, silence goes into the voice at
 * that cut (a reader's pause made longer): at most this much at one cut — the video gets a little
 * longer instead of the pictures flashing by.
 */
const MAX_PAUSE_INSERT_MS = 400;
/** …and at the end of a sentence (a reader's real breath — the pause is already a full stop) up to this much. */
const MAX_SENTENCE_PAUSE_INSERT_MS = 700;
/** A pause at least this long in the voice is between sentences (a comma's is shorter). */
const SENTENCE_PAUSE_MS = 250;
/**
 * RULE (V4 22/11/2026: "có ngắt nghỉ, không cắt ngang"): a cut between phrases is a real breath — the reader's pause
 * there is made at least this long (silence is put into the voice, never over a word): a full stop's, a comma's.
 */
const SENTENCE_BREATH_MS = 550;
const COMMA_BREATH_MS = 300;
/** Below this much missing the pause is left as it is (not worth splitting the voice for). */
const MIN_BREATH_ADD_MS = 100;
/**
 * A cut with no pause in the voice to fall on (the reader runs the phrases together) goes to the quietest moment within
 * this far of the phrase's end — between two words there is always a dip — and a breath of silence is put in there:
 * never a cut across words running on (V4 19:03 export: a picture changed mid-speech at 9.7 s).
 */
const VALLEY_MS = 250;
/** …and no more than this many different pictures (backgrounds) inside this window: past it the eye can't follow. */
const DENSE_PICTURES = 4;
const DENSE_WINDOW_MS = 10_000;
/** A reaction or punchline shot: the face carries it, nothing pops in beside it. */
const REACTION =
  /phản ứng|câu chốt|chốt câu|mặt đơ|nhìn thẳng (?:vào )?camera|nhún vai|cười gượng|tái mặt|sững|ngớ/i;
/** Stickers added beside the speaker in one shot (one idea, one picture). */
const MAX_STICKERS_PER_SHOT = 1;
/** A real photo is at least this wide (half-width, canvas units ≈ 40% of the frame) — a thumbnail can't be read. */
const REAL_PHOTO_MIN_HW = 0.4;

/** A small single picture (an icon, a prop) — not a character, a sprite's action, text, a bubble of words or a photo. */
function isIcon(r: { asset: RequiredAsset; media: Media }): boolean {
  return (
    r.asset.layer === "cutout" &&
    !r.media.text &&
    r.media.paths.length === 1 &&
    !r.media.photo &&
    (!isRealPhoto(r.asset) || isRealPhotoItem(r.asset)) &&
    !/sprite sheet|nhân vật|người dẫn|bong bóng|ảnh đại diện|chân dung/i.test(
      r.asset.description,
    )
  );
}

/** A picture with words to read in it: quoted text, or a screen, notification, sign or document. */
function hasWordsToRead(asset: RequiredAsset): boolean {
  if (asset.type !== "image" || asset.layer === "cutout") return false;
  return (
    /[“"][^”"]{4,}[”"]/.test(asset.description) ||
    /màn hình|thông báo|giao diện|tin nhắn|biển hiệu|văn bản|trang hồ sơ/i.test(
      asset.description,
    )
  );
}

/** At most this many things beside the speaker in one shot (pictures, lines of text, stickers): more is clutter. */
const MAX_ITEMS_PER_SHOT = 3;
/** The same sticker isn't shown again this soon (a lightbulb in three shots running). */
const STICKER_REPEAT_MS = 10_000;

/**
 * A shot's single prop — what a sticker could duplicate: not a character's
 * sprite sheet, not the backdrop, not a sticker sheet (placed only as its
 * icons, its description lists them all), not editor text.
 */
const isProp = (c: { asset: RequiredAsset }) =>
  c.asset.layer === "cutout" &&
  !/sprite|sticker sheet/i.test(c.asset.description) &&
  !isEditorText(c.asset);

/** Real photos placed as cutouts lean a little, like a print laid on the page. */
const PHOTO_TILT = [-3, 2.5, -2, 3];

/** A character cut off at the waist/chest/shoulders (its cut edge belongs on the frame's bottom). */
// ("cầm điện thoại ngang ngực" is where a hand is, not where the picture is cut.)
const BUST_SHOT =
  /cận|trung cảnh|bán thân|đầu (?:và )?vai|(?:cảnh|cắt|khung) ngang (?:ngực|hông|vai)|từ (?:hông|ngực|vai|eo) trở lên|cắt (?:ngang|ở) (?:ngực|hông|eo|vai)/i;
/**
 * A hand or an arm coming in from the picture's edge (a hand holding a phone, a hand laid on a table): the words name
 * the hand/arm/sleeve/fingers and no head. Its sleeve is a cut on the picture's edge, so it belongs on the frame's edge
 * however a box was drawn (V4 22/11/2026: a phone-in-hand floated in a corner and a hand on a table ended in a flat
 * sleeve mid-frame). "Mặt lưng/mặt bàn" is a surface, not a face.
 */
const LIMB_WORDS =
  /bàn tay|cánh tay|cổ tay|tay áo|bốn ngón|ngón (?:tay|cái|trỏ|út|giữa)|(?<![\p{L}])(?:hands?|arms?|fingers?|sleeves?|cuffs?)(?![\p{L}])/iu;
/** A head, a face, or a whole body sitting/standing: a person, not a hand (V4 22/11: Mẹ Linh "ngồi… toàn thân, hai tay cầm điện thoại" was read as a hand). */
const HEAD_WORDS =
  /(?<![\p{L}])(?:mặt|đầu|tóc|kính|khuôn|toàn thân|cả người|ngồi|đứng|nằm|bán thân)(?![\p{L}])/iu;
const SURFACE_WORDS = /mặt (?:lưng|bàn|sau|trước|phẳng|sàn|kính|cắt)/giu;
export function isLimbDescription(description: string): boolean {
  // Texts written by the AI may come decomposed (a letter + its accent mark): compared in one form.
  const text = description.normalize("NFC");
  if (!LIMB_WORDS.test(text)) return false;
  return !HEAD_WORDS.test(
    text
      .replace(SURFACE_WORDS, " ")
      .replace(/màn hình|dựng đứng|đứng thẳng/giu, " "),
  );
}
/** Smallest height (share of the frame) a full-figure character is shown at. */
const MIN_FIGURE_HEIGHT = 0.45;
/** Smallest height of a shot's character by how close the shot is: a close-up's face fills the frame. */
const MIN_CHARACTER_HEIGHT: Partial<Record<SceneShot["shotSize"], number>> = {
  extremeCloseUp: 0.8,
  closeUp: 0.7,
  medium: 0.55,
};
/** "nhịp 2/3": one beat of a subject's action split over several sprite sheets, played one after another in one spot. */
const BEAT = /nhịp\s*(\d+)\s*\/\s*(\d+)/i;
/** The video's very first shot, when it has nothing but a background, is cut to this (the hook can't wait). */
const HOOK_EMPTY_MAX_MS = 800;
/** What makes a hero moment worth a hit (shake + impact): something happens on screen. */
const ACTION =
  /quát|hét|gào|sốc|giật mình|choáng|sững sờ|trợn|há hốc|đập|ngã|nổ|hoảng|bật dậy|tát|đấm|văng|sụp|vỡ|rời nhóm|bị (?:lộ|lật tẩy)|bùng/i;
/** A sticker's size: a share of the frame's height (or width, for a wide one). */
const STICKER_HEIGHT = 0.26;
const STICKER_WIDTH = 0.28;
/** Stickers lean a little, like stuck on. */
const STICKER_TILT = [-6, 5, -4, 7];
/** Pop-up key words: dark red with a white outline (readable on paper and photos alike). */
const CALLOUT_STYLE: TextClip["style"] = {
  size: 0.075,
  bold: true,
  color: TEXT_PALETTE.title.color,
  strokeColor: TEXT_PALETTE.title.stroke,
  strokeWidth: 0.14,
};
const CALLOUT_MAX_WIDTH = 0.42;

/** Hero-moment hits (effect + sound) at most once per this long. */
const HERO_MIN_GAP_MS = 30_000;
/**
 * A scene's picture is up this long before its narration starts, and holds
 * this long after the last word: the viewer sees the new scene as the voice
 * begins, and the last line lands before the cut (cutting on the last
 * syllable felt rushed). Inside a scene, cuts fall at the end of the reader's
 * pause, just before the next phrase (as the channels we learn from).
 */
const VOICE_LEAD_MS = 120;
const VOICE_TAIL_MS = 500;
/** Choosing where to cut: each ms of pause counts as this many ms nearer (a full stop's 0.4 s beats a comma's 0.15 s up to 1 s further). */
const SENTENCE_PAUSE_WEIGHT = 4;
/** A cut inside a scene: this long before the next phrase starts (the end of the pause). */
const CUT_BEFORE_PHRASE_MS = 60;
/** A scene with no narration in a voiced video (a title card): kept short, it's dead air… */
const SILENT_SCENE_MAX_MS = 1500;
/** At most this much picture time past a scene's voice when its shots need more than the voice lasts. */
// (V4 19:03 export: 21 s of voice in 41 s — half the video was still pictures with nobody speaking; then 3 s, 2 s, 1.5 s
// were each still "chậm", "im lặng". 22/11/2026: "khoảng lặng lâu thì chuyển cảnh luôn".) A scene ends with its voice
// (plus the voice's own tail); only a sound effect still ringing on the last shot gets a beat more. Shots the voice
// can't hold are left out instead (`shot-trim.ts`).
const SCENE_HOLD_MAX_MS = 0;
const SCENE_HOLD_SOUND_MAX_MS = 500;
/**
 * …unless it has words on screen: then it stays up long enough to READ them (an opening question of 11 words
 * flashed by in 1.5 s — the user couldn't read it): this much, plus SILENT_READ_WORD_MS a word, up to the cap.
 */
const SILENT_READ_BASE_MS = 1500;
const SILENT_READ_WORD_MS = 320;
const SILENT_READ_MAX_MS = 6000;
/** Top of the title-safe area (canvas units, y down): key words never sit above it. */
const TITLE_SAFE_TOP = -0.8;

/** Shots that would hold perfectly still at least this long get the recipe's slow drift. */
const HOLD_DRIFT_FROM_MS = 2500;
/** Talking/idle animations loop for the whole shot; other sprite sheets are one-off actions. */
const LOOPING_SPRITE =
  /khẩu hình|đang nói|nói chuyện|chớp mắt|lặp lại|vòng lặp|thở|nhún|gật gù|lắc lư|idle|loop/i;
/**
 * A one-off action in a sprite sheet (a gesture, a move, a change "from … to …"): it plays once —
 * looping it repeats the gesture over and over (counting 1-2-3-4 fingers again and again).
 */
const ONE_OFF_ACTION =
  /giơ|đếm|chỉ (?:tay|sang|vào|ra|lên|xuống)|tay chỉ|ra dấu|đưa (?:tay|.{0,30} lên)|hạ (?:tay|dần|xuống)|kéo|bật dậy|đứng dậy|ngồi xuống|quay (?:sang|đầu|phắt|lại)|ngẩng|cúi xuống|vỗ|ôm đầu|xua tay|chắp tay|khoanh tay|nhảy|chạy|bước|ném|đẩy|mở (?:to|ra)|từ .{1,40} (?:đến|tới|sang|thành)|rồi|→|nhịp \d/i;
/** A sprite's outline changing less than this share means only the eyes and mouth move. */
const STILL_OUTLINE = 0.01;
/** Fewer different drawings than this and a sheet is a still picture with a flicker. */
const MIN_DISTINCT_FRAMES = 4;
/** Words saying a person moves or talks (a single picture of them then can't act it). */
const ACTS =
  /đang nói|khẩu hình|vẫy|giơ|đưa (?:tay|lên|xuống|ra)|hạ (?:tay|xuống)|quay (?:đầu|sang|lại)|gật|lắc|cúi|ngẩng|đứng dậy|bật dậy|chỉ tay|vỗ/i;

/**
 * Why a character's picture lacks motion, or null: a single picture of someone said to talk or move,
 * or a sheet whose head, shoulders and hands keep one outline (only the eyes and mouth change) or
 * whose frames are nearly all the same drawing. An extreme close-up (eyes, lips) has no outline to move.
 */
export function stillCharacter(
  asset: RequiredAsset,
  character: boolean,
  media: { paths: string[]; motion?: SpriteMotion },
  shotSize?: string,
): string | null {
  if (asset.layer !== "cutout" || !character || media.paths.length === 0)
    return null;
  if (media.paths.length === 1)
    return ACTS.test(asset.description) && !isSpriteSheet(asset.description)
      ? "Nhân vật có hành động/lời thoại nhưng chỉ là ảnh tĩnh"
      : null;
  const motion = media.motion;
  if (!motion) return null;
  if (motion.distinct < MIN_DISTINCT_FRAMES)
    return `Sprite chỉ có ${motion.distinct} hình khác nhau trên ${media.paths.length} khung`;
  if (
    shotSize === "extremeCloseUp" ||
    /cận đặc (?:mắt|môi|miệng)/i.test(asset.description)
  )
    return null;
  if (motion.shape < STILL_OUTLINE)
    return "Sprite chỉ đổi mắt/miệng, đầu–vai–tay đứng im (phát lên như ảnh GIF)";
  return null;
}

/**
 * How a sprite sheet plays: "loop" — talking or idle only (mouth, blinks, breathing) for the whole
 * shot; "spread" — talking while doing something once: the sheet once, slowly over the shot, then
 * its last frame; "once" — an action, at its own pace, then its last frame.
 */
export function spriteMode(description: string): SpriteMode {
  const action = ONE_OFF_ACTION.test(description);
  // A change of state ("mắt từ nhìn thẳng chuyển dần liếc sang trái…") is one action even with a blink in it.
  if (CHANGE_OF_STATE.test(description)) return "once";
  if (LOOPING_SPRITE.test(description)) return action ? "spread" : "loop";
  return "once";
}
/** Words of a sheet that goes from one state to another (played once, never looped). */
const CHANGE_OF_STATE =
  /từ .{1,60}(?:chuyển|dần|sang|thành)|liếc|nhướng|đổi nét mặt|bừng tỉnh|giật mình/i;
type SpriteMode = "loop" | "spread" | "once";
/** Slowest frame of a talking-while-acting sheet played once across its shot. */
// (Slower reads as a slideshow of drawings, the "giật lag" the user saw; 4 drawings a second at the least.)
const SPREAD_MAX_FRAME_MS = 250;
/** A frame whose outline differs from the first by more than this share is another pose: left out of a loop. */
const LOOP_SHAPE_MAX = 0.04;
/** A talking/idle sheet whose typical frame changes its outline more than this is drawn in different poses. */
const POSE_JUMP_SHARE = 0.05;
/** The least height (share of the frame) a person stands on screen, by framing: never a small figure in a corner. */
const PERSON_MIN_HEIGHT = { bust: 0.72, closeup: 0.85, full: 0.62 } as const;
/** A list block grows at most this much to fill the free side of its frame. */
const LIST_MAX_GROW = 2.4;
/** A looping sprite is cut into at most this many clips per shot (slower frames beyond). */
const MAX_LOOP_CLIPS = 60;

/**
 * When each frame of a sprite shows within [from, to) of its shot. A one-off
 * action plays at the recipe's pace (faster if it wouldn't fit in 70% of the
 * time left) and holds its last frame; a loop repeats until the shot ends.
 */
export function spriteSchedule(
  count: number,
  from: number,
  to: number,
  frameMs: number,
  loop: boolean,
  /** Talking loops: whether the voice is sounding at a moment (shot time). The mouth moves only then. */
  speaking?: (ms: number) => boolean,
): { frame: number; from: number; to: number }[] {
  const span = to - from;
  if (span <= 0) return [];
  if (count <= 1) return [{ frame: 0, from, to }];
  const slots: { frame: number; from: number; to: number }[] = [];
  if (!loop) {
    // Slow in, slow out: the first and last drawings hold longer, the ones between pass
    // quicker — a gesture starts and settles like a person's, not at a metronome's pace.
    const active = Math.max(
      40 * count,
      Math.min(frameMs * count, Math.floor(span * 0.7)),
    );
    const weights = Array.from(
      { length: count },
      (_, k) =>
        1 + EASE_HOLD * Math.cos((Math.PI * k) / Math.max(1, count - 1)) ** 2,
    );
    const total = weights.reduce((sum, w) => sum + w, 0);
    let start = from;
    for (let k = 0; k < count; k++) {
      const end =
        k === count - 1
          ? to
          : Math.min(to, Math.round(start + (active * weights[k]!) / total));
      if (end > start) slots.push({ frame: k, from: start, to: end });
      start = end;
    }
    return slots;
  }
  const step = Math.max(frameMs, Math.ceil(span / MAX_LOOP_CLIPS));
  let k = 0;
  for (let t = from; t < to; t += step) {
    const end = Math.min(to, t + step);
    // In a pause the mouth rests (the first drawing: closed/neutral) instead of chattering on.
    const talking = !speaking || speaking(t + step / 2);
    const frame = talking ? k++ % count : 0;
    const last = slots.at(-1);
    if (last && last.frame === frame && last.to === t) last.to = end;
    else slots.push({ frame, from: t, to: end });
  }
  return slots;
}
/** The voice's level in windows of ENVELOPE_MS (dBFS); above SPEAKING_DB counts as speaking. */
const ENVELOPE_MS = 50;
const SPEAKING_DB = -36;
const envelopeCache = new Map<string, Promise<Float32Array | null>>();
function speechEnvelope(path: string): Promise<Float32Array | null> {
  let cached = envelopeCache.get(path);
  if (!cached) {
    cached = new Promise((resolve) => {
      const samples = Math.round((8000 * ENVELOPE_MS) / 1000);
      const child = spawn("ffmpeg", [
        "-hide_banner",
        "-nostats",
        "-i",
        path,
        "-af",
        `aresample=8000,asetnsamples=${samples},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
        "-f",
        "null",
        "-",
      ]);
      let err = "";
      child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
      child.on("error", () => resolve(null));
      child.on("close", () => {
        const levels = [...err.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map(
          (m) => (m[1] === "-inf" ? -120 : Number(m[1])),
        );
        resolve(levels.length ? Float32Array.from(levels) : null);
      });
    });
    envelopeCache.set(path, cached);
  }
  return cached;
}
/** How much longer the first and last drawings of a one-off action hold (×(1 + this)). */
const EASE_HOLD = 1.2;

/** A beat of a multi-beat action ("nhịp 2/3" → { k: 2, n: 3 }), or null. */
function beatOf(asset: RequiredAsset): { k: number; n: number } | null {
  const match = BEAT.exec(asset.description);
  if (!match) return null;
  const k = Number(match[1]);
  const n = Number(match[2]);
  return k >= 1 && n >= 2 && k <= n ? { k, n } : null;
}

/** The words an element shows or is described by, lower-cased — what "dưới/bên phải dòng “X”" refers to. */
function wordsOf(asset: RequiredAsset): string {
  return `${asset.text ?? ""} ${asset.description}`
    .normalize("NFC")
    .toLowerCase();
}

/** Words compared as the same line of text: case, quotes and spacing aside. */
function normalizedWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The words a text graphic shows — between its outermost quotes — normalized; null when it quotes nothing. */
function quotedText(description: string): string | null {
  // Double quotes first; single quotes ('ai cũng xem được') only around several words (not an apostrophe).
  const double = /[“"]([^“”"]+)[”"]/.exec(description);
  const single = /[‘']([^‘’']{6,})[’']/.exec(description);
  const inside = double?.[1] ?? single?.[1];
  if (!inside) return null;
  const words = inside
    .normalize("NFC")
    .toLowerCase()
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return words.length >= 6 ? words : null;
}

/** A scene without a shot breakdown is one shot in the scene's own framing. */
function shotsOf(scene: ScriptAnalysisRecord["scenes"][number]): SceneShot[] {
  if (scene.shots?.length) return scene.shots;
  return [
    {
      order: 1,
      shotSize: scene.shotSize,
      angle: "eyeLevel",
      cameraMovement: scene.cameraMovement,
      subject: "",
      purpose: "",
      durationSec: scene.estimatedDurationSec,
    },
  ];
}

/**
 * Narration split into subtitle lines: sentences, a long one into lines of
 * even length (never a full line and a two-word tail that flashes by), cut
 * at a comma — where the reader pauses — when one is near, else at a space.
 */
export function subtitleLines(narration: string): string[] {
  // A line break ends a sentence too (a heading read out: "Tuần đầu tiên: hỗn loạn⏎Tuần đầu…").
  const sentences = narration
    .split(/\s*\n\s*/)
    .flatMap((paragraph) =>
      paragraph
        .replace(/\s+/g, " ")
        .trim()
        .split(/(?<=[.!?…])\s+/),
    )
    .filter(Boolean);
  const lines: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= MAX_SUBTITLE_CHARS) {
      lines.push(sentence);
      continue;
    }
    // The cheapest set of breaks over the whole sentence: each line within the limit,
    // breaks by meaning — at punctuation, before a word that starts a phrase; never
    // inside a word ("tranh / luận", "lao / động") or after one that leads into the
    // next ("các / bạn") — and no stub of a line.
    const words = sentence.split(" ");
    const bare = (w: string) =>
      w.toLocaleLowerCase("vi").replace(/[^\p{L}]/gu, "");
    const breakCost = (k: number) => {
      const before = words[k - 1]!;
      if (/[,;:.!?…"”]$/.test(before)) return 0;
      if (LEADS_INTO_NEXT.has(bare(before))) return 60;
      return PHRASE_STARTERS.has(bare(words[k]!)) ? 6 : 40;
    };
    const lengthOf = (from: number, to: number) =>
      words.slice(from, to).join(" ").length;
    const ideal =
      sentence.length / Math.ceil(sentence.length / MAX_SUBTITLE_CHARS);
    const best: { cost: number; prev: number }[] = [{ cost: 0, prev: -1 }];
    for (let to = 1; to <= words.length; to++) {
      best[to] = { cost: Infinity, prev: -1 };
      for (let from = to - 1; from >= 0; from--) {
        const length = lengthOf(from, to);
        // A few characters over the limit beat a break inside a word.
        if (length > MAX_SUBTITLE_CHARS + 6) break;
        const cost =
          best[from]!.cost +
          12 +
          (from > 0 ? breakCost(from) : 0) +
          (length < 14 ? 25 : 0) +
          Math.abs(length - ideal) * 0.2;
        if (cost < best[to]!.cost) best[to] = { cost, prev: from };
      }
    }
    const cuts: number[] = [];
    for (let at = words.length; at > 0; at = best[at]!.prev)
      cuts.unshift(best[at]!.prev);
    cuts.push(words.length);
    for (let k = 0; k < cuts.length - 1; k++)
      lines.push(words.slice(cuts[k], cuts[k + 1]).join(" "));
  }
  return lines;
}
/** A subtitle shorter than this on screen joins its neighbour. */
const SHORT_CUE_MS = 600;

/**
 * Lays a video's working script version out as a renderer-neutral Timeline:
 * scene by scene, shot by shot — the shot's background (layer 0) with its
 * cutouts stacked above, sprite sheets played frame by frame, every layer
 * moved by the shot's camera together, subtitles from the narration.
 *
 * A scene with its narration read aloud (Voiceover) lasts as long as the
 * voice: its shots stretch to it, the voice plays on the voice track and
 * the subtitles follow it. Without a voiceover yet, every shot lasts its
 * planned `durationSec` (`estimatedTiming`). Sounds picked by hand in the
 * Assets step play at the start of their shot. Picks that still point at a remote URL are downloaded
 * into Sunbee's storage once (and the pick updated), so the timeline only
 * ever references local files.
 */
export async function buildImagePlan(
  caller: Caller,
  setup: PlanSetup,
  range: SceneRange = {},
): Promise<EditPlanResponse> {
  const {
    admin,
    video,
    version,
    videoId,
    editSkill,
    recipe,
    recipeOwn,
    canvas,
  } = setup;
  /** The video's character (from its genre) and how an element comes on: the skill's own recipe when it has one, else by role and tone. */
  const tone = toneOf(video.videoGenre);
  const entranceArgs = (
    asset: RequiredAsset,
    isText: boolean,
  ): [RevealAnimation, number] => {
    if (recipeOwn)
      return isText
        ? [recipe.text.animation, recipe.text.durationMs]
        : [recipe.reveal.animation, recipe.reveal.durationMs];
    const tag = tagging.elements.get(asset.id);
    const e = entranceOf(tone, tag?.role, isText, tag?.feel);
    return [e.animation, e.durationMs];
  };
  const introOf = (
    animation: RevealAnimation,
    durationMs: number,
  ): LayerIntro | undefined =>
    animation === "none" || durationMs <= 0
      ? undefined
      : { kind: animation, durationMs };

  const picks = new Map(
    listSceneResources(videoId).map((pick) => [pick.assetId, pick]),
  );
  const warnings: EditPlanWarning[] = [];
  /** What the builder checked and fixed, or leaves for a person (rule, place, who acts). */
  const diagnostics: EditPlanDiagnostic[] = [];
  const diag = (
    d: Omit<EditPlanDiagnostic, "autoFixed"> & { autoFixed?: boolean },
  ) => diagnostics.push({ autoFixed: false, ...d });
  // The on-screen words' fonts: picked by AI for the video's graphics style, among the free CapCut
  // fonts that write Vietnamese (subtitles keep their own font).
  const fonts = await textFontsFor(caller, video);
  diag({
    ruleId: fonts.chosenBy === "ai" ? "TXT_FONTS" : "TXT_FONT_FALLBACK",
    severity: fonts.chosenBy === "ai" ? "info" : "warning",
    message: `Phông chữ minh hoạ: tiêu đề ${fonts.title.name}, nhãn ${fonts.body.name}, từ nhấn ${fonts.emphasis.name}. ${fonts.reason}`,
    owner: "builder",
  });
  const media = new Map<string, TimelineMedia>();
  const visual: VisualClip[] = [];
  const subtitles: SubtitleCue[] = [];
  /** Every spoken line, shown or not (subtitles are the shown ones). */
  const speech: SubtitleCue[] = [];
  /** Shots whose picture is a diagram (held to the diagram minimum, and checked against it). */
  const diagramShots = new Set<string>();
  const texts: TextClip[] = [];
  const scenes: EditPlanScene[] = [];
  const images = new Map<string, LocalImage | null>();

  const mediaFor = (
    path: string,
    size: { width: number; height: number },
    hasAlpha: boolean,
  ): string => {
    const existing = media.get(path);
    if (existing) return existing.id;
    const id = `m${media.size + 1}`;
    media.set(path, {
      id,
      kind: "image",
      path,
      width: size.width,
      height: size.height,
      hasAlpha,
    });
    return id;
  };

  /** The pick's file on disk (downloading a remote pick into storage first). */
  const localImageOf = async (
    pick: SceneResource,
    sceneIndex: number,
  ): Promise<LocalImage | null> => {
    if (images.has(pick.assetId)) return images.get(pick.assetId)!;
    let file: { id: string; absolutePath: string } | null = null;
    const local = /^\/api\/files\/([^/?#]+)$/.exec(pick.candidate.url);
    if (local) file = getFileForUser(caller.id, admin, local[1]!);
    else if (pick.candidate.mediaType === "image") {
      try {
        const response = await fetch(pick.candidate.url);
        const mime = response.headers.get("content-type") ?? "";
        if (!response.ok || !mime.startsWith("image/"))
          throw new Error(`HTTP ${response.status} ${mime}`);
        const stored = await saveFile(
          caller.id,
          "asset",
          Buffer.from(await response.arrayBuffer()),
          pick.candidate.title || "image",
          mime,
        );
        const url = `/api/files/${stored.id}`;
        // From now on the pick is our own copy — no second download, no link rot.
        setSceneResource(caller.id, {
          videoId,
          assetId: pick.assetId,
          assetDescription: pick.assetDescription,
          candidate: { ...pick.candidate, url, previewUrl: url },
        });
        file = getFileForUser(caller.id, admin, stored.id);
      } catch (err) {
        warnings.push({
          code: "downloadFailed",
          sceneIndex,
          detail: `${pick.candidate.url} (${err instanceof Error ? err.message : String(err)})`,
        });
      }
    }
    let result: LocalImage | null = null;
    if (file) {
      const size = await probeMedia(file.absolutePath);
      if (size.width && size.height)
        result = {
          fileId: file.id,
          path: file.absolutePath,
          width: size.width,
          height: size.height,
        };
    }
    images.set(pick.assetId, result);
    return result;
  };

  /** What the words say about a cutout's subject, for cutting its frames. */
  const hintsOf = (asset: RequiredAsset) => {
    const character = asset.layer === "cutout" && isCharacter(asset);
    // Where they stand unless the shot has them come in (or go) — then their drawn moves are kept.
    const inPlace =
      character &&
      !flag(asset, "enters", () =>
        ENTERS.test(`${asset.description} ${asset.placement ?? ""}`),
      );
    // A hand coming in from an edge: its flat sleeve is read as a cut (see `isLimbDescription`).
    const limb =
      asset.layer === "cutout" && isLimbDescription(asset.description);
    return {
      character,
      bust: character && isBustAsset(asset),
      inPlace,
      ...(limb ? { limb: true } : {}),
    };
  };

  /** A pick as timeline media: its frames when it's a sprite sheet (grid from its description, else read off the image). */
  const mediaOf = async (
    asset: RequiredAsset,
    image: LocalImage,
    sceneIndex: number,
    shotOrder: number,
  ): Promise<Media> => {
    if (isSpriteSheet(asset.description)) {
      const grid =
        gridFromDescription(asset.description) ??
        (await gridFromImage(image.path, image.width, image.height));
      if (grid)
        return spriteFrames(
          { ...image, cacheKey: image.fileId },
          grid,
          hintsOf(asset),
        );
      warnings.push({
        code: "spriteGrid",
        sceneIndex,
        shotOrder,
        detail: asset.description,
      });
    }
    // A real photo laid over the frame: a print with a white border. A real object should come
    // background-removed (then it's an item like any other); one still on its backdrop is shown as a print.
    if (
      asset.layer === "cutout" &&
      (isPhoto(asset) || isRealPhotoItem(asset))
    ) {
      const card = await photoCard({ ...image, cacheKey: image.fileId });
      if (card) {
        if (isRealPhotoItem(asset))
          warnings.push({
            code: "realItemOpaque",
            sceneIndex,
            shotOrder,
            detail: asset.description,
          });
        return {
          paths: [card.path],
          width: card.width,
          height: card.height,
          photo: true,
        };
      }
    }
    // A cutout picture: cropped to what's drawn, and checked for cut edges.
    if (asset.layer === "cutout") {
      // RULE: a picture is what it IS, not what its words said — a "single" picture that came back as a sheet (V4
      // s3/1: 12 of the father at once on screen) is cut into its frames, each tight to its drawing on a clear
      // background, and played like any sprite.
      const sheet = await sheetGridInImage(image.path, image.width, image.height);
      if (sheet) {
        warnings.push({
          code: "spriteFromImage",
          sceneIndex,
          shotOrder,
          detail: `${sheet.frames} khung (${sheet.cols}×${sheet.rows}) — ${asset.description}`,
        });
        return spriteFrames(
          { ...image, cacheKey: image.fileId },
          sheet,
          hintsOf(asset),
        );
      }
      return spriteFrames(
        { ...image, cacheKey: image.fileId },
        { cols: 1, rows: 1, frames: 1 },
        hintsOf(asset),
      );
    }
    return { paths: [image.path], width: image.width, height: image.height };
  };

  // Sticker sheets (from "enrich shots"), by asset id, wherever they live; cut into icons on first use.
  const sheetAssets = new Map(
    version.scenes.flatMap((scene) =>
      scene.requiredAssets
        .filter(isStickerSheet)
        .map((asset) => [asset.id, asset] as const),
    ),
  );
  const sheetCells = new Map<
    string,
    ({ path: string; width: number; height: number } | null)[] | null
  >();
  const stickerOf = async (
    sheetId: string,
    cell: number,
    sceneIndex: number,
  ) => {
    if (!sheetCells.has(sheetId)) {
      const asset = sheetAssets.get(sheetId);
      const pick = asset ? picks.get(sheetId) : undefined;
      const image = pick ? await localImageOf(pick, sceneIndex) : null;
      const grid = asset ? gridFromDescription(asset.description) : null;
      if (asset && !image)
        warnings.push({
          code: "missingPick",
          sceneIndex,
          detail: asset.description,
        });
      sheetCells.set(
        sheetId,
        image && grid
          ? await stickerCells({ ...image, cacheKey: image.fileId }, grid)
          : null,
      );
    }
    return sheetCells.get(sheetId)?.[cell - 1] ?? null;
  };

  // Who the story's characters are: a shot's character is its main subject.
  // The fixed cast, and everyone the scenes list as appearing ("Đồng nghiệp tóc xoăn"…).
  // Changes the AI's own look at a build asked for (and a person's), applied while laying the shots out: shots left out,
  // pictures' boxes on screen (`shared/edit-overrides.ts`, BUILD_TIME_OPS). The others go on the built timeline.
  const buildOps = listEditOps(videoId);
  const droppedByEdit = new Set(
    buildOps.flatMap((op) =>
      op.kind === "shot.drop" ? [`${op.sceneIndex}/${op.shotOrder}`] : [],
    ),
  );
  const boxByEdit = new Map(
    buildOps.flatMap((op) =>
      op.kind === "layer.box"
        ? [[`${op.sceneIndex}/${op.shotOrder}/${op.assetId}`, op.box] as const]
        : [],
    ),
  );
  const characterNames = [
    ...new Set(
      [
        ...(version.characterRoster ?? []).map((c) => c.name),
        ...version.scenes.flatMap((s) =>
          (s.characters ?? []).map((c) => c.name),
        ),
      ]
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  // What every picture and shot IS — read by AI from its meaning for this video (dynamic); the
  // word lists below each accessor only stand in when there's no AI.
  const tagOf = (asset: RequiredAsset) => tagging.elements.get(asset.id);
  const shotTagOf = (sceneIndex: number, order: number) =>
    tagging.shots.get(`${sceneIndex}/${order}`);
  const isCharacter = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    if (tag)
      return (
        asset.type !== "graphic" &&
        (tag.role === "presenter" ||
          tag.role === "character" ||
          tag.role === "group")
      );
    return (
      asset.type !== "graphic" &&
      (characterNames.some((name) =>
        asset.description.toLowerCase().includes(name),
      ) ||
        /người dẫn|nhân vật/i.test(asset.description))
    );
  };
  const isPresenter = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag ? tag.role === "presenter" : PRESENTER.test(asset.description);
  };
  const isGroup = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag ? tag.role === "group" : PEOPLE_GROUP.test(asset.description);
  };
  const isPhoto = (asset: RequiredAsset) =>
    isPrintPhoto(asset, tagOf(asset)?.role);
  const isPortrait = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag
      ? tag.role === "portrait" || tag.role === "unknownPortrait"
      : PORTRAIT.test(asset.description);
  };
  const isUnknownPortrait = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag
      ? tag.role === "unknownPortrait"
      : MYSTERY.test(asset.description);
  };
  const isConnector = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag ? tag.role === "connector" : CONNECTOR.test(asset.description);
  };
  const isBustAsset = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag
      ? tag.framing === "bust" || tag.framing === "closeup"
      : BUST_SHOT.test(`${asset.description} ${asset.placement ?? ""}`);
  };
  const spriteModeOf = (asset: RequiredAsset): SpriteMode => {
    const tag = tagOf(asset);
    if (!tag) return spriteMode(asset.description);
    return tag.motion === "still" ? "once" : tag.motion;
  };
  const readableAsset = (asset: RequiredAsset) => {
    const tag = tagOf(asset);
    return tag
      ? asset.type === "image" && asset.layer !== "cutout" && tag.readable
      : hasWordsToRead(asset);
  };
  const flag = (
    asset: RequiredAsset,
    key:
      | "enters"
      | "emerges"
      | "relational"
      | "depth"
      | "bubble"
      | "jitter"
      | "spins",
    fallback: () => boolean,
  ) => {
    const tag = tagOf(asset);
    return tag ? tag[key] : fallback();
  };
  /** A picture set in the place (on a surface, in a hand): part of the scene, not an idea's icon. */
  const isSetPiece = (asset: RequiredAsset) =>
    asset.layer === "cutout" &&
    !isCharacter(asset) &&
    (tagOf(asset)?.relational === true ||
      isSetPieceText(asset.placement ?? ""));
  const iconLike = (r: { asset: RequiredAsset; media: Media }) => {
    // RULE (V4 scene 10, 24/11/2026: the plate of peels "lying flat on the right half of the coffee table" was dropped
    // as "a second icon of the same idea" as the fruit basket beside it): a thing set in the place — on a table, a
    // shelf, a bed, in a hand — is part of the scene, never an icon of an idea.
    if (isSetPiece(r.asset)) return false;
    const tag = tagOf(r.asset);
    if (!tag) return isIcon(r);
    return (
      r.asset.layer === "cutout" &&
      !r.media.text &&
      r.media.paths.length === 1 &&
      (tag.role === "hero" ||
        tag.role === "expressive" ||
        tag.role === "symbol")
    );
  };
  const soundOfAsset = (asset: RequiredAsset): SoundMeaning | null => {
    const tag = tagOf(asset);
    return tag
      ? tag.sound
      : (APPEAR_MEANING.find(([re]) => re.test(asset.description))?.[1] ??
          null);
  };
  const soundOfSticker = (key: string, label: string): SoundMeaning | null => {
    const tag = tagging.elements.get(key);
    return tag
      ? tag.sound
      : (APPEAR_MEANING.find(([re]) => re.test(label))?.[1] ?? null);
  };
  const shotWords = (shot: SceneShot) => `${shot.subject} ${shot.purpose}`;
  const reactionShot = (sceneIndex: number, shot: SceneShot) =>
    shotTagOf(sceneIndex, shot.order)?.reaction ??
    REACTION.test(shotWords(shot));
  const actionShot = (sceneIndex: number, shot: SceneShot) =>
    shotTagOf(sceneIndex, shot.order)?.action ?? ACTION.test(shotWords(shot));
  // The scene step planned the edit (sounds, transitions): then only what it planned happens — no sound
  // moments or chapter transitions inferred here.
  const planned = version.scenes.some((s) =>
    s.shots?.some(
      (sh) => sh.transitionIn !== undefined || sh.sounds !== undefined,
    ),
  );
  const pushInShot = (sceneIndex: number, shot: SceneShot) =>
    planned && shot.transitionIn
      ? shot.transitionIn.type === "pushIn"
      : (shotTagOf(sceneIndex, shot.order)?.pushIn ??
        PUSH_IN.test(`${shot.technique ?? ""} ${shot.subject}`));
  const diagramShot = (
    sceneIndex: number,
    shot: SceneShot,
    own: RequiredAsset[],
  ) =>
    shotTagOf(sceneIndex, shot.order)?.diagram ??
    own.some((a) => DIAGRAM.test(a.description));

  // CapCut built-ins the recipe asks for (null: not used / unknown key).
  // CapCut intros run for the recipe's reveal/text durations (snappy), not CapCut's 0.5 s default.
  const withMs = (ref: CapcutRef | null, ms: number) =>
    ref && ms > 0 ? { ...ref, durationMs: ms } : ref;
  const revealIntroRef = withMs(
    capcutRef(recipe.capcut.revealIntro),
    recipe.reveal.durationMs,
  );
  const textIntroRef = withMs(
    capcutRef(recipe.capcut.textIntro),
    recipe.text.durationMs,
  );
  /** A face's width against the estimate, with the letter spacing outlined words get (≈0.6 em a letter). */
  const outlineSpacing = fonts.look.outline === "thick" ? 1 : 0;
  const faceWidthOf = (font: CapcutRef | undefined) =>
    fonts.faceWidth(font) * (1 + (outlineSpacing * 0.05) / 0.6);
  /** When each freshly shown text's words are said (timeline ms), for the word-by-word reveal. */
  const textWords = new Map<TextClip, number[]>();
  /** Texts that come on fresh (the rest carry on from the shot before). */
  const freshTexts = new Set<TextClip>();
  /**
   * How a text is drawn, from the AI's look for the video: its role's colour (a
   * green or blue the description asks for, to mean something, is kept), the
   * outline and the shadow; on a dark picture, light letters outlined dark.
   */
  const drawnText = (
    heading: boolean,
    darkBackdrop: boolean,
    asked?: { color: string },
  ) => {
    const look = fonts.look;
    const meaningful =
      asked &&
      (
        [TEXT_PALETTE.green.color, TEXT_PALETTE.blue.color] as string[]
      ).includes(asked.color)
        ? asked.color
        : null;
    let color = meaningful ?? (heading ? look.titleColor : look.bodyColor);
    let stroke = look.outlineColor;
    if (darkBackdrop && luminance(color) < 0.4) {
      stroke =
        luminance(look.titleColor) < 0.4
          ? look.titleColor
          : TEXT_PALETTE.body.color;
      color = "#ffffff";
    } else if (!darkBackdrop && luminance(color) > 0.6) color = look.titleColor;
    // The outline always stands apart from the letters (dark letters under a dark outline read as a blot):
    // too close, it takes the light colour of the look (or white) instead.
    if (contrastOf(stroke, color) < OUTLINE_MIN_CONTRAST) {
      const light =
        [look.titleColor, "#ffffff"].find((c) => luminance(c) > 0.6) ??
        "#ffffff";
      stroke =
        contrastOf(light, color) >= OUTLINE_MIN_CONTRAST
          ? light
          : TEXT_PALETTE.body.color;
    }
    // An outline grows every letter outwards: thicker than this, neighbouring letters (and the
    // accents of the line below) run into each other. Outlined words get a little more air.
    const strokeWidth =
      look.outline === "thick"
        ? OUTLINE_THICK
        : look.outline === "thin"
          ? OUTLINE_THIN
          : 0;
    const shadow =
      look.shadow === "sticker"
        ? {
            color: luminance(stroke) < 0.4 ? stroke : TEXT_PALETTE.body.color,
            alpha: 0.9,
            angle: -45,
            distance: 7,
            smoothing: 0,
          }
        : look.shadow === "soft"
          ? {
              color: "#000000",
              alpha: 0.35,
              angle: -45,
              distance: 4,
              smoothing: 0.7,
            }
          : undefined;
    return {
      color,
      ...(strokeWidth
        ? {
            strokeColor: stroke,
            strokeWidth,
            letterSpacing: strokeWidth >= OUTLINE_THICK ? 1 : 0,
          }
        : {}),
      lineSpacing: heading ? 1 : 0.5,
      ...(shadow ? { shadow } : {}),
    };
  };
  /** The same words just left the screen where this text starts: they carry on instead of coming on again. */
  const isContinued = (value: string, atMs: number) =>
    texts.some(
      (t) =>
        speechText(t.text) === speechText(value) &&
        Math.abs(t.startMs + t.durationMs - atMs) <= CONTINUE_GAP_MS,
    );
  /** A text's entrance from the recipe ("rise" travels half a line of its size). */
  const textIntroOf = (size: number): LayerIntro | undefined => {
    const entrance = recipeOwn ? recipe.text : entranceOf(tone, "text", true);
    const intro = introOf(entrance.animation, entrance.durationMs);
    return intro?.kind === "rise"
      ? { ...intro, distance: size * RISE_LINES }
      : intro;
  };
  // A chapter change only (6–8 frames), never between every scene.
  const chapterRef = capcutRef(recipe.capcut.sceneTransition);
  const transitionRef = chapterRef
    ? { ...chapterRef, durationMs: CHAPTER_TRANSITION_MS }
    : null;
  const heroEffectRef = capcutRef(
    recipe.capcut.heroEffect,
    recipe.capcut.heroEffectMs,
  );
  const transitions: NonNullable<Timeline["transitions"]> = [];
  const effects: NonNullable<Timeline["effects"]> = [];
  /** Moments a sound effect could go, resolved to library sounds by meaning (and thinned out) at the end. */
  const sfxEvents: SoundEvent[] = [];
  let lastBackgroundClipId: string | null = null;
  /** The picture under the last background clip — a transition into the same picture is skipped. */
  let lastBackgroundPath: string | null = null;
  /** Whether the background on screen is a real photo ("nền ảnh thật"): the floor/plain-paper readings below are for drawings. */
  let lastBackgroundReal = false;
  let lastTransitionAt = -Infinity;
  let lastHeroAt = -Infinity;

  let cursor = 0;
  let missingNarration = 0;
  const inRange = version.scenes.filter(
    (scene) =>
      scene.index >= (range.fromScene ?? -Infinity) &&
      scene.index <= (range.toScene ?? Infinity),
  );
  reportBuild(30, "AI gắn nhãn các hình");
  /**
   * Who a picture shows: the character it names first, a longer name winning over a shorter one inside it ("mẹ linh",
   * not "linh" — V4 22/11: "linh có 3 hình trong cùng shot" for Linh, Bố Linh and Mẹ Linh). undefined: no one.
   */
  const mainNameOf = (description: string): string | undefined => {
    const text = description.normalize("NFC").toLowerCase();
    return namedIn(description, characterNames)
      .map((name) => ({
        name,
        at: text.indexOf(name.normalize("NFC").toLowerCase()),
      }))
      .sort((a, b) => a.at - b.at)[0]?.name;
  };
  const tagging = await elementTagsFor(caller, inRange, characterNames);
  if (tagging.note) {
    diag({
      ruleId: tagging.partial ? "TAG_FALLBACK" : "TAG_ELEMENTS",
      severity: tagging.partial ? "warning" : "info",
      message: tagging.note,
      owner: "builder",
    });
  }
  // Every layer is placed by numbers that Claude decided by the house layout rules (`editPlan.placeLayers`),
  // else the shot planner's box — never a guess from the words alone; the layout code below doesn't move them.
  reportBuild(42, "AI đặt vị trí các lớp");
  const placing = await layerBoxesFor(
    caller,
    inRange,
    canvas,
    async (asset, sceneIndex) => {
      const pick = picks.get(asset.id);
      const image = pick ? await localImageOf(pick, sceneIndex) : null;
      return image ? { fileId: image.fileId, path: image.path, width: image.width, height: image.height } : null;
    },
    (asset) => tagOf(asset)?.role,
  );
  if (placing.note)
    diag({
      ruleId: "PLAN_BOXES_AI",
      severity: "info",
      message: placing.note,
      owner: "builder",
    });
  const screenBox = (asset: RequiredAsset) =>
    placing.boxes.get(asset.id) ?? asset.box;
  // The narration read aloud (Voiceover): a voiced scene lasts as long as its voice.
  const voiceLines = listVoiceoverLines(videoId);
  const videoVoiced = inRange.some((scene) => voiceLines.has(scene.index));
  const voiceClips: AudioClip[] = [];
  /** Sounds picked by hand in the Assets step, placed where their shot starts. */
  const pickedSfx: {
    atMs: number;
    path: string;
    durationMs: number;
    label: string;
    meaning: SoundMeaning | null;
  }[] = [];
  let unvoiced = 0;

  // The same heading in several scenes is shown once: where the voice says it (it lands
  // with the words), else on a silent title card (it is the whole point there), else the first.
  const headingHome = new Map<string, number>();
  const homeScore = new Map<string, number>();
  for (const sc of inRange) {
    for (const a of sc.requiredAssets) {
      if (!a.text || !isHeadingText(a.text)) continue;
      const key = speechText(a.text);
      const score = speechText(sc.narration ?? "").includes(key)
        ? 2
        : !(sc.narration ?? "").trim()
          ? 1
          : 0;
      if (!headingHome.has(key) || score > homeScore.get(key)!) {
        headingHome.set(key, sc.index);
        homeScore.set(key, score);
      }
    }
  }
  /** Stickers shown lately, across scenes (when they came on). */
  const recentStickers: { label: string; atMs: number }[] = [];
  for (const scene of inRange) {
    reportBuild(
      55 + (20 * inRange.indexOf(scene)) / Math.max(1, inRange.length),
      `Xếp cảnh ${scene.index} lên timeline`,
    );
    const sceneStart = cursor;
    const narration = scene.narration?.trim() ?? "";
    const line = voiceLines.get(scene.index);
    const voice =
      line && narration && line.textHash === narrationHash(narration)
        ? line
        : null;
    const voiceFile = voice
      ? getFileForUser(caller.id, admin, voice.fileId)
      : null;
    if (narration && !voiceFile) unvoiced++;
    const firstScene = scene === inRange[0];
    // A big chapter change: the scene opens a part of its own (a heading it's the home of, or
    // a transition beat). Only there a transition and a whoosh — between other scenes a clean cut.
    const chapter =
      !firstScene &&
      (scene.narrativeRole === "transition" ||
        scene.requiredAssets.some(
          (a) =>
            a.text &&
            isHeadingText(a.text) &&
            headingHome.get(speechText(a.text)) === scene.index,
        ));
    // A transition into this scene — placed once its first background is known
    // (a flash between two shots of the same backdrop only looks like a glitch).
    let pendingTransition =
      !planned &&
      chapter &&
      transitionRef &&
      lastBackgroundClipId &&
      sceneStart - lastTransitionAt >= recipe.capcut.transitionMinGapSec * 1000
        ? { afterClipId: lastBackgroundClipId, fromPath: lastBackgroundPath }
        : null;
    if (
      !planned &&
      chapter &&
      recipe.sfx.enabled &&
      (recipe.sfx.sceneChange || recipe.sfx.transition)
    ) {
      sfxEvents.push({
        atMs: sceneStart,
        kind: "chapter",
        meaning: "chapter",
        about: "Chuyển sang phần mới của video",
        sceneIndex: scene.index,
        priority: 1,
      });
    }
    const plannedShots = shotsOf(scene);
    // RULE (22/11/2026, "khoảng lặng lâu thì chuyển cảnh luôn, cảnh nào dư thì bỏ đi"): a shot repeating an earlier one's
    // pictures, or one the voice can't hold for a real look, is left out — the scene moves on instead of holding silence.
    // The reader's real pauses (voice time, inside the voice): a cut lands only on one.
    const scenePauses =
      voiceFile && voice
        ? (await speechPauses(voiceFile.absolutePath))
            .filter((p) => p.startMs > 300 && p.endMs < voice.durationMs - 300)
            .map((p) => VOICE_LEAD_MS + p.endMs)
        : undefined;
    const shots = (() => {
      if (plannedShots.length < 2) return plannedShots;
      // Shots an edit (the AI's review, a person) left out; never all of them.
      const editKept = plannedShots.filter(
        (shot) => !droppedByEdit.has(`${scene.index}/${shot.order}`),
      );
      const offered = editKept.length > 0 ? editKept : plannedShots;
      for (const shot of plannedShots) {
        if (!offered.includes(shot))
          diag({
            ruleId: "PACE_DROP_SHOT",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Bỏ shot ${shot.order}: theo lần xem lại của AI.`,
            owner: "builder",
            autoFixed: true,
          });
      }
      const ownOf = (shot: SceneShot) =>
        scene.requiredAssets
          .filter(
            (a) =>
              (a.type === "image" || a.type === "graphic") &&
              !isStickerSheet(a) &&
              a.shot === shot.order &&
              !isEditorText(a),
          )
          .map((a) => a.description.trim().toLowerCase())
          .sort()
          .join("|");
      const voiceSpan =
        voiceFile && voice
          ? VOICE_LEAD_MS + voice.durationMs + VOICE_TAIL_MS
          : null;
      const trimmed = shotsToKeep(
        offered.map((shot) => ({
          order: shot.order,
          signature: ownOf(shot),
          subject: shot.subject ?? "",
          shotSize: shot.shotSize,
        })),
        voiceSpan,
        MIN_PICTURE_MS,
        scenePauses,
      );
      for (const d of trimmed.dropped) {
        diag({
          ruleId: "PACE_DROP_SHOT",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: d.order,
          message: `Bỏ shot ${d.order}: ${d.why}.`,
          owner: "scene-prompt",
          autoFixed: true,
        });
      }
      // A dropped shot's sounds tied to words (a punchline's meme, a sound on a phrase) still belong to those words: they
      // go to the kept shot before it; a sound tied only to the dropped picture (no cue) goes with it.
      const kept: SceneShot[] = [];
      for (const shot of plannedShots) {
        if (trimmed.keep.includes(shot.order)) kept.push({ ...shot });
        else if (kept.length > 0 && shot.sounds?.some((x) => x.cue.trim())) {
          const host = kept[kept.length - 1]!;
          host.sounds = [
            ...(host.sounds ?? []),
            ...shot.sounds.filter((x) => x.cue.trim()),
          ];
        }
      }
      return kept;
    })();
    // Hits stay rare (an analysis can mark many scenes as hero moments) and land
    // on the shot where something happens — a shake on a still frame is a glitch.
    const heroShot =
      scene.heroMoment && sceneStart - lastHeroAt >= HERO_MIN_GAP_MS
        ? (shots.find((shot) => actionShot(scene.index, shot))?.order ?? null)
        : null;
    // A shot without its own background keeps the one before it — within the
    // scene only, so a scene still missing its pictures shows as missing.
    let lastBackground: Media | null = null;
    let lastShot: { asset: RequiredAsset; media: Media }[] | null = null;
    /** Said once per scene: its layers are placed from words (a plan made before `box`), so positions are guesses. */
    let toldNoBox = false;
    /** Text already on screen in this scene, by its words: the same line in the next shot stays put. */
    const shownText = new Map<string, ClipTransform>();
    /** Where each picture of the shot before ended up (after the layout), by asset: a shot that carries it on keeps it there. */
    const laidBases = new Map<string, ClipTransform>();
    /** What the scene's shots have shown so far (picture descriptions, sticker labels): no sticker repeats one. */
    const sceneSubjects: string[] = [];
    /** Where each person stood, by framing, in this scene's shots so far. */
    const sceneFraming = new Map<
      string,
      { x: number; bottom: number; hh: number }
    >();
    /** Time cut from the opening shot, given to the next one. */
    let carryMs = 0;
    // (Of every planned shot: a dropped shot's pictures stay its own, they don't spill into the shots kept.)
    const shotOrders = new Set(plannedShots.map((shot) => shot.order));
    /** This scene's hand-picked sounds (local files), by the shot they belong to (0 = the scene's start). */
    const sceneSounds: {
      shot: number;
      path: string;
      durationMs: number;
      label: string;
      meaning: SoundMeaning | null;
    }[] = [];
    for (const asset of scene.requiredAssets) {
      if (asset.type === "audio") {
        const fileId = /\/api\/files\/([\w-]+)/.exec(
          picks.get(asset.id)?.candidate.url ?? "",
        )?.[1];
        const file = fileId ? getFileForUser(caller.id, admin, fileId) : null;
        const length = file
          ? (await probeMedia(file.absolutePath)).durationMs
          : undefined;
        if (file && length) {
          sceneSounds.push({
            shot: asset.shot && shotOrders.has(asset.shot) ? asset.shot : 0,
            path: file.absolutePath,
            durationMs: length,
            label: asset.description,
            meaning: soundOfAsset(asset),
          });
          continue;
        }
      }
      if (asset.type === "audio" || asset.type === "video") {
        warnings.push({
          code: "skippedMedia",
          sceneIndex: scene.index,
          detail: asset.description,
        });
      }
    }
    // (A sticker sheet isn't placed whole: its icons go where shots ask for them.)
    const imageAssets = scene.requiredAssets.filter(
      (a) => (a.type === "image" || a.type === "graphic") && !isStickerSheet(a),
    );
    let placed = 0;
    const fallbackShotMs = Math.max(
      1000,
      Math.round((scene.estimatedDurationSec * 1000) / shots.length),
    );
    // A voiced scene stretches (or squeezes) its planned shots to the voice's length.
    const plannedMs = (shot: SceneShot) =>
      shot.durationSec > 0
        ? Math.round(shot.durationSec * 1000)
        : fallbackShotMs;
    const plannedTotal = Math.max(
      1,
      shots.reduce((sum, shot) => sum + plannedMs(shot), 0),
    );
    // In a voiced video a scene with nothing to say (a title card) is dead air: keep it short.
    // Where the voice starts in the scene (its lead-in), and everything said is timed from.
    const voiceOffset = voiceFile && voice ? VOICE_LEAD_MS : 0;
    // RULE: a scene without narration that shows words is a card to READ, not dead air.
    const screenWords = scene.requiredAssets
      .filter((a) => a.type === "graphic" && a.text?.trim())
      .reduce(
        (n, a) => n + speechText(a.text!).split(" ").filter(Boolean).length,
        0,
      );
    const silentMaxMs =
      screenWords > 0
        ? Math.min(
            SILENT_READ_MAX_MS,
            SILENT_READ_BASE_MS + screenWords * SILENT_READ_WORD_MS,
          )
        : SILENT_SCENE_MAX_MS;
    if (!narration && screenWords > 0) {
      diag({
        ruleId: "SCENE_SILENT_WORDS",
        severity: "warning",
        sceneIndex: scene.index,
        message: `Cảnh ${scene.index === version.scenes[0]?.index ? "mở đầu " : ""}hiện chữ để đọc nhưng không có lời đọc — người xem phải tự đọc trong im lặng. Lời đọc của chính cảnh này nên đọc câu đó (phân tích lại cảnh, hoặc sửa lời đọc ở bước 1). Bộ dựng giữ cảnh ${(silentMaxMs / 1000).toFixed(1)}s cho kịp đọc.`,
        owner: "scene-prompt",
      });
    }
    // RULE (V3, 20/11/2026: "Ba giây im lặng." — 1 s of voice — was cut into shots of 0.35, 0.7 and 1.45 s): every
    // shot gets what it needs to be understood — a glance MIN_HOLD_MS; a picture to read or a beat to feel (a
    // reaction, a point of view, an action) BEAT/READ_HOLD_MS; two people BUSY_HOLD_MS. The scene's time is shared by
    // those needs, not only by the planned lengths, and a voice shorter than they add up to doesn't squeeze them:
    // the pictures run on past it (a held silence, up to SCENE_HOLD_MAX_MS more).
    /** Shots carrying a planned sound effect hold longer (the others keep the brisk minimum). */
    const soundHoldOf = (shot: SceneShot) =>
      planned && recipe.sfx.enabled && shot.sounds?.length
        ? shot.sounds.some((sound) => sound.size === "big")
          ? SOUND_BIG_HOLD_MS
          : SOUND_HOLD_MS
        : 0;
    const needOf = new Map(
      shots.map((shot, i) => {
        const own = imageAssets.filter(
          (a) => a.shot === shot.order || !a.shot || !shotOrders.has(a.shot),
        );
        if (own.length === 0 && i > 0) return [shot, MIN_SHOT_MS] as const;
        const people = own.filter(
          (a) => a.layer === "cutout" && isCharacter(a) && !isGroup(a),
        ).length;
        const beat =
          reactionShot(scene.index, shot) ||
          shot.angle === "pov" ||
          (shotTagOf(scene.index, shot.order)?.action ?? false);
        return [
          shot,
          Math.max(
            MIN_HOLD_MS,
            people >= 2
              ? BUSY_HOLD_MS
              : own.some(readableAsset)
                ? READ_HOLD_MS
                : 0,
            beat ? BEAT_HOLD_MS : 0,
            soundHoldOf(shot),
          ),
        ] as const;
      }),
    );
    const weightMs = (shot: SceneShot) =>
      Math.max(plannedMs(shot), needOf.get(shot) ?? 0);
    const needTotal = shots.reduce(
      (sum, shot) => sum + (needOf.get(shot) ?? 0),
      0,
    );
    const holdMaxMs =
      shots.length > 0 && soundHoldOf(shots[shots.length - 1]!) > 0
        ? SCENE_HOLD_SOUND_MAX_MS
        : SCENE_HOLD_MAX_MS;
    const voiceSpanMs =
      voiceFile && voice
        ? VOICE_LEAD_MS + voice.durationMs + VOICE_TAIL_MS
        : null;
    if (voiceSpanMs !== null && needTotal > voiceSpanMs) {
      const extra = Math.min(holdMaxMs, needTotal - voiceSpanMs);
      diag({
        ruleId: "PACE_SCENE_HOLD",
        severity: "info",
        sceneIndex: scene.index,
        message: `Lời đọc (${(voiceSpanMs / 1000).toFixed(1)}s) ngắn hơn ${shots.length} shot cần (${(needTotal / 1000).toFixed(1)}s): giữ hình thêm ${(extra / 1000).toFixed(1)}s sau lời đọc thay vì cắt shot dưới ${MIN_HOLD_MS / 1000}s.`,
        owner: "builder",
        autoFixed: true,
      });
    }
    const voicedMs =
      voiceSpanMs !== null
        ? voiceSpanMs +
          Math.min(holdMaxMs, Math.max(0, needTotal - voiceSpanMs))
        : videoVoiced && !narration
          ? screenWords > 0
            ? Math.max(plannedTotal, silentMaxMs)
            : plannedTotal > SILENT_SCENE_MAX_MS
              ? SILENT_SCENE_MAX_MS
              : null
          : null;
    const stretch = voicedMs ? voicedMs / plannedTotal : 1;
    if (voiceFile && voice) {
      let mediaId = media.get(voiceFile.absolutePath)?.id;
      if (!mediaId) {
        mediaId = `m${media.size + 1}`;
        media.set(voiceFile.absolutePath, {
          id: mediaId,
          kind: "audio",
          path: voiceFile.absolutePath,
          durationMs: voice.durationMs,
        });
      }
      voiceClips.push({
        id: `vo-${scene.index}`,
        mediaId,
        role: "voice",
        startMs: sceneStart + voiceOffset,
        durationMs: voice.durationMs,
        sourceStartMs: 0,
        volume: 1,
        origin: { sceneIndex: scene.index },
      });
    }
    for (const sound of sceneSounds.filter((s) => s.shot === 0))
      pickedSfx.push({ ...sound, atMs: sceneStart });
    // The narration on the voice: where the reader pauses (cuts go there) and
    // when each phrase is said (elements come on with their word).
    const speechLines = subtitleLines(narration);
    const pauses =
      voiceFile && voice ? await speechPauses(voiceFile.absolutePath) : [];
    const lineTimes =
      voiceFile && voice
        ? alignLines(speechLines, voice.durationMs, pauses)
        : null;
    const spokenAt = lineTimes ? speechClock(speechLines, lineTimes) : null;
    // Before the voice is read, when each phrase falls is estimated from the planned time (no pauses), so planned
    // sounds and highlighted words still land on their words — not all piled on the shot's first frame.
    const cueTimes =
      lineTimes ??
      (speechLines.length > 0
        ? alignLines(speechLines, plannedTotal, [])
        : null);
    const wordsAt = cueTimes ? speechWords(speechLines, cueTimes) : null;
    /** Notes when a text's words are said, if the voice says it whole while it's on (offset: voice → timeline). */
    const noteWords = (clip: TextClip, phrase: string, offset: number) => {
      const at = wordsAt?.(
        phrase,
        clip.startMs - offset - 400,
        clip.startMs + clip.durationMs - offset,
      );
      if (at)
        textWords.set(
          clip,
          at.map((t) => t + offset - SPOKEN_LEAD_MS),
        );
    };
    const voiceEnvelope =
      voiceFile && voice ? await speechEnvelope(voiceFile.absolutePath) : null;
    const innerPauses = pauses.filter(
      (p) => p.startMs > 300 && voice && p.endMs < voice.durationMs - 300,
    );
    /** Silence put into the voice at cuts: where (voice time), how long, and where it starts on the timeline. */
    const gaps: { at: number; ms: number; tl: number }[] = [];
    const inserted = () => gaps.reduce((sum, g) => sum + g.ms, 0);
    /** Cuts that fell on a quiet dip between words, not on a pause (voice time): they get a breath put in like a comma's. */
    const valleyCuts: number[] = [];
    /** The quietest moment of the voice within VALLEY_MS of `at` (voice time), or `at` itself with no level data. */
    const valleyNear = (at: number) => {
      if (!voiceEnvelope) return at;
      const from = Math.max(0, Math.floor((at - VALLEY_MS) / ENVELOPE_MS));
      const to = Math.min(
        voiceEnvelope.length - 1,
        Math.ceil((at + VALLEY_MS) / ENVELOPE_MS),
      );
      let best = -1;
      for (let i = from; i <= to; i++)
        if (best < 0 || voiceEnvelope[i]! < voiceEnvelope[best]!) best = i;
      return best < 0 ? at : best * ENVELOPE_MS + ENVELOPE_MS / 2;
    };
    /** Things placed in the voice's time that need the scene's finished pauses to land on the timeline. */
    const settle: (() => void)[] = [];
    /** A moment of the timeline in the voice's own time (inside an inserted silence: where it was cut). */
    const toVoice = (t: number) => {
      let shift = 0;
      for (const g of gaps) {
        if (t >= g.tl + g.ms) shift += g.ms;
        else if (t > g.tl) return g.at;
      }
      return t - sceneStart - voiceOffset - shift;
    };
    /** A moment of the voice on the timeline (`end`: a moment something stops — before a silence there). */
    const toTimeline = (v: number, end = false) =>
      sceneStart +
      voiceOffset +
      v +
      gaps
        .filter((g) => (end ? g.at < v : g.at <= v))
        .reduce((sum, g) => sum + g.ms, 0);

    for (const shot of shots) {
      // A voiced scene shares what's left of the voice among the shots still to come
      // (a cut moved to a pause takes from or gives to them all — never just the last one).
      const plannedLeft = shots
        .slice(shots.indexOf(shot))
        .reduce((sum, s) => sum + weightMs(s), 0);
      let durationMs =
        (voicedMs
          ? Math.round(
              (weightMs(shot) *
                Math.max(0, sceneStart + voicedMs + inserted() - cursor)) /
                Math.max(1, plannedLeft),
            )
          : Math.round(plannedMs(shot) * stretch)) + carryMs;
      // The last shot ends exactly where the voice (plus its breath) does.
      if (voicedMs && shot === shots[shots.length - 1])
        durationMs = Math.max(1, sceneStart + voicedMs + inserted() - cursor);
      else if (
        voicedMs &&
        (innerPauses.length > 0 || (lineTimes && lineTimes.length > 1))
      ) {
        // Cut in the reader's pause between two phrases, never mid-word (as the channels we learn from: 93–97% of cuts).
        // (In the voice's own time: the scene's lead-in taken off.)
        const shotStart = toVoice(cursor);
        // RULE: a cut is aimed no sooner than a picture's minimum hold — a shot planned shorter (a 1 s insert)
        // reaches for the reader's pause after its sentence instead of cutting mid-sentence at 0.6 s.
        const plannedEnd = shotStart + Math.max(durationMs, MIN_HOLD_MS);
        const left = shots.length - 1 - shots.indexOf(shot);
        // The end of a sentence (a long pause) beats a comma's breath a bit nearer: no cutting mid-sentence.
        const score = (c: { at: number; length: number }) =>
          Math.abs(c.at - plannedEnd) - SENTENCE_PAUSE_WEIGHT * c.length;
        // Where the voice pauses; and where one phrase ends and the next begins (read off the alignment) when the reader
        // doesn't pause there — a cut still falls between phrases, never in the middle of one.
        const phraseEnds = (lineTimes ?? [])
          .slice(0, -1)
          .map(([, to]) => ({ at: valleyNear(to), length: 0, valley: true }));
        const realPauses = innerPauses.map((p) => ({
          at: Math.max(
            p.startMs + CUT_BEFORE_PHRASE_MS,
            p.endMs - CUT_BEFORE_PHRASE_MS,
          ),
          length: p.endMs - p.startMs,
          valley: false,
        }));
        const roomFor = ({ at }: { at: number }) =>
          at > shotStart + MIN_SHOT_MS &&
          at < voicedMs - voiceOffset - left * MIN_SHOT_MS;
        // RULE (V4 20:25 export, 8–9 s: "như bị vấp"): a REAL pause of the reader (a comma's, a full stop's) is always
        // preferred, even a little further off — a quiet dip between two words is only the last resort, because silence
        // put there breaks the phrase ("là bố của | bạn gái Tùng, …": the comma after "Tùng" was the pause to cut on).
        // A picture is up at least MIN_PICTURE_MS (the check `VIS_TOO_FAST` says so too): of the places to cut, those that
        // leave it that long win; only when none does, a nearer one (V4 19:37 export: two 1.3 s shots in scene 3).
        const choose = (
          list: { at: number; length: number; valley: boolean }[],
        ) => {
          const longEnough = list.filter(
            ({ at }) => at >= shotStart + MIN_PICTURE_MS,
          );
          return (longEnough.length > 0 ? longEnough : list).sort(
            (a, b) => score(a) - score(b),
          )[0];
        };
        const chosen =
          choose(
            realPauses.filter(
              (c) =>
                roomFor(c) && Math.abs(c.at - plannedEnd) <= CUT_TO_PAUSE_MS,
            ),
          ) ??
          choose(
            phraseEnds.filter(
              (c) =>
                roomFor(c) &&
                Math.abs(c.at - plannedEnd) <=
                  Math.min(CUT_TO_PAUSE_MS, Math.max(900, durationMs / 2)),
            ),
          );
        if (chosen !== undefined) {
          durationMs = chosen.at - shotStart;
          if (chosen.valley) valleyCuts.push(chosen.at);
        }
      }
      carryMs = 0;
      for (const sound of sceneSounds.filter((s) => s.shot === shot.order))
        pickedSfx.push({ ...sound, atMs: cursor });
      // Images not tied to an existing shot count for every shot of the scene.
      const own = imageAssets.filter(
        (a) => a.shot === shot.order || !a.shot || !shotOrders.has(a.shot),
      );
      // The video opening on an empty establishing shot: cut it short, the hook can't wait.
      const opening =
        scene === version.scenes[0] && shot === shots[0] && shots.length > 1;
      const readable = own.some(readableAsset);
      if (
        opening &&
        !readable &&
        own.every((a) => a.layer !== "cutout") &&
        durationMs > HOOK_EMPTY_MAX_MS
      ) {
        carryMs = durationMs - HOOK_EMPTY_MAX_MS;
        durationMs = HOOK_EMPTY_MAX_MS;
      }
      // A picture with words in it (a notification, a screen, a sign) stays up long enough to
      // read them, a diagram or chart long enough to follow — the shots after it share what's
      // left of the voice.
      // Two or more people (a scene to take in) or a camera story (a piece coming out of the subject)
      // need longer than a glance.
      const peopleHere = own.filter(
        (a) => a.layer === "cutout" && isCharacter(a) && !isGroup(a),
      ).length;
      const storyShot = own.some(
        (a) =>
          a.layer === "cutout" &&
          flag(a, "emerges", () => EMERGES.test(a.description)),
      );
      const readMs = Math.max(
        diagramShot(scene.index, shot, own)
          ? (diagramShots.add(`${scene.index}-${shot.order}`), DIAGRAM_MIN_MS)
          : readable
            ? READ_MIN_MS
            : 0,
        storyShot ? STORY_MIN_MS : peopleHere >= 2 ? CROWD_MIN_MS : 0,
      );
      // Every new picture holds long enough to be understood. When the voice would move on sooner,
      // its pause at this cut grows (the reader waits for the picture) — never a cut mid-phrase,
      // never by taking time from the pictures after it (they'd flash by instead).
      const last = shot === shots[shots.length - 1];
      // (As always: a picture with words, a diagram or people takes a little from the shots after.)
      if (readMs && durationMs < readMs && !last) {
        const left = shots.length - 1 - shots.indexOf(shot);
        const room = voicedMs
          ? sceneStart + voicedMs + inserted() - cursor - left * MIN_SHOT_MS
          : Infinity;
        if (room > durationMs) durationMs = Math.min(readMs, room);
      }
      // A beat to feel (a reaction, a point of view on what matters, a shock) holds like a picture to read.
      const beatShot =
        reactionShot(scene.index, shot) ||
        shot.angle === "pov" ||
        (shotTagOf(scene.index, shot.order)?.action ?? false);
      const holdMs =
        own.length === 0 && lastShot !== null
          ? 0
          : Math.max(
              MIN_HOLD_MS,
              readMs > READ_MIN_MS || storyShot || peopleHere >= 2
                ? BUSY_HOLD_MS
                : readable
                  ? READ_HOLD_MS
                  : 0,
              beatShot ? BEAT_HOLD_MS : 0,
              soundHoldOf(shot),
            );
      // RULE: the breath at a cut between phrases is a real one (a full stop's, a comma's), made longer when the reader's
      // is shorter — silence goes into the voice there, so a cut never lands on words running on.
      if (voicedMs && !last) {
        const breathAt = toVoice(cursor) + durationMs;
        const breathPause =
          innerPauses.find(
            (p) => breathAt >= p.startMs - 60 && breathAt <= p.endMs + 60,
          ) ??
          (valleyCuts.some((v) => Math.abs(v - breathAt) <= 60)
            ? { startMs: breathAt, endMs: breathAt }
            : undefined);
        if (breathPause) {
          const have = breathPause.endMs - breathPause.startMs;
          const add =
            (have >= SENTENCE_PAUSE_MS ? SENTENCE_BREATH_MS : COMMA_BREATH_MS) -
            have;
          if (add >= MIN_BREATH_ADD_MS) {
            gaps.push({ at: breathAt, ms: add, tl: cursor + durationMs });
            durationMs += add;
            diag({
              ruleId: "PACE_BREATH",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Nghỉ thêm ${(add / 1000).toFixed(1)}s ở chỗ ngắt câu trước khi sang hình mới.`,
              owner: "builder",
              autoFixed: true,
            });
          }
        }
      }
      if (durationMs < holdMs) {
        const cutAt = toVoice(cursor) + durationMs;
        const pauseHere = innerPauses.find(
          (p) => cutAt >= p.startMs - 60 && cutAt <= p.endMs + 60,
        );
        const atPause = !voicedMs || last || pauseHere !== undefined;
        if (atPause) {
          // Between sentences the reader may breathe longer; inside one (a comma) only a little.
          const sentenceEnd =
            last ||
            !voicedMs ||
            (pauseHere !== undefined &&
              pauseHere.endMs - pauseHere.startMs >= SENTENCE_PAUSE_MS);
          const ms = Math.min(
            sentenceEnd ? MAX_SENTENCE_PAUSE_INSERT_MS : MAX_PAUSE_INSERT_MS,
            holdMs - durationMs,
          );
          if (voicedMs) gaps.push({ at: cutAt, ms, tl: cursor + durationMs });
          durationMs += ms;
          diag({
            ruleId: "PACE_HOLD",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Giữ hình thêm ${(ms / 1000).toFixed(1)}s (ngắt giọng ở chỗ nghỉ) cho kịp hiểu.`,
            owner: "builder",
            autoFixed: true,
          });
        }
      }
      if (shot.order === heroShot) {
        lastHeroAt = cursor;
        if (heroEffectRef) {
          effects.push({
            id: `fx-${scene.index}`,
            startMs: cursor,
            durationMs: recipe.capcut.heroEffectMs,
            ref: heroEffectRef,
          });
        }
        if (!planned && recipe.sfx.enabled && recipe.sfx.hero) {
          const what = `${shot.subject} ${shot.purpose}`;
          sfxEvents.push({
            atMs: cursor,
            kind: "hero",
            meaning: /đập|ngã|đấm|tát|nổ|văng|vỡ/i.test(what)
              ? "impact"
              : "shock",
            about: what,
            sceneIndex: scene.index,
            priority: 3,
          });
        }
      }
      // A reaction/punchline shot: a comic accent can land just after the line it closes (2–4
      // frames after its last word — never over the words, never before the joke ends).
      if (
        !planned &&
        recipe.sfx.enabled &&
        lineTimes &&
        reactionShot(scene.index, shot)
      ) {
        const from = toVoice(cursor);
        let line = lineTimes.findLastIndex(
          ([, to]) => to > from + 200 && to <= from + durationMs,
        );
        if (line >= 0) {
          // The joke lands where its SENTENCE ends: a shot that stops mid-sentence (at a comma) hasn't
          // reached the punchline yet, and a sound there plays seconds before it.
          while (
            line < speechLines.length - 1 &&
            !/[.!?…]["”'»)]*$/.test(speechLines[line]!)
          )
            line++;
          const end = lineTimes[line]![1];
          const what = `${shot.subject} — ${shot.purpose}`;
          const event: SoundEvent = {
            atMs: cursor + (end - from) + PUNCHLINE_AFTER_MS,
            kind: "punchline",
            meaning: shotTagOf(scene.index, shot.order)
              ? (shotTagOf(scene.index, shot.order)!.comedy ?? null)
              : (REACTION_MEANING.find(([re]) => re.test(what))?.[1] ?? "gag"),
            about: what.slice(0, 160),
            sceneIndex: scene.index,
            priority: 3,
          };
          sfxEvents.push(event);
          settle.push(
            () => (event.atMs = toTimeline(end, true) + PUNCHLINE_AFTER_MS),
          );
        }
      }
      // The planned sounds of this shot: each on its words in the shot (a comic accent just after the words
      // it closes), else at the shot's start.
      if (planned && recipe.sfx.enabled && shot.sounds?.length) {
        const from = toVoice(cursor);
        for (const sound of shot.sounds) {
          // A comic accent (and, in a comedy video, every reaction's meme) lands after its words.
          const comic =
            comicPlanned(sound) ||
            (video.videoGenre === "comedy" && memeMeaningFor(sound) !== null);
          // RULE (22/11/2026, "sound ghép bị lệch"): the cue's first word is estimated from the line's length, so it may
          // fall a little before the cut — looked for from CUE_EARLY_MS before the shot. A comic accent's words are looked
          // for in the whole scene (it lands after them, never before its shot); an action's sound stays in its shot.
          const words =
            sound.cue && wordsAt
              ? wordsAt(
                  sound.cue,
                  comic ? 0 : from - CUE_EARLY_MS,
                  comic ? Infinity : from + durationMs,
                )
              : null;
          const at = words?.length
            ? comic
              ? Math.max(from, words.at(-1)! + PLANNED_WORD_MS)
              : Math.max(from, words[0]!)
            : null;
          // (The words just before the cut — the shot before ends on them — make the shot's start the right place: the
          // sound answers them. V4 scene 8, 24/11/2026: the father leans back on the sofa right after "Thôi, cưới đi".)
          const justBefore =
            sound.cue.trim() && wordsAt && !words?.length
              ? (wordsAt(sound.cue, from - 4000, from)?.length ?? 0) > 0
              : false;
          if (sound.cue.trim() && wordsAt && !words?.length && !justBefore) {
            diag({
              ruleId: "AUD_CUE_MISSED",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Âm "${sound.what.slice(0, 40)}" gắn với chữ "${sound.cue}" nhưng không tìm thấy chữ đó trong lời của ${comic ? "cảnh" : "shot"} — đặt ở đầu shot, có thể lệch.`,
              owner: "scene-prompt",
            });
          }
          const event: SoundEvent = {
            atMs: cursor,
            kind: "planned",
            meaning: null,
            about:
              `${sound.what} (${[sound.fn, sound.material, sound.size, sound.emotion].filter(Boolean).join(", ")})`.slice(
                0,
                200,
              ),
            sceneIndex: scene.index,
            priority: sound.size === "big" ? 3 : 2,
            planned: sound,
          };
          sfxEvents.push(event);
          if (at !== null)
            settle.push(
              () =>
                (event.atMs =
                  toTimeline(at, comic) + (comic ? PUNCHLINE_AFTER_MS : 0)),
            );
        }
      }
      // A shot with no pictures of its own continues the previous shot's picture —
      // its whole point is the camera move ("đẩy máy vào…"), so that move plays
      // even under a locked-off recipe.
      const carried = own.length === 0 && lastShot !== null;
      const moving =
        recipe.camera.motion === "none" && !carried
          ? []
          : cameraKnots(
              shot.cameraMovement,
              durationMs,
              scene.index + shot.order,
              (recipe.camera.motion === "none" ? 1 : recipe.camera.intensity) *
                cameraGainFor(shot.shotSize),
            );
      // A locked-off shot that holds for a while drifts in slowly, so it never looks frozen.
      // A shot that asks to move in (a parallax cutaway, "đẩy máy vào…") pushes in on
      // its subject first — the backdrop half as much, so the layers separate — and
      // what else it has comes on once the push lands.
      // (Of several people, the one the shot's description names first — the one acting.)
      const subjectAsset =
        namedFirst(shot.subject, own.filter(isCharacter)) ??
        own.find(isCharacter) ??
        namedFirst(shot.subject, own);
      const pushIn =
        !carried &&
        recipe.camera.motion !== "none" &&
        pushInShot(scene.index, shot);
      const pushMs = pushIn
        ? Math.max(600, Math.round(durationMs * PUSH_IN_SHARE))
        : 0;
      // Pushed in on the subject's box when the plan has one (its middle), else on what its words say.
      const subjectBox = subjectAsset ? screenBox(subjectAsset) : undefined;
      const target = subjectBox
        ? {
            x: (subjectBox.left + subjectBox.width / 2) * 2 - 1,
            y: (subjectBox.top + subjectBox.height / 2) * 2 - 1,
          }
        : subjectAsset
          ? parsePlacement(subjectAsset.placement)
          : { x: 0, y: 0 };
      // A picture with words to read is moved in on gently: its words stay whole in the frame.
      const pushGain = own.some(readableAsset)
        ? Math.min(PUSH_IN_GAIN, READABLE_ZOOM)
        : PUSH_IN_GAIN;
      let knots = pushIn
        ? pushInKnots(durationMs, target, pushGain, pushMs)
        : moving.length === 0 &&
            recipe.camera.holdDrift > 0 &&
            durationMs >= HOLD_DRIFT_FROM_MS
          ? driftKnots(
              durationMs,
              recipe.camera.holdDrift * cameraGainFor(shot.shotSize),
            )
          : moving;
      let backdropKnots = pushIn
        ? pushInKnots(durationMs, target, pushGain / 2, pushMs)
        : knots;

      const resolved: { asset: RequiredAsset; media: Media }[] = [];
      /** Layers kept from the shot before (a shot continuing its frame): they stay where they were. */
      const continuedIds = new Set<string>();
      /** Where the pictures that left for a new prominent one were (it takes their place). */
      let freedRegion: AssetBox | null = null;
      /** Pictures and words carried on that leave the moment a new prominent picture comes on. */
      const leavingIds = new Set<string>();
      for (const asset of own) {
        // Words the editor writes: no picture to find.
        if (isEditorText(asset)) {
          resolved.push({ asset, media: textMedia(asset) });
          continue;
        }
        // A plain-colour background: the edit makes it (no picture generated for it).
        const solid = solidBackdropColor(asset);
        if (solid) {
          const frame = await solidFrame(solid, canvas.width, canvas.height);
          resolved.push({
            asset,
            media: {
              paths: [frame.path],
              width: frame.width,
              height: frame.height,
            },
          });
          continue;
        }
        const pick = picks.get(asset.id);
        const image = pick ? await localImageOf(pick, scene.index) : null;
        if (!image) {
          warnings.push({
            code: "missingPick",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            detail: asset.description,
          });
          continue;
        }
        // Asset QA: a stand-in picture, or a real photo in a drawn video (another style, maybe a watermark).
        if (pick && PLACEHOLDER.test(JSON.stringify(pick.candidate))) {
          diag({
            ruleId: "AST_PLACEHOLDER",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Ảnh tạm, cần ảnh thật: ${asset.description.slice(0, 80)}`,
            owner: "asset",
          });
        } else if (isPhoto(asset)) {
          // A stock/real photo breaks the drawn style outright (and may carry a watermark): it has to be redrawn.
          diag({
            ruleId: "AST_STYLE_MISMATCH",
            severity: "error",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Ảnh thật/ảnh stock phá phong cách vẽ — thay bằng minh hoạ cùng nét (vd. card giấy có icon): ${asset.description.slice(0, 80)}`,
            owner: "asset",
          });
        }
        let media = await mediaOf(asset, image, scene.index, shot.order);
        // RULE (V4 scenes 3–4, 24/11/2026: a close-up "nền cận xoá phông" came back as a crisp empty wall and floor, so the
        // person on it read as a head floating in an empty room): a backdrop the plan calls out of focus is blurred on
        // screen when the picture came back sharp — a blurred copy, no new picture.
        // (Always, not only when the picture measures sharp: a measure of edges passed the mother's crisp close-up as
        // soft, and one close-up stayed sharp among blurred ones. Blurring a picture that was already soft does no harm.)
        if (asset.layer !== "cutout" && ASKS_BLUR.test(asset.description.normalize("NFC")) && media.paths[0]) {
          const paths = await blurredFrames(media.paths, media.width).catch(() => null);
          if (paths) {
            media = { ...media, paths };
            diag({
              ruleId: "VIS_BLUR_BACKDROP",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Nền xoá phông — làm mờ khi dựng: ${asset.description.slice(0, 60)}`,
              owner: "builder",
              autoFixed: true,
            });
          }
        }
        // Asset QA: a character that only blinks and talks — head, shoulders and hands never move — plays like a GIF.
        const still = stillCharacter(
          asset,
          isCharacter(asset),
          media,
          shot.shotSize,
        );
        if (still) {
          diag({
            ruleId: "AST_LOW_MOTION",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `${still} — tạo lại ảnh: ${asset.description.slice(0, 80)}`,
            owner: "asset",
          });
        }
        // A talking/idle sheet whose cells are drawn in different poses (head tilted the other way, hair and
        // shoulders redrawn) plays as a jittery flip-book whatever the edit does: the picture is to be redone.
        // (Measured frame to frame: a smooth move changes a little each step; different poses jump.)
        const poses = media.motion?.frameStep;
        if (
          poses &&
          poses.length > 2 &&
          isCharacter(asset) &&
          spriteModeOf(asset) !== "once"
        ) {
          const sorted = [...poses].sort((a, b) => a - b);
          const typical = sorted[Math.floor(sorted.length / 2)]!;
          if (typical > POSE_JUMP_SHARE) {
            diag({
              ruleId: "AST_POSE_JUMPS",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Sprite vẽ mỗi ô một dáng (viền đổi ~${Math.round(typical * 100)}% giữa hai khung liền nhau) — phát lên bị giật. Tạo lại ảnh: cử động đổi DẦN từng khung (đầu nghiêng/gật vài độ, tay nhích ít), tóc, kính, áo, cỡ người y hệt: ${asset.description.slice(0, 60)}`,
              owner: "asset",
            });
          }
        }
        resolved.push({ asset, media });
      }
      // Carried over: already on screen, so no intros; a one-off action holds its last frame, talking/idle
      // keeps going (a sprite frozen for the whole push-in reads as a still).
      // RULE: a shot with no background of its own CONTINUES the frame before (the camera moves in the same
      // picture: "máy đẩy về nửa phải…") — what's on screen stays, and the shot's own pictures come on over it.
      // A character of its own takes over from the one carried (the next pose of the same person).
      const continued =
        !carried &&
        lastShot !== null &&
        own.length > 0 &&
        own.every((a) => a.layer === "cutout");
      const keep = (layer: { asset: RequiredAsset; media: Media }) =>
        spriteModeOf(layer.asset) === "loop"
          ? layer
          : {
              ...layer,
              media: { ...layer.media, paths: [layer.media.paths.at(-1)!] },
            };
      if (carried) {
        for (const layer of lastShot!) resolved.push(keep(layer));
      } else if (continued) {
        const ownCharacter = own.some(isCharacter);
        // RULE: a new prominent picture (the thing being talked about, to be seen clearly) takes the stage: the
        // illustrations and lines of words before it leave — only the people (and the backdrop) stay. One main
        // point of view at a time (the user: hide the three list items when the phone comes on).
        const ownHero = own.some(
          (a) =>
            a.type !== "graphic" &&
            !isCharacter(a) &&
            tagOf(a)?.role === "hero",
        );
        // (They stay until the new picture comes on, then leave — the frame is never left empty in between.)
        const before = lastShot!.filter(
          ({ asset }) =>
            !(ownCharacter && isCharacter(asset)) &&
            !own.some((a) => a.id === asset.id),
        );
        if (ownHero) {
          for (const { asset } of before)
            if (asset.layer === "cutout" && !isCharacter(asset))
              leavingIds.add(asset.id);
        }
        resolved.unshift(...before.map(keep));
        for (const { asset } of before) continuedIds.add(asset.id);
        if (ownHero) {
          const gone = lastShot!
            .filter(
              ({ asset }) => asset.layer === "cutout" && !isCharacter(asset),
            )
            .map(({ asset }) => screenBox(asset))
            .filter((b): b is AssetBox => Boolean(b));
          if (gone.length > 0) {
            const left = Math.min(...gone.map((b) => b.left));
            const top = Math.min(...gone.map((b) => b.top));
            freedRegion = {
              left,
              top,
              width: Math.max(...gone.map((b) => b.left + b.width)) - left,
              height: Math.max(...gone.map((b) => b.top + b.height)) - top,
            };
          }
        }
      }
      if (resolved.length > 0) {
        lastShot = resolved.filter(({ asset }) => {
          const beat = beatOf(asset);
          return (
            !beat ||
            !resolved.some((other) => (beatOf(other.asset)?.k ?? 0) > beat.k)
          );
        });
      }

      /** Clips of one layer: a still, or a sprite's frames on their schedule (intro on the first). */
      /** The people of this shot (their pictures), filled in once the shot's cutouts are known. */
      const shotPeople = new Set<Media>();
      /** A person breathes, anchored at their feet (a bust: at the frame's bottom). */
      const personKnots = (base: ClipTransform, media: Media, id: string) => {
        const e = halfExtents(base, media, canvas);
        const anchor = { x: base.x, y: media.cutBottom ? 1 : base.y + e.hh };
        let phase = 0;
        for (let k = 0; k < id.length; k++)
          phase = (phase * 31 + id.charCodeAt(k)) % 3400;
        return withBreath(knots, durationMs, anchor, phase);
      };
      /** Whether the voice is sounding at a moment of this shot (the mouth moves only then). */
      const speakingAt = (shotMs: number) => {
        if (!voiceEnvelope) return true;
        // (In a silence put in at the cut, the mouth rests.)
        if (
          gaps.some(
            (g) => cursor + shotMs >= g.tl && cursor + shotMs < g.tl + g.ms,
          )
        )
          return false;
        const at = Math.floor(toVoice(cursor + shotMs) / ENVELOPE_MS);
        return (
          at >= 0 &&
          at < voiceEnvelope.length &&
          voiceEnvelope[at]! > SPEAKING_DB
        );
      };
      const pushLayer = (
        id: string,
        sheet: Media,
        layer: number,
        role: VisualClip["role"],
        fit: VisualClip["fit"],
        base: ClipTransform,
        from: number,
        loop: SpriteMode,
        intro?: LayerIntro,
        capcutIntro?: CapcutRef | null,
        to = durationMs,
        /** Another picture takes over in the same spot at `to` (the next beat of the action): a cut, no fade. */
        handOff = false,
      ) => {
        // RULE: a loop (talking, breathing) cycles only the frames that keep the silhouette — mouth and eyes
        // change, the head and body don't. An AI sheet often draws a few cells in another pose (head tilted the
        // other way, eyes shut, hair different); looped 8 times a second those flip back and forth and the
        // figure looks jittery ("sprite chuyển động chưa tự nhiên, giật lag").
        let media = sheet;
        // Which of the scene's pictures this layer is ("…-c3" = the shot's third cutout): the review names it by its clip.
        const cutNo = /-c(\d+)(?:b\d+)?h?$/.exec(id);
        const assetIndex = cutNo
          ? scene.requiredAssets.indexOf(
              cutouts[Number(cutNo[1]) - 1]?.asset as RequiredAsset,
            )
          : -1;
        const shapes = sheet.motion?.frameShape;
        if (loop === "loop" && shapes && shapes.length === sheet.paths.length) {
          const steady = sheet.paths.filter(
            (_, k) => (shapes[k] ?? 1) <= LOOP_SHAPE_MAX,
          );
          // Hardly a frame keeps the pose: not a loop at all — played once, slowly, across the shot (the poses go
          // by in order instead of flipping back and forth).
          if (steady.length < 2) loop = "spread";
          else if (steady.length < sheet.paths.length) {
            media = { ...sheet, paths: steady };
            diag({
              ruleId: "MOT_LOOP_STEADY",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Vòng lặp chỉ dùng ${steady.length}/${sheet.paths.length} khung giữ dáng (bỏ khung đổi tư thế): ${id}`,
              owner: "builder",
              autoFixed: true,
            });
          }
        }
        const person = role === "cutout" && shotPeople.has(media);
        const laid: LaidLayer = {
          person,
          base,
          media,
          intro,
          capcutIntro: capcutIntro ?? null,
          clips: [],
        };
        shotLayers.set(id, laid);
        const layerKnots = person
          ? personKnots(base, media, id)
          : role === "background"
            ? backdropKnots
            : knots;
        // Talking while acting: the sheet once, slowly across the shot (not the action on a loop).
        const frameMs =
          loop === "spread"
            ? Math.min(
                SPREAD_MAX_FRAME_MS,
                Math.max(
                  recipe.sprite.frameMs,
                  Math.floor(
                    ((to - from) * 0.85) / Math.max(1, media.paths.length),
                  ),
                ),
              )
            : recipe.sprite.frameMs;
        spriteSchedule(
          media.paths.length,
          from,
          to,
          frameMs,
          loop === "loop",
          person ? speakingAt : undefined,
        ).forEach((slot, k) => {
          // A frame with no time on screen (a sprite cut off by a shorter shot): CapCut would still show it, past the cut.
          if (slot.to - slot.from < MIN_CLIP_MS) return;
          visual.push({
            id: `${id}-${k + 1}`,
            mediaId: mediaFor(
              media.paths[slot.frame]!,
              media,
              role === "cutout",
            ),
            role,
            layer,
            fit,
            startMs: cursor + slot.from,
            durationMs: slot.to - slot.from,
            // A CapCut intro replaces the keyframed one; either plays on the first frame only.
            ...animateLayer(
              layerKnots,
              base,
              slot.from,
              slot.to,
              k === 0 && !capcutIntro ? intro : undefined,
            ),
            ...(k === 0 && capcutIntro ? { capcutIntro } : {}),
            origin: {
              sceneIndex: scene.index,
              shotOrder: shot.order,
              ...(assetIndex >= 0 ? { assetIndex } : {}),
            },
          });
          laid.clips.push({
            clip: visual.at(-1)!,
            from: slot.from,
            to: slot.to,
            first: k === 0,
          });
        });
        // Leaving while the shot goes on (a list's page): a quick fade out (4–6 frames), never a blink.
        const last = laid.clips.at(-1)?.clip;
        if (
          last &&
          !handOff &&
          to < durationMs - 40 &&
          last.durationMs > OUTRO_MS * 2
        ) {
          const at = last.durationMs - OUTRO_MS;
          const frame = (t: number, opacity: number) => ({
            atMs: t,
            x: valueAt(last, "x", t),
            y: valueAt(last, "y", t),
            scale: valueAt(last, "scale", t),
            opacity,
          });
          last.keyframes = [
            ...(last.keyframes ?? [])
              .filter((k) => k.atMs < at)
              .map((k) => ({
                ...k,
                opacity: k.opacity ?? valueAt(last, "opacity", k.atMs),
              })),
            frame(at, valueAt(last, "opacity", at)),
            frame(last.durationMs, 0),
          ];
        }
      };
      /** What this shot laid down, by id — so a later pass can move a layer and re-run its motion. */
      const shotLayers = new Map<string, LaidLayer>();
      const shotTexts = new Map<
        string,
        {
          clip: TextClip;
          base: ClipTransform;
          from: number;
          to: number;
          intro?: LayerIntro;
        }
      >();

      // ---- background (layer 0): the shot's own, else the one already on screen ----
      // A frame far from the canvas' shape (a 3:1 strip) would be cut apart by
      // cropping to cover: it goes on top of the background on screen instead,
      // whole — or, with nothing under it, fitted inside the frame.
      const frame = resolved.find((r) => r.asset.layer !== "cutout") ?? null;
      const misshapen = frame !== null && badCoverFit(frame.media, canvas);
      const insert = misshapen && lastBackground ? frame : null;
      const background: Media | null =
        (misshapen ? lastBackground : frame?.media) ??
        lastBackground ??
        frame?.media ??
        null;
      // Text colours follow what's behind them: light text only on a dark picture.
      let darkBackdrop = false;
      if (frame) placed++;
      // A real-photo background that isn't the frame's shape is shown whole (or over the last picture), not covering.
      if (frame !== null && misshapen && isRealBackground(frame.asset)) {
        diag({
          ruleId: "BG_PHOTO_SHAPE",
          severity: "warning",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Ảnh nền thật không đúng tỉ lệ khung (${frame.media.width}×${frame.media.height}): nó không phủ kín khung được — chọn lại ảnh ngang cùng tỉ lệ khung.`,
          owner: "asset",
        });
      }
      /** A planned fade-in of this shot's pictures and words over the backdrop it shares with the shot before (see `wholeFrameLook`). */
      let wholeFrameIntro: LayerIntro | undefined;
      if (background) {
        const loop: SpriteMode =
          frame !== null && frame.media === background
            ? spriteModeOf(frame.asset)
            : "once";
        const fit = misshapen && !insert ? "contain" : "cover";
        if (
          pendingTransition &&
          background.paths[0] !== pendingTransition.fromPath
        ) {
          transitions.push({
            afterClipId: pendingTransition.afterClipId,
            ref: transitionRef!,
          });
          lastTransitionAt = sceneStart;
        }
        // The planned way into this shot (a visible transition between two different pictures), with its sound.
        const look =
          planned && shot.transitionIn
            ? PLANNED_TRANSITIONS[shot.transitionIn.type]
            : undefined;
        if (look && lastBackgroundClipId) {
          const sameBackdrop = background.paths[0] === lastBackgroundPath;
          // A CapCut template only joins two clips of the SAME track — the backdrops (`transitions.md` §4). It is placed
          // when the backdrop changes; when it doesn't, the transition lives on the whole frame instead.
          if (!sameBackdrop) {
            const ref = capcutRef(look.key);
            if (ref)
              transitions.push({
                afterClipId: lastBackgroundClipId,
                ref: { ...ref, durationMs: look.ms },
              });
          }
          // Every layer takes part (`transitions.md` §6: pictures, people and words, not only the backdrop): a camera
          // move for all of them at once (crash zoom, whip pan) — on the backdrop too only when no template does it —
          // or the old pictures leaving and the new ones coming in (a fade through the set, a sweep from a side).
          const whole = wholeFrameLook(shot.transitionIn!.type, shot.order);
          if (whole?.camera) {
            knots = composeKnots(knots, whole.camera);
            if (sameBackdrop)
              backdropKnots = composeKnots(backdropKnots, whole.camera);
          }
          if (whole?.fadeMs && whole.cross && durationMs >= whole.fadeMs * 3) {
            // A true cross-dissolve: the old pictures stay and fade out while the new ones fade in. (Only when the shot is
            // long enough for both to finish well inside it; a short shot takes the dip below.)
            crossfadeEndingAt(visual, cursor, whole.fadeMs);
            wholeFrameIntro = { kind: "fade", durationMs: whole.fadeMs };
          } else if (whole?.fadeMs) {
            const half = Math.round(whole.fadeMs / 2);
            fadeOutEndingAt(visual, cursor, half);
            wholeFrameIntro = { kind: "fade", durationMs: half };
          } else if (whole?.slide) {
            fadeOutEndingAt(visual, cursor, Math.round(whole.slide.ms / 2));
            wholeFrameIntro = {
              kind: "slide",
              durationMs: whole.slide.ms,
              distance: whole.slide.distance,
            };
          }
          diag({
            ruleId: "TRANS_WHOLE_FRAME",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Chuyển cảnh ${shot.transitionIn!.type}: ${sameBackdrop ? "cùng nền, làm trên toàn khung" : "đổi nền, mẫu CapCut trên nền và toàn khung cho các lớp trên"} (${whole ? (whole.camera ? "máy" : whole.slide ? `trượt vào ${whole.slide.ms} ms` : whole.cross && durationMs >= whole.fadeMs! * 3 ? `hoà chéo ${whole.fadeMs} ms (cũ mờ đi trong lúc mới hiện)` : `mờ ra rồi hiện dần ${whole.fadeMs} ms`) : "không có kiểu toàn khung"}).`,
            owner: "builder",
          });
          // The transition's sound marks the change either way.
          if (look.sound && recipe.sfx.enabled) {
            sfxEvents.push({
              atMs: cursor,
              kind: "chapter",
              meaning: look.sound,
              about: `Chuyển cảnh: ${shot.transitionIn!.reason}`.slice(0, 160),
              sceneIndex: scene.index,
              priority: 2,
            });
          }
        }
        pendingTransition = null;
        pushLayer(
          `s${scene.index}-${shot.order}-bg`,
          background,
          0,
          "background",
          fit,
          IDENTITY_TRANSFORM,
          0,
          loop,
        );
        lastBackgroundClipId = visual.at(-1)!.id;
        lastBackgroundPath = background.paths.at(-1)!;
        if (frame !== null && frame.media === background)
          lastBackgroundReal = isRealBackground(frame.asset);
        darkBackdrop =
          (await imageLuminance(lastBackgroundPath)) < DARK_BACKDROP;
        // What stays on screen for the next shot: a sprite's last frame.
        if (background !== lastBackground)
          lastBackground = { ...background, paths: [background.paths.at(-1)!] };
      } else {
        warnings.push({
          code: "noBackground",
          sceneIndex: scene.index,
          shotOrder: shot.order,
        });
      }
      if (insert) {
        const base = fitInside(
          { ...IDENTITY_TRANSFORM, scale: 0.92 },
          insert.media,
          canvas,
        );
        const loop = spriteModeOf(insert.asset);
        pushLayer(
          `s${scene.index}-${shot.order}-insert`,
          insert.media,
          1,
          "cutout",
          "contain",
          base,
          0,
          loop,
        );
      }

      // ---- cutouts (layers above), placed from their placement, kept apart and inside the frame ----
      const layered = resolved.filter((r) => r.asset.layer === "cutout");
      // Beat 2+ of an action takes over from beat 1 in its spot (later in the
      // shot) instead of being placed beside it as a second figure.
      const firstBeats = new Set(
        layered
          .filter((r) => beatOf(r.asset)?.k === 1)
          .map((r) => beatOf(r.asset)!.n),
      );
      const isLaterBeat = (asset: RequiredAsset) => {
        const beat = beatOf(asset);
        return beat !== null && beat.k > 1 && firstBeats.has(beat.n);
      };
      // With subtitles on, a line of text the voice reads out is said twice on screen:
      // only text that adds something (a heading, a label the voice doesn't say) stays.
      const fixedHere = (ruleId: string, message: string) =>
        diag({
          ruleId,
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message,
          owner: "builder",
          autoFixed: true,
        });
      // A list (two or more lines of words in the shot, often with icons beside them) is a layout, not the voice
      // said twice: its lines stay, or the icons are left with nothing to stand for.
      const listShot =
        layered.filter(
          (r) => r.media.text && r.asset.text && !isHeadingText(r.asset.text),
        ).length >= 2;
      const cutouts = layered.filter((r) => {
        if (isLaterBeat(r.asset)) return false;
        if (
          recipe.subtitles.enabled &&
          !listShot &&
          r.media.text &&
          repeatsNarration(
            r.asset.text?.trim() || r.media.text.value,
            r.asset,
            narration,
          )
        ) {
          fixedHere(
            "TXT_REPEATS_SUBTITLE",
            `Bỏ chữ trùng phụ đề: "${r.media.text.value}"`,
          );
          return false;
        }
        if (
          r.asset.text &&
          isHeadingText(r.asset.text) &&
          (headingHome.get(speechText(r.asset.text)) ?? scene.index) !==
            scene.index
        ) {
          fixedHere(
            "TXT_HEADING_ONCE",
            `Tiêu đề đã hiện ở cảnh ${headingHome.get(speechText(r.asset.text))}: "${r.asset.text}"`,
          );
          return false;
        }
        return true;
      });
      // Icons beside the speaker: a reaction or punchline gets none (the face does it); otherwise
      // one idea, one icon — a lone pair (a lock and a shield) keeps its first; three or more
      // are an enumeration (one per item said) and all stay.
      {
        const reacting = reactionShot(scene.index, shot);
        // (What the speaker feels — a ?, a !, an angry face — IS the reaction: it stays, and isn't an idea icon.)
        const counted = cutouts.filter(
          (r) => iconLike(r) && !isCharacter(r.asset),
        );
        const icons = counted.filter(
          (r) => tagOf(r.asset)?.role !== "expressive",
        );
        // A reaction shot with pictures the scene planned: they stay (the script put them there on
        // purpose — removing them silently loses content); the scene step is told instead.
        if (reacting && icons.length > 0) {
          diag({
            ruleId: "LAY_REACTION_CLEAR",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message:
              "Shot câu chốt/phản ứng có " +
              icons.length +
              " hình minh hoạ — giữ nguyên theo kịch bản; nếu muốn để mặt nhân vật làm việc thì bỏ hình ở bước dựng cảnh.",
            owner: "scene-prompt",
          });
        }
        const drop = new Set(
          reacting ? [] : counted.length === 2 ? icons.slice(1) : [],
        );
        for (const r of drop) {
          fixedHere(
            reacting ? "LAY_REACTION_CLEAR" : "LAY_ONE_IDEA_ONE_ICON",
            `Bỏ icon ${reacting ? "ở câu chốt" : "cùng ý"}: ${r.asset.description.slice(0, 60)}`,
          );
        }
        for (let k = cutouts.length - 1; k >= 0; k--)
          if (drop.has(cutouts[k]!)) cutouts.splice(k, 1);
      }
      const laterBeats = layered.filter((r) => isLaterBeat(r.asset));
      for (const r of layered)
        if (isCharacter(r.asset)) shotPeople.add(r.media);
      // ---- house layout rules that hold whatever the boxes say (the user's own words, 19/11/2026) ----
      const shotBoxes = new Map<string, AssetBox>();
      /** People lowered so a lamp of the backdrop clears their head: their box may reach past the bottom edge. */
      const loweredForHead = new Set<string>();
      {
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const boxOfAsset = (a: RequiredAsset) =>
          shotBoxes.get(a.id) ?? screenBox(a);
        /** A box of `height` (share of the frame) for a picture of this pixel aspect. */
        const widthFor = (media: Media, height: number) =>
          (height * canvas.height * (media.width / Math.max(1, media.height))) /
          canvas.width;
        const people = cutouts.filter(({ asset }) => isCharacter(asset));
        const faceMarks = cutouts.filter(
          ({ asset, media }) =>
            !media.text && !isCharacter(asset) && tagOf(asset)?.onFace === true,
        );
        // A hand or arm coming in from an edge is foreground, not an illustration: it doesn't count as the one picture
        // beside a presenter, and the person is placed against it (V4 22/11/2026: Claude moved the father right, clear of
        // the lamp, with the phone-in-hand on the left; the "one illustration → centre" rule put the lamp back on his head).
        const limbLayers = cutouts.filter(
          ({ asset, media }) =>
            !media.text &&
            !isCharacter(asset) &&
            isLimbDescription(asset.description),
        );
        const heroes = cutouts.filter(({ asset, media }) => {
          const tag = tagOf(asset);
          return (
            !media.text &&
            !isCharacter(asset) &&
            !isLimbDescription(asset.description) &&
            !tag?.onFace &&
            tag?.role !== "expressive" &&
            tag?.role !== "symbol"
          );
        });
        const presenter = people.length === 1 ? people[0]! : null;
        // RULE: people are never small ("nhân vật bị bé quá"): a person cut at the waist/chest stands at least
        // PERSON_MIN_HEIGHT.bust of the frame tall, a close-up .closeup, a whole figure .full — grown about the
        // bottom (feet or cut line stay put), kept inside the frame. (Not one carried on: it keeps the shot before's.)
        // Only a person alone in the shot: several people are one scene at one scale, sized against each other from
        // the pictures (V3 20/11: three people grown to the same box height — the father, drawn head-to-belly behind
        // the tray, came out with a head twice theirs).
        for (const person of people.length === 1 ? people : []) {
          if (carried || continuedIds.has(person.asset.id)) continue;
          const b = boxOfAsset(person.asset);
          if (!b) continue;
          const framing = tagOf(person.asset)?.framing;
          const min =
            framing === "closeup"
              ? PERSON_MIN_HEIGHT.closeup
              : framing === "bust"
                ? PERSON_MIN_HEIGHT.bust
                : PERSON_MIN_HEIGHT.full;
          if (b.height >= min) continue;
          const bottom = b.top + b.height;
          const height = Math.min(min, bottom - 0.04);
          const width = (b.width * height) / b.height;
          const cx = Math.min(
            0.97 - width / 2,
            Math.max(0.03 + width / 2, b.left + b.width / 2),
          );
          shotBoxes.set(person.asset.id, {
            left: r3(cx - width / 2),
            top: r3(bottom - height),
            width: r3(width),
            height: r3(height),
          });
          fixedHere(
            "LAY_PERSON_SIZE",
            `Người cao ${Math.round(b.height * 100)}% → ${Math.round(height * 100)}% khung (${framing ?? "full"}).`,
          );
        }
        // RULE: a presenter with at most one illustration stands in the MIDDLE ("nhân vật cần đứng giữa nếu chỉ
        // có 1 item minh họa"); the one illustration goes above the head, or beside when there's no room. (Not one
        // carried on from the shot before: that one stays where it stood.)
        // (A character of a story is not a presenter: a thing in their scene stays where it is — V4 22/11: Mẹ Linh alone at
        // night with a plate on the table was centred and the plate sent above her head. Them, only with no item at all.)
        if (
          presenter &&
          (isPresenter(presenter.asset)
            ? heroes.length <= 1
            : heroes.length === 0) &&
          limbLayers.length === 0 &&
          !carried &&
          !continuedIds.has(presenter.asset.id)
        ) {
          const b = boxOfAsset(presenter.asset);
          if (b && Math.abs(b.left + b.width / 2 - 0.5) > 0.04) {
            let centred = { ...b, left: r3(0.5 - b.width / 2) };
            // Words the move would put on the presenter go up to the title band, top-centre; a head that would
            // still touch them comes down (the presenter smaller, on the same bottom line).
            const overlaps = (a: AssetBox, c: AssetBox) =>
              a.left < c.left + c.width &&
              c.left < a.left + a.width &&
              a.top < c.top + c.height &&
              c.top < a.top + a.height;
            let wordsBottom = 0;
            for (const { asset, media } of cutouts) {
              const tb = media.text ? boxOfAsset(asset) : undefined;
              if (!tb || !overlaps(tb, centred)) continue;
              const height = Math.min(tb.height, 0.14);
              const width = Math.min(0.88, widthFor(media, height));
              const moved = {
                left: r3(0.5 - width / 2),
                top: 0.08,
                width: r3(width),
                height: r3(height),
              };
              shotBoxes.set(asset.id, moved);
              wordsBottom = Math.max(wordsBottom, moved.top + moved.height);
            }
            if (wordsBottom > 0 && centred.top < wordsBottom + 0.02) {
              const bottom = centred.top + centred.height;
              const height = bottom - (wordsBottom + 0.02);
              const width = (centred.width * height) / centred.height;
              centred = {
                left: r3(0.5 - width / 2),
                top: r3(wordsBottom + 0.02),
                width: r3(width),
                height: r3(height),
              };
            }
            shotBoxes.set(presenter.asset.id, centred);
            fixedHere(
              "LAY_PRESENTER_CENTRE",
              `Người dẫn ra giữa (${heroes.length} hình minh hoạ).`,
            );
            const hero = heroes[0];
            const hb = hero ? boxOfAsset(hero.asset) : undefined;
            if (hero && hb) {
              const room = centred.top - 0.06;
              if (room >= 0.16) {
                const height = Math.min(
                  0.3,
                  room - 0.02,
                  Math.max(hb.height, 0.16),
                );
                const width = Math.min(0.5, widthFor(hero.media, height));
                shotBoxes.set(hero.asset.id, {
                  left: r3(0.5 - width / 2),
                  top: r3(centred.top - 0.02 - height),
                  width: r3(width),
                  height: r3(height),
                });
              } else {
                const leftRoom = centred.left - 0.06;
                const rightRoom = 0.94 - (centred.left + centred.width);
                const width = Math.min(
                  Math.max(leftRoom, rightRoom) - 0.03,
                  Math.max(hb.width, 0.2),
                );
                const height = Math.min(
                  0.6,
                  (width * canvas.width * hero.media.height) /
                    (Math.max(1, hero.media.width) * canvas.height),
                );
                const left =
                  leftRoom >= rightRoom
                    ? centred.left - 0.03 - width
                    : centred.left + centred.width + 0.03;
                shotBoxes.set(hero.asset.id, {
                  left: r3(left),
                  top: r3(Math.max(0.08, centred.top)),
                  width: r3(width),
                  height: r3(height),
                });
              }
            }
          }
        }
        // RULE (V4 22/11/2026: a hanging lamp rode on the father's and the mother's heads in close-ups): a person alone in a
        // close-up or bust shot never stands with something of the backdrop over the head. The backdrop picture is read for
        // anything that isn't wall over where the head will be, and the person slides sideways to the nearest clear place.
        // (Not with a picture above the head in the same shot: that layout was made for the middle. And NOT for one
        // character alone with no item at all: they stand in the MIDDLE unless the picture is cut at an edge — the
        // user's rule, 22/11/2026 — so a lamp over the head is only reported, for the background to be made again.)
        if (
          people.length === 1 &&
          heroes.length === 0 &&
          !carried &&
          !continuedIds.has(people[0]!.asset.id) &&
          lastBackgroundPath
        ) {
          const person = people[0]!;
          const framing = tagOf(person.asset)?.framing;
          const b = boxOfAsset(person.asset);
          if (
            b &&
            (framing === "closeup" || framing === "bust") &&
            b.width >= 0.3
          ) {
            const bg = await readPixels(
              lastBackgroundPath,
              canvas.width,
              canvas.height,
            ).catch(() => null);
            const alone = limbLayers.length === 0 && faceMarks.length === 0;
            const slide = bg ? headClearanceSlide(bg, b) : 0;
            // Alone in the middle (it stays there) or no sideways place is clear: lowered instead (V4 scene 4,
            // 24/11/2026: the lamp hung just over the mother's head; scene 9's review had fixed the same by lowering).
            const drop = bg && (slide === null || (slide && alone)) ? headClearanceDrop(bg, b) : 0;
            if (drop) {
              shotBoxes.set(person.asset.id, { ...b, top: r3(b.top + drop) });
              loweredForHead.add(person.asset.id);
              fixedHere("LAY_HEAD_CLEAR", `Hạ người ${Math.round(drop * 100)}% khung cho đầu không dính vật treo/dựng của nền (đèn, khung ảnh…).`);
            } else if (slide && alone) {
              diag({
                ruleId: "LAY_HEAD_CLEAR",
                severity: "warning",
                sceneIndex: scene.index,
                shotOrder: shot.order,
                message:
                  "Vật treo/dựng của nền (đèn, khung ảnh…) sát đầu người đứng giữa khung — người một mình ở giữa nên không dịch; tạo lại nền cận để giữa-trên khung trống, đồ trang trí lệch ra hai bên.",
                owner: "asset",
              });
            } else if (slide) {
              shotBoxes.set(person.asset.id, {
                ...b,
                left: r3(b.left + slide),
              });
              fixedHere(
                "LAY_HEAD_CLEAR",
                `Dịch người ${Math.round(Math.abs(slide) * 100)}% khung sang ${slide > 0 ? "phải" : "trái"} cho đầu không dính vật treo/dựng của nền (đèn, khung ảnh…).`,
              );
            } else if (slide === null) {
              diag({
                ruleId: "LAY_HEAD_CLEAR",
                severity: "warning",
                sceneIndex: scene.index,
                shotOrder: shot.order,
                message:
                  "Vật treo/dựng của nền (đèn, khung ảnh…) đè lên đầu người mà không dịch ngang nào tránh được — tạo lại nền cận để giữa-trên khung trống, đồ trang trí lệch ra hai bên.",
                owner: "asset",
              });
            }
          }
        }
        // RULE (V4 scene 8, 22/11/2026: a phone "lying face down beside the plate, ~0.8 of its width" stood 87% of the
        // frame tall over the plate): things keep their real size against each other. An item sized in its words against
        // another item of the shot ("dài ~0,8 đường kính đĩa") is scaled to that; and no item stands taller than
        // ITEM_MAX_HEIGHT of the frame (a person, words, a picture filling the frame are not items).
        {
          // (A screen or a page to read, and what a point-of-view shot holds up, may fill the frame: not capped.)
          const items = cutouts.filter(
            ({ asset, media }) =>
              !media.text &&
              !isCharacter(asset) &&
              tagOf(asset)?.role !== "expressive" &&
              !tagOf(asset)?.onFace &&
              !readableAsset(asset) &&
              shot.angle !== "pov",
          );
          const nouns = items.map(({ asset }) => ({
            id: asset.id,
            noun: itemNoun(asset.description),
          }));
          for (const { asset } of items) {
            const b = boxOfAsset(asset);
            if (!b) continue;
            let next = b;
            const against = sizeAgainst(
              asset.placement ?? "",
              nouns.filter((n) => n.id !== asset.id),
            );
            const ref = against
              ? boxOfAsset(items.find((i) => i.asset.id === against.id)!.asset)
              : undefined;
            if (against && ref) {
              const want =
                against.ratio * longestSide(ref, canvas.width, canvas.height);
              const have = longestSide(next, canvas.width, canvas.height);
              if (have > want * 1.15) next = scaleBox(next, want / have);
            }
            if (next.height > ITEM_MAX_HEIGHT)
              next = scaleBox(next, ITEM_MAX_HEIGHT / next.height);
            if (next !== b) {
              shotBoxes.set(asset.id, next);
              fixedHere(
                "LAY_ITEM_SIZE",
                `Đồ vật về đúng cỡ (${Math.round(b.height * 100)}% → ${Math.round(next.height * 100)}% khung${against ? `, ~${against.ratio} lần vật cạnh nó theo lời` : ""}): ${asset.description.slice(0, 50)}`,
              );
            }
          }
        }
        // A box the AI's review (or a person) set for a picture in this shot: it wins over every rule above.
        for (const { asset } of cutouts) {
          const box = boxByEdit.get(`${scene.index}/${shot.order}/${asset.id}`);
          if (box) {
            shotBoxes.set(asset.id, box);
            fixedHere(
              "LAY_REVIEW_BOX",
              `Khung đặt theo lần xem lại của AI: ${asset.description.slice(0, 50)}`,
            );
          }
        }
        // RULE: a mark drawn ON a face (blush, sweat, anger veins, embarrassed lines) sits on the face of the
        // person feeling it, sized to the face — never big in the middle of the frame like an illustration.
        const host = presenter ?? people[0];
        const hostBox = host ? boxOfAsset(host.asset) : undefined;
        if (host && hostBox) {
          const framing = tagOf(host.asset)?.framing;
          const [faceY, faceW] =
            framing === "closeup"
              ? [0.5, 0.8]
              : framing === "bust"
                ? [0.3, 0.62]
                : [0.13, 0.5];
          for (const mark of faceMarks) {
            const width = hostBox.width * faceW;
            const height =
              (width * canvas.width * mark.media.height) /
              (Math.max(1, mark.media.width) * canvas.height);
            const cx = hostBox.left + hostBox.width / 2;
            const cy = hostBox.top + hostBox.height * faceY;
            shotBoxes.set(mark.asset.id, {
              left: r3(cx - width / 2),
              top: r3(cy - height / 2),
              width: r3(width),
              height: r3(height),
            });
            fixedHere(
              "LAY_FACE_MARK",
              `Dán biểu cảm lên mặt: ${mark.asset.description.slice(0, 50)}`,
            );
          }
        }
        // RULE: a list (lines sharing a left edge, one under another, with the icons in their rows) is the content
        // of its shot: when it's small in a frame with room ("3 item minh họa quá nhỏ trong khi màn hình còn trống
        // nhiều"), the whole block grows together — one scale, its column kept — to fill the free side, centred
        // in height between the title band and the subtitles.
        {
          // A line's box is as wide as its words (kept on its left edge): words centred in a wider box sit far from
          // their icon, and the block's real width decides how much it can grow.
          const lineItems = cutouts
            .filter(({ media }) => media.text)
            .map(({ asset, media }) => {
              const box = boxOfAsset(asset);
              return {
                asset,
                box: box
                  ? {
                      ...box,
                      width: Math.min(box.width, widthFor(media, box.height)),
                    }
                  : undefined,
              };
            })
            .filter((x): x is { asset: RequiredAsset; box: AssetBox } =>
              Boolean(x.box),
            );
          const column = lineItems.filter((a) =>
            lineItems.some(
              (b) =>
                b !== a &&
                Math.abs(b.box.left - a.box.left) <= 0.03 &&
                Math.abs(b.box.top - a.box.top) >= a.box.height * 0.6,
            ),
          );
          if (column.length >= 2) {
            const rows = column.map(({ box }) => box);
            const icons = cutouts
              .filter(({ asset, media }) => !media.text && !isCharacter(asset))
              .map(({ asset }) => ({ asset, box: boxOfAsset(asset) }))
              .filter((x): x is { asset: RequiredAsset; box: AssetBox } => {
                if (!x.box) return false;
                const mid = x.box.top + x.box.height / 2;
                return rows.some(
                  (r) => mid >= r.top && mid <= r.top + r.height,
                );
              });
            const members = [...column, ...icons];
            const left = Math.min(...members.map((m) => m.box.left));
            const top = Math.min(...members.map((m) => m.box.top));
            const right = Math.max(
              ...members.map((m) => m.box.left + m.box.width),
            );
            const bottom = Math.max(
              ...members.map((m) => m.box.top + m.box.height),
            );
            const personBox = presenter
              ? boxOfAsset(presenter.asset)
              : undefined;
            const onLeft =
              !personBox ||
              personBox.left + personBox.width / 2 > (left + right) / 2;
            const freeLeft = onLeft
              ? 0.06
              : personBox!.left + personBox!.width + 0.04;
            const freeRight = onLeft
              ? personBox
                ? personBox.left - 0.04
                : 0.94
              : 0.94;
            const band = { top: 0.1, bottom: 0.8 };
            const scale = Math.min(
              LIST_MAX_GROW,
              (freeRight - freeLeft) / (right - left),
              ((band.bottom - band.top) * 0.85) / (bottom - top),
            );
            {
              // Too small for its frame: grows and centres in the free side; otherwise it stays where it was laid
              // (its lines still trimmed to their words).
              const grows = scale > 1.15;
              const k = grows ? scale : 1;
              const newH = (bottom - top) * k;
              const newTop = grows
                ? band.top + (band.bottom - band.top - newH) / 2
                : top;
              const newLeft = grows
                ? freeLeft +
                  Math.max(0, (freeRight - freeLeft - (right - left) * k) / 2)
                : left;
              for (const m of members) {
                shotBoxes.set(m.asset.id, {
                  left: r3(newLeft + (m.box.left - left) * k),
                  top: r3(newTop + (m.box.top - top) * k),
                  width: r3(m.box.width * k),
                  height: r3(m.box.height * k),
                });
              }
              if (grows)
                fixedHere(
                  "LAY_LIST_FILLS",
                  `Danh sách ${column.length} dòng phóng ×${k.toFixed(1)} cho lấp phía trống.`,
                );
            }
          }
        }
        // RULE: a new prominent picture in a shot that continues the frame takes the place of what left, big
        // (≥ 40% of the frame's height) — not a small thing squeezed beside the presenter.
        if (freedRegion) {
          const region: AssetBox = freedRegion;
          for (const hero of heroes.filter(
            ({ asset }) => !continuedIds.has(asset.id),
          )) {
            const height = Math.min(0.8, Math.max(0.42, region.height));
            let width = widthFor(hero.media, height);
            const maxWidth = Math.max(0.2, region.width + 0.1);
            const scale = width > maxWidth ? maxWidth / width : 1;
            width *= scale;
            const h = height * scale;
            const cx = Math.min(
              0.94 - width / 2,
              Math.max(0.06 + width / 2, region.left + region.width / 2),
            );
            const cy = Math.min(
              0.8 - h / 2,
              Math.max(0.08 + h / 2, region.top + region.height / 2),
            );
            shotBoxes.set(hero.asset.id, {
              left: r3(cx - width / 2),
              top: r3(cy - h / 2),
              width: r3(width),
              height: r3(h),
            });
            fixedHere(
              "LAY_HERO_TAKES_STAGE",
              `Hình nổi bật mới chiếm chỗ các hình vừa rời khung: ${hero.asset.description.slice(0, 50)}`,
            );
          }
        }
      }
      const placedBases: ClipTransform[] = [];
      const pinned: boolean[] = [];
      const grounded: boolean[] = [];
      /** Text already shown in an earlier shot of the scene: same place and size, no second entrance. */
      const held: boolean[] = [];
      for (const { asset, media } of cutouts) {
        const words =
          asset.type === "graphic"
            ? asset.text
              ? normalizedWords(asset.text)
              : quotedText(asset.description)
            : null;
        const shown = words ? shownText.get(words) : undefined;
        if (shown) {
          placedBases.push(shown);
          pinned.push(true);
          grounded.push(false);
          held.push(true);
          continue;
        }
        // Carried on (a push-in on the same picture): exactly where the shot before laid it out.
        const kept =
          (carried || continuedIds.has(asset.id)) && !media.text
            ? laidBases.get(asset.id)
            : undefined;
        if (kept) {
          placedBases.push(kept);
          pinned.push(true);
          grounded.push(false);
          held.push(true);
          continue;
        }
        held.push(false);
        // The shot plan's box (numbers) when it has one: placed exactly there, and left there.
        const planBox = shotBoxes.get(asset.id) ?? screenBox(asset);
        const boxed = planBox
          ? placementFromBox(
              planBox,
              media,
              canvas,
              media.text ? "centre" : "bottom",
            )
          : null;
        if (!boxed && !toldNoBox) {
          toldNoBox = true;
          diag({
            ruleId: "PLAN_NO_BOX",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message:
              "Lớp này không có khung số (kế hoạch shot không có box và AI đặt khung không trả lời) — vị trí chỉ được đoán từ câu chữ nên dễ sai.",
            owner: "scene-prompt",
          });
        }
        const parsed = boxed ?? parsePlacement(asset.placement);
        // A line of text with no size given: a readable share of the width, not a
        // height share (a wide text strip sized by height fills the frame).
        let placement =
          asset.type === "graphic" && !parsed.sized
            ? { ...parsed, size: 0.4, axis: "width" as const }
            : parsed;
        // A full-figure character smaller than ~a third of the frame reads as a speck.
        const character = isCharacter(asset);
        // Cut off at the bottom — read off the picture itself, or from the words (its frames are cut to match).
        const bust = asset.type !== "graphic" && media.cutBottom === true;
        // The presenter alone, whole figure, explaining (not a wide establishing shot): big enough to
        // read their face — up to what the picture can take without going soft.
        // (A "wide" shot on plain paper has no place to establish: the presenter is still the shot.)
        const plainBackdrop =
          lastBackgroundPath && !lastBackgroundReal
            ? (await floorLine(lastBackgroundPath)) === null
            : false;
        const presenterAlone =
          character &&
          !bust &&
          isPresenter(asset) &&
          layered.filter((r) => isCharacter(r.asset)).length === 1 &&
          (!/wide/i.test(shot.shotSize) || plainBackdrop);
        const sharpest = (media.height * MAX_UPSCALE) / canvas.height;
        // A waist-up presenter alone on plain paper fills the frame like a medium shot (a small
        // bust in a corner of an empty page reads as a mistake).
        const bustAlone =
          character &&
          bust &&
          plainBackdrop &&
          isPresenter(asset) &&
          layered.filter((r) => isCharacter(r.asset)).length === 1;
        const minHeight = bust
          ? Math.max(
              MIN_CHARACTER_HEIGHT[shot.shotSize] ?? 0.4,
              bustAlone ? Math.min(PLAIN_BUST_HEIGHT, sharpest) : 0,
            )
          : presenterAlone
            ? Math.max(
                MIN_FIGURE_HEIGHT,
                Math.min(PRESENTER_FULL_HEIGHT, sharpest),
              )
            : MIN_FIGURE_HEIGHT;
        if (
          character &&
          placement.axis === "height" &&
          placement.size < minHeight
        ) {
          placement = { ...placement, size: minHeight };
        }
        // The picture can't be shown as big as the shot needs without going soft: say so (a sharper
        // or waist-up asset is the fix), rather than blowing it up.
        if (presenterAlone && sharpest < PRESENTER_FULL_HEIGHT) {
          diag({
            ruleId: "AST_NEEDS_REPLACEMENT",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Người dẫn chỉ hiện được ${Math.round(sharpest * 100)}% chiều cao khung (ảnh gốc ${media.height}px) — cần ảnh nét hơn hoặc khung trung cảnh: ${asset.description.slice(0, 50)}`,
            owner: "asset",
          });
        }
        const edge = asset.type === "graphic" ? TEXT_SAFE_EDGE : undefined;
        let base = fitInside(
          {
            ...IDENTITY_TRANSFORM,
            x: placement.x,
            y: placement.y,
            scale: placementScale(placement, media, canvas),
          },
          media,
          canvas,
          edge,
        );
        // A sprite fills its box with its typical drawing, not with the shared box of all its frames (one frame
        // reaching out — sweat drops, a raised arm — would leave the body small in the box).
        if (boxed && media.subjectShare && media.subjectShare < 0.95) {
          base = {
            ...base,
            scale:
              Math.round(
                base.scale * Math.min(1.25, 1 / media.subjectShare) * 10000,
              ) / 10000,
          };
        }
        // RULE: the plan's box wins over the picture's own edges. A cut edge of the picture (a body cut at the
        // waist, a laptop lid touching the top of its image) is put on the frame's edge only where the box itself
        // reaches that edge; a body cut at the waist whose box ends on a desk top sits behind the desk.
        const boxTouches = planBox
          ? {
              bottom: planBox.top + planBox.height >= 0.97,
              top: planBox.top <= 0.03,
              left: planBox.left <= 0.03,
              right: planBox.left + planBox.width >= 0.97,
            }
          : { bottom: true, top: true, left: true, right: true };
        // EXCEPT a hand or an arm: its sleeve is cut by the picture's edge, and nothing in a frame hides that end the
        // way a desk hides a waist — so each side the picture cuts goes on the frame's edge, wherever the box was drawn.
        // (…and the edge its words say it comes in from: the cut end is there even when the pixels don't show it.)
        const limbCut =
          asset.layer === "cutout" && isLimbDescription(asset.description)
            ? (() => {
                const named = namedEntryEdges(
                  `${asset.description} ${asset.placement ?? ""}`,
                );
                const seen = media.cut;
                return {
                  top: Boolean(seen?.top) || named.top,
                  bottom: Boolean(seen?.bottom) || named.bottom,
                  left: Boolean(seen?.left) || named.left,
                  right: Boolean(seen?.right) || named.right,
                };
              })()
            : undefined;
        const touches = {
          bottom: boxTouches.bottom || limbCut?.bottom === true,
          top: boxTouches.top || limbCut?.top === true,
          left: boxTouches.left || limbCut?.left === true,
          right: boxTouches.right || limbCut?.right === true,
        };
        if (
          limbCut &&
          ((limbCut.bottom && !boxTouches.bottom) ||
            (limbCut.left && !boxTouches.left) ||
            (limbCut.right && !boxTouches.right) ||
            (limbCut.top && !boxTouches.top))
        ) {
          diag({
            ruleId: "LAY_LIMB_ON_EDGE",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Tay/cánh tay bị cắt ở mép ảnh (${(["top", "bottom", "left", "right"] as const).filter((k) => limbCut[k]).join(", ")}) nhưng khung đặt nó không chạm mép — đã dán đầu cắt vào mép khung hình: ${asset.description.slice(0, 50)}`,
            owner: "builder",
            autoFixed: true,
          });
        }
        // On the frame's bottom edge: a picture cut at its bottom whose box reaches the edge, or any picture the plan
        // put on the edge (V3 20/11: POV hands with a phone, drawn with a margin under the sleeves, stopped 3% short of
        // the edge and floated — the check called them a prop blown up).
        const onBottomEdge = bust
          ? touches.bottom
          : Boolean(planBox) && touches.bottom;
        // Resting on what the box's bottom says (a desk top, the floor) — also after a size floor made it bigger.
        if (boxed?.bottom != null && !onBottomEdge) {
          base = fitInside(
            restOn(base, Math.min(boxed.bottom, 0.985), media, canvas),
            media,
            canvas,
            edge,
          );
        }
        // RULE: anything cut off at the bottom (a character at the waist/chest, a
        // hand from below) has its cut ON the frame's bottom edge — never a half
        // body floating with background showing under it. The frames are cropped
        // so the cut is the picture's last row; it bleeds 1% past the edge.
        if (onBottomEdge) {
          const box = halfExtents(base, media, canvas);
          base = {
            ...base,
            y: Math.round((1 - box.hh + 0.01) * 10000) / 10000,
          };
        }
        // The same for a cut at the top or a side (a face filling the frame from its left edge…).
        const cut = limbCut ?? media.cut;
        const sideCut =
          asset.type !== "graphic" &&
          cut &&
          ((cut.top && touches.top) ||
            (cut.left && touches.left) ||
            (cut.right && touches.right));
        if (sideCut) {
          const box = halfExtents(base, media, canvas);
          const edge = (half: number) =>
            Math.round((1 - half + 0.01) * 10000) / 10000;
          base = {
            ...base,
            x:
              cut.left && touches.left
                ? -edge(box.hw)
                : cut.right && touches.right
                  ? edge(box.hw)
                  : base.x,
            y: cut.top && touches.top && !bust ? -edge(box.hh) : base.y,
          };
        }
        // RULE (V4 scenes 9 and 8, 24/11/2026): a box set by the review (or by hand) — or a person lowered under a lamp —
        // may reach PAST the frame's edges, and the picture stays exactly where it was put. Fitting inside pulled the
        // mother back up under the lamp (her box went past the bottom), and kept the father's sleeve ending at 97% of the
        // frame with the table showing after it (his box went 3% past the right edge so the sleeve would leave the frame).
        if (
          planBox &&
          (boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`) ||
            loweredForHead.has(asset.id)) &&
          (planBox.left < 0 ||
            planBox.top < 0 ||
            planBox.left + planBox.width > 1 ||
            planBox.top + planBox.height > 1)
        ) {
          const at = (v: number) => Math.round((v * 2 - 1) * 10000) / 10000;
          base = {
            ...base,
            x: at(planBox.left + planBox.width / 2),
            y: at(planBox.top + planBox.height / 2),
          };
        }
        // "dưới dòng “X”": right under that line, in its column.
        const refIndex = placement.below
          ? cutouts.findIndex(
              (c, j) =>
                j < placedBases.length &&
                wordsOf(c.asset).includes(placement.below!),
            )
          : -1;
        if (refIndex >= 0) {
          const ref = placedBases[refIndex]!;
          const refBox = halfExtents(ref, cutouts[refIndex]!.media, canvas);
          const box = halfExtents(base, media, canvas);
          base = fitInside(
            {
              ...base,
              y: ref.y + refBox.hh + box.hh + 0.03,
              x: placement.alignLeft ? ref.x - refBox.hw + box.hw : base.x,
            },
            media,
            canvas,
            edge,
          );
        }
        // On a backdrop with no floor (plain paper), a whole figure stands just above the subtitles.
        if (
          !boxed &&
          presenterAlone &&
          !lastBackgroundReal &&
          !(
            lastBackgroundPath && (await floorLine(lastBackgroundPath)) !== null
          )
        ) {
          const e = halfExtents(base, media, canvas);
          base = { ...base, y: Math.min(base.y, PLAIN_FLOOR_Y - e.hh) };
        }
        if (media.photo)
          base = {
            ...base,
            rotation: PHOTO_TILT[placedBases.length % PHOTO_TILT.length]!,
          };
        if (isPhoto(asset) || media.photo) {
          const e = halfExtents(base, media, canvas);
          if (e.hw < REAL_PHOTO_MIN_HW)
            base = fitInside(
              { ...base, scale: (base.scale * REAL_PHOTO_MIN_HW) / e.hw },
              media,
              canvas,
            );
        }
        // Cut straight at the top and the bottom: it spans the frame's height, edge to edge.
        if (bust && touches.bottom && touches.top && media.cut?.top) {
          const unit = halfExtents({ ...base, scale: 1 }, media, canvas);
          base = { ...base, scale: 1.01 / unit.hh, y: 0 };
        }
        placedBases.push(base);
        // Placed by the plan's numbers: the planner already kept it clear of the rest (or meant the overlap — a
        // phone in a hand), so it isn't pushed aside.
        pinned.push(refIndex >= 0 || Boolean(sideCut) || boxed !== null);
        // A character standing on (or cut off at) the bottom edge stays on it when moved.
        const box = halfExtents(base, media, canvas);
        grounded.push(bust || (character && base.y + box.hh >= 0.9));
      }
      const bases = avoidOverlap(
        cutouts.map(({ asset, media }, i) => ({
          base: placedBases[i]!,
          size: media,
          pinned: pinned[i],
          grounded: grounded[i],
          edge: asset.type === "graphic" ? TEXT_SAFE_EDGE : undefined,
        })),
        canvas,
      );
      // A list ("dòng 1, dòng 2…" with icons beside its lines): one tidy column.
      const {
        lines: listLines,
        pageOf,
        lineNo: listLineNo,
        iconLine,
      } = stackList(
        cutouts,
        bases,
        held,
        canvas,
        recipe.subtitles.enabled ? SUBTITLE_BAND_TOP : TEXT_SAFE_EDGE,
        (i) => screenBox(cutouts[i]!.asset),
      );
      for (const [icon, line] of [...iconLine]) {
        const tag = tagOf(cutouts[icon]!.asset);
        // (Laid out by the plan's boxes, an icon in a line's row is that line's icon, whatever its role.)
        if (tag && tag.role === "hero" && !screenBox(cutouts[icon]!.asset)) {
          iconLine.delete(icon);
          listLines.delete(line);
        }
      }
      // ---- a relationship diagram (T06): portraits are nodes — two below, the shared / unknown
      // one above — the connector between them, the label between the two below; each person once.
      const nodes = cutouts
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => !c.media.text && isPortrait(c.asset));
      if (nodes.length >= 2 && nodes.length <= 3) {
        const who = (a: RequiredAsset) =>
          mainNameOf(a.description) ??
          (isUnknownPortrait(a) ? "?" : a.description);
        const people = nodes.map(({ c }) => who(c.asset));
        if (new Set(people).size < people.length) {
          diag({
            ruleId: "LAY_ENTITY_DUPLICATE",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: "Sơ đồ có một người xuất hiện hai lần.",
            owner: "scene-prompt",
          });
        }
        const top =
          nodes.find(({ c }) => isUnknownPortrait(c.asset)) ??
          (nodes.length === 3 ? nodes[2]! : null);
        const below = nodes.filter((n) => n !== top);
        const node = (
          { c, i }: (typeof nodes)[number],
          x: number,
          y: number,
        ) => {
          const unit = halfExtents(
            { ...IDENTITY_TRANSFORM, scale: 1 },
            c.media,
            canvas,
          );
          bases[i] = {
            ...bases[i]!,
            x,
            y,
            scale: DIAGRAM_NODE_HH / unit.hh,
            rotation: 0,
          };
          pinned[i] = true;
        };
        below.forEach((n, k) =>
          node(
            n,
            below.length === 1 ? 0 : k === 0 ? -DIAGRAM_SPREAD : DIAGRAM_SPREAD,
            DIAGRAM_LOW_Y,
          ),
        );
        if (top) node(top, 0, DIAGRAM_HIGH_Y);
        cutouts.forEach(({ asset, media }, i) => {
          if (media.text) {
            // The label between the two below (not a "???" set on a node).
            if (/giữa hai/i.test(asset.placement ?? ""))
              bases[i] = { ...bases[i]!, x: 0, y: DIAGRAM_LOW_Y };
            return;
          }
          if (!isConnector(asset)) return;
          const unit = halfExtents(
            { ...IDENTITY_TRANSFORM, scale: 1 },
            media,
            canvas,
          );
          bases[i] = {
            ...bases[i]!,
            x: 0,
            y: (DIAGRAM_LOW_Y + DIAGRAM_HIGH_Y) / 2,
            scale: Math.min(0.34 / unit.hw, 0.24 / unit.hh),
            rotation: 0,
          };
          pinned[i] = true;
        });
        fixedHere(
          "LAY_DIAGRAM_T06",
          `Sơ đồ quan hệ: ${nodes.length} người, ${top ? "người chung ở trên" : "ngang hàng"}.`,
        );
      }
      // The speaker at the same framing as the scene's last shot: same place, same size
      // (a new pose, not a new layout).
      const speakerAt = cutouts.findIndex((c) => isCharacter(c.asset));
      if (
        speakerAt >= 0 &&
        !held[speakerAt] &&
        !cutouts.some(({ asset }) =>
          boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`),
        )
      ) {
        const who = mainNameOf(cutouts[speakerAt]!.asset.description) ?? "?";
        const key = `${who}|${shot.shotSize}`;
        // What the shot meant (before anything was nudged or shrunk to make room in it).
        const meant = placedBases[speakerAt] ?? bases[speakerAt]!;
        const e = halfExtents(meant, cutouts[speakerAt]!.media, canvas);
        const before = sceneFraming.get(key);
        if (before) {
          const unit = halfExtents(
            { ...bases[speakerAt]!, scale: 1 },
            cutouts[speakerAt]!.media,
            canvas,
          );
          bases[speakerAt] = {
            ...bases[speakerAt]!,
            x: before.x,
            y: before.bottom - before.hh,
            scale: before.hh / unit.hh,
          };
        } else
          sceneFraming.set(key, {
            x: meant.x,
            bottom: meant.y + e.hh,
            hh: e.hh,
          });
      }
      // People in one shot are one group: whole figures share a height and stand on one
      // floor line (a plan saying "3/4 of the frame" for one and "1/2" for the one beside
      // him made a giant) — unless the shot stages depth on purpose.
      // A shot whose pictures the AI's review (or a person) boxed is laid out: its people are not rescaled, put on one
      // floor line or spread again — V4 23/11: the review moved Linh and her mother onto the sofa and this rule put
      // them back where they were, so the same error stayed in the video after "fixing" it.
      const editedHere = cutouts.some(({ asset }) =>
        boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`),
      );
      const figures = cutouts
        .map((_, i) => i)
        .filter((i) => {
          const { asset, media } = cutouts[i]!;
          const cutSide =
            media.cut && (media.cut.top || media.cut.left || media.cut.right);
          return (
            !editedHere &&
            isCharacter(asset) &&
            !media.cutBottom &&
            !cutSide &&
            !flag(asset, "depth", () =>
              DEPTH_STAGING.test(asset.placement ?? ""),
            ) &&
            !isGroup(asset)
          );
        });
      /** People laid out together (two or more side by side): the presenter among them stays where they were put. */
      const crowd = new Set<number>();
      /** A figure cut straight down one side, set flush on that frame edge on purpose (-1 left, 1 right). */
      const flush = new Map<number, -1 | 1>();
      /** Headings carried on as a small badge by the head: the head stays close under them (no clearance). */
      const badgeClips = new Set<TextClip>();
      if (figures.length >= 2) {
        const ext = (i: number) =>
          halfExtents(bases[i]!, cutouts[i]!.media, canvas);
        const middle = (v: number[]) =>
          v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
        const hh = middle(figures.map((i) => ext(i).hh));
        // On the backdrop's floor (never up at desk-drawer height): feet just past where it starts.
        const floorAt =
          lastBackgroundPath && !lastBackgroundReal
            ? await floorLine(lastBackgroundPath)
            : null;
        const floorY =
          floorAt === null
            ? -Infinity
            : Math.min(0.96, floorAt * 2 - 1 + FLOOR_MARGIN);
        const floor = Math.max(
          floorY,
          middle(figures.map((i) => bases[i]!.y + ext(i).hh)),
        );
        for (const i of figures) {
          bases[i] = {
            ...bases[i]!,
            scale: (bases[i]!.scale * hh) / ext(i).hh,
          };
          bases[i] = { ...bases[i]!, y: floor - ext(i).hh };
        }
        // Side by side, never one over another: in their order across the frame, spread evenly —
        // either side of the backdrop's focal thing (a campfire), never in front of it.
        const focus =
          shotTagOf(scene.index, shot.order)?.backdropFocus ?? "none";
        const fx =
          focus === "left"
            ? -0.5
            : focus === "right"
              ? 0.5
              : focus === "center"
                ? 0
                : null;
        const order = [...figures].sort((a, b) => bases[a]!.x - bases[b]!.x);
        const overlapping = order.some(
          (i, k) =>
            k > 0 &&
            bases[i]!.x - ext(i).hw <
              bases[order[k - 1]!]!.x + ext(order[k - 1]!).hw + PEOPLE_GAP,
        );
        const onFocus =
          fx !== null &&
          order.some(
            (i) => Math.abs(bases[i]!.x - fx) < ext(i).hw * 0.6 + FOCUS_HW,
          );
        if (overlapping || onFocus) {
          const spans = (
            fx === null
              ? [{ from: -0.96, to: 0.96 }]
              : [
                  { from: -0.96, to: fx - FOCUS_HW },
                  { from: fx + FOCUS_HW, to: 0.96 },
                ]
          ).filter((z) => z.to - z.from > 0.25);
          const total = spans.reduce((sum, z) => sum + z.to - z.from, 0);
          // Each span takes its share of the people (by width), in their order.
          let next = 0;
          spans.forEach((z, n) => {
            const count =
              n === spans.length - 1
                ? order.length - next
                : Math.min(
                    order.length - next,
                    Math.max(
                      1,
                      Math.round((order.length * (z.to - z.from)) / total),
                    ),
                  );
            const group = order.slice(next, next + count);
            next += count;
            if (group.length === 0) return;
            const width = z.to - z.from;
            const sum = group.reduce((w, i) => w + 2 * ext(i).hw, 0);
            // Too wide together: all a little smaller (same height kept between them).
            const k = Math.min(
              1,
              (width - PEOPLE_GAP * (group.length + 1)) / sum,
            );
            if (k < 1)
              for (const i of group)
                bases[i] = {
                  ...bases[i]!,
                  scale: bases[i]!.scale * k,
                  y: floor - ext(i).hh * k,
                };
            const used = group.reduce((w, i) => w + 2 * ext(i).hw, 0);
            const gap = (width - used) / (group.length + 1);
            let x = z.from + gap;
            for (const i of group) {
              bases[i] = { ...bases[i]!, x: x + ext(i).hw };
              x += 2 * ext(i).hw + gap;
            }
          });
          for (const i of figures) crowd.add(i);
          diag({
            ruleId: "LAY_PEOPLE_SPREAD",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message:
              "Dàn đều " +
              figures.length +
              " nhân vật cạnh nhau" +
              (fx !== null ? ", tránh vật chính của nền" : "") +
              ".",
            owner: "builder",
            autoFixed: true,
          });
        } else if (figures.length >= 2) for (const i of figures) crowd.add(i);
      }
      // People don't pop out of thin air: they're there from the cut (no intro, no pop),
      // unless the shot has them come in.
      cutouts.forEach(({ asset }, i) => {
        if (
          isCharacter(asset) &&
          !flag(asset, "enters", () =>
            ENTERS.test(`${asset.description} ${asset.placement ?? ""}`),
          )
        )
          held[i] = true;
      });
      // Things flying out of the round subject (a sprite whose frames hold a piece of
      // it — "văng ra khỏi bề mặt Trái Đất"): that piece lined up on the subject itself,
      // same size, tucked just behind it — so they leave its edge instead of a second
      // Earth beside the first.
      const stacking = cutouts.map((_, i) => i);
      /** Lined up on something else (a piece of the subject inside a sprite): stays where it is. */
      const aligned = new Set<number>();
      /** Where the camera's story ends: on the subject, then the piece leaving its edge. */
      let story: {
        subject: { x: number; y: number };
        piece: { x: number; y: number };
      } | null = null;
      {
        for (const [j, c] of cutouts.entries()) {
          if (
            c.media.paths.length < 2 ||
            !flag(c.asset, "emerges", () => EMERGES.test(c.asset.description))
          )
            continue;
          // Its host: the picture the piece's description names (by its first two words) — the shot's
          // subject if that's the one, else any (a sprite of "people" isn't the Earth they fly off).
          const said = " " + subjectWords(c.asset.description).join(" ") + " ";
          const hosts = (h: (typeof cutouts)[number], i: number) => {
            if (i === j || h.media.text || h.asset.type === "graphic")
              return false;
            const head = subjectWords(
              h.asset.description.replace(SPRITE_PREFIX, ""),
            )
              .slice(0, 2)
              .join(" ");
            return head !== "" && said.includes(" " + head + " ");
          };
          const named = cutouts.findIndex(
            (h, i) => h.asset === subjectAsset && hosts(h, i),
          );
          const subjectIndex = named >= 0 ? named : cutouts.findIndex(hosts);
          if (subjectIndex < 0) continue;
          const subject = cutouts[subjectIndex]!;
          const disc = await discOf(
            subject.media.paths.at(-1)!,
            subject.media.width,
            subject.media.height,
          );
          const arcs = (
            await Promise.all(
              c.media.paths.map((p) =>
                cornerArc(p, c.media.width, c.media.height),
              ),
            )
          ).filter((a) => a !== null);
          if (!disc || arcs.length === 0) continue;
          const median = (v: number[]) =>
            v.sort((x, y) => x - y)[Math.floor(v.length / 2)]!;
          const arc = {
            cx: median(arcs.map((a) => a.cx)),
            cy: median(arcs.map((a) => a.cy)),
            r: median(arcs.map((a) => a.r)),
          };
          const s = halfExtents(bases[subjectIndex]!, subject.media, canvas);
          const centre = {
            x: bases[subjectIndex]!.x + (disc.cx - 0.5) * 2 * s.hw,
            y: bases[subjectIndex]!.y + (disc.cy - 0.5) * 2 * s.hh,
          };
          // The arc's radius (share of the sprite's width) matches the disc's (share of the subject's).
          const wantHw = (disc.r * 2 * s.hw) / (arc.r * 2);
          const unit = halfExtents(
            { ...IDENTITY_TRANSFORM, scale: 1 },
            c.media,
            canvas,
          );
          const scale = wantHw / unit.hw;
          const own = halfExtents(
            { ...IDENTITY_TRANSFORM, scale },
            c.media,
            canvas,
          );
          bases[j] = {
            ...bases[j]!,
            rotation: 0,
            scale,
            x: centre.x - (arc.cx - 0.5) * 2 * own.hw,
            y: centre.y - (arc.cy - 0.5) * 2 * own.hh,
          };
          aligned.add(j);
          // Just under the subject.
          stacking.splice(stacking.indexOf(j), 1);
          stacking.splice(stacking.indexOf(subjectIndex), 0, j);
          // The piece's spot: the disc's edge toward the sprite, half-way out to the sprite's middle.
          const dx = bases[j]!.x - centre.x;
          const dy = bases[j]!.y - centre.y;
          const len = Math.hypot(dx, dy) || 1;
          const rx = disc.r * 2 * s.hw;
          const ry = (rx * canvas.width) / canvas.height;
          const edge = {
            x: centre.x + (dx / len) * rx,
            y: centre.y + (dy / len) * ry,
          };
          story = {
            subject: centre,
            piece: {
              x: (edge.x + bases[j]!.x) / 2,
              y: (edge.y + bases[j]!.y) / 2,
            },
          };
        }
      }
      // The camera tells it: the subject small in the wide frame, growing to fill it, then in on the
      // piece leaving its edge (the backdrop never below full size, so its edge never shows).
      if (
        story &&
        !carried &&
        recipe.camera.motion !== "none" &&
        durationMs >= 1500
      ) {
        const { subject, piece } = story;
        const about = (p: { x: number; y: number }, scale: number) => ({
          s: scale,
          cx: p.x * (1 - scale),
          cy: p.y * (1 - scale),
        });
        const t1 = Math.round(durationMs * 0.35);
        const t2 = Math.round(durationMs * 0.8);
        knots = [
          { atMs: 0, ...about(subject, STORY_FROM) },
          { atMs: t1, ...about(subject, 1) },
          { atMs: t2, ...about(piece, STORY_TO) },
          { atMs: durationMs, ...about(piece, STORY_TO * 1.03) },
        ];
        backdropKnots = [
          { atMs: 0, s: 1, cx: 0, cy: 0 },
          { atMs: t1, s: 1, cx: 0, cy: 0 },
          { atMs: t2, ...about(piece, 1 + (STORY_TO - 1) / 2) },
          { atMs: durationMs, ...about(piece, 1 + (STORY_TO * 1.03 - 1) / 2) },
        ];
        // Already laid (the backdrop): moved again with the story.
        for (const [layerId, layer] of shotLayers) {
          const layerKnots = layer.person
            ? personKnots(layer.base, layer.media, layerId)
            : layerId.endsWith("-bg")
              ? backdropKnots
              : knots;
          for (const { clip, from, to, first } of layer.clips) {
            const moved = animateLayer(
              layerKnots,
              layer.base,
              from,
              to,
              first && !layer.capcutIntro ? layer.intro : undefined,
            );
            clip.transform = moved.transform;
            if (moved.keyframes) clip.keyframes = moved.keyframes;
            else delete clip.keyframes;
          }
        }
        diag({
          ruleId: "CAM_STORY",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message:
            "Máy kể chuyện: chủ thể nhỏ → to dần → đẩy vào chỗ mảnh văng ra.",
          owner: "builder",
          autoFixed: true,
        });
      }
      const layerOf = (i: number) => stacking.indexOf(i) + 1 + (insert ? 1 : 0);
      // Text never sits on the subtitles' band: lifted just above it.
      if (recipe.subtitles.enabled) {
        cutouts.forEach(({ asset, media }, i) => {
          if (asset.type !== "graphic") return;
          const over =
            bases[i]!.y +
            halfExtents(bases[i]!, media, canvas).hh -
            SUBTITLE_BAND_TOP;
          if (over > 0) bases[i] = { ...bases[i]!, y: bases[i]!.y - over };
        });
      }
      // Words never sit on a picture unreadably. A title at the top gets its own band:
      // the picture under it moves down (shrinking, its bottom kept). Text still on a
      // picture after that (a label meant to sit on a chart, no room) gets a paper plate.
      const plated = new Set<number>();
      const box = (i: number) => {
        const e = halfExtents(bases[i]!, cutouts[i]!.media, canvas);
        return { x: bases[i]!.x, y: bases[i]!.y, hw: e.hw, hh: e.hh };
      };
      const covered = (
        t: ReturnType<typeof box>,
        p: ReturnType<typeof box>,
      ) => {
        const w =
          Math.min(t.x + t.hw, p.x + p.hw) - Math.max(t.x - t.hw, p.x - p.hw);
        const h =
          Math.min(t.y + t.hh, p.y + p.hh) - Math.max(t.y - t.hh, p.y - p.hh);
        return w > 0 && h > 0 ? (w * h) / (4 * t.hw * t.hh) : 0;
      };
      const isPicture = (j: number) =>
        !cutouts[j]!.media.text && !isCharacter(cutouts[j]!.asset);
      cutouts.forEach(({ asset, media }, i) => {
        if (asset.type !== "graphic" || !media.text) return;
        const atTop = /phía trên|góc trên|trên cùng|đầu khung/i.test(
          asset.placement ?? "",
        );
        for (const j of cutouts.map((_, k) => k).filter(isPicture)) {
          const t = box(i);
          const p = box(j);
          if (covered(t, p) < 0.1) continue;
          if (atTop && p.y > t.y) {
            const top = t.y + t.hh + 0.04;
            const bottom = p.y + p.hh;
            const hh = (bottom - top) / 2;
            if (hh >= p.hh * 0.65) {
              bases[j] = {
                ...bases[j]!,
                scale: (bases[j]!.scale * hh) / p.hh,
                y: top + hh,
              };
              continue;
            }
          }
          plated.add(i);
        }
      });
      cutouts.forEach(({ asset }, i) => {
        const words =
          asset.type === "graphic"
            ? asset.text
              ? normalizedWords(asset.text)
              : quotedText(asset.description)
            : null;
        if (words) shownText.set(words, bases[i]!);
      });
      // When each comes on: all at the cut, or — built up — the main subject (the
      // largest) at the cut so the frame is never empty, the rest one after
      // another over the first ~60% of the shot, in the order they're listed.
      // (After a push-in, once the camera has landed on the subject.)
      const lead = Math.min(
        Math.max(recipe.reveal.leadMs, pushMs),
        Math.max(0, durationMs - 100),
      );
      // The main subject — the shot's character, else the picture its description
      // names first, else its largest (never a line of text) — is there at the cut;
      // the rest follow.
      const area = (i: number) =>
        screenArea(bases[i]!, cutouts[i]!.media, canvas);
      const pictures = cutouts
        .map((_, i) => i)
        .filter((i) => cutouts[i]!.asset.type !== "graphic");
      const character = cutouts.findIndex((c) => isCharacter(c.asset));
      const named = cutouts.findIndex((c) => c.asset === subjectAsset);
      const main =
        character >= 0
          ? character
          : named >= 0
            ? named
            : pictures.reduce(
                (best, i) => (best < 0 || area(i) > area(best) ? i : best),
                -1,
              );
      const rest = cutouts.map((_, i) => i).filter((i) => i !== main);
      const offset = main >= 0 ? 1 : 0;
      // The frame is never empty: the main subject (or, in a text-only shot, its
      // first line) is fully there from the cut's first frame — no pop, no fade.
      let anchor = main >= 0 ? main : 0;
      // In the shot, when the voice says it (a line of text, a key word, a sticker's thing), if it does.
      const shotFrom = toVoice(cursor); // in the voice's own time
      const saidAt = (
        phrase: string | undefined,
        min = lead,
      ): number | null => {
        const at =
          phrase && spokenAt
            ? spokenAt(phrase, shotFrom, shotFrom + durationMs)
            : null;
        // …but long enough before the cut to be read (a label said on the shot's last word came and went in 0.3 s).
        return at === null
          ? null
          : Math.round(
              Math.min(
                durationMs - Math.min(MIN_ON_SCREEN_MS, durationMs / 2),
                Math.max(min, at - shotFrom - SPOKEN_LEAD_MS),
              ),
            );
      };
      const spoken = cutouts.map(({ asset }) =>
        asset.type === "graphic"
          ? saidAt(
              asset.text?.split(/\r?\n/)[0] ??
                quotedText(asset.description) ??
                undefined,
            )
          : // Set beside a line ("bên phải dòng “Mấy người”"): comes with that line's words, shown or not.
            (saidAt(quotedText(asset.placement ?? "") ?? undefined) ??
            // …or the words its description quotes (an eye "ý 'ai cũng xem được'" comes with them).
            saidAt(quotedText(asset.description) ?? undefined) ??
            saidAt(
              subjectWords(asset.description.replace(SPRITE_PREFIX, ""))
                .slice(0, 3)
                .join(" "),
            )),
      );
      // An icon is never what keeps the frame from being empty (the picture behind does): it pops on
      // when its words are said, like any other item.
      if (
        main >= 0 &&
        !isCharacter(cutouts[main]!.asset) &&
        iconLike(cutouts[main]!) &&
        spoken[main] !== null
      )
        anchor = -1;
      // With no subject, the first line is there from the cut only in a shot of words — a drawn
      // picture (an icon over a full-frame page) still waits for its words.
      if (main < 0 && !cutouts[0]?.media.text && spoken[0] !== null)
        anchor = -1;
      // RULE: a thing set in the place (resting on a surface or held — a laptop on the desk, a phone in a hand)
      // that doesn't walk in and isn't named by the voice is there from the cut, like the room around it: it
      // never fades in half-way through a shot.
      const setPiece = (i: number) => {
        const { asset } = cutouts[i]!;
        const tag = tagOf(asset);
        return (
          asset.type !== "graphic" &&
          !isCharacter(asset) &&
          spoken[i] === null &&
          tag !== undefined &&
          tag.relational &&
          !tag.enters &&
          !tag.emerges
        );
      };
      const firstAppear = (i: number) =>
        carried || i === anchor || held[i] || setPiece(i)
          ? 0
          : recipe.reveal.mode !== "sequential"
            ? lead
            : (spoken[i] ??
              Math.round(
                lead +
                  (Math.max(0, durationMs * 0.6 - lead) *
                    (rest.indexOf(i) + offset)) /
                    (rest.length + offset),
              ));
      // A list builds in order — never a line before the one above it — and an
      // icon beside a line comes on with it.
      const listAt = new Map<number, number>();
      let previous = -Infinity;
      for (const i of [...listLines].sort(
        (a, b) => listLineNo.get(a)! - listLineNo.get(b)!,
      )) {
        const at = held[i]
          ? 0
          : Math.min(
              durationMs - 300,
              Math.max(firstAppear(i), previous + 250),
            );
        listAt.set(i, at);
        previous = at;
      }
      for (const [icon, line] of iconLine)
        if (!held[icon])
          listAt.set(icon, Math.min(durationMs - 300, listAt.get(line)! + 80));
      const appearAt = (i: number) => listAt.get(i) ?? firstAppear(i);
      // A list's page leaves when the next page's first line comes on.
      const leavesAt = (i: number) => {
        // Carried on until the new prominent picture arrives: they leave as it comes on.
        if (leavingIds.has(cutouts[i]!.asset.id)) {
          const arrivals = cutouts
            .map((c, j) => ({ c, j }))
            .filter(
              ({ c }) =>
                !leavingIds.has(c.asset.id) &&
                !continuedIds.has(c.asset.id) &&
                !isCharacter(c.asset) &&
                !c.media.text,
            );
          const at = arrivals.length
            ? Math.min(...arrivals.map(({ j }) => appearAt(j)))
            : 0;
          return Math.max(MIN_CLIP_MS, at + OUTRO_MS);
        }
        const page = pageOf.get(i);
        if (page === undefined) return durationMs;
        const next = [...pageOf]
          .filter(([j, p]) => p === page + 1 && listLines.has(j))
          .map(([j]) => appearAt(j));
        return next.length
          ? Math.max(appearAt(i) + MIN_CLIP_MS, Math.min(...next))
          : durationMs;
      };
      // RULE (V4 scene 10, 24/11/2026: the daylight fruit basket and plate shone on the moonlit coffee table; the plan
      // said "phủ tối nhẹ lúc dựng cho khớp ánh sáng"): a thing laid over a dark backdrop takes its light — a darkened
      // copy of its frames, no new picture. Not people (their own lighting is drawn), not a screen or page to read (it
      // glows and must stay legible).
      if (lastBackgroundPath) {
        const backdrop = await readPixels(lastBackgroundPath, canvas.width, canvas.height).catch(() => null);
        const backdropLight = backdrop ? meanColor(backdrop, false) : null;
        for (let i = 0; backdropLight !== null && i < cutouts.length; i++) {
          const { asset, media } = cutouts[i]!;
          if (asset.type === "graphic" || media.text || isCharacter(asset) || readableAsset(asset) || /màn\s*hình|điện\s*thoại/i.test(asset.description)) continue;
          const first = media.paths[0];
          if (!first) continue;
          const px = await readPixels(first, media.width, media.height).catch(() => null);
          const factor = px ? lightMatch(backdropLight, meanColor(px, true), ASKS_DIM.test(asset.placement ?? "")) : null;
          if (!factor) continue;
          const paths = await dimmedFrames(media.paths, factor).catch(() => null);
          if (!paths) continue;
          cutouts[i] = { ...cutouts[i]!, media: { ...media, paths } };
          fixedHere("VIS_TAKES_LIGHT", `Khớp ánh sáng nền tối (r×${factor[0]} g×${factor[1]} b×${factor[2]}): ${asset.description.slice(0, 50)}`);
        }
      }
      // Things coming on are mostly silent (as in the channels we learn from): what
      // they are can sound (a lock clicks, a phone dings), but the plain "pop" plays
      // once a shot — on everything it stops meaning anything.
      let popped = false;
      const pop = (): SoundMeaning | null =>
        popped ? null : ((popped = true), "pop");
      // A person who comes into a wide or medium shot (the shot plan says they step in) walks in from beyond the frame's
      // edge instead of fading on (skill shot-design §8: "nhân vật bước vào").
      const walkMs = Math.min(WALK_MS, Math.round(durationMs * WALK_MAX_SHARE));
      /** The cutouts (by index) that walk into this shot. */
      const walkers = new Set<number>();
      const walkInOf = (i: number): LayerIntro | undefined => {
        const { asset, media } = cutouts[i]!;
        if (
          carried ||
          held[i] ||
          continuedIds.has(asset.id) ||
          !isCharacter(asset) ||
          media.text ||
          walkMs < 400
        )
          return undefined;
        if (
          !walksIn(
            shot.shotSize,
            `${shot.subject} ${asset.description} ${asset.placement ?? ""}`,
            tagOf(asset)?.enters,
          )
        )
          return undefined;
        const distance = walkDistance(
          bases[i]!.x,
          halfExtents(bases[i]!, media, canvas).hw,
          shot.order,
        );
        fixedHere(
          "MOT_WALK_IN",
          `${asset.description.slice(0, 50)} bước vào khung (${walkMs} ms).`,
        );
        return { kind: "walk", durationMs: walkMs, distance };
      };
      for (const [i, { asset, media }] of cutouts.entries()) {
        placed++;
        const walkIn = walkInOf(i);
        if (walkIn) walkers.add(i);
        const intro = walkIn
          ? walkIn
          : carried || i === anchor || held[i] || setPiece(i)
            ? undefined
            : wholeFrameIntro
              ? wholeFrameIntro
              : asset.type === "graphic"
                ? introOf(...entranceArgs(asset, true))
                : introOf(...entranceArgs(asset, false));
        const fresh = !carried && i !== anchor && !held[i] && !setPiece(i);
        // Editor text: CapCut's own text at the laid-out box's size.
        if (media.text) {
          const box = halfExtents(bases[i]!, media, canvas);
          // A heading (a few words, capitals in the script) is big; a sentence is smaller, under the picture's weight.
          const written = asset.text?.trim() || media.text.value;
          // (Marks alone — "???", "!!!" — are no sentence: they keep a heading's size.)
          const sentence =
            written.replace(/\s+/g, " ").split(" ").length >
              HEADING_MAX_WORDS ||
            (/\p{L}/u.test(written) && !isHeadingText(written));
          const floor = sentence ? MIN_TEXT_SIZE : MIN_HEADING_SIZE;
          let value = media.text.value;
          let size = sentence
            ? SENTENCE_MAX_SIZE
            : Math.min(
                0.16,
                Math.max(
                  floor,
                  box.hh / (value.split("\n").length * LINE_HEIGHT),
                ),
              );
          // Each written line stays one line on screen: a wider box first (up to the title band),
          // then re-broken into balanced lines (at most 3), then smaller — down to the readable floor.
          // Highlight words read apart from the narration's subtitles: the display face, whatever their role.
          const face = fonts.title;
          const widestOf = (text: string) =>
            Math.max(
              ...text
                .split("\n")
                .map((line) => textWidth(line) * faceWidthOf(face)),
            );
          const needs = (sz: number) =>
            (widestOf(value) * sz * canvas.height) / canvas.width;
          let maxWidth = Math.min(0.96, box.hw + 0.06);
          if (needs(size) > maxWidth)
            maxWidth = Math.min(TEXT_BAND_WIDTH, needs(size) + 0.02);
          // Fewer lines beat bigger letters: the fewest lines that fit at a readable size.
          if (needs(size) > maxWidth) {
            const flat = value.replace(/\s*\n\s*/g, " ");
            for (let n = value.split("\n").length; n <= 3; n++) {
              const reflowed = balancedLines(flat, n);
              const fits =
                (maxWidth - 0.02) /
                ((widestOf(reflowed) * canvas.height) / canvas.width);
              if (fits >= MIN_TEXT_SIZE || n === 3) {
                value = reflowed;
                size = Math.max(MIN_TEXT_SIZE, Math.min(size, fits));
                break;
              }
            }
          }
          const start = appearAt(i);
          // The same words were just on screen (the shot before): they stay, no second entrance.
          const continued = isContinued(value, cursor + start);
          const textIntro = continued
            ? undefined
            : intro?.kind === "rise"
              ? { ...intro, distance: size * RISE_LINES }
              : intro;
          texts.push({
            id: `s${scene.index}-${shot.order}-c${i + 1}`,
            startMs: cursor + start,
            durationMs: leavesAt(i) - start,
            text: value,
            ...animateLayer(
              knots,
              { ...bases[i]!, scale: 1 },
              start,
              leavesAt(i),
              textIntro,
            ),
            style: {
              size,
              bold: true,
              font: face,
              // On a plate: dark words on paper, whatever is behind.
              // (No paper plate: the title's outline keeps it readable on any picture.)
              ...drawnText(true, darkBackdrop, media.text),
            },
            maxWidth,
            align: listLines.has(i) ? "left" : media.text.align,
            origin: { sceneIndex: scene.index, shotOrder: shot.order },
          });
          if (textIntro) {
            freshTexts.add(texts.at(-1)!);
            noteWords(texts.at(-1)!, value, cursor - shotFrom);
          }
          shotTexts.set(`c${i + 1}`, {
            clip: texts.at(-1)!,
            base: { ...bases[i]!, scale: 1 },
            from: start,
            to: leavesAt(i),
            intro: textIntro,
          });
          continue;
        }
        const capcutIntro =
          fresh && !walkIn
            ? asset.type === "graphic"
              ? textIntroRef
              : revealIntroRef
            : null;
        const loop = spriteModeOf(asset);
        const layer = layerOf(i);
        // Beats of one action share the time after this one comes on, in order.
        const beat = beatOf(asset);
        const beats =
          beat?.k === 1
            ? laterBeats.filter((r) => beatOf(r.asset)!.n === beat.n)
            : [];
        const start = appearAt(i);
        const beatMs = Math.floor((durationMs - start) / (beats.length + 1));
        const end = beats.length > 0 ? start + beatMs : leavesAt(i);
        // A change shown frame by frame ("14 → 13 → 12") is a reveal: it holds its first frame
        // until the voice says the new value — never before ("À không, 12 người").
        const target =
          loop !== "loop" && media.paths.length > 1
            ? changeTarget(asset.description)
            : null;
        // …and a sheet whose LAST frame shows words the voice reads out lands on that frame as they are read: it holds
        // its first frame, then plays so its last frame arrives on the words (the scroll happens while the line before
        // is said, never ahead of the reveal).
        const quote =
          !target && loop !== "loop" && media.paths.length > 1
            ? lastFrameQuote(asset.description)
            : null;
        const said = target || quote ? speechText(narration).split(" ") : [];
        const k = target
          ? said.indexOf(speechText(target))
          : quote
            ? quoteSaidIndex(said, quote)
            : -1;
        const revealAt =
          k >= 0 ? saidAt(said.slice(k, k + 2).join(" "), start) : null;
        const playFrom =
          revealAt !== null && quote
            ? Math.max(
                start + 300,
                revealAt - recipe.sprite.frameMs * media.paths.length,
              )
            : revealAt;
        if (
          revealAt !== null &&
          playFrom !== null &&
          revealAt > start + 300 &&
          revealAt < end - 300
        ) {
          pushLayer(
            `s${scene.index}-${shot.order}-c${i + 1}h`,
            { ...media, paths: [media.paths[0]!] },
            layer,
            "cutout",
            "contain",
            bases[i]!,
            start,
            "once",
            intro,
            capcutIntro,
            playFrom,
            true,
          );
          pushLayer(
            `s${scene.index}-${shot.order}-c${i + 1}`,
            media,
            layer,
            "cutout",
            "contain",
            bases[i]!,
            playFrom,
            loop,
            undefined,
            null,
            end,
          );
          fixedHere(
            "TIM_REVEAL_ANCHORED",
            quote
              ? `Khung cuối (chữ "${quote.slice(0, 40)}") hiện đúng lúc lời đọc "${said.slice(k, k + 2).join(" ")}", không lộ trước: ${asset.description.slice(0, 50)}`
              : `Giữ khung đầu tới khi lời nói "${said.slice(k, k + 2).join(" ")}": ${asset.description.slice(0, 50)}`,
          );
        } else {
          pushLayer(
            `s${scene.index}-${shot.order}-c${i + 1}`,
            media,
            layer,
            "cutout",
            "contain",
            bases[i]!,
            start,
            loop,
            intro,
            capcutIntro,
            end,
            beats.length > 0,
          );
        }
        beats
          .sort((a, b) => beatOf(a.asset)!.k - beatOf(b.asset)!.k)
          .forEach((next, j) => {
            const from = start + beatMs * (j + 1);
            const to = j === beats.length - 1 ? durationMs : from + beatMs;
            // The same body size as the beat before — matched on the typical drawing, not the sheets' shared boxes.
            // (On screen: a picture's height at scale 1 as fitted, times the body's share of it.)
            const body = (m: Media) =>
              halfExtents({ ...IDENTITY_TRANSFORM, scale: 1 }, m, canvas).hh *
              (m.subjectShare ?? 1);
            const base = fitInside(
              {
                ...bases[i]!,
                scale: (bases[i]!.scale * body(media)) / body(next.media),
              },
              next.media,
              canvas,
            );
            // Standing on (or cut at) the same line as the beat before: its bottom stays put, so no strip of
            // background opens under a body that changes height between two sheets.
            const bottom =
              bases[i]!.y + halfExtents(bases[i]!, media, canvas).hh;
            pushLayer(
              `s${scene.index}-${shot.order}-c${i + 1}b${j + 2}`,
              next.media,
              layer,
              "cutout",
              "contain",
              grounded[i]
                ? {
                    ...base,
                    y:
                      Math.round(
                        (bottom - halfExtents(base, next.media, canvas).hh) *
                          10000,
                      ) / 10000,
                  }
                : base,
              from,
              spriteModeOf(next.asset),
              undefined,
              null,
              to,
              j < beats.length - 1,
            );
          });
        // A sound for what comes on: what it is (a notification → "ting"), else
        // the recipe's reveal sound for elements popping in after the cut. A
        // one-off animation (a phone lighting up) sounds when it lands — its last frame.
        if (
          !planned &&
          recipe.sfx.enabled &&
          !carried &&
          !held[i] &&
          !isCharacter(asset)
        ) {
          // What it is decides what it means (a notification pings, a card is paper); a small icon
          // with no meaning of its own gets at most a soft pop.
          const smart = recipe.sfx.smart ? soundOfAsset(asset) : null;
          const meaning =
            smart ??
            (fresh &&
            recipe.sfx.reveal &&
            !tagOf(asset) &&
            iconLike({ asset, media })
              ? pop()
              : null);
          const landsAt =
            smart && loop !== "loop" && media.paths.length > 1
              ? (spriteSchedule(
                  media.paths.length,
                  start,
                  durationMs,
                  recipe.sprite.frameMs,
                  false,
                ).at(-1)?.from ?? start)
              : start;
          if (meaning || fresh) {
            sfxEvents.push({
              atMs: cursor + landsAt,
              kind: "appear",
              meaning,
              about: asset.description.slice(0, 140),
              sceneIndex: scene.index,
              priority: smart ? 2 : 0,
            });
          }
        }
      }
      /** Stickers set beside a line of text: they stay with it. */
      const besideStickers = new Set<number>();
      // ---- stickers & key words (from "enrich shots"): pop in beside the speaker, one after another ----
      // A reaction or punchline (the face, a deadpan look at the camera) gets nothing beside it.
      const reaction = reactionShot(scene.index, shot);
      // (A reaction gets no icon, but its key word may pop up — a long one on a bare frame looks empty.)
      // …but not on a close-up, where the face already fills the frame.
      const callouts =
        cutouts.some((c) => c.asset.type === "graphic") ||
        (reaction &&
          (shot.shotSize === "closeUp" || shot.shotSize === "extremeCloseUp"))
          ? []
          : (shot.callouts ?? []);
      const stickers: {
        media: Media;
        label: string;
        placement?: string;
        key: string;
      }[] = [];
      // What's on screen already: this shot's pictures and everything the scene showed before.
      const shownSubjects = [
        ...sceneSubjects,
        ...cutouts.filter(isProp).map((c) => c.asset.description),
      ];
      // Room left beside the speaker: a shot already full of pictures and lines gets no extra stickers.
      // One idea, one picture: a sticker only where the shot has at most one of its own.
      const room = reaction
        ? 0
        : Math.min(
            MAX_STICKERS_PER_SHOT,
            Math.max(
              0,
              MAX_ITEMS_PER_SHOT -
                cutouts.filter((c) => !isCharacter(c.asset)).length,
            ),
          );
      for (const sticker of shot.stickers ?? []) {
        if (stickers.length >= room) break;
        // A sticker of something already there (the scene's own "lock" cutout) would pop in as a duplicate.
        if (
          shownSubjects.some((subject) => sameSubject(sticker.label, subject))
        )
          continue;
        // …or one that just popped in a moment ago, in this scene or the one before.
        if (
          recentStickers.some(
            (r) =>
              cursor - r.atMs < STICKER_REPEAT_MS &&
              sameSubject(sticker.label, r.label),
          )
        )
          continue;
        shownSubjects.push(sticker.label);
        const cell = await stickerOf(
          sticker.sheetAssetId,
          sticker.cell,
          scene.index,
        );
        if (cell) {
          stickers.push({
            media: {
              paths: [cell.path],
              width: cell.width,
              height: cell.height,
            },
            label: sticker.label,
            placement: sticker.placement,
            key: stickerKey(
              scene.index,
              shot.order,
              sticker.sheetAssetId,
              sticker.cell,
            ),
          });
          recentStickers.push({ label: sticker.label, atMs: cursor });
        }
      }
      // A sticker set beside a line of text ("bên phải dòng “X”") sits right next to
      // it, an icon a bit taller than the line, and comes on with it.
      const besideOf = (placement: string | undefined, m: Media) => {
        const beside = placement ? parsePlacement(placement).beside : undefined;
        const ref = beside
          ? cutouts.findIndex((c) =>
              wordsOf(c.asset).includes(beside.words.toLowerCase()),
            )
          : -1;
        if (!beside || ref < 0) return null;
        const refBox = halfExtents(bases[ref]!, cutouts[ref]!.media, canvas);
        const height = Math.min(0.26, Math.max(0.1, refBox.hh * 1.8));
        const scale = placementScale(
          {
            x: 0,
            y: 0,
            size: height,
            axis: "height",
            sized: true,
            alignLeft: false,
          },
          m,
          canvas,
        );
        const box = halfExtents({ ...IDENTITY_TRANSFORM, scale }, m, canvas);
        const dir = beside.side === "left" ? -1 : 1;
        const base = fitInside(
          {
            ...IDENTITY_TRANSFORM,
            scale,
            x: bases[ref]!.x + dir * (refBox.hw + box.hw + 0.03),
            y: bases[ref]!.y,
          },
          m,
          canvas,
        );
        return { base, at: appearAt(ref) + 120 };
      };
      if (!carried && (stickers.length > 0 || callouts.length > 0)) {
        // The free side: away from the speaker (the shot's main subject); a centred speaker gets both sides.
        const speakerX = main >= 0 ? bases[main]!.x : 0;
        const side = speakerX > 0.05 ? -1 : speakerX < -0.05 ? 1 : 0;
        const textSide = side === 0 ? -1 : side;
        const W = canvas.width;
        const H = canvas.height;
        // A key word's box, in pixels, for keeping stickers off it.
        const calloutBoxes = callouts.map((text) => {
          // Capitals in the chunky title face: wider than plain text.
          const lineW =
            textWidth(text.toLocaleUpperCase("vi")) *
            1.1 *
            CALLOUT_STYLE.size *
            H;
          const lines = Math.max(1, Math.ceil(lineW / (CALLOUT_MAX_WIDTH * W)));
          return {
            width: Math.min(lineW, CALLOUT_MAX_WIDTH * W),
            height: lines * 1.3 * CALLOUT_STYLE.size * H,
          };
        });
        const calloutBases = calloutBoxes.map((box, k) => {
          const halfH = box.height / H;
          const halfW = box.width / W;
          const x = Math.max(
            -0.95 + halfW,
            Math.min(0.95 - halfW, textSide * 0.5),
          );
          return {
            ...IDENTITY_TRANSFORM,
            x,
            y: TITLE_SAFE_TOP + halfH + k * 0.25,
            scale: 1 / Math.min(W / box.width, H / box.height),
          };
        });
        // Only a symbol (⚠, ✓…) sits beside its line of words; any other picture is laid out with the rest.
        const besides = stickers.map(({ media: m, placement, label, key }) => {
          const tag = tagging.elements.get(key);
          return (tag ? tag.role === "symbol" : TEXT_SYMBOL.test(label))
            ? besideOf(placement, m)
            : null;
        });
        besides.forEach((b, k) => b && besideStickers.add(k));
        const free = stickers.filter((_, k) => !besides[k]);
        const stickerBases = stickers.map(({ media: m }, index) => {
          const beside = besides[index];
          if (beside) return beside.base;
          const k = free.indexOf(stickers[index]!);
          const n = free.length;
          const scale = Math.min(
            placementScale(
              {
                x: 0,
                y: 0,
                size: STICKER_HEIGHT,
                axis: "height",
                sized: true,
                alignLeft: false,
              },
              m,
              canvas,
            ),
            placementScale(
              {
                x: 0,
                y: 0,
                size: STICKER_WIDTH,
                axis: "width",
                sized: true,
                alignLeft: false,
              },
              m,
              canvas,
            ),
          );
          const column = side === 0 ? (k % 2 === 0 ? -1 : 1) : side;
          const row = side === 0 ? Math.floor(k / 2) : k;
          const rows = side === 0 ? Math.ceil(n / 2) : n;
          const y = rows === 1 ? 0.2 : -0.2 + (row * 0.75) / (rows - 1);
          const x =
            column * 0.6 +
            (side === 0 ? 0 : (k % 2 === 0 ? -0.08 : 0.08) * column);
          return fitInside(
            {
              ...IDENTITY_TRANSFORM,
              x,
              y,
              scale,
              rotation: STICKER_TILT[k % STICKER_TILT.length]!,
            },
            m,
            canvas,
          );
        });
        const placedAll = avoidOverlap(
          [
            ...cutouts.map(({ media: m }, i) => ({
              base: bases[i]!,
              size: m,
              pinned: true,
            })),
            ...calloutBoxes.map((box, k) => ({
              base: calloutBases[k]!,
              size: box,
              pinned: true,
            })),
            ...stickers.map(({ media: m }, k) => ({
              base: stickerBases[k]!,
              size: m,
              pinned: Boolean(besides[k]),
            })),
          ],
          canvas,
        ).slice(cutouts.length + calloutBoxes.length);
        // Key words come on early; stickers follow, spread over the shot.
        const textAt = Math.min(300, Math.round(durationMs * 0.1));
        callouts.forEach((text, k) => {
          const from = saidAt(text) ?? textAt + k * 400;
          if (from >= durationMs - 300) return;
          const calloutIntro = isContinued(
            text.toLocaleUpperCase("vi"),
            cursor + from,
          )
            ? undefined
            : textIntroOf(CALLOUT_STYLE.size);
          texts.push({
            id: `s${scene.index}-${shot.order}-t${k + 1}`,
            startMs: cursor + from,
            durationMs: durationMs - from,
            // Key words read like the video's titles: all caps.
            // Too long for one line in its box: broken by meaning, not wrapped mid-phrase.
            text: (() => {
              const upper = text.toLocaleUpperCase("vi");
              const width =
                (textWidth(upper) *
                  faceWidthOf(fonts.title) *
                  CALLOUT_STYLE.size *
                  canvas.height) /
                canvas.width;
              return width > CALLOUT_MAX_WIDTH
                ? balancedLines(upper, 2)
                : upper;
            })(),
            ...animateLayer(
              knots,
              { ...calloutBases[k]!, scale: 1 },
              0,
              durationMs - from,
              calloutIntro,
            ),
            style: {
              ...CALLOUT_STYLE,
              font: fonts.title,
              ...drawnText(true, darkBackdrop),
            },
            maxWidth: CALLOUT_MAX_WIDTH,
            origin: { sceneIndex: scene.index, shotOrder: shot.order },
          });
          if (calloutIntro) {
            freshTexts.add(texts.at(-1)!);
            noteWords(texts.at(-1)!, text, cursor - shotFrom);
          }
          shotTexts.set(`t${k + 1}`, {
            clip: texts.at(-1)!,
            base: { ...calloutBases[k]!, scale: 1 },
            from: 0,
            to: durationMs - from,
            intro: calloutIntro,
          });
        });
        const first = Math.max(500, Math.round(durationMs * 0.18));
        const last = Math.round(durationMs * 0.8);
        const nextLayer = cutouts.length + 1 + (insert ? 1 : 0);
        stickers.forEach(({ media: m }, k) => {
          const j = free.indexOf(stickers[k]!);
          const at =
            besides[k]?.at ??
            saidAt(stickers[k]!.label) ??
            (free.length === 1
              ? first
              : first + Math.round(((last - first) * j) / (free.length - 1)));
          if (at >= durationMs - 200) return;
          if (!planned && recipe.sfx.enabled) {
            // What it is decides the sound (a lock clicks, a heart is warm), else a soft pop.
            const smart = recipe.sfx.smart
              ? soundOfSticker(stickers[k]!.key, stickers[k]!.label)
              : null;
            sfxEvents.push({
              atMs: cursor + at,
              kind: "appear",
              meaning: smart ?? pop(),
              about: stickers[k]!.label,
              sceneIndex: scene.index,
              priority: smart ? 2 : 0,
            });
          }
          pushLayer(
            `s${scene.index}-${shot.order}-k${k + 1}`,
            m,
            nextLayer + k,
            "cutout",
            "contain",
            placedAll[k]!,
            at,
            "once",
            introOf(
              recipe.reveal.animation === "none"
                ? "pop"
                : recipe.reveal.animation,
              recipe.reveal.durationMs || 160,
            ),
            revealIntroRef,
          );
        });
      }
      // ---- the content zone: one tidy layout instead of each thing where its own note put it ----
      // Left alone: anything placed against something particular, a list, what the last shot
      // showed, a piece lined up on its subject, and big pictures that are the shot's backdrop.
      if (main >= 0 && isCharacter(cutouts[main]!.asset) && !carried) {
        const id = (suffix: string) =>
          `s${scene.index}-${shot.order}-${suffix}`;
        /** Placed next to another picture of this shot (named in its placement by two of its words). */
        const nextToSibling = (i: number) => {
          const placement = (
            cutouts[i]!.asset.placement ?? ""
          ).toLocaleLowerCase("vi");
          return cutouts.some(({ asset, media }, j) => {
            if (j === i || media.text || isCharacter(asset)) return false;
            const words = subjectWords(
              asset.description.replace(SPRITE_PREFIX, ""),
            ).slice(0, 4);
            return words
              .slice(0, -1)
              .some((word, k) => placement.includes(`${word} ${words[k + 1]}`));
          });
        };
        const fixed = (i: number) =>
          // Laid out by Claude by the house rules (a box): placed exactly there, not laid out again here.
          Boolean(
            shotBoxes.get(cutouts[i]!.asset.id) ?? screenBox(cutouts[i]!.asset),
          ) ||
          isCharacter(cutouts[i]!.asset) ||
          // Shown in the shot before: words stay put; a picture joins this shot's layout (sizes even).
          (held[i] &&
            (Boolean(cutouts[i]!.media.text) || !iconLike(cutouts[i]!))) ||
          // (Words set "under" or "beside" another picture follow the house layout — that picture moved too.)
          (pinned[i] && !cutouts[i]!.media.text) ||
          listLines.has(i) ||
          iconLine.has(i) ||
          aligned.has(i) ||
          // (Words that would once have had a paper plate follow the house text layout: no plates now.)
          (plated.has(i) && !cutouts[i]!.media.text) ||
          isPhoto(cutouts[i]!.asset) ||
          [...shotLayers.keys()].some((key) =>
            key.startsWith(`${id(`c${i + 1}`)}b`),
          ) ||
          // Set against something particular — unless that's another picture of the shot
          // ("cạnh địa cầu"): then the two are one group, laid out together.
          (flag(cutouts[i]!.asset, "relational", () =>
            RELATIONAL_PLACEMENT.test(cutouts[i]!.asset.placement ?? ""),
          ) &&
            !nextToSibling(i) &&
            tagOf(cutouts[i]!.asset)?.role !== "symbol" &&
            !(tagOf(cutouts[i]!.asset) && iconLike(cutouts[i]!))) ||
          screenArea(bases[i]!, cutouts[i]!.media, canvas) > BACKDROP_AREA;
        const pictures: {
          layer: LaidLayer;
          about: string;
          tag?: ElementTag;
        }[] = [];
        const titles: {
          text: NonNullable<ReturnType<typeof shotTexts.get>>;
        }[] = [];
        cutouts.forEach((_, i) => {
          if (fixed(i)) return;
          const layer = shotLayers.get(id(`c${i + 1}`));
          const text = shotTexts.get(`c${i + 1}`);
          if (layer)
            pictures.push({
              layer,
              about: cutouts[i]!.asset.description,
              tag: tagOf(cutouts[i]!.asset),
            });
          else if (text) titles.push({ text });
        });
        for (const [key, layer] of shotLayers) {
          const k = /-k(\d+)$/.exec(key);
          const sticker = k ? stickers[Number(k[1]) - 1] : undefined;
          if (k && !besideStickers.has(Number(k[1]) - 1))
            pictures.push({
              layer,
              about: sticker?.label ?? "",
              tag: sticker ? tagging.elements.get(sticker.key) : undefined,
            });
        }
        for (const [key, text] of shotTexts)
          if (key.startsWith("t")) titles.push({ text });
        // ---- the layout, by the house rules (learned from the user's own fixes in CapCut) ----
        //  · no picture: the presenter centred, presenting, the words popping up;
        //  · one hero picture: the presenter on one side (the side that has them facing into the
        //    frame; else the right), the picture big in the other part, centred in its free area —
        //    or, beside a centred presenter, balanced by their expressive graphics on the other side;
        //  · two: the presenter centred, the two flanking them, same height;
        //  · three or more: symmetric — split either side of a centred presenter, or a grid over the
        //    free part beside one in a corner (a close bust, or one facing/pointing hard one way);
        //  · expressive graphics (bubbles, ?/!, faces) round the head: one centred above it, two either
        //    side, more on an arc;
        //  · a symbol that goes with a line of words (⚠ by "LƯU Ý") sits right after the words;
        //  · words: titles top-centre (over the content part in a split layout); one main block at a
        //    time — a heading carried on from the shot before becomes a small tilted badge by the
        //    head, a carried sentence goes;
        //  · pictures fill their free area (no big empty spaces) and never overlap.
        // A presenter cut at a side edge stays on it; one held by something else in the shot stays put.
        const speakerMedia = cutouts[main]!.media;
        const drawnCut =
          speakerMedia.cut?.left || speakerMedia.cut?.right
            ? 0
            : await straightSideOf(speakerMedia);
        const cutSide = speakerMedia.cut?.left
          ? -1
          : speakerMedia.cut?.right
            ? 1
            : drawnCut;
        const isExpressive = (p: (typeof pictures)[number]) =>
          p.tag
            ? p.tag.role === "expressive"
            : EXPRESSIVE.test(p.about) && !OTHERS_WORDS.test(p.about);
        const isSymbol = (p: (typeof pictures)[number]) =>
          p.tag ? p.tag.role === "symbol" : TEXT_SYMBOL.test(p.about);
        const firstOn = (l: LaidLayer) => l.clips[0]?.from ?? 0;
        // Only one symbol goes with the words; several are a set of pictures (laid out as heroes).
        const symbols =
          pictures.filter(isSymbol).length === 1
            ? pictures.filter(isSymbol)
            : [];
        const expressive = pictures
          .filter((p) => !symbols.includes(p) && isExpressive(p))
          .map((p) => p.layer);
        const heroes = pictures
          .filter((p) => !symbols.includes(p) && !isExpressive(p))
          .map((p) => p.layer)
          .sort((a, b) => firstOn(a) - firstOn(b));
        // One sign and one short heading with nothing else to show (⚠ with "LƯU Ý"): the sign is the
        // picture — big, on the free side — and the heading sits just over the presenter's head.
        const wordsOf = (text: string) =>
          text.replace(/\s+/g, " ").trim().split(" ").length;
        const headingOverHead =
          symbols.length === 1 &&
          heroes.length === 0 &&
          expressive.length === 0 &&
          titles.length === 1 &&
          wordsOf(titles[0]!.text.clip.text) <= SHORT_TITLE_WORDS;
        if (headingOverHead) {
          heroes.push(symbols.splice(0)[0]!.layer);
          fixedHere(
            "LAY_SIGN_HERO",
            "Ký hiệu đi một mình với tiêu đề ngắn: ký hiệu to ở phía trống, tiêu đề trên đầu người dẫn.",
          );
        }
        // A presenter filling one side (a close-up at an edge) with no picture beside them: their
        // thought/feeling graphics fill the free side instead of sitting small by the head.
        // (Otherwise — even beside a presenter at a side — they arc round the head.)
        if (
          heroes.length === 0 &&
          expressive.length > 0 &&
          tagOf(cutouts[main]!.asset)?.framing === "closeup"
        ) {
          heroes.push(...expressive.splice(0));
        }
        const otherFixed = cutouts.some(
          (c, i) =>
            i !== main && !c.media.text && !isCharacter(c.asset) && fixed(i),
        );
        /** Where each picture is really drawn inside its file: sizes and centres go by the drawing, not the file. */
        const drawnOf = new Map<
          LaidLayer,
          { left: number; right: number; top: number; bottom: number }
        >();
        for (const p of pictures)
          drawnOf.set(p.layer, await drawnBoxOf(p.layer.media));
        const tails = new Map<LaidLayer, -1 | 0 | 1>();
        for (const layer of expressive)
          tails.set(
            layer,
            await tailSide(
              layer.media.paths[0]!,
              layer.media.width,
              layer.media.height,
            ),
          );
        // Beside a centred presenter, the expressive side is the one their tail points from:
        // a tail pointing left sits right of the presenter (and the hero picture takes the left).
        const firstTail =
          expressive.map((l) => tails.get(l) ?? 0).find((t) => t !== 0) ?? 0;
        const expressiveSide: -1 | 1 =
          firstTail > 0 ? -1 : firstTail < 0 ? 1 : -1;
        const tagged = tagOf(cutouts[main]!.asset)?.facing;
        const facing = tagged
          ? tagged === "left"
            ? -1
            : tagged === "right"
              ? 1
              : 0
          : await facingOf(speakerMedia);
        const e0 = halfExtents(bases[main]!, speakerMedia, canvas);
        const closeBust = speakerMedia.cutBottom === true && e0.hw > 0.28;
        const awaySide = (facing === 0 ? 1 : -facing) as -1 | 1;
        const wanted: -1 | 0 | 1 =
          heroes.length === 0 || heroes.length === 2
            ? 0
            : heroes.length === 1
              ? expressive.length > 0 && facing === 0
                ? 0
                : awaySide
              : closeBust || facing !== 0
                ? awaySide
                : 0;
        // (A big close presenter moves only to the middle — beside things there's no room for them.)
        // Cut straight down one side (drawn in the picture): on that edge of the frame, the cut on it.
        const drawn = await drawnBoxOf(speakerMedia);
        const cutToEdge = drawnCut !== 0 && !otherFixed && !crowd.has(main);
        if (
          cutToEdge ||
          (!pinned[main] &&
            cutSide === 0 &&
            !otherFixed &&
            !crowd.has(main) &&
            (wanted === 0 || e0.hw <= MAX_MOVABLE_SPEAKER_HW))
        ) {
          // Flush: the drawn cut (not the picture's transparent margin) on the frame's edge.
          const x = cutToEdge
            ? drawnCut > 0
              ? 1.005 - (2 * drawn.right - 1) * e0.hw
              : -1.005 - (2 * drawn.left - 1) * e0.hw
            : wanted === 0
              ? 0
              : wanted *
                (closeBust && heroes.length >= 3
                  ? 0.97 - e0.hw
                  : Math.min(SIDE_X, SAFE_X - e0.hw));
          if (Math.abs(x - bases[main]!.x) > 0.01) {
            const key = id(`c${main + 1}`);
            for (const [layerId, layer] of shotLayers) {
              if (layerId !== key && !layerId.startsWith(`${key}b`)) continue;
              const base = { ...layer.base, x };
              layer.base = base;
              const breathing = personKnots(base, layer.media, layerId);
              for (const { clip, from, to, first } of layer.clips) {
                const moved = animateLayer(
                  breathing,
                  base,
                  from,
                  to,
                  first && !layer.capcutIntro ? layer.intro : undefined,
                );
                clip.transform = moved.transform;
                if (moved.keyframes) clip.keyframes = moved.keyframes;
                else delete clip.keyframes;
              }
            }
            bases[main] = { ...bases[main]!, x };
          }
          if (cutToEdge) flush.set(main, drawnCut > 0 ? 1 : -1);
          fixedHere(
            "LAY_PRESENTER",
            cutToEdge
              ? `Người dẫn bị cắt dọc: áp sát mép ${drawnCut > 0 ? "phải" : "trái"}.`
              : wanted === 0
                ? `Người dẫn ở giữa (${heroes.length} hình chính).`
                : `Người dẫn ${wanted > 0 ? "bên phải" : "bên trái"}${facing ? " (quay mặt/chỉ vào khung)" : ""}, ${heroes.length} hình chính bên kia.`,
          );
        }
        const sp = halfExtents(bases[main]!, speakerMedia, canvas);
        const sx = bases[main]!.x;
        const where = Math.abs(sx) < 0.12 ? 0 : Math.sign(sx);
        const leftZone = {
          from: -SAFE_X,
          to: Math.min(0, sx) - (where >= 0 ? sp.hw : 0) - ITEM_GAP,
        };
        const rightZone = {
          from: Math.max(0, sx) + (where <= 0 ? sp.hw : 0) + ITEM_GAP,
          to: SAFE_X,
        };
        if (where > 0) leftZone.to = sx - sp.hw - ITEM_GAP;
        if (where < 0) rightZone.from = sx + sp.hw + ITEM_GAP;
        /** Beside a presenter at one side: the rest of the frame. */
        const contentZone = where > 0 ? leftZone : where < 0 ? rightZone : null;

        const move = (layer: LaidLayer, base: ClipTransform) => {
          layer.base = base;
          for (const { clip, from, to, first } of layer.clips) {
            const moved = animateLayer(
              knots,
              base,
              from,
              to,
              first && !layer.capcutIntro ? layer.intro : undefined,
            );
            clip.transform = moved.transform;
            if (moved.keyframes) clip.keyframes = moved.keyframes;
            else delete clip.keyframes;
          }
        };
        type Words = NonNullable<ReturnType<typeof shotTexts.get>>;
        const moveText = (text: Words, base: ClipTransform) => {
          text.base = base;
          const moved = animateLayer(
            knots,
            base,
            text.from,
            text.to,
            text.intro,
          );
          text.clip.transform = moved.transform;
          if (moved.keyframes) text.clip.keyframes = moved.keyframes;
          else delete text.clip.keyframes;
        };
        const textHw = (clip: TextClip, scale = 1) =>
          Math.min(
            clip.maxWidth,
            (Math.max(
              ...clip.text
                .split(/\r?\n/)
                .map((line) => textWidth(line) * faceWidthOf(clip.style.font)),
            ) *
              clip.style.size *
              canvas.height) /
              canvas.width,
          ) * scale;
        const textHh = (clip: TextClip, scale = 1) =>
          clip.text.split(/\r?\n/).length * clip.style.size * 1.1 * scale;

        // ---- words: one main block; titles top-centre ----
        const badges: Words[] = [];
        const freshWords =
          titles.length > 0 ||
          cutouts.some(
            ({ media }, i) =>
              media.text && !held[i] && shotTexts.has(`c${i + 1}`),
          );
        if (freshWords) {
          cutouts.forEach(({ asset, media }, i) => {
            if (!media.text || !held[i]) return;
            const entry = shotTexts.get(`c${i + 1}`);
            if (!entry) return;
            // (A heading as the script wrote it — every word on screen is in capitals now.)
            if (isHeadingText(asset.text?.trim() || entry.clip.text)) {
              badges.push(entry);
              return;
            }
            const at = texts.indexOf(entry.clip);
            if (at >= 0) texts.splice(at, 1);
            shotTexts.delete(`c${i + 1}`);
            freshTexts.delete(entry.clip);
            textWords.delete(entry.clip);
            fixedHere(
              "TXT_ONE_BLOCK",
              `Bỏ chữ cũ còn sót khi có chữ mới: "${entry.clip.text.slice(0, 40)}"`,
            );
          });
        }
        const titleX =
          contentZone && heroes.length > 0
            ? (contentZone.from + contentZone.to) / 2
            : 0;
        let wordsBottom = TITLE_SAFE_TOP;
        titles.forEach(({ text }) => {
          const hw = textHw(text.clip);
          const hh = textHh(text.clip);
          const short =
            text.clip.text.replace(/s+/g, " ").trim().split(" ").length <=
            SHORT_TITLE_WORDS;
          const x = Math.max(
            -0.96 + hw,
            Math.min(0.96 - hw, short ? 0 : titleX),
          );
          moveText(text, { ...text.base, x, y: wordsBottom + hh, rotation: 0 });
          wordsBottom += 2 * hh + 0.04;
        });
        // A symbol that goes with the words: right after the first title, text-sized; the pair centred.
        const unitOf = (layer: LaidLayer) =>
          halfExtents({ ...IDENTITY_TRANSFORM, scale: 1 }, layer.media, canvas);
        /**
         * A picture fitted in a cell by what's drawn (two icons in files with different transparent
         * margins come out the same size): its drawn half-size, and (ofx, ofy) where the drawing's
         * middle sits from the file's middle at scale 1 — a placed box is the drawing's.
         */
        const fitCell = (layer: LaidLayer, hwMax: number, hhMax: number) => {
          const unit = unitOf(layer);
          const d = drawnOf.get(layer) ?? {
            left: 0,
            right: 1,
            top: 0,
            bottom: 1,
          };
          const vw = Math.max(0.01, unit.hw * (d.right - d.left));
          const vh = Math.max(0.01, unit.hh * (d.bottom - d.top));
          const scale = Math.max(0.01, Math.min(hhMax / vh, hwMax / vw));
          return {
            scale,
            hw: vw * scale,
            hh: vh * scale,
            ofx: unit.hw * (d.left + d.right - 1),
            ofy: unit.hh * (d.top + d.bottom - 1),
          };
        };
        type Fit = ReturnType<typeof fitCell>;
        /** Several pictures made one size to the eye: the same drawn area (a wide handshake isn't bigger than a square pillow). */
        const evenOut = (fits: Fit[]): Fit[] => {
          const size = Math.min(
            ...fits.map((fit) => Math.sqrt(fit.hw * fit.hh)),
          );
          return fits.map((fit) => {
            const r = size / Math.sqrt(fit.hw * fit.hh);
            return {
              ...fit,
              scale: fit.scale * r,
              hw: fit.hw * r,
              hh: fit.hh * r,
            };
          });
        };
        /** A layer's base putting its drawing's middle at (x, y). */
        const drawnAt = (
          layer: LaidLayer,
          x: number,
          y: number,
          scale: number,
          rotation: number,
          ofx = 0,
          ofy = 0,
        ): ClipTransform => ({
          ...layer.base,
          x: x - ofx * scale,
          y: y - ofy * scale,
          scale,
          rotation,
        });
        const lead = titles[0]?.text;
        for (const symbol of symbols) {
          if (!lead) {
            expressive.push(symbol.layer);
            continue;
          }
          const hw = textHw(lead.clip);
          const fit = fitCell(symbol.layer, 0.12, lead.clip.style.size * 0.9);
          const shift = fit.hw + 0.0125;
          moveText(lead, { ...lead.base, x: lead.base.x - shift });
          move(
            symbol.layer,
            drawnAt(
              symbol.layer,
              lead.base.x + hw + 0.025 + fit.hw,
              lead.base.y,
              fit.scale,
              0,
              fit.ofx,
              fit.ofy,
            ),
          );
          fixedHere(
            "LAY_SYMBOL_INLINE",
            `Ký hiệu đi liền chữ: ${symbol.about.slice(0, 40)}`,
          );
        }
        // A heading carried on from the shot before: a small tilted badge just above the head.
        const headTop = bases[main]!.y - sp.hh + 2 * drawn.top * sp.hh;
        if (headingOverHead) {
          const words = titles[0]!.text;
          const hw = textHw(words.clip);
          const hh = textHh(words.clip);
          moveText(words, {
            ...words.base,
            x: Math.max(-0.94 + hw, Math.min(0.94 - hw, sx)),
            y: Math.max(TITLE_SAFE_TOP + hh, headTop - hh - 0.02),
            rotation: 0,
          });
          // The top is free again for the picture.
          wordsBottom = TITLE_SAFE_TOP;
        }
        const wordBoxes = () =>
          [...shotTexts.values()]
            .filter((t) => !badges.includes(t))
            .map((t) => ({
              x: t.base.x,
              y: t.base.y,
              hw: textHw(t.clip, t.base.scale || 1),
              hh: textHh(t.clip, t.base.scale || 1),
            }));
        badges.forEach((badge, k) => {
          const scale = 0.75;
          const hw = textHw(badge.clip, scale);
          const hh = textHh(badge.clip, scale);
          const taken = wordBoxes();
          const clear = (x: number, y: number) =>
            taken.every(
              (o) =>
                Math.abs(x - o.x) >= hw + o.hw + 0.03 ||
                Math.abs(y - o.y) >= hh + o.hh + 0.03,
            );
          const inward = where > 0 ? -1 : 1;
          // Close over the head (a hair's gap), sliding aside before rising.
          const spots = [0, 0.12, 0.24, -0.12, 0.36].flatMap((dx) =>
            [0, 0.04, -0.06, -0.12].map((dy) => ({
              x: Math.max(-0.94 + hw, Math.min(0.94 - hw, sx + inward * dx)),
              y: Math.max(
                TITLE_SAFE_TOP + hh,
                headTop - hh - 0.012 - k * 2.2 * hh + dy,
              ),
            })),
          );
          const spot = spots.find((p) => clear(p.x, p.y)) ?? spots[0]!;
          moveText(badge, {
            ...badge.base,
            x: spot.x,
            y: spot.y,
            scale,
            rotation: k % 2 ? -15 : 15,
          });
          badgeClips.add(badge.clip);
          fixedHere(
            "TXT_HEADING_BADGE",
            `Tiêu đề lặp lại thành nhãn nghiêng cạnh đầu: "${badge.clip.text}"`,
          );
        });

        // ---- what's taken: the presenter, what's held in place, every line of words ----
        type Box = { x: number; y: number; hw: number; hh: number };
        const blocked: Box[] = [
          { x: sx, y: bases[main]!.y, hw: sp.hw * 0.85, hh: sp.hh },
        ];
        cutouts.forEach(({ media }, i) => {
          if (i === main || media.text || !fixed(i)) return;
          const e = halfExtents(bases[i]!, media, canvas);
          blocked.push({ x: bases[i]!.x, y: bases[i]!.y, hw: e.hw, hh: e.hh });
        });
        for (const text of shotTexts.values()) {
          const scale = text.base.scale || 1;
          blocked.push({
            x: text.base.x,
            y: text.base.y,
            hw: textHw(text.clip, scale),
            hh: textHh(text.clip, scale),
          });
        }
        for (const symbol of symbols)
          if (lead)
            blocked.push({
              x: symbol.layer.base.x,
              y: symbol.layer.base.y,
              ...unitOf(symbol.layer),
              hw: unitOf(symbol.layer).hw * symbol.layer.base.scale,
              hh: unitOf(symbol.layer).hh * symbol.layer.base.scale,
            });
        // Clear by at least 3% of the frame (never against a head, a hand or the words).
        const hits = (b: Box) =>
          blocked.some(
            (o) =>
              Math.abs(b.x - o.x) < b.hw + o.hw + ITEM_GAP &&
              Math.abs(b.y - o.y) < b.hh + o.hh + ITEM_GAP,
          );
        /** Places a group, sliding it within the safe area (then a little smaller) until it touches nothing. */
        const placeGroup = (
          boxes: (Box & {
            layer: LaidLayer;
            scale: number;
            rotation: number;
            ofx?: number;
            ofy?: number;
          })[],
          label: string,
        ): boolean => {
          if (boxes.length === 0) return true;
          const cx = boxes.reduce((sum, b) => sum + b.x, 0) / boxes.length;
          const cy = boxes.reduce((sum, b) => sum + b.y, 0) / boxes.length;
          for (const k of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
            for (const dy of [0, 0.06, -0.06, 0.12, -0.12, 0.2]) {
              for (const dx of [0, 0.08, -0.08, 0.16, -0.16]) {
                const moved = boxes.map((b) => ({
                  ...b,
                  x: cx + (b.x - cx) * k + dx,
                  y: cy + (b.y - cy) * k + dy,
                  hw: b.hw * k,
                  hh: b.hh * k,
                  scale: b.scale * k,
                }));
                const inside = moved.every(
                  (b) =>
                    b.y - b.hh >= TITLE_SAFE_TOP &&
                    b.y + b.hh <= SUBTITLE_BAND_TOP &&
                    Math.abs(b.x) + b.hw <= 0.96,
                );
                if (inside && !moved.some(hits)) {
                  for (const b of moved) {
                    blocked.push(b);
                    move(
                      b.layer,
                      drawnAt(
                        b.layer,
                        b.x,
                        b.y,
                        b.scale,
                        b.rotation,
                        b.ofx,
                        b.ofy,
                      ),
                    );
                  }
                  if (k < 1 || dx !== 0 || dy !== 0) {
                    diag({
                      ruleId: "LAY_GROUP_REFIT",
                      severity: "info",
                      sceneIndex: scene.index,
                      shotOrder: shot.order,
                      message: `${label}: dời${k < 1 ? `, thu còn ${Math.round(k * 100)}%` : ""} để không chồng lấn.`,
                      owner: "builder",
                      autoFixed: true,
                    });
                  }
                  return true;
                }
              }
            }
          }
          for (const b of boxes) {
            blocked.push(b);
            move(
              b.layer,
              drawnAt(b.layer, b.x, b.y, b.scale, b.rotation, b.ofx, b.ofy),
            );
          }
          diag({
            ruleId: "GEO_CRITICAL_OCCLUDED",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `${label}: không tìm được chỗ trống hoàn toàn — kiểm tra chồng lấn.`,
            owner: "builder",
          });
          return false;
        };

        // ---- hero pictures: big, filling their free area, symmetric ----
        const yTop = wordsBottom + 0.02;
        const yBot = SUBTITLE_BAND_TOP - 0.02;
        const yMid = (yTop + yBot) / 2;
        const band = Math.max(0.12, (yBot - yTop) / 2);
        const centre = (z: { from: number; to: number }) => (z.from + z.to) / 2;
        const widthOf = (z: { from: number; to: number }) =>
          Math.max(0.1, z.to - z.from);
        type Placed = Box & {
          layer: LaidLayer;
          scale: number;
          rotation: number;
          ofx?: number;
          ofy?: number;
        };
        const at = (
          layer: LaidLayer,
          x: number,
          y: number,
          fit: Fit,
        ): Placed => ({ layer, x, y, ...fit, rotation: 0 });
        if (heroes.length === 1) {
          const zone =
            contentZone ??
            (expressive.length > 0 && expressiveSide > 0
              ? leftZone
              : rightZone);
          const big = contentZone !== null;
          const fit = fitCell(
            heroes[0]!,
            Math.min(big ? HERO_HW : FLANK_HW, widthOf(zone) / 2 - 0.02),
            Math.min(big ? HERO_HH : FLANK_HH, band),
          );
          placeGroup([at(heroes[0]!, centre(zone), yMid, fit)], "Hình chính");
        } else if (heroes.length === 2) {
          const zones = contentZone
            ? [
                {
                  from: contentZone.from,
                  to: centre(contentZone) - ITEM_GAP / 2,
                },
                {
                  from: centre(contentZone) + ITEM_GAP / 2,
                  to: contentZone.to,
                },
              ]
            : [leftZone, rightZone];
          // Same height both sides.
          const fits = heroes.map((h, k) =>
            fitCell(
              h,
              Math.min(FLANK_HW, widthOf(zones[k]!) / 2 - 0.02),
              Math.min(FLANK_HH, band),
            ),
          );
          const even = evenOut(fits);
          placeGroup(
            heroes.map((h, k) => at(h, centre(zones[k]!), yMid, even[k]!)),
            "Hai hình đối xứng",
          );
        } else if (heroes.length >= 3) {
          let group: Placed[];
          if (contentZone) {
            const cols = heroes.length <= 4 ? 2 : 3;
            const rows = Math.ceil(heroes.length / cols);
            const cw = widthOf(contentZone) / cols;
            const ch = (yBot - yTop) / rows;
            // One size for all (the same height), a real gap between them, the grid as tight as its
            // pictures and centred in the free part; a short last row centred under the others.
            const fits = heroes.map((h) =>
              fitCell(
                h,
                Math.min(GRID_HW, cw / 2 - GRID_GAP / 2),
                Math.min(GRID_HH, ch / 2 - GRID_GAP / 2),
              ),
            );
            const even = evenOut(fits);
            const cellW = Math.max(...even.map((fit) => fit.hw)) * 2 + GRID_GAP;
            const cellH = Math.max(...even.map((fit) => fit.hh)) * 2 + GRID_GAP;
            group = heroes.map((h, n) => {
              const row = Math.floor(n / cols);
              const inRow = Math.min(cols, heroes.length - row * cols);
              return at(
                h,
                centre(contentZone) + ((n % cols) - (inRow - 1) / 2) * cellW,
                yMid + (row - (rows - 1) / 2) * cellH,
                even[n]!,
              );
            });
          } else {
            const leftCount = Math.ceil(heroes.length / 2);
            // One size to the eye for all of them, either side.
            const even = evenOut(
              heroes.map((h, n) => {
                const zone = n < leftCount ? leftZone : rightZone;
                const count =
                  n < leftCount ? leftCount : heroes.length - leftCount;
                return fitCell(
                  h,
                  Math.min(GRID_HW, widthOf(zone) / 2 - GRID_GAP / 2),
                  Math.min(GRID_HH, (yBot - yTop) / count / 2 - GRID_GAP / 2),
                );
              }),
            );
            const sameHh = Math.max(...even.map((fit) => fit.hh));
            group = heroes.map((h, n) => {
              const onLeft = n < leftCount;
              const count = onLeft ? leftCount : heroes.length - leftCount;
              const row = onLeft ? n : n - leftCount;
              const zone = onLeft ? leftZone : rightZone;
              const ch = (yBot - yTop) / count;
              const cellH = sameHh * 2 + GRID_GAP;
              return at(
                h,
                centre(zone),
                yMid + (row - (count - 1) / 2) * Math.min(ch, cellH),
                even[n]!,
              );
            });
          }
          placeGroup(group, "Nhóm hình đối xứng");
          // Said one after another: the one being said stands out, those before step back (dim).
          heroes.forEach((layer, n) => {
            const next = heroes[n + 1]?.clips[0]?.from;
            if (next === undefined) return;
            for (const c of layer.clips) {
              if (c.to <= next) continue;
              const rel = Math.max(0, next - c.from);
              const kept = (c.clip.keyframes ?? []).filter(
                (k) => k.opacity === undefined || k.atMs < rel,
              );
              const hasStart = kept.some((k) => k.opacity !== undefined);
              c.clip.keyframes = [
                ...kept,
                ...(hasStart
                  ? []
                  : [{ atMs: 0, opacity: c.clip.transform.opacity }]),
                ...(rel > 0 ? [{ atMs: rel, opacity: 1 }] : []),
                {
                  atMs: Math.min(c.to - c.from, rel + DIM_MS),
                  opacity: DIM_OPACITY,
                },
              ].sort((a, b) => a.atMs - b.atMs);
            }
          });
        }

        // ---- expressive graphics round the head ----
        if (expressive.length > 0) {
          const head = { x: sx, y: headTop + Math.min(0.18, sp.hh * 0.3) };
          // Beside a centred presenter with one hero picture: they balance it on the other side.
          const balancing = heroes.length === 1 && where === 0;
          // Beside a presenter at one side: round the head on its inner side — except a bubble whose
          // tail points out of the frame, which goes on the head's outer side so its tail points at it
          // (never mirrored: that would turn its ? or ! backwards).
          const slots = new Map<
            LaidLayer,
            { k: number; m: number; outer: boolean }
          >();
          {
            const outer = expressive.filter(
              (l) => where !== 0 && (tails.get(l) ?? 0) === -where,
            );
            const inner = expressive.filter((l) => !outer.includes(l));
            outer.forEach((l, k) =>
              slots.set(l, { k, m: outer.length, outer: true }),
            );
            inner.forEach((l, k) =>
              slots.set(l, { k, m: inner.length, outer: false }),
            );
          }
          const spots = (
            fit: { hw: number; hh: number },
            n: number,
            count: number,
            layer: LaidLayer,
          ): Box[] => {
            // One alone: right on top of the head, close.
            if (count === 1 && !balancing)
              return [
                {
                  x: head.x,
                  y: headTop - fit.hh - 0.01,
                  hw: fit.hw,
                  hh: fit.hh,
                },
              ];
            if (balancing) {
              const ch = (yBot - yTop) / count;
              return [
                {
                  x: centre(expressiveSide > 0 ? rightZone : leftZone),
                  y: count === 1 ? head.y : yTop + (n + 0.5) * ch,
                  hw: fit.hw,
                  hh: fit.hh,
                },
              ];
            }
            if (where !== 0) {
              // Towards the middle of the frame: above the head, then round its inner side.
              const slot = slots.get(layer)!;
              const deg = slot.outer
                ? 90 - where * (35 + 25 * slot.k)
                : 90 +
                  where *
                    (slot.m === 1 ? 25 : 10 + (75 * slot.k) / (slot.m - 1));
              const a = (deg * Math.PI) / 180;
              return [
                {
                  x: head.x + (sp.hw * 0.45 + fit.hw) * Math.cos(a),
                  y: head.y - (0.2 + fit.hh) * Math.sin(a),
                  hw: fit.hw,
                  hh: fit.hh,
                },
              ];
            }
            if (count === 2) {
              const d = n === 0 ? -1 : 1;
              return [
                {
                  x: head.x + d * (sp.hw * 0.7 + fit.hw + 0.02),
                  y: head.y - 0.06,
                  hw: fit.hw,
                  hh: fit.hh,
                },
              ];
            }
            const deg = 150 - (120 * n) / (count - 1);
            const a = (deg * Math.PI) / 180;
            return [
              {
                x: head.x + (sp.hw * 0.5 + fit.hw + 0.04) * Math.cos(a),
                y: head.y - (0.2 + fit.hh) * Math.sin(a),
                hw: fit.hw,
                hh: fit.hh,
              },
            ];
          };
          // What they keep off: the head itself (not the presenter's whole box) and everything else taken.
          const headH = Math.min(
            0.34,
            (bases[main]!.y + sp.hh - headTop) * 0.32,
          );
          const headBox: Box = {
            x: sx,
            y: headTop + headH / 2,
            hw: Math.min(sp.hw * 0.5, 0.18),
            hh: headH / 2,
          };
          const around = [headBox, ...blocked.slice(1)];
          // (Right on the head is the point: no margin from it, a little from everything else.)
          const hitsAround = (b: Box) =>
            around.some((o) => {
              const gap = o === headBox ? 0 : 0.02;
              return (
                Math.abs(b.x - o.x) < b.hw + o.hw + gap &&
                Math.abs(b.y - o.y) < b.hh + o.hh + gap
              );
            });
          const clampBox = (b: Box): Box => ({
            ...b,
            x: Math.max(-0.94 + b.hw, Math.min(0.94 - b.hw, b.x)),
            y: Math.max(
              TITLE_SAFE_TOP + b.hh,
              Math.min(SUBTITLE_BAND_TOP - b.hh, b.y),
            ),
          });
          expressive.forEach((layer, n) => {
            const fit = balancing
              ? fitCell(
                  layer,
                  Math.min(
                    0.26,
                    widthOf(expressiveSide > 0 ? rightZone : leftZone) / 2 -
                      0.02,
                  ),
                  EXPRESSIVE_BALANCE_HH,
                )
              : fitCell(layer, 0.14, EXPRESSIVE_HH);
            let box = clampBox(spots(fit, n, expressive.length, layer)[0]!);
            // Its tail points at the head: a bubble on the wrong side of the head goes to the other side.
            const tail = tails.get(layer) ?? 0;
            if (
              tail !== 0 &&
              Math.abs(box.x - head.x) > 0.02 &&
              Math.sign(head.x - box.x) !== tail
            ) {
              const mirrored = clampBox({ ...box, x: 2 * head.x - box.x });
              if (!hitsAround(mirrored)) box = mirrored;
            }
            // Taken (a title above the head, a picture): round the head on an arc — on the side its tail
            // points at the head from (higher up rather than the wrong side) — then a little smaller, until
            // free. It's never dropped: what the presenter feels is the point.
            const tailOk = (b: Box) =>
              tail === 0 ||
              Math.abs(b.x - head.x) <= 0.02 ||
              Math.sign(head.x - b.x) === tail;
            let scale = fit.scale;
            if (hitsAround(box)) {
              let found = false;
              // Smaller where it is first (its bottom kept: one over the head stays right on it)…
              for (const k of [0.85, 0.7]) {
                const inPlace = clampBox({
                  x: box.x,
                  y: box.y + box.hh - fit.hh * k,
                  hw: fit.hw * k,
                  hh: fit.hh * k,
                });
                if (!hitsAround(inPlace)) {
                  box = inPlace;
                  scale = fit.scale * k;
                  found = true;
                  break;
                }
              }
              // …then round the head on an arc.
              if (!found)
                search: for (const k of [1, 0.8, 0.65]) {
                  for (const grow of [0, 0.1, 0.2, 0.3]) {
                    for (let step = 0; step < 18; step++) {
                      const deg =
                        90 + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 10;
                      const a = (deg * Math.PI) / 180;
                      const b = clampBox({
                        x:
                          head.x +
                          (sp.hw * 0.45 + fit.hw * k + 0.03 + grow) *
                            Math.cos(a),
                        y: head.y - (0.2 + fit.hh * k + grow) * Math.sin(a),
                        hw: fit.hw * k,
                        hh: fit.hh * k,
                      });
                      if (!hitsAround(b) && tailOk(b)) {
                        box = b;
                        scale = fit.scale * k;
                        found = true;
                        break search;
                      }
                    }
                  }
                }
              if (!found) {
                box = { ...box, hw: fit.hw * 0.65, hh: fit.hh * 0.65 };
                scale = fit.scale * 0.65;
                diag({
                  ruleId: "LAY_EXPRESSIVE_CROWDED",
                  severity: "warning",
                  sceneIndex: scene.index,
                  shotOrder: shot.order,
                  message:
                    "Hình biểu cảm không còn chỗ trống quanh đầu — đặt sát đầu, thu nhỏ; kiểm tra chồng lấn.",
                  owner: "builder",
                });
              }
            }
            blocked.push(box);
            around.push(box);
            move(
              layer,
              drawnAt(
                layer,
                box.x,
                box.y,
                scale,
                ARC_TILT[n % ARC_TILT.length]!,
                fit.ofx,
                fit.ofy,
              ),
            );
          });
        }
      } else if (!carried) {
        // No presenter: a symbol (a pictogram for the words) still sits right after its heading, text-sized.
        const heading = [...shotTexts.values()].find(({ clip }) =>
          isHeadingText(clip.text),
        );
        if (heading) {
          const words = heading.clip;
          const hw =
            Math.min(
              words.maxWidth,
              (Math.max(
                ...words.text
                  .split(/\r?\n/)
                  .map(
                    (line) => textWidth(line) * faceWidthOf(words.style.font),
                  ),
              ) *
                words.style.size *
                canvas.height) /
                canvas.width,
            ) * (heading.base.scale || 1);
          cutouts.forEach(({ asset, media }, i) => {
            if (
              media.text ||
              tagOf(asset)?.role !== "symbol" ||
              cutouts.filter((o) => tagOf(o.asset)?.role === "symbol")
                .length !== 1
            )
              return;
            const layer = shotLayers.get(
              "s" + scene.index + "-" + shot.order + "-c" + (i + 1),
            );
            if (!layer) return;
            const unit = halfExtents(
              { ...IDENTITY_TRANSFORM, scale: 1 },
              layer.media,
              canvas,
            );
            const scale = Math.min(
              (words.style.size * 0.9) / unit.hh,
              0.12 / unit.hw,
            );
            const shift = unit.hw * scale + 0.0125;
            const textBase = { ...heading.base, x: heading.base.x - shift };
            heading.base = textBase;
            const movedText = animateLayer(
              knots,
              textBase,
              heading.from,
              heading.to,
              heading.intro,
            );
            words.transform = movedText.transform;
            if (movedText.keyframes) words.keyframes = movedText.keyframes;
            else delete words.keyframes;
            const base = {
              ...layer.base,
              x: textBase.x + hw + 0.025 + unit.hw * scale,
              y: textBase.y,
              scale,
              rotation: 0,
            };
            layer.base = base;
            for (const { clip, from, to, first } of layer.clips) {
              const moved = animateLayer(
                knots,
                base,
                from,
                to,
                first && !layer.capcutIntro ? layer.intro : undefined,
              );
              clip.transform = moved.transform;
              if (moved.keyframes) clip.keyframes = moved.keyframes;
              else delete clip.keyframes;
            }
            bases[i] = base;
            fixedHere(
              "LAY_SYMBOL_INLINE",
              "Ký hiệu đi liền chữ: " + asset.description.slice(0, 40),
            );
          });
        }
      }
      // Every line of words whole inside the frame: slid in from the edge, and a little smaller if it's
      // wider than the frame (capitals and a bigger size can push a label set at a side out of it).
      for (const words of shotTexts.values()) {
        const { clip } = words;
        const scale = words.base.scale || 1;
        const lines = clip.text.split(/\r?\n/);
        let hw =
          ((Math.max(
            ...lines.map(
              (line) => textWidth(line) * faceWidthOf(clip.style.font),
            ),
          ) *
            clip.style.size *
            canvas.height) /
            canvas.width) *
          scale;
        let next = words.base;
        if (hw > SAFE_X) {
          next = { ...next, scale: (scale * SAFE_X) / hw };
          hw = SAFE_X;
        }
        const x = Math.max(-0.96 + hw, Math.min(0.96 - hw, next.x));
        if (next === words.base && Math.abs(x - next.x) < 0.005) continue;
        next = { ...next, x };
        words.base = next;
        const moved = animateLayer(
          knots,
          next,
          words.from,
          words.to,
          words.intro,
        );
        clip.transform = moved.transform;
        if (moved.keyframes) clip.keyframes = moved.keyframes;
        else delete clip.keyframes;
        fixedHere(
          "TXT_INSIDE_FRAME",
          "Đưa chữ vào trọn trong khung: " +
            clip.text.replace(/\n/g, " ").slice(0, 40),
        );
      }
      // A heading above a person keeps clear of their head (§8.4), measured on the heading as laid
      // out (its real line breaks and size): the person keeps their feet (or the frame's bottom)
      // and gets shorter to fit under the words.
      cutouts.forEach(({ asset, media }, i) => {
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        if (!isCharacter(asset) || !layer) return;
        // (Laid out by numbers — Claude's box or a house rule's — the person keeps their size: what's pinned to them,
        // a blush on the face, stays on them.)
        if (shotBoxes.get(asset.id) ?? screenBox(asset)) return;
        const p = halfExtents(layer.base, media, canvas);
        const bottom = layer.base.y + p.hh;
        let limit = -Infinity;
        for (const { clip } of shotTexts.values()) {
          if (!isHeadingText(clip.text) || badgeClips.has(clip)) continue;
          const lines = clip.text.split(/\r?\n/);
          const hw = Math.min(
            clip.maxWidth,
            (Math.max(...lines.map(textWidth)) *
              faceWidthOf(clip.style.font) *
              clip.style.size *
              canvas.height) /
              canvas.width,
          );
          const textBottom =
            clip.transform.y + lines.length * clip.style.size * LINE_HEIGHT;
          if (
            Math.abs(clip.transform.x - layer.base.x) < hw + p.hw &&
            clip.transform.y < layer.base.y
          )
            limit = Math.max(limit, textBottom + HEADING_GAP);
        }
        if (layer.base.y - p.hh >= limit) return;
        const hh = (bottom - limit) / 2;
        if (hh < p.hh * 0.6) return;
        const base = {
          ...layer.base,
          scale: (layer.base.scale * hh) / p.hh,
          y: bottom - hh,
        };
        layer.base = base;
        const breathing = personKnots(
          base,
          media,
          `s${scene.index}-${shot.order}-c${i + 1}`,
        );
        for (const { clip, from, to, first } of layer.clips) {
          const moved = animateLayer(
            breathing,
            base,
            from,
            to,
            first && !layer.capcutIntro ? layer.intro : undefined,
          );
          clip.transform = moved.transform;
          if (moved.keyframes) clip.keyframes = moved.keyframes;
          else delete clip.keyframes;
        }
        bases[i] = base;
        fixedHere(
          "LAY_HEADING_CLEARANCE",
          `Thu người cho khỏi chạm tiêu đề: ${asset.description.slice(0, 40)}`,
        );
      });
      // A bubble's tail points at the one talking or thinking — mirrored when it points away.
      const speaker =
        main >= 0 && isCharacter(cutouts[main]!.asset) ? bases[main]! : null;
      if (speaker) {
        const bubbles = [
          ...cutouts.map(({ asset, media }, i) => ({
            about: asset.description,
            tag: tagOf(asset),
            media,
            prefix: `s${scene.index}-${shot.order}-c${i + 1}`,
          })),
          ...stickers.map(({ label, media, key }, k) => ({
            about: label,
            tag: tagging.elements.get(key),
            media,
            prefix: `s${scene.index}-${shot.order}-k${k + 1}`,
          })),
        ].filter(
          // (Never a feeling — its ?, ! or face would read backwards — nor words to read: those are placed by their tail instead.)
          (b) =>
            (b.tag
              ? b.tag.bubble && b.tag.role !== "expressive" && !b.tag.readable
              : BUBBLE.test(b.about)) &&
            !b.media.text &&
            b.media.paths.length > 0,
        );
        for (const bubble of bubbles) {
          const clips = visual.filter((c) =>
            c.id.startsWith(`${bubble.prefix}-`),
          );
          if (!clips.length) continue;
          const side = await tailSide(
            bubble.media.paths[0]!,
            bubble.media.width,
            bubble.media.height,
          );
          // The tail points at the speaker (whatever's said or thought, it comes from or at them).
          const toward = Math.sign(speaker.x - clips[0]!.transform.x);
          if (side !== 0 && toward !== 0 && side !== toward)
            for (const clip of clips)
              clip.flip = { ...clip.flip, horizontal: true };
        }
      }
      // RULE: a thing whose meaning is turning (a loading ring, a wheel, a fan) turns, steadily, all the time it's on.
      cutouts.forEach(({ asset, media }, i) => {
        if (media.text || !flag(asset, "spins", () => false)) return;
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        if (!layer) return;
        let from = 0;
        for (const { clip } of layer.clips) {
          const turns: NonNullable<VisualClip["keyframes"]> = [];
          const steps = Math.max(1, Math.ceil(clip.durationMs / SPIN_STEP_MS));
          for (let k = 0; k <= steps; k++) {
            const t = Math.round((clip.durationMs * k) / steps);
            turns.push({
              atMs: t,
              x: valueAt(clip, "x", t),
              y: valueAt(clip, "y", t),
              scale: valueAt(clip, "scale", t),
              opacity: valueAt(clip, "opacity", t),
              rotation: Math.round(((from + t) / SPIN_TURN_MS) * 360 * 10) / 10,
            });
          }
          from += clip.durationMs;
          clip.keyframes = turns;
        }
        fixedHere(
          "MOT_SPIN",
          `Xoay đều (vật đang quay): ${asset.description.slice(0, 60)}`,
        );
      });
      // Chaos (a phone ringing off the hook, messages flooding in): a small quick shake all the shot.
      const shake = (clip: VisualClip, seed: number) => {
        const steps = Math.floor(clip.durationMs / JITTER_STEP_MS);
        if (steps < 2) return;
        const frames: NonNullable<VisualClip["keyframes"]> = [];
        for (let k = 0; k <= steps; k++) {
          const t = Math.min(clip.durationMs, k * JITTER_STEP_MS);
          const wx = (((k + seed) % 4) - 1.5) / 1.5;
          const wy = (((k * 3 + seed) % 5) - 2) / 2;
          frames.push({
            atMs: t,
            x: valueAt(clip, "x", t) + JITTER_SHIFT * wx,
            y: valueAt(clip, "y", t) + JITTER_SHIFT * wy,
            scale: valueAt(clip, "scale", t),
            rotation:
              valueAt(clip, "rotation", t) +
              JITTER_DEG * ((k + seed) % 2 ? 1 : -1),
            opacity: valueAt(clip, "opacity", t),
          });
        }
        clip.keyframes = frames;
      };
      const shaking = [
        ...cutouts.map(({ asset, media }, i) => ({
          on: !media.text && flag(asset, "jitter", () => false),
          prefix: "s" + scene.index + "-" + shot.order + "-c" + (i + 1),
        })),
        ...stickers.map(({ key }, k) => ({
          on: tagging.elements.get(key)?.jitter === true,
          prefix: "s" + scene.index + "-" + shot.order + "-k" + (k + 1),
        })),
      ].filter((x) => x.on);
      shaking.forEach(({ prefix }, n) => {
        const layer = shotLayers.get(prefix);
        if (!layer) return;
        for (const { clip } of layer.clips) shake(clip, n * 2 + 1);
        fixedHere("MOT_JITTER", "Rung lắc (hỗn loạn): " + prefix);
      });
      // Pictures carried into the next shot keep where this shot's layout finally put them.
      laidBases.clear();
      cutouts.forEach(({ asset, media }, i) => {
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        if (layer && !media.text) laidBases.set(asset.id, layer.base);
      });
      // Words carried into the next shot keep where this shot's layout finally put them.
      cutouts.forEach(({ asset }, i) => {
        const words =
          asset.type === "graphic"
            ? asset.text
              ? normalizedWords(asset.text)
              : quotedText(asset.description)
            : null;
        const laid = shotTexts.get(`c${i + 1}`);
        if (words && laid && !badgeClips.has(laid.clip))
          shownText.set(words, { ...laid.base, scale: bases[i]!.scale });
      });
      // ---- checks on what the shot shows, through its motion (not only where things end up) ----
      cutouts.forEach(({ asset, media }, i) => {
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        const first = layer?.clips[0]?.clip;
        if (!first || !isCharacter(asset)) return;
        // A figure walking in starts beyond the edge by design.
        if (walkers.has(i)) {
          for (const { clip } of layer!.clips) clip.walking = true;
          return;
        }
        const cut = media.cut ?? {
          top: false,
          bottom: false,
          left: false,
          right: false,
        };
        const states = [
          first.transform,
          ...(first.keyframes ?? []).map((k) => ({ ...first.transform, ...k })),
        ];
        for (const state of states) {
          const e = halfExtents(state, media, canvas);
          const over = {
            top: -1 - (state.y - e.hh),
            left: -1 - (state.x - e.hw),
            right: state.x + e.hw - 1,
            bottom: state.y + e.hh - 1,
          };
          const sides: string[] = (["top", "left", "right"] as const).filter(
            (side) =>
              over[side] > 0.03 &&
              !cut[side] &&
              flush.get(i) !==
                (side === "left" ? -1 : side === "right" ? 1 : 0),
          );
          if (!media.cutBottom && !cut.bottom && over.bottom > 0.05)
            sides.push("bottom");
          if (sides.length === 0) continue;
          diag({
            ruleId: sides.includes("top")
              ? "GEO_FACE_CLIPPED"
              : "GEO_SUBJECT_CLIPPED",
            severity: sides.includes("top") ? "error" : "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            layerIds: [first.id],
            atMs: first.startMs,
            message: `${asset.description.slice(0, 50)} ra ngoài khung (${sides.join(", ")}) — ảnh gốc không cắt ở cạnh đó.`,
            owner: "builder",
          });
          break;
        }
      });
      // A face cropped in half by a close-up (cut at a side edge): a medium shot with a gentle push-in reads better.
      cutouts.forEach(({ asset, media }, i) => {
        if (
          !isCharacter(asset) ||
          !(shot.shotSize === "extremeCloseUp" || shot.shotSize === "closeUp")
        )
          return;
        if (!media.cut?.left && !media.cut?.right) return;
        diag({
          ruleId: "LAY_HALF_FACE",
          severity: "warning",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          layerIds: [`s${scene.index}-${shot.order}-c${i + 1}-1`],
          message: `Cận cắt nửa mặt — dùng trung cảnh rồi đẩy máy 8–10%: ${asset.description.slice(0, 50)}`,
          owner: "scene-prompt",
        });
      });
      // A reaction is the face alone: no heading, no item beside it.
      if (
        reactionShot(scene.index, shot) &&
        [...shotTexts.values()].some(({ clip }) => isHeadingText(clip.text))
      ) {
        diag({
          ruleId: "LAY_REACTION_CLEAR",
          severity: "warning",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message:
            "Shot phản ứng/câu chốt có tiêu đề lớn — để mặt nhân vật làm việc đó.",
          owner: "scene-prompt",
        });
      }
      // Full-screen evidence (a screen, a chart, a diagram) has no small presenter in a corner.
      if (
        frame &&
        (readableAsset(frame.asset) ||
          diagramShot(scene.index, shot, [frame.asset]))
      ) {
        cutouts.forEach(({ asset, media }, i) => {
          const layer = shotLayers.get(
            `s${scene.index}-${shot.order}-c${i + 1}`,
          );
          if (!layer || !isPresenter(asset)) return;
          if (
            halfExtents(layer.base, media, canvas).hh * 2 <
            MIN_FIGURE_HEIGHT
          ) {
            diag({
              ruleId: "LAY_EVIDENCE_CLUTTER",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                "Màn hình/biểu đồ toàn khung có người dẫn nhỏ ở góc — bỏ người dẫn, để bằng chứng chiếm khung.",
              owner: "scene-prompt",
            });
          }
        });
      }
      // The same person twice in one shot (not two beats of one action).
      const people = new Map<string, string[]>();
      cutouts.forEach(({ asset }, i) => {
        if (asset.type === "graphic" || isGroup(asset)) return;
        const who = mainNameOf(asset.description);
        if (who)
          people.set(who, [
            ...(people.get(who) ?? []),
            `s${scene.index}-${shot.order}-c${i + 1}`,
          ]);
      });
      for (const [who, ids] of people) {
        if (ids.length > 1) {
          diag({
            ruleId: "LAY_ENTITY_DUPLICATE",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            layerIds: ids,
            message: `"${who}" có ${ids.length} hình trong cùng shot.`,
            owner: "scene-prompt",
          });
        }
      }
      // Words that won't fit: more than two lines, or past the frame's edge.
      for (const text of shotTexts.values()) {
        const { size } = text.clip.style;
        const maxPx = text.clip.maxWidth * canvas.width;
        const widths = text.clip.text
          .split(/\r?\n/)
          .map(
            (line) =>
              textWidth(line) *
              faceWidthOf(text.clip.style.font) *
              size *
              canvas.height,
          );
        const lines = widths.reduce(
          (n, w) => n + Math.max(1, Math.ceil(w / maxPx)),
          0,
        );
        const hw = Math.min(maxPx, Math.max(...widths)) / canvas.width;
        const { x, y } = text.clip.transform;
        const outside =
          x - hw < -0.99 ||
          x + hw > 0.99 ||
          y - lines * size < -0.99 ||
          y + lines * size > 0.99;
        // More lines than written means it wraps on its own.
        if (lines > text.clip.text.split(/\r?\n/).length || outside) {
          diag({
            ruleId: "TXT_OVERFLOW",
            severity: outside ? "error" : "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            layerIds: [text.clip.id],
            message: `"${text.clip.text.slice(0, 40)}" ${outside ? "ra ngoài khung" : `xuống ${lines} dòng`} (ước theo phông ${text.clip.style.font?.name ?? "mặc định"} — kiểm tra bản CapCut).`,
            owner: "builder",
          });
        }
      }
      sceneSubjects.push(
        ...cutouts.filter(isProp).map((c) => c.asset.description),
        ...stickers.map((s) => s.label),
      );

      // The person who leaves the frame as the shot ends walks out of it (skill shot-design §8: "rời khung, khung trống").
      // Done last, on what every pass before it laid down, so the exit follows the camera and the breathing.
      if (
        subjectAsset &&
        isCharacter(subjectAsset) &&
        !carried &&
        walkMs >= 400 &&
        exitsFrame(
          shot.shotSize,
          `${shot.subject} ${shot.purpose} ${subjectAsset.description}`,
        )
      ) {
        const n = cutouts.findIndex((c) => c.asset.id === subjectAsset.id);
        const layer =
          n >= 0
            ? shotLayers.get(`s${scene.index}-${shot.order}-c${n + 1}`)
            : undefined;
        if (
          layer &&
          layer.clips.length > 0 &&
          layer.clips.at(-1)!.to >= durationMs - 40
        ) {
          const hw = halfExtents(layer.base, layer.media, canvas).hw;
          const distance = walkDistance(layer.base.x, hw, shot.order);
          if (
            walkOutEnding(
              layer.clips.map((c) => c.clip),
              cursor + durationMs,
              walkMs,
              distance,
            ) > 0
          ) {
            for (const { clip } of layer.clips) clip.walking = true;
            fixedHere(
              "MOT_WALK_OUT",
              `${subjectAsset.description.slice(0, 50)} rời khung khi shot kết thúc (${walkMs} ms).`,
            );
          }
        }
      }

      cursor += durationMs;
    }

    // The voice in pieces around the silences put in at cuts.
    if (
      voiceFile &&
      voice &&
      gaps.some((g) => g.at > 0 && g.at < voice.durationMs)
    ) {
      const k = voiceClips.findIndex((c) => c.id === `vo-${scene.index}`);
      if (k >= 0) {
        const base = voiceClips[k]!;
        const cuts = [
          ...new Set(
            gaps
              .filter((g) => g.at > 0 && g.at < voice.durationMs)
              .map((g) => g.at),
          ),
        ].sort((a, b) => a - b);
        const pieces: AudioClip[] = [];
        let from = 0;
        for (const to of [...cuts, voice.durationMs]) {
          if (to - from >= MIN_CLIP_MS)
            pieces.push({
              ...base,
              id: `vo-${scene.index}${pieces.length ? `-${pieces.length + 1}` : ""}`,
              startMs: toTimeline(from),
              sourceStartMs: from,
              durationMs: to - from,
            });
          from = to;
        }
        voiceClips.splice(k, 1, ...pieces);
      }
    }
    // ---- subtitles: the narration, on the voice's pauses (or by length across a silent scene) ----
    const sceneMs = cursor - sceneStart;
    if (scene.narration === undefined) missingNarration++;
    // Every line is timed (where the voice speaks); the subtitles show them unless they're turned off.
    const lines = speechLines;
    // Over the voice when there is one (not the breath after it), else the whole scene.
    const spokenMs =
      voiceFile && voice ? voice.durationMs : cursor - sceneStart;
    // A short line ("Một tí.", "À không, 12 người.") keeps its own beat when the voice gives it
    // time; one that would flash by joins its neighbour.
    for (const done of settle) done();
    const cues = alignLines(lines, spokenMs, pauses).map(([from, to], i) => ({
      from,
      to,
      text: lines[i]!,
    }));
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i]!;
      if (c.to - c.from >= SHORT_CUE_MS || cues.length < 2) continue;
      const next = cues[i + 1];
      const prev = cues[i - 1];
      if (
        next &&
        c.text.length + 1 + next.text.length <= MAX_SUBTITLE_CHARS + 6
      ) {
        cues.splice(i, 2, {
          from: c.from,
          to: next.to,
          text: `${c.text} ${next.text}`,
        });
        i--;
      } else if (
        prev &&
        prev.text.length + 1 + c.text.length <= MAX_SUBTITLE_CHARS + 6
      ) {
        cues.splice(i - 1, 2, {
          from: prev.from,
          to: c.to,
          text: `${prev.text} ${c.text}`,
        });
        i -= 2;
      }
    }
    cues.forEach(({ from, to, text }, i) => {
      if (to > from) {
        const start =
          voiceFile && voice
            ? toTimeline(from)
            : sceneStart + voiceOffset + from;
        const stop =
          voiceFile && voice
            ? toTimeline(to, true)
            : sceneStart + voiceOffset + to;
        const cue: SubtitleCue = {
          id: `t${scene.index}-${i + 1}`,
          startMs: start,
          durationMs: Math.max(1, stop - start),
          text,
          origin: { sceneIndex: scene.index },
        };
        speech.push(cue);
        if (recipe.subtitles.enabled)
          subtitles.push({ ...cue, origin: { sceneIndex: scene.index } });
      }
    });

    scenes.push({
      sceneIndex: scene.index,
      startMs: sceneStart,
      durationMs: sceneMs,
      shots: shots.length,
      images: placed,
      imagesWanted: imageAssets.length,
      subtitles: recipe.subtitles.enabled ? lines.length : 0,
      ...(narration && !voiceFile ? { unvoiced: true as const } : {}),
    });
  }
  if (missingNarration > 0)
    warnings.push({ code: "noNarration", detail: String(missingNarration) });
  // The "nền ảnh thật" switch: how many of the backgrounds are real photos (and why fewer than half, if so).
  if (video.realBackgrounds) {
    const backgrounds = new Map<string, boolean>();
    for (const s of inRange) {
      for (const a of s.requiredAssets) {
        if (isBackgroundPicture(a))
          backgrounds.set(
            descriptionKey(a.drawnDescription ?? a.description),
            isRealBackground(a),
          );
      }
    }
    const real = [...backgrounds.values()].filter(Boolean).length;
    const share = backgrounds.size > 0 ? real / backgrounds.size : 0;
    diag({
      ruleId: "BG_REAL_SHARE",
      severity: "info",
      message: `Nền ảnh thật: ${real}/${backgrounds.size} nền (${Math.round(share * 100)}%) là ảnh thật.`,
      owner: "builder",
    });
    const target = realBackgroundShareOf(video.realBackgroundPercent);
    if (backgrounds.size >= 4 && target > 0 && share < target * 0.6) {
      diag({
        ruleId: "BG_REAL_FEW",
        severity: "info",
        message: `Ít ảnh thật hơn mục tiêu ${Math.round(target * 100)}%: chỉ nền nơi chốn cỡ toàn/trung cảnh (không người vẽ vào, không phải cận cảnh hay màn hình) mới đổi được; các nền khác vẫn vẽ.`,
        owner: "builder",
      });
    }
  }

  // The "item ảnh thật" switch: how many of the small items are real photos (objects with the background removed).
  if (video.realItems) {
    const { real, total } = realItemShare(inRange);
    diag({
      ruleId: "ITEM_REAL_SHARE",
      severity: "info",
      message: `Item ảnh thật: ${real}/${total} item (${Math.round((100 * real) / Math.max(1, total))}%) là ảnh thật tách nền.`,
      owner: "builder",
    });
  }

  return finishPlan({
    caller,
    admin,
    video,
    version,
    videoId,
    recipe,
    editSkill,
    canvas,
    fonts,
    media,
    visual,
    texts,
    subtitles,
    speech,
    scenes,
    voiceClips,
    pickedSfx,
    sfxEvents,
    transitions,
    effects,
    warnings,
    diagnostics,
    diag,
    freshTexts,
    textWords,
    cursor,
    unvoiced,
    beforeAssemble: () => checkPicturePace(visual, cursor, diag, diagramShots),
  });
}

/**
 * ---- pace: one idea a beat — a new picture holds long enough to be understood, and a stretch
 * never runs through more pictures than the eye can follow ----
 */
export function checkPicturePace(
  visual: VisualClip[],
  cursor: number,
  diag: Diag,
  diagramShots: ReadonlySet<string> = new Set(),
): void {
  const shotPictures: {
    atMs: number;
    mediaId: string;
    sceneIndex: number;
    shotOrder: number;
  }[] = [];
  for (const clip of visual) {
    const m = /^s(\d+)-(\d+)-bg-1$/.exec(clip.id);
    if (m)
      shotPictures.push({
        atMs: clip.startMs,
        mediaId: clip.mediaId,
        sceneIndex: Number(m[1]),
        shotOrder: Number(m[2]),
      });
  }
  shotPictures.sort((a, b) => a.atMs - b.atMs);
  const changes = shotPictures.filter(
    (p, i) => i === 0 || p.mediaId !== shotPictures[i - 1]!.mediaId,
  );
  changes.forEach((p, i) => {
    const held = (changes[i + 1]?.atMs ?? cursor) - p.atMs;
    // The same minimums the build holds pictures to: a diagram longer than a plain picture.
    const diagram = diagramShots.has(`${p.sceneIndex}-${p.shotOrder}`);
    const minimum = diagram ? DIAGRAM_MIN_MS : MIN_PICTURE_MS;
    if (held < minimum && i < changes.length - 1) {
      diag({
        ruleId: "VIS_TOO_FAST",
        severity: "warning",
        sceneIndex: p.sceneIndex,
        shotOrder: p.shotOrder,
        atMs: p.atMs,
        message: `${diagram ? "Sơ đồ" : "Hình"} chỉ giữ ${(held / 1000).toFixed(1).replace(".", ",")}s — chưa kịp hiểu đã chuyển (tối thiểu ${(minimum / 1000).toFixed(1).replace(".", ",")}s). Gộp với shot bên cạnh.`,
        owner: "scene-prompt",
      });
    }
  });
  let reportedUntil = -Infinity;
  for (const p of changes) {
    if (p.atMs < reportedUntil) continue;
    const inWindow = changes.filter(
      (q) => q.atMs >= p.atMs && q.atMs < p.atMs + DENSE_WINDOW_MS,
    );
    if (inWindow.length > DENSE_PICTURES) {
      reportedUntil = p.atMs + DENSE_WINDOW_MS;
      diag({
        ruleId: "VIS_TOO_DENSE",
        severity: "warning",
        sceneIndex: p.sceneIndex,
        atMs: p.atMs,
        message: `${inWindow.length} hình khác nhau trong ${DENSE_WINDOW_MS / 1000}s từ ${(p.atMs / 1000).toFixed(1)}s — người xem không theo kịp; rút còn 3–4 hình chính, bỏ hình không được lời đọc giải thích.`,
        owner: "scene-prompt",
      });
    }
  }
}
