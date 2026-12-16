import { listEditOps } from "./overrides-repo.js";
import { emitSceneLaid } from "./build-events.js";
import { namedIn } from "../../../shared/prompt-lock.js";
import { stripVoiceCues } from "../../../shared/voice-delivery.js";
import { endsOnFeeling } from "../../../shared/voice-rules.js";
import { spawn } from "node:child_process";
import type {
  EditLayoutTrace,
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
  isAmbient,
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
  PlannedSound,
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
import { pickedThumbnails, thumbnailKey } from "../assets/thumbnails.js";
import { PROP_WORDS, STAGE_PREFIX, ShotLedger } from "./layout-ledger.js";
import { declaredAfter, RULE_BY_ID } from "./rules/registry.js";
import { decideFacing } from "./shot-layout/facing.js";
import { decideBox } from "./shot-layout/decide.js";
import { HOLD_REACTION_MS, isHoldReaction } from "../../../shared/hold-reaction.js";
import { boxOfTransform, drawingBoxIn, boxWords as drawingBoxWords, DRAWING_TOLERANCE, offDrawing, pictureBoxFromDrawing, transformForBox, type FrameDrawing } from "./shot-layout/drawing.js";
import { againstBox, coverOf, LOCATE_WAY_PLANNED, ThumbnailLocator } from "./thumbnail-locate.js";
import { ambientBoxes } from "./ambient-boxes.js";
import { coverage, type Relation } from "./shot-layout/relations.js";
import { resolveShot } from "./shot-layout/resolve.js";
import { layContentZone } from "./shot-layout/content-zone.js";
import { applyHouseRules } from "./shot-layout/house-rules.js";
import { LABEL_BOTTOM_SHARE, PLAIN_FLOOR_BASE, SAFE_X_BASE, SUBTITLE_TOP_BASE } from "../../../shared/frame-zones.js";
import { listVoiceoverLines, sceneVoiceHash } from "../voiceover/narration.js";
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
  bottomCutKind,
  deskStripShare,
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
  contactShadow,
  checkerboardBackground,
} from "./sprites.js";
import { puppetFrames } from "./puppet.js";
import { CUT_IN_ZOOM, enlargedBy, cutInTransform, sameFraming } from "./cut-in.js";
import {
  isFaceSheet,
  mouthAt,
  puppetSlots,
  syllablesOf,
  type Mouth,
  type PuppetFace,
} from "../../../shared/puppet.js";
import { readPixels } from "./head-clearance.js";
import { shotsToKeep } from "./shot-trim.js";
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
import { isMorning } from "./ambience-situation.js";
import { finishPlan, type Diag } from "./finish-plan.js";
import type { PlanSetup } from "./plan-setup.js";
import { layerBoxesFor } from "./layer-boxes.js";
import { elementTagsFor, stickerKey } from "./element-tags.js";
import {
  APPEAR_MEANING,
  REACTION_MEANING,
  type SoundMeaning,
} from "./sound-library.js";
import { reportBuild } from "./fresh-build.js";
import { ENTRANCE_MAX_MS, entranceOf, toneOf } from "./entrances.js";
import { editOf } from "../image-tools/service.js";
import { fillersFor } from "./filler.js";
import { approvedScenesOf } from "./build-inputs.js";
import { isSurfacePart } from "../../../shared/image-tools.js";
import {
  cameraGainFor,
  composeKnots,
  crossfadeEndingAt,
  fadeOutEndingAt,
  WALK_MAX_SHARE,
  WALK_MS,
  walkOutEnding,
  wholeFrameLook,
  samePlace,
  cutInsteadOfMelt,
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
export interface PuppetMedia extends PuppetFace {
  /** `m<1–6>e<0|1>` → index in `Media.paths`. */
  frames: Record<string, number>;
}

export interface Media {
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
  /** A puppet body (`shared/puppet.ts`): `paths` are its mouth/eye states, `paths[0]` the body as drawn. */
  puppet?: PuppetMedia;
  /** A sprite sheet: its typical drawing's height as a share of the picture's (the shared box can be taller). */
  subjectShare?: number;
  /** Where each frame's own drawing lies in the picture (shares of it): a layer measured on its scene thumbnail is laid by it. */
  drawings?: (FrameDrawing | null)[];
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
export const CHAR_WIDTH = 0.55;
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
export const LINE_HEIGHT = 1.3;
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
export function speechPauses(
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

/** A silence the builder put in at least this long parts a subtitle line in two, and so does a pause of the take this long. */
const CUE_GAP_MS = 300;
const CUE_PAUSE_MS = 600;
/** How early a line may show before its first word is heard. */
const CUE_LEAD_MS = 60;

/**
 * RULE (V2 s1, 14/12/2026, "lời chưa đọc đã hiện phụ đề", "thấy 1 thông báo, câu này ở shot sau mà sao lại hiện
 * luôn"): a line shows when its words are heard. A line cut in the middle of a silence starts where the silence ends;
 * a silence inside a line (put in at a cut, or a long one of the take) parts the line at the clause mark nearest it,
 * and the second half waits for its own words. Times are the voice's own; `gaps` are the silences put into it.
 */
export function onVoiceCues(
  cues: { from: number; to: number; text: string }[],
  pauses: { startMs: number; endMs: number }[],
  gaps: { at: number; ms: number }[],
): { from: number; to: number; text: string; line: number; part: string }[] {
  const onset = (from: number, to: number) => {
    const pause = pauses.find((p) => from >= p.startMs - 150 && from < p.endMs);
    let at = pause ? Math.max(from, pause.endMs - CUE_LEAD_MS) : from;
    for (const g of gaps) if (g.at >= at - 250 && g.at <= at + 150) at = Math.max(at, g.at);
    return Math.min(at, Math.max(from, to - 200));
  };
  const silences = [
    ...gaps.filter((g) => g.ms >= CUE_GAP_MS).map((g) => ({ start: g.at, end: g.at })),
    ...pauses.filter((p) => p.endMs - p.startMs >= CUE_PAUSE_MS).map((p) => ({ start: p.startMs + CUE_LEAD_MS, end: p.endMs - CUE_LEAD_MS })),
  ].sort((a, b) => a.start - b.start);
  return cues.flatMap(({ from, to, text }, line) => {
    const parts: { from: number; to: number; text: string }[] = [];
    let rest = { from: onset(from, to), to, text };
    for (const silence of silences) {
      if (silence.start <= rest.from + 200 || silence.end >= rest.to - 200) continue;
      const share = (silence.start - rest.from) / (rest.to - rest.from);
      const marks = [...rest.text.matchAll(/[,;:.!?…]["”’'»)]*(?=\s)/g)].map((m) => m.index + m[0].length);
      const cut = marks.sort((a, b) => Math.abs(a / rest.text.length - share) - Math.abs(b / rest.text.length - share))[0];
      if (cut === undefined) continue;
      parts.push({ from: rest.from, to: silence.start, text: rest.text.slice(0, cut).trim() });
      rest = { from: onset(silence.end, rest.to), to: rest.to, text: rest.text.slice(cut).trim() };
    }
    parts.push(rest);
    return parts.map((part, n) => ({ ...part, line, part: n ? String.fromCharCode(97 + n) : "" }));
  });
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
      // A shout is short and still said ("WTF!!!!?", "Hả?!"): whole, it is found — or its big word came a second
      // late, spread over the shot as if nobody said it (14/12/2026).
      if (needle.length < 4 && !(n === words.length && isExclamation(phrase))) continue;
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
// (V4 27/11/2026, user: "text quá nhiều shadow": a 12% outline on a heavy face read as a dark smudge round the words.)
const OUTLINE_THICK = 0.065;
const OUTLINE_THIN = 0.04;
/** Faces already heavy: never bolded on top. */
const HEAVY_FACE = /black|bold|heavy|coiny|bungee|sansita/i;
/** A text rising into place travels about one line (in canvas units per unit of text size: 2 × 1.25 em × 1.07 × 0.9). */
const RISE_LINES = 2.4;
/** Anything that comes on in a shot stays at least this long (or half the shot) before the cut. */
const MIN_ON_SCREEN_MS = 1000;
/**
 * How dark the backdrop goes while illustrations are on over people (a black layer's opacity), how fast, and where it sits.
 * (0.32 → 0.4 on 27/11/2026, user: "cảnh này có item sao không làm nền tối focus cho nổi bật" — not yet measured in CapCut.)
 */
const BACKDROP_DIM_OPACITY = 0.4;
const DIM_IN_MS = 233;
const DIM_LAYER = 0.5;
/** A contact shadow is laid when the feet are above this (±1 units: the frame's bottom edge is 1) … */
const SHADOW_FEET_MAX = 0.97;
/** … for a figure at least this tall (half-height, ±1 units), this share of its half-width wide. */
const SHADOW_MIN_HH = 0.15;
const SHADOW_WIDTH = 0.6;
/** A mark laid over a picture (an X) comes on this long after that picture has finished coming on. */
const MARK_AFTER_MS = 300;
/** With no person on screen, the first picture/words called come on at most this long after the cut. */
const HERO_WAIT_MS = 150; // (400 → 150 on 28/11/2026: V33 s20/4 showed the bare room ~0.5–1 s before the phone came in.)
/**
 * How on-screen words may be said: their first line, else their last three or two words (a heading "CỦA MỖI NGƯỜI ĐỀU
 * CÔNG KHAI?" is said "của tất cả mọi người đều công khai" — only its end matches, V4 s11/2 27/11/2026).
 */
function wordPhrases(text: string): string[] {
  const first = text.split(/\r?\n/)[0]!.trim();
  const words = text.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return [
    first,
    ...(words.length > 3 ? [words.slice(-3).join(" ")] : []),
    ...(words.length > 2 ? [words.slice(-2).join(" ")] : []),
  ].filter((p) => p.length >= 4);
}
/**
 * A thing set IN the place (on the desk, on a shelf, held): it keeps its spot. An icon placed "beside the presenter's
 * head" is relational too, but it floats — it may be moved (V4 s13/2, 27/11/2026).
 */
const SET_IN_PLACE = /đặt (?:trên|cạnh|lên)|trên (?:mặt )?(?:bàn|kệ|sàn|ghế|giường|khay)|cầm|trong (?:tay|lòng bàn tay)|dựa vào/i;
export function setInPlace(asset: RequiredAsset): boolean {
  return SET_IN_PLACE.test(`${asset.description} ${asset.placement ?? ""}`);
}
/** Things a scene has only one of: drawn in the backdrop AND in a layer, they show twice (`AST_DUP_PROP`). */
const SINGULAR_PROPS: { name: string; re: RegExp; not?: RegExp }[] = [
  { name: "micro", re: /micro(?:phone)?/i },
  { name: "tai nghe", re: /tai nghe/i },
  { name: "laptop", re: /laptop|máy tính xách tay/i },
  // The desk: a sprite that draws its own desk edge over a backdrop that has the desk makes two desks, and the person sits
  // on the near edge, over the desk top (V4 s12/1, s15/1, 27/11/2026). "Mặt bàn vô hình" = the sprite draws none.
  { name: "bàn", re: /bàn\s+(?:gỗ|làm việc|thu âm|học)|mép\s+(?:trước\s+)?bàn|mặt\s+bàn|dải\s+bàn/i, not: /bàn\s+vô\s+hình|không\s+(?:vẽ\s+)?bàn/i },
];
/** What counts as an illustration laid over a scene (not a person, not a thing set in the place). */
const ILLUSTRATION_ROLES = new Set(["symbol", "expressive", "connector", "photo", "portrait", "unknownPortrait"]);
/** Shot sizes from the widest in. */
const SHOT_SIZES: string[] = ["wide", "medium", "closeUp", "extremeCloseUp"];
/** A word or two shouted or asked ("WTF!!!!?", "Hả?!") is the reaction itself, not a heading over the face. */
const isExclamation = (text: string) => /[?!]\s*$/.test(text.trim()) && text.trim().split(/\s+/).length <= 2;
/** A mark drawn to lie ON another picture: a cross, a tick, a circle round a detail, an arrow at something. */
export function isMarkDescription(description: string): boolean {
  return /^(?:item\s*:\s*)?(?:dấu\s+(?:x|gạch|tick|✓|✗|chéo)|dấu\s+x|vòng\s+(?:tròn\s+)?khoanh|khoanh\s+tròn|mũi\s+tên\s+(?:chỉ|trỏ))/iu.test(
    description.normalize("NFC").trim(),
  );
}
/** A backdrop of plain paper or a flat colour, by its words (a card, not a place). */
export const PAPER_BACKDROP = /^\s*(?:ảnh\s+)?nền\s+(?:giấy|màu)|texture\s+giấy|nền\s+giấy/i;
/** Roles that never dim the backdrop: feelings by a head, small signs beside words, links between pictures. */
const DIM_SKIP_ROLES = new Set(["expressive", "symbol", "connector"]);
/** In a story scene (people acting, no presenter) only evidence shown to the viewer dims it. */
const DIM_STORY_ROLES = new Set(["photo", "portrait", "unknownPortrait"]);
/** An element comes on this much (3 frames) before its word, so it's readable as the word lands. */
const SPOKEN_LEAD_MS = 100;
/** No shot is cut shorter than this when its cut moves to a pause. */
const MIN_SHOT_MS = 700;
/** A shot change moves to the nearest voice pause within half the shot's length (and this much at most). */
const CUT_TO_PAUSE_MS = 2000;
/** How far from the planned cut a sentence's end may be before a cut inside the sentence is taken (the shot is held). */
const CUT_TO_CLAUSE_MS = 4500;
/** A new scene in another place with no planned way in melts out of the one before over this long (`TRANS_SOFT_JOIN`). */
const SOFT_JOIN_MS = 170;
/** In a shot with no person, a picture this big (share of the frame) is the shot's subject: there from the cut. */
const SUBJECT_AREA = 0.1;
/** A label beside or under a picture: at most this share of the picture's height (`TXT_LABEL_UNDER_ITEM`)… */
export const LABEL_HEIGHT_SHARE = 0.32;
/** …and no wider than the picture or this (canvas x half-extent), and its half-height never below this (y units). */
export const LABEL_MIN_WIDTH = 0.16;
export const LABEL_MIN_HH = 0.05;
/** The space between a picture and its label under it (y units). */
export const LABEL_GAP = 0.03;
/** Two illustrations overlapping by more than this share of the smaller one are pushed apart, to this gap (x units). */
export const ITEMS_OVERLAP_SHARE = 0.06;
export const ITEMS_GAP = 0.04;
/** A label's bottom stays above this share of the frame's height (the subtitles sit at ~0.82). */
export const LABEL_MAX_BOTTOM = LABEL_BOTTOM_SHARE;
/** On-screen text ends above the subtitles' band (they sit at y ≈ 0.82). */
/** A layer of a shot laid out from its scene thumbnail further than this from its place there (share of the frame) is reported. */
const THUMBNAIL_OFF_SHARE = 0.08;
/** …or bigger/smaller than there by more than this share. */
const THUMBNAIL_SIZE_SHARE = 0.25;
export const SUBTITLE_BAND_TOP = SUBTITLE_TOP_BASE;
/** A picture to read reaching into the subtitle band by less than this share of its height is let be (its edge only). */
export const READABLE_OVERLAP_SHARE = 0.15;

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
export function subjectWords(text: string): string[] {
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
export const SPRITE_PREFIX = /^\s*sprite sheet[^:]*:\s*/i;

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
export async function tailSide(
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
export async function facingOf(
  media: {
    paths: string[];
    width: number;
    height: number;
  },
  /** Look only from this share of the picture's height down (a sitter's legs, not a head turned to talk). */
  fromY = 0,
  /** How far the mass must lean to count (lower: a weaker lean is still read). */
  lean0 = FACING_LEAN,
): Promise<-1 | 0 | 1> {
  const m = await alphaMask(media.paths.at(-1)!, media.width, media.height);
  if (!m) return 0;
  let left = m.w;
  let right = -1;
  let sum = 0;
  let n = 0;
  for (let y = Math.floor(m.h * fromY); y < m.h; y++)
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
  return lean > lean0 ? -1 : lean < -lean0 ? 1 : 0;
}

/**
 * Which way a seated person faces, read off how far their LOWER body (below ~60%) reaches left and right of the torso's
 * middle: the knees and feet stick out the way they face (-1 left, 1 right, 0 unclear). The mass of the lower half against the
 * outline's middle read only 0.036 for a man sitting on a stool with his knees pointing left — under the threshold, so he
 * was not mirrored (V4 s27/1, 28/11/2026: "nhân vật vẫn ngồi ngược").
 */
async function legsFacingOf(media: { paths: string[]; width: number; height: number }): Promise<-1 | 0 | 1> {
  // Several frames of a sprite, the way most of them face (V4 s27/1: the first frames point the knees left, the last is a
  // wave with the feet together — read alone it said "unclear").
  const picks = [...new Set([0, Math.floor(media.paths.length / 3), Math.floor((2 * media.paths.length) / 3), media.paths.length - 1])];
  let vote = 0;
  for (const k of picks) vote += await frameLegsFacing(media.paths[k]!, media.width, media.height);
  return vote > 0 ? 1 : vote < 0 ? -1 : 0;
}

async function frameLegsFacing(path: string, width: number, height: number): Promise<-1 | 0 | 1> {
  const m = await alphaMask(path, width, height);
  if (!m) return 0;
  let sum = 0;
  let n = 0;
  for (let y = Math.floor(m.h * 0.3); y < Math.floor(m.h * 0.55); y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        sum += x;
        n++;
      }
  if (!n) return 0;
  const mid = sum / n;
  let minX = m.w;
  let maxX = -1;
  for (let y = Math.floor(m.h * 0.62); y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.opaque(x, y)) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
  if (maxX < 0) return 0;
  const reachLeft = mid - minX;
  const reachRight = maxX - mid;
  return reachLeft > reachRight * LEGS_REACH_RATIO ? -1 : reachRight > reachLeft * LEGS_REACH_RATIO ? 1 : 0;
}

/**
 * How much further the lower body must reach on one side to count as facing it. 1.12 read a teacher on a chair drawn with
 * her (its back and the ground shadow behind her) as facing away — 122 vs 108 px — and mirrored her the wrong way (V4 s26/1,
 * 28/11/2026, user: "lỗi nhân vật sai hướng"). Knees that really point aside reach 1.5–1.9 times further (s27/1).
 */
const LEGS_REACH_RATIO = 1.25;

/**
 * A figure cut straight down one side inside its picture (a bust sliced at the shoulder, with
 * transparent margin around it): -1 left, 1 right, 0 none — the outermost column of the drawing
 * is solid for a long straight run. Such a figure belongs on that edge of the frame.
 */
export async function straightSideOf(media: {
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
export async function drawnBoxOf(media: {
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
export const ENTERS =
  /bước vào|đi vào|chạy vào|nhảy vào|lao vào|ló vào|thò vào|trượt vào|bay vào|xuất hiện từ/i;

/** A layer as laid down in a shot: where, how it came on, and its clips (a sprite has one per frame). */
/**
 * How much bigger than its box a sprite's frame is laid, so its typical drawing fills the box (one frame reaching out —
 * sweat drops, a raised arm — would leave the body small in it). 1 when the drawing already fills its frame.
 */
function spriteBoxGrow(subjectShare: number | undefined): number {
  return subjectShare && subjectShare < 0.95
    ? Math.min(1.25, 1 / subjectShare)
    : 1;
}

export interface LaidLayer {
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
export const RELATIONAL_PLACEMENT =
  /cạnh|ngay (?:dưới|trên|bên)|đúng hướng|chỉ tới|trên đầu|quanh|trùng|đè lên|nằm trên|dưới (?:ảnh|khung|icon|bóng|chữ)|trên (?:ảnh|quả|khung)|bên (?:trái|phải) (?:người|nhân vật|mặt)|ngang (?:tầm tay|vai|ngực)|tay (?:chỉ|cầm)/i;
/** Tilts of expressive graphics by the head. */
export const ARC_TILT = [-6, 4, -3, 7, -5];
/**
 * An expressive graphic (it goes round the presenter's head, not into the layout): a speech or
 * thought bubble, an emoji, a face, a question or exclamation mark drawn as a picture, sweat.
 */
export const EXPRESSIVE =
  /bong bóng|bóng (?:thoại|nghĩ)|khung thoại|suy nghĩ|cảm xúc|emoji|biểu tượng cảm xúc|mặt (?:cười|giận|buồn|khóc|đỏ|ngạc)|dấu (?:chấm )?hỏi|dấu chấm than|\?{1,3}|!{1,3}|tim đập|mồ hôi/i;
/** Other people's words (comments, chats, an argument): content, not the speaker's own feeling. */
export const OTHERS_WORDS = /bình luận|chat|tin nhắn|cãi|comment|nhóm|đám đông/i;
/** A picture of what someone feels (a ?, a !, sweat, a thought bubble): it sits by — or on — their head by design. */
export function isExpressiveDescription(description: string): boolean {
  return EXPRESSIVE.test(description) && !OTHERS_WORDS.test(description);
}
/** A symbol that goes with a line of text (⚠ by "LƯU Ý"), inline and text-sized — not a picture of its own. */
export const TEXT_SYMBOL =
  /biển cảnh báo|tam giác cảnh báo|dấu chấm than (?:trong|đỏ|vàng)|dấu tích|dấu x|dấu cộng|dấu trừ|ngôi sao nhỏ/i;
/** Half-height (canvas units) of an expressive graphic by the head; a bigger one balancing a hero item. */
export const EXPRESSIVE_HH = 0.12;
export const EXPRESSIVE_BALANCE_HH = 0.24;
/** A hero item's largest half-size (canvas units): it fills its free area, but never past this. */
export const HERO_HW = 0.42;
export const HERO_HH = 0.45;
/** Two flanking items: each at most this half-size. */
export const FLANK_HW = 0.3;
export const FLANK_HH = 0.36;
/** Where a presenter stands beside one hero item (|x|, canvas units). */
export const SIDE_X = 0.56;
/** A figure whose outline sticks out this far (share of its width) to one side faces or points that way. */
const FACING_LEAN = 0.06;
/** A title this short (words) is centred at the top even in a split layout: it's a caption, not a column head. */
export const SHORT_TITLE_WORDS = 3;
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
const PLAIN_FLOOR_Y = PLAIN_FLOOR_BASE;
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
export const SAFE_X = SAFE_X_BASE;
/** The width estimate of a title is within ~5% of what CapCut draws (V29 measure, 27/11/2026): fitted with this much room. */
const TEXT_FIT_MARGIN = 1.06;
/** Pictures keep at least 3% of the frame between them and the presenter (canvas units). */
export const ITEM_GAP = 0.06;
/** Pictures in a grid: at most this big (half-size, canvas units) and this far apart — a set of icons, never touching. */
export const GRID_HW = 0.2;
export const GRID_HH = 0.24;
export const GRID_GAP = 0.1;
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
export const MAX_MOVABLE_SPEAKER_HW = 0.42;
/** A cutout covering more of the frame than this is the shot's backdrop: it stays where it is (a card is less). */
export const BACKDROP_AREA = 0.35;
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
export const DIM_OPACITY = 0.55;
export const DIM_MS = 250;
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
/** A shot playing an action sprite once holds at least this long, and its gesture's time plus this beat after it. */
const ACTION_HOLD_MS = 2400;
const ACTION_AFTER_MS = 600;
/** For such a shot the reader's pause at its cut may grow this many times more (a comma 0.6 s, a full stop ~1 s). */
const ACTION_PAUSE_GAIN = 1.5;
/** Short of that by more than this: reported (the shot's words are too short to carry the gesture). */
const ACTION_SHORT_SLACK_MS = 300;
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
/** …and before a reaction shot (the beat after a punchline) at least this long. */
const PUNCHLINE_BEAT_MS = 450;
/**
 * RULE (V25 26/11/2026, user: "item cần xuất hiện khớp với lời đọc nên bạn cần ngắt nghỉ phù hợp"): a reader's pause just
 * before the words that call an illustrating item is made at least this long, so the item comes on in the breath and has
 * settled when its word is said — only at a real pause of the voice, never across words; a few per shot.
 */
const ITEM_BREATH_MS = 380;
const ITEM_BREATHS_PER_SHOT = 2;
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
export const BUST_SHOT =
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
// ("Mặt tủ", "mặt gỗ" and "đầu ngón tay" are no face and no head: a hand reaching over a bedside table was read as a
// person, so the phone it reached for came on after it — V2 s1/2, 14/12/2026.)
const SURFACE_WORDS = /mặt (?:lưng|bàn|sau|trước|phẳng|sàn|kính|cắt|tủ|gỗ|kệ|đá|quầy|ghế|giường)|đầu (?:(?:các )?ngón|ống tay|tay áo)/giu;
export function isLimbDescription(description: string): boolean {
  // Texts written by the AI may come decomposed (a letter + its accent mark): compared in one form.
  const text = description.normalize("NFC");
  if (!LIMB_WORDS.test(text)) return false;
  // What a screen in the hand shows is not the picture's own body: "màn hình … ảnh chân dung (tóc đen…)" read as a
  // head made a phone-in-hand a person, and its cut wrist floated mid-frame (V4 s22/2, s23/1, 27/11/2026).
  const own = text.split(/màn hình/iu)[0]!;
  return !HEAD_WORDS.test(
    own.replace(SURFACE_WORDS, " ").replace(/dựng đứng|đứng thẳng/giu, " "),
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
/** A planned sound that is a phone buzzing or ringing. */
const PHONE_RINGS = /điện thoại[^.;,]{0,24}(?:rung|reo|đổ chuông)/iu;
/**
 * RULE (V2 s1/2, 14/12/2026, "cảnh này nên có tiếng rung điện thoại"): a phone that buzzed keeps buzzing in the next
 * shots that show it lying, unanswered — until someone holds it. Read off the shot's own pictures.
 */
export function phoneLeftRinging(descriptions: string[]): boolean {
  const phone = /điện thoại/iu;
  const held = /(?<![\p{L}])(?:cầm|nắm|giơ|nhấc|áp tai)[^.;]{0,40}điện thoại/iu;
  return descriptions.some((d) => phone.test(d)) && !descriptions.some((d) => held.test(d));
}
/**
 * RULE (V2 s1, 14/12/2026, "đoạn mở đầu cần nghe tiếng chim hoặc gà gáy 1 lúc mới bắt đầu đọc"): a video that opens on
 * a wide shot of a morning is heard for a moment before anyone reads.
 */
const OPENING_LEAD_MS = 2000;
const VOICE_TAIL_MS = 500;
/** Where the held reaction's sound lands in it (`shared/hold-reaction.ts`): a beat into the face, the hold split so no stretch
 *  of it is silent for 1.5 s (AUD_DEAD_AIR). */
const HOLD_SOUND_AT_MS = 600;
/**
 * …and this long when the last line ends on a feeling — a laugh, a sigh, "!", "?!", "…" (`endsOnFeeling`): 30/11/2026,
 * "đoạn cuối cảnh có cảm xúc nhưng đang hay bị cắt ngang chuyển cảnh" — at 0.5 s the cut came before the feeling landed.
 */
const FEELING_TAIL_MS = 1000;
/** Choosing where to cut: each ms of pause counts as this many ms nearer (a full stop's 0.4 s beats a comma's 0.15 s up to 1 s further). */
const SENTENCE_PAUSE_WEIGHT = 4;
/** A cut inside a scene: this long before the next phrase starts (the end of the pause). */
const CUT_BEFORE_PHRASE_MS = 60;
/** A shot's planned words start where the alignment says, give or take this much: a pause of the reader ending there is it. */
const SHOT_WORDS_PAUSE_MS = 600;
/** …and the voice waits up to this long at that cut for the shot's action to play out. */
const SHOT_WORDS_WAIT_MS = 1400;

/**
 * Whether `phrase` opens a clause of the narration (it comes after a punctuation mark or a new line): only there may a
 * cut be made just before it without breaking a sentence's phrase.
 */
export function opensClause(narration: string, phrase: string): boolean {
  const flat = (t: string) => t.normalize("NFC").toLowerCase();
  const text = flat(narration);
  const at = text.indexOf(flat(phrase.trim()));
  return at > 0 && /(?:[.!?…,;:]|\n)["”“'’«»()\s]*$/.test(text.slice(0, at));
}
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
export const TITLE_SAFE_TOP = -0.8;

/** Backdrop blur (gaussian sigma as a share of the picture's width): asked for by the plan ("xoá phông"), close, medium. */
const BLUR_ASKED = 0.006;
const BLUR_CLOSE = 0.005;
const BLUR_MEDIUM = 0.0025;

/** Shots that would hold perfectly still at least this long get the recipe's slow drift. */
const HOLD_DRIFT_FROM_MS = 2500;
/** Every shot this long drifts in at least MIN_HOLD_DRIFT when nothing else moves the camera (`CAM_MIN_DRIFT`). */
const MIN_DRIFT_FROM_MS = 2000;
const MIN_HOLD_DRIFT = 0.025;
/** Talking/idle animations loop for the whole shot; other sprite sheets are one-off actions. */
const LOOPING_SPRITE =
  /khẩu hình|đang nói|nói chuyện|chớp mắt|lặp lại|vòng lặp|thở|nhún|gật gù|lắc lư|idle|loop/i;
/**
 * A one-off action in a sprite sheet (a gesture, a move, a change "from … to …"): it plays once —
 * looping it repeats the gesture over and over (counting 1-2-3-4 fingers again and again).
 */
const ONE_OFF_ACTION =
  /giơ|đếm|chỉ (?:tay|sang|vào|ra|lên|xuống)|tay chỉ|ra dấu|đưa (?:tay|.{0,30} lên)|hạ (?:tay|dần|xuống)|kéo|bật dậy|đứng dậy|ngồi xuống|quay (?:sang|đầu|phắt|lại)|ngẩng|cúi xuống|vỗ|ôm đầu|xua tay|chắp tay|khoanh tay|nhảy|chạy|bước|ném|đẩy|mở (?:to|ra)|từ .{1,40} (?:đến|tới|sang|thành)|rồi|→|nhịp \d/i;
/** Verbs of a one-off action a voice may name (a sprite's gesture then plays on that word). */
// (Words of one meaning go together: the sheet says "vung tay", the voice says "ném".)
const ACTION_VERBS: string[][] = [
  ["ném", "tung", "vung", "quăng", "liệng"],
  ["giơ", "vẫy"],
  ["chạy", "lao"],
  ["nhảy"],
  ["đẩy"],
  ["kéo", "giật"],
  ["đứng dậy", "bật dậy"],
  ["ngồi xuống"],
  ["vỗ"],
  ["ôm"],
  ["chỉ tay", "chỉ vào"],
  ["đá"],
  ["đập"],
  ["xé"],
  ["ngã", "té"],
];
/** The word of a sprite's action that its shot's narration says (whole words), or null. */
export function actionVerbSaid(description: string, narration: string): string | null {
  const words = ` ${speechText(narration)} `;
  const desc = ` ${speechText(description)} `;
  for (const group of ACTION_VERBS) {
    if (!group.some((verb) => desc.includes(` ${speechText(verb)} `))) continue;
    const said = group.find((verb) => words.includes(` ${speechText(verb)} `));
    if (said) return said;
  }
  return null;
}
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
/** After a person's one-off action, in a pause of the voice: its last drawings go by this slowly (`spriteSchedule` tail). */
const SETTLE_STEP_MS = 320;
/** A talking person rests on the closed-mouth drawing this long into a pause, then moves on slowly. */
const PAUSE_REST_MS = 600;
/** Slowest frame of a talking-while-acting sheet played once across its shot. */
// (Slower reads as a slideshow of drawings, the "giật lag" the user saw; 4 drawings a second at the least.)
export const SPREAD_MAX_FRAME_MS = 250;
/** A frame whose outline differs from the first by more than this share is another pose: left out of a loop. */
export const LOOP_SHAPE_MAX = 0.04;
/** A talking/idle sheet whose typical frame changes its outline more than this is drawn in different poses. */
const POSE_JUMP_SHARE = 0.05;
/** A plain-paper card with no person whose pictures cover less than this share of the frame grows them (area, 0–1). */
export const CARD_FILL_MIN = 0.2;
/** …by at most this much (the user's fix of V4 s18/2 was about twice as big). */
export const CARD_GROW_MAX = 2;
/** A list block grows at most this much to fill the free side of its frame. */
export const LIST_MAX_GROW = 2.4;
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
  /**
   * A person's one-off action: the drawings it keeps moving through once the action is done (the last ones, same pose)
   * instead of the last one standing still (V4 28/11/2026, user: "sprite nhân vật chỉ dừng chuyển động ở giây cuối thôi,
   * không được đứng im"; 12/12/2026: "đoạn cuối thì dừng hình"). Empty: the last drawing is held (a thing, not a person).
   */
  tail: number[] = [],
  /**
   * A person talking while acting ("spread"): the sheet's frames grouped into poses (`poseGroups`). Each pose is held
   * (its own frames while the voice sounds) and the next pose comes on at a break of the voice — never a slideshow of
   * every drawing across the shot.
   */
  poses: number[][] = [],
): { frame: number; from: number; to: number }[] {
  const span = to - from;
  if (span <= 0) return [];
  if (count <= 1) return [{ frame: 0, from, to }];
  const slots: { frame: number; from: number; to: number }[] = [];
  const push = (frame: number, start: number, end: number) => {
    if (end <= start) return;
    const last = slots.at(-1);
    if (last && last.frame === frame && last.to === start) last.to = end;
    else slots.push({ frame, from: start, to: end });
  };
  /**
   * A person: back and forth over these frames from `start` (no jump from the last drawing back to the first — the
   * pose snapped once a cycle). A thing (a fan, a spinning wheel, flickering screen) cycles forward.
   */
  const pingPong = (frames: number[], start: number, step: number, restFrame: number) => {
    const order = speaking && frames.length > 2 ? [...frames, ...frames.slice(1, -1).reverse()] : frames;
    let k = 0;
    let quietFrom = -1;
    for (let t = start; t < to; ) {
      // RULE (12/12/2026, the user: "nói chuyện mà không chép miệng"): the mouth moves while the voice sounds and
      // rests on its closed drawing in a pause — a long pause only `PAUSE_REST_MS`, then the drawings go by slowly
      // (no breathing scale on a drawn person any more: held on one drawing it would stand like a statue).
      const talking = !speaking || speaking(t + step / 2);
      if (talking) quietFrom = -1;
      else if (quietFrom < 0) quietFrom = t;
      if (!talking && restFrame >= 0 && t - quietFrom < PAUSE_REST_MS) {
        const end = Math.min(to, t + step);
        push(restFrame, t, end);
        t = end;
        continue;
      }
      const end = Math.min(to, t + (talking ? step : Math.max(step, SETTLE_STEP_MS)));
      push(order[k++ % order.length]!, t, end);
      t = end;
    }
  };
  if (!loop && poses.length >= 2 && speaking) {
    // RULE (13/12/2026, the user's review of V2_code: "đổi nguyên sprite… đầu, vai, thân nhảy cùng lúc", "mỗi lần đổi pose
    // phải có mục đích và xảy ra tại điểm ngắt lời"): a talking person's change of pose is one clean cut at a break of
    // the voice; between breaks only the frames of the pose held go by (mouth, eyes) — AI drawings of two poses never
    // flash one after the other.
    const switches = poseSwitches(poses.length, from, to, speaking);
    for (const [g, frames] of poses.entries()) {
      const start = g === 0 ? from : switches[g - 1]!;
      const end = g === poses.length - 1 ? to : switches[g]!;
      if (frames.length < 2) push(frames[0]!, start, end);
      else {
        // In a pause the mouth rests (the pose's first drawing) only PAUSE_REST_MS, then the pose's drawings go by
        // slowly — held on one drawing through a long pause it would stand like a statue (`MOT_HELD_STILL`).
        const order = frames.length > 2 ? [...frames, ...frames.slice(1, -1).reverse()] : frames;
        let quietFrom = -1;
        for (let t = start, k = 0; t < end; ) {
          const talking = speaking(t + frameMs / 2);
          if (talking) quietFrom = -1;
          else if (quietFrom < 0) quietFrom = t;
          const resting = !talking && t - quietFrom < PAUSE_REST_MS;
          const len = talking || resting ? frameMs : Math.max(frameMs, SETTLE_STEP_MS);
          // (After a rest the next drawing is another one: the same would add to the rest — 600 + 320 ms = a statue.)
          if (!resting && order[k % order.length] === slots.at(-1)?.frame) k++;
          push(resting ? frames[0]! : order[k++ % order.length]!, t, Math.min(end, t + len));
          t += len;
        }
      }
    }
    return slots;
  }
  if (!loop) {
    // RULE (12/12/2026, the user: "chuyển động vô hồn, delay, cứng như robot"): an action plays at ONE steady pace (the
    // eased timing held the first and last drawings 2.2× longer and the ones between flashed by — read as a stall,
    // then a jerk), faster only when it wouldn't fit in 70% of the shot.
    const step = Math.max(40, Math.min(frameMs, Math.floor((span * 0.7) / count)));
    let t = from;
    for (let k = 0; k < count && t < to; k++, t += step) push(k, t, k === count - 1 && tail.length < 2 ? to : Math.min(to, t + step));
    if (t < to && tail.length >= 2) {
      // Then it keeps living on its last drawings: at the voice's pace while speaking, slower in a pause.
      const slow = Math.max(step, SETTLE_STEP_MS);
      let k = 0;
      const order = tail.length > 2 ? [...tail, ...tail.slice(1, -1).reverse()] : tail;
      for (let at = t; at < to; ) {
        const talking = !speaking || speaking(at + step / 2);
        const len = talking ? step : slow;
        push(order[k++ % order.length]!, at, Math.min(to, at + len));
        at += len;
      }
    }
    return slots;
  }
  const step = Math.max(frameMs, Math.ceil(span / MAX_LOOP_CLIPS));
  pingPong(
    Array.from({ length: count }, (_, k) => k),
    from,
    step,
    // In a pause the mouth rests (the first drawing: closed/neutral) instead of chattering on.
    0,
  );
  return slots;
}

/** A break of the voice at least this long can carry a change of pose. */
const POSE_BREAK_MS = 150;
/** A pose's change moves at most this far from its even share of the shot to land on a break. */
const POSE_SNAP_MS = 1200;
/** No pose shorter than this (it would flash). */
export const POSE_MIN_MS = 500;

/**
 * A sheet's frames in poses: consecutive frames whose outline stays within LOOP_SHAPE_MAX of the pose's first frame
 * (`frameShape`, against the sheet's first frame). Without shapes: one pose per frame.
 */
export function poseGroups(count: number, shapes?: number[]): number[][] {
  if (!shapes || shapes.length !== count) return Array.from({ length: count }, (_, k) => [k]);
  const groups: number[][] = [];
  for (let k = 0; k < count; k++) {
    const group = groups.at(-1);
    if (group && Math.abs((shapes[k] ?? 1) - (shapes[group[0]!] ?? 1)) <= LOOP_SHAPE_MAX) group.push(k);
    else groups.push([k]);
  }
  return groups;
}

/**
 * When each next pose comes on, in [from, to): the even share of the shot moved onto the nearest break of the voice
 * (middle of a silence ≥ POSE_BREAK_MS) within POSE_SNAP_MS, in order, each pose at least POSE_MIN_MS.
 */
export function poseSwitches(poses: number, from: number, to: number, speaking: (ms: number) => boolean): number[] {
  const breaks: number[] = [];
  let quiet = -1;
  for (let t = from; t <= to; t += 25) {
    if (t < to && !speaking(t)) {
      if (quiet < 0) quiet = t;
    } else if (quiet >= 0) {
      if (t - quiet >= POSE_BREAK_MS) breaks.push(Math.round((quiet + t) / 2));
      quiet = -1;
    }
  }
  const out: number[] = [];
  for (let i = 1; i < poses; i++) {
    const even = from + ((to - from) * i) / poses;
    const lo = (out.at(-1) ?? from) + POSE_MIN_MS;
    const hi = to - POSE_MIN_MS * (poses - i);
    const near = breaks.filter((b) => b >= lo && b <= hi && Math.abs(b - even) <= POSE_SNAP_MS).sort((a, b) => Math.abs(a - even) - Math.abs(b - even))[0];
    out.push(Math.round(near ?? Math.min(hi, Math.max(lo, even))));
  }
  return out;
}

/**
 * The drawings a person's action keeps moving through once done: the last one and those before it that keep its
 * outline (`frameShape` against the first frame close to the last's), at most 3 — the same pose breathing/talking.
 */
export function tailFrames(count: number, shapes?: number[]): number[] {
  if (count < 2) return [];
  const last = count - 1;
  const out = [last];
  for (let k = last - 1; k >= 0 && out.length < 3; k--) {
    const near = shapes && shapes.length === count ? Math.abs((shapes[k] ?? 1) - (shapes[last] ?? 1)) <= LOOP_SHAPE_MAX : k === last - 1;
    if (!near) break;
    out.unshift(k);
  }
  return out.length >= 2 ? out : [last - 1, last];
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

/** The words of a text, lower-case, without punctuation (to compare a line with a bubble's words). */
function plainWordsOf(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Words compared as the same line of text: case, quotes and spacing aside. */
export function normalizedWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The words a text graphic shows — between its outermost quotes — normalized; null when it quotes nothing. */
export function quotedText(description: string): string | null {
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
      shotSize: scene.shotSize ?? "medium",
      angle: "eyeLevel",
      cameraMovement: scene.cameraMovement ?? "static",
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
  // A line break ends a sentence too (a heading read out: "Tuần đầu tiên: hỗn loạn⏎Tuần đầu…"). Cues written in the
  // narration ([cười]…) are sounds, not words: not on screen.
  const sentences = narration
    .split(/\s*\n\s*/)
    .flatMap((paragraph) =>
      stripVoiceCues(paragraph)
        .replace(/\s+/g, " ")
        .trim()
        // A sentence closing its quote ends too (`…gì cơ??" WTF!!!!?` is two lines) — but only before a capital:
        // `hỏi "thật không?" rồi đi` is one sentence.
        .split(/(?<=[.!?…])\s+|(?<=[.!?…]["”’'»)])\s+(?=["“‘«(]?\p{Lu})/u),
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
    // Inside a quotation (an odd number of straight quotes before, or a “ not closed yet): a line break there leaves
    // the next line starting mid-quote — V4 26/11/2026: `"Anh chưa yêu` / `ai bao giờ" hay…`.
    const insideQuote = (k: number) => {
      const before = words.slice(0, k).join(" ");
      const straight = (before.match(/"/g) ?? []).length;
      const curly =
        (before.match(/“/g) ?? []).length - (before.match(/”/g) ?? []).length;
      return straight % 2 === 1 || curly > 0;
    };
    const breakCost = (k: number) => {
      const before = words[k - 1]!;
      if (insideQuote(k)) return 90;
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
  /** The shot being laid out's ledger: which rule changed which layer (read only; `layout-ledger.ts`). */
  let shotLedger: ShotLedger | null = null;
  const diag = (
    d: Omit<EditPlanDiagnostic, "autoFixed"> & { autoFixed?: boolean },
  ) => {
    // A rule that fixed something on its own: what it changed goes on its name in the shot's ledger.
    if (d.autoFixed && shotLedger) shotLedger.mark(d.ruleId);
    return diagnostics.push({ autoFixed: false, ...d });
  };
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
  /** Each shot's background clip (id prefix) → the picture it shows, for the build's events. */
  const backgroundAssets = new Map<string, string>();
  /** The picture the last background shown is (a shot without its own keeps it, maybe softened). */
  let lastBackgroundAsset: string | undefined;
  /** The shot before had a person on screen (a melt from it into another shot with a person shows two faces at once). */
  let shotHadPeople = false;
  /** The shot before had pictures laid over its background (a hand, a phone…): a melt would show them over the next. */
  let shotHadOverlays = false;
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

  /** The video's own paper-texture background (a picked "nền giấy … texture" picture), for a shot planned on a flat colour. */
  let paperMemo: Media | null | undefined;
  const paperBackdrop = async (): Promise<Media | null> => {
    if (paperMemo !== undefined) return paperMemo;
    paperMemo = null;
    for (const s of version.scenes)
      for (const a of s.requiredAssets) {
        // (Only a picture that IS a paper background: "Nền giấy nâu ấm có texture" — V4 27/11/2026 test: a living room
        // whose words mentioned paper was taken.)
        if (a.layer === "cutout" || !/^\s*(?:ảnh\s+)?nền\s+giấy|^\s*texture\s+giấy/i.test(a.description)) continue;
        const pick = picks.get(a.id);
        const image = pick ? await localImageOf(pick, s.index) : null;
        if (!image) continue;
        paperMemo = { paths: [image.path], width: image.width, height: image.height };
        return paperMemo;
      }
    return paperMemo;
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

  /**
   * A puppet body with its face sheet pasted on, every mouth and eye state its own frame. Without a sheet (not picked,
   * or one that can't be laid over this body) the body stands as drawn, and the reason is said for step 2.
   */
  const withFace = async (asset: RequiredAsset, body: Media, sceneIndex: number, shotOrder: number): Promise<Media> => {
    const fault = (why: string) => {
      diag({
        ruleId: "AST_FACE_SHEET",
        severity: "warning",
        sceneIndex,
        shotOrder,
        message: `${why} — nhân vật đứng yên, không nhép miệng: ${asset.description.slice(0, 80)}`,
        owner: "asset",
      });
      return body;
    };
    const sheet = version.scenes.find((s) => s.index === sceneIndex)?.requiredAssets.find((a) => a.faceOf === asset.id);
    const pick = sheet ? picks.get(sheet.id) : undefined;
    const image = pick ? await localImageOf(pick, sceneIndex) : null;
    if (!image || !body.paths[0]) return fault("Chưa có ảnh tấm mặt cho nhân vật này");
    let drawn: Record<string, string>;
    try {
      drawn = (await puppetFrames(body.paths[0], { path: image.path, height: image.height })).frames;
    } catch (err) {
      return fault(`Không ghép được tấm mặt lên thân (${err instanceof Error ? err.message : String(err)}): tạo lại ảnh tấm mặt`);
    }
    // The body as drawn comes first: everything that measures the picture reads `paths[0]`.
    const keys = Object.keys(drawn).sort((a, b) => Number(b === "m1e0") - Number(a === "m1e0") || a.localeCompare(b));
    return {
      ...body,
      paths: keys.map((k) => drawn[k]!),
      puppet: { ...asset.puppet!, frames: Object.fromEntries(keys.map((k, i) => [k, i])) },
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
      const body = await spriteFrames(
        { ...image, cacheKey: image.fileId },
        { cols: 1, rows: 1, frames: 1 },
        hintsOf(asset),
      );
      return asset.puppet ? withFace(asset, body, sceneIndex, shotOrder) : body;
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
  /**
   * A layer whose place is decided (28/11/2026 audit: ~20 rules after the AI review's box kept moving its layers, and
   * the review's fix was undone): a box set by an edit (the AI review, a person) or a shot laid out from its scene
   * thumbnail. The rules that move, grow or spread layers after placement leave it where it is.
   */
  /** Where a picture's box in a shot comes from, and whether it is locked (`shot-layout/decide.ts`). */
  const decidedBox = (sceneIndex: number, shotOrder: number, asset: RequiredAsset) =>
    decideBox({
      drawingBox: placing.measured.get(`${sceneIndex}/${shotOrder}/${asset.id}`)?.box,
      editBox: boxByEdit.get(`${sceneIndex}/${shotOrder}/${asset.id}`) ?? overruledEdits.get(`${sceneIndex}/${shotOrder}/${asset.id}`),
      aiBox: placing.boxes.get(asset.id),
      fromThumbnail: placing.fromThumbnail.has(asset.id),
      plannerBox: asset.box,
    });
  const pinnedLayer = (sceneIndex: number, shotOrder: number, asset: RequiredAsset) =>
    decidedBox(sceneIndex, shotOrder, asset).locked;
  /** Measures ambient sprites on their background pictures (opened on first use, answers kept on disk). */
  let ambientLocator: Promise<ThumbnailLocator | null> | null = null;
  const ambientLocatorOf = () => (ambientLocator ??= ThumbnailLocator.open().catch(() => null));
  /** Edits' boxes a layer measured on its scene thumbnail overruled (reported, not applied). */
  const overruledEdits = new Map<string, AssetBox>();
  /** Pictures mirrored by an edit, per shot (the newest edit of a picture wins). */
  const flipByEdit = new Map(
    buildOps.flatMap((op) =>
      op.kind === "layer.flip"
        ? [[`${op.sceneIndex}/${op.shotOrder}/${op.assetId}`, op.flip] as const]
        : [],
    ),
  );
  /** How recent each shot's box edit is (its place in the saved edits, oldest first). */
  const editRank = new Map(
    buildOps.flatMap((op, i) =>
      op.kind === "layer.box"
        ? [[`${op.sceneIndex}/${op.shotOrder}/${op.assetId}`, i] as const]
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
    // A living background's moving thing is never a person, though its description quotes the background's, which may
    // name one ("Phòng quay của Người dẫn"): cut as a person's bust, a fan's frames were lined up on their bottom line
    // and the cage jumped up and down.
    if (asset.ambientOf) return false;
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
    // A puppet body's frames are faces, played by the words (`puppetSlots`): never held on its last one or "revealed".
    if (asset.puppet) return "loop";
    const tag = tagOf(asset);
    if (!tag) return spriteMode(asset.description);
    return tag.motion === "still" ? "once" : tag.motion;
  };
  /**
   * RULE (12/12/2026, V1 s1/2 1.4 s, s4/6 1.2 s, the user: "khúc quờ điện thoại cần kéo dài thêm"): a shot whose sprite
   * plays an action once (a hand reaching, standing up) holds long enough for the gesture at its steady pace (≤ 70% of
   * the shot, as `spriteSchedule` plays it) and a beat after it — at least ACTION_HOLD_MS. 0: no action sprite.
   */
  const actionHoldOf = (assets: RequiredAsset[]) =>
    Math.max(
      0,
      ...assets.map((a) => {
        if (a.layer !== "cutout") return 0;
        const grid = gridFromDescription(a.description);
        if (!grid || grid.frames < 2 || spriteModeOf(a) === "loop") return 0;
        return Math.max(ACTION_HOLD_MS, Math.round((grid.frames * recipe.sprite.frameMs) / 0.7) + ACTION_AFTER_MS);
      }),
    );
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
  // What the bottom of each person's picture is, read off its pixels: a drawn desk strip across the whole picture, or the
  // person's own straight cut. A note of the image tools ("bỏ dải mặt bàn…") is not the only sign of a deskless sprite —
  // one erased by hand says something else (V4 27/11/2026: presenters on the near edge with the torso over the desk,
  // others floating above it with a gap; user: "nhân vật cần đặt sát mép bàn").
  const bottomKinds = new Map<string, "desk" | "body" | null>();
  /** A sprite's own desk strip's height (share of its frame), for the ones that draw one and could not lose it. */
  const stripShares = new Map<string, number>();
  const shotThumbnails = pickedThumbnails(caller, picks, inRange);
  for (const scene of inRange) {
    for (const asset of scene.requiredAssets) {
      const pick = picks.get(asset.id);
      if (asset.layer !== "cutout" || isFaceSheet(asset) || !isCharacter(asset) || !pick) continue;
      // A picture of a shot with a scene thumbnail is laid exactly where the thumbnail draws it, measured by its own
      // pixels: no guess about its bottom.
      if (asset.shot !== undefined && shotThumbnails.has(thumbnailKey(scene.index, asset.shot))) continue;
      const image = await localImageOf(pick, scene.index).catch(() => null);
      if (!image || bottomKinds.has(image.fileId)) continue;
      const grid = gridFromDescription(asset.description) ?? undefined;
      const kind = await bottomCutKind(image.path, image.width, image.height, grid);
      // RULE (2/12/2026, user: "không tự ý cắt xén ảnh, có thể gây lỗi ảnh"): the build never crops or erases a picture.
      // A sprite that draws its own desk keeps it and is seated by that desk's strip; taking the strip out is the
      // person's call in the image tools (step 2 / box of problems). The automatic strip removal read a bust's shirt,
      // phone and cup as a desk and erased them (5/3: only the head was left and the fault was blamed on the picture).
      if (kind === "desk")
        stripShares.set(image.fileId, await deskStripShare(image.path, image.width, image.height, grid));
      bottomKinds.set(image.fileId, kind);
    }
  }
  const isDesklessFile = (fileId: string) => {
    if (bottomKinds.get(fileId) === "body") return true;
    if (bottomKinds.get(fileId) === "desk") return false;
    const part = editOf(caller, fileId)?.note.match(/(?:^|\s)bỏ\s+(.+)$/)?.[1];
    return Boolean(part && isSurfacePart(part));
  };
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
    // A picture whose drawn desk strip the image tools erased ("bỏ dải mặt bàn…"): its bottom is the person's cut.
    isDesklessFile,
    (fileId) => stripShares.get(fileId) ?? 0,
    // The shot's scene thumbnail (one whole picture of it drawn before its pictures, 28/11/2026): the target layout.
    (sceneIndex, shotOrder) => {
      const t = shotThumbnails.get(thumbnailKey(sceneIndex, shotOrder));
      return t ? { fileId: t.fileId, path: t.path } : null;
    },
  );
  // A person's framing as the layout AI SAW it in their picture (`editPlan.composeShot`) wins over the one the tags guessed
  // from the words (giai đoạn 7: one look per frame owns what the frame shows).
  for (const [id, seen] of placing.framing) {
    const tag = tagging.elements.get(id);
    if (tag && tag.framing !== "none" && tag.framing !== seen) tagging.elements.set(id, { ...tag, framing: seen });
  }
  /** The layer measured on its shot's scene thumbnail by its pixels (`shot-layout/drawing.ts`): laid exactly there. */
  const drawingOf = (sceneIndex: number, shotOrder: number, asset: RequiredAsset) =>
    placing.measured.get(`${sceneIndex}/${shotOrder}/${asset.id}`);
  // RULE (2/12/2026, "ghép cảnh ảnh phải chính xác như ảnh mẫu"): an edit (the AI review's box or flip, a person's) never
  // moves or mirrors a layer measured on its scene thumbnail — the thumbnail is the drawing. The edit is reported with both
  // sets of numbers; a real fault there is the picture's or the thumbnail's (step 2: draw it again), not the layout's.
  for (const [measuredKey, measure] of placing.measured) {
    const [sceneIndex, shotOrder] = measuredKey.split("/").map(Number) as [number, number];
    const key = measuredKey as `${number}/${number}/${string}`;
    const edited = boxByEdit.get(key);
    const flipped = flipByEdit.get(key);
    if (edited) {
      overruledEdits.set(key, edited);
      boxByEdit.delete(key);
    }
    if (flipped !== undefined) flipByEdit.delete(key);
    if (edited || (flipped !== undefined && flipped !== measure.flipped))
      diag({
        ruleId: "LAY_EDIT_OFF_DRAWING",
        severity: "warning",
        sceneIndex,
        shotOrder,
        message: `Lệnh sửa ${edited ? `đặt khung (${drawingBoxWords(edited)})` : ""}${edited && flipped !== undefined ? " và " : ""}${flipped !== undefined && flipped !== measure.flipped ? (flipped ? "lật ngang" : "bỏ lật") : ""} không áp: lớp đã đo trên ảnh cảnh mẫu (${drawingBoxWords(measure.box)}${measure.flipped ? ", lật" : ""}) — ảnh mẫu là bản vẽ. Nếu chỗ đó sai thì vẽ lại ảnh lớp hoặc ảnh cảnh mẫu ở bước 2.`,
        owner: "asset",
      });
  }
  /** The picture each line of words labels, as the layout AI said (asset ids). */
  /** Where each picture got its place, per shot (for the reviewer). */
  const layoutTrace: EditLayoutTrace[] = [];
  const labelHosts = new Map(
    [...placing.relations.values()].flat().flatMap((r) => (r.kind === "labelOf" ? [[r.dependent, r.host] as const] : [])),
  );
  // Bare shots (a chapter card with one small picture) get a picture the video already has, picked from its library by
  // the AI — extra layers that join the shot now, nothing made and the script untouched (V4 s22/1, 27/11/2026).
  const fillers = await fillersFor(
    caller,
    videoId,
    inRange,
    version.scenes,
    picks,
    isCharacter,
    (asset) => readableAsset(asset),
    (asset) => isLimbDescription(asset.description),
    approvedScenesOf(caller, videoId),
  ).catch(() => ({ assets: new Map<number, RequiredAsset[]>(), resources: [], note: "" }));
  for (const resource of fillers.resources) picks.set(resource.assetId, resource);
  if (fillers.note)
    diag({
      ruleId: "AST_FILLER",
      severity: "info",
      message: fillers.note,
      owner: "builder",
      autoFixed: true,
    });
  if (placing.note)
    diag({
      ruleId: "PLAN_BOXES_AI",
      severity: "info",
      message: placing.note,
      owner: "builder",
    });
  // (Before an edit's box is applied — that one comes in at LAY_REVIEW_BOX, after the house rules.)
  const screenBox = (asset: RequiredAsset) =>
    decideBox({ aiBox: placing.boxes.get(asset.id), fromThumbnail: false, plannerBox: asset.box }).box;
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
  /**
   * A title (shown once in the video): words the plan calls a title, or set big. A small label beside an icon in a list
   * ("HẸN HÒ" under a heart) is all caps too, but it is not a title.
   */
  const isTitle = (a: RequiredAsset) =>
    Boolean(a.text) &&
    isHeadingText(a.text!) &&
    (/tiêu đề|title|heading/i.test(a.description) || (screenBox(a)?.height ?? 0) >= 0.15);
  const headingHome = new Map<string, number>();
  const homeScore = new Map<string, number>();
  for (const sc of inRange) {
    for (const a of sc.requiredAssets) {
      if (!a.text || !isTitle(a)) continue;
      const key = speechText(a.text);
      // A chapter's card (a transition scene) is where its title belongs above all (V4 s22/1, 27/11/2026: "HẸN HÒ" was
      // dropped from the chapter card because a small list label in scene 14 said the same words).
      const score =
        (sc.narrativeRole === "transition" ? 3 : 0) +
        (speechText(sc.narration ?? "").includes(key)
          ? 2
          : !(sc.narration ?? "").trim()
            ? 1
            : 0);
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
      line && narration && line.textHash === sceneVoiceHash(scene)
        ? line
        : null;
    const voiceFile = voice
      ? getFileForUser(caller.id, admin, voice.fileId)
      : null;
    if (narration && !voiceFile) unvoiced++;
    const firstScene = scene === inRange[0];
    /** When the voice starts in the scene. */
    const voiceLead =
      VOICE_LEAD_MS +
      (scene === version.scenes[0] && shotsOf(scene)[0]?.shotSize === "wide" && isMorning(scene.visualDescription ?? "")
        ? OPENING_LEAD_MS
        : 0);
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
    // RULE [PACE_SCENE_HOLD]: the picture holds VOICE_TAIL_MS after the last word, FEELING_TAIL_MS when the last line
    // ends on a feeling (its plan's laugh/sigh at the end, or the rules' reading of old scenes' words).
    const tailMs =
      narration &&
      endsOnFeeling(narration, scene.voice, {
        genre: video.videoGenre,
        role: scene.narrativeRole,
        hero: scene.heroMoment,
      })
        ? FEELING_TAIL_MS
        : VOICE_TAIL_MS;
    // RULE (22/11/2026, "khoảng lặng lâu thì chuyển cảnh luôn, cảnh nào dư thì bỏ đi"): a shot repeating an earlier one's
    // pictures, or one the voice can't hold for a real look, is left out — the scene moves on instead of holding silence.
    // The reader's real pauses (voice time, inside the voice): a cut lands only on one.
    const scenePauses =
      voiceFile && voice
        ? (await speechPauses(voiceFile.absolutePath))
            .filter((p) => p.startMs > 300 && p.endMs < voice.durationMs - 300)
            .map((p) => voiceLead + p.endMs)
        : undefined;
    /** The scene's held reaction kept after its words (`shared/hold-reaction.ts`), by order. */
    let heldOrder: number | undefined;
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
              !isFaceSheet(a) &&
              a.shot === shot.order &&
              !isEditorText(a),
          )
          .map((a) => a.description.trim().toLowerCase())
          .sort()
          .join("|");
      const voiceSpan =
        voiceFile && voice
          ? voiceLead + voice.durationMs + tailMs
          : null;
      const trimmed = shotsToKeep(
        offered.map((shot) => ({
          order: shot.order,
          signature: ownOf(shot),
          subject: shot.subject ?? "",
          shotSize: shot.shotSize,
          hold: isHoldReaction(scene, offered, shot),
        })),
        voiceSpan,
        MIN_PICTURE_MS,
        scenePauses,
      );
      heldOrder = trimmed.held;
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
    /** The shot before's person, backdrop and size: a closer shot of them in the same framing is a cut-in (`cut-in.ts`). */
    let lastFramed: { box: AssetBox; bg: { path: string; width: number; height: number }; rank: number } | null = null;
    let lastShot: { asset: RequiredAsset; media: Media }[] | null = null;
    /** Said once per scene: its layers are placed from words (a plan made before `box`), so positions are guesses. */
    let toldNoBox = false;
    /** Text already on screen in this scene, by its words: the same line in the next shot stays put. */
    const shownText = new Map<string, ClipTransform>();
    /** The box edit (its rank) each shown text's place came from: a NEWER edit of a later shot moves it. */
    const shownTextRank = new Map<string, number>();
    /** Where each picture of the shot before ended up (after the layout), by asset: a shot that carries it on keeps it there. */
    const laidBases = new Map<string, ClipTransform>();
    /** The box edit (its rank) each carried picture's place came from: a NEWER edit of a later shot moves it. */
    const laidEditRank = new Map<string, number>();
    /** This shot's pictures that kept the place of the shot before (with the edit rank it came from). */
    const keptRank = new Map<string, number>();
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
    /** Sounds the shot plan asked for with no file picked, by shot: planned sounds of that shot (sound step picks them). */
    const askedSounds = new Map<number, PlannedSound[]>();
    /** The phone buzzing in an earlier shot of this scene, until a shot shows it picked up (or not at all). */
    let ringing: PlannedSound | null = null;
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
      // RULE (12/12/2026, giai đoạn 6 — V1 cảnh 4: "âm meme mặt tỉnh bơ" asked for as a picture-list sound, never
      // picked, left 1.8 s silent): a sound the shot plan asked for that has no hand-picked file is not dropped — it
      // becomes a planned sound of its shot, and the sound step picks it from the library by meaning (or reports the gap).
      if (asset.type === "audio" && asset.shot && shotOrders.has(asset.shot)) {
        const comic = /meme|hài|comedy/i.test(asset.description);
        const list = askedSounds.get(asset.shot) ?? [];
        list.push({
          cue: "",
          what: asset.description.slice(0, 200),
          fn: comic ? "hài" : "phản ứng",
          material: "",
          size: "small",
          emotion: comic ? "hài" : "trung tính",
        });
        askedSounds.set(asset.shot, list);
        diag({
          ruleId: "AUD_ASKED_SOUND",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: asset.shot,
          message: `Âm cảnh yêu cầu chưa chọn file — để bước âm thanh chọn từ thư viện theo nghĩa: ${asset.description.slice(0, 100)}`,
          owner: "builder",
        });
        continue;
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
    const imageAssets = [...scene.requiredAssets, ...(fillers.assets.get(scene.index) ?? [])].filter(
      // (Nor a face sheet: it is only cut into its body's mouth and eyes, `withFace`.)
      (a) => (a.type === "image" || a.type === "graphic") && !isStickerSheet(a) && !isAmbient(a) && !isFaceSheet(a),
    );
    /** The backgrounds' ambient sprites (laid with their background, outside every layout rule). */
    const ambientAssets = scene.requiredAssets.filter(isAmbient);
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
    const voiceOffset = voiceFile && voice ? voiceLead : 0;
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
    // RULE (2/12/2026, "nhịp giữ phản ứng"): the scene's held reaction plays after the words — the voice is shared by the
    // shots before it, it holds HOLD_REACTION_MS of its own (the scene grows by that, the scenes after it move on), and the
    // feeling's longer tail is not added on top (the hold is that room).
    // RULE (V2 s2, 14/12/2026: "Lịch...lịch sử gì cơ??" then "WTF!!!!?" in the next shot): a reaction shot whose own
    // on-screen words the narration says is not a silent hold — it comes on at those words and holds after them.
    const shownWords = (s: SceneShot): string | undefined =>
      scene.requiredAssets
        .filter((a) => a.shot === s.order && a.type === "graphic")
        .map((a) => a.text?.trim() ?? "")
        .find((t) => t !== "" && opensClause(narration, t));
    const saidShot =
      voiceFile && voice ? shots.find((s) => isHoldReaction(scene, shots, s) && shownWords(s) !== undefined) : undefined;
    const heldShot =
      heldOrder !== undefined && heldOrder !== saidShot?.order && voiceFile && voice ? shots.find((s) => s.order === heldOrder) : undefined;
    const voicedShots = heldShot ? shots.filter((s) => s !== heldShot) : shots;
    const lastVoiced = voicedShots[voicedShots.length - 1];
    const sceneTailMs = saidShot ? HOLD_REACTION_MS : heldShot ? VOICE_TAIL_MS : tailMs;
    if (heldShot)
      diag({
        ruleId: "PACE_HOLD_REACTION",
        severity: "info",
        sceneIndex: scene.index,
        shotOrder: heldShot.order,
        message: `Giữ nhịp phản ứng sau lời đọc: shot ${heldShot.order} (${(heldShot.subject ?? "").slice(0, 60)}) đứng ${(HOLD_REACTION_MS / 1000).toFixed(1).replace(".", ",")} s không lời — cảnh dài thêm chừng đó, các cảnh sau lùi theo.`,
        owner: "builder",
        autoFixed: true,
      });
    const needTotal = voicedShots.reduce(
      (sum, shot) => sum + (needOf.get(shot) ?? 0),
      0,
    );
    const holdMaxMs =
      lastVoiced && soundHoldOf(lastVoiced) > 0
        ? SCENE_HOLD_SOUND_MAX_MS
        : SCENE_HOLD_MAX_MS;
    const voiceSpanMs =
      voiceFile && voice
        ? voiceLead + voice.durationMs + sceneTailMs
        : null;
    if (voiceSpanMs !== null && sceneTailMs !== VOICE_TAIL_MS) {
      diag({
        ruleId: "PACE_SCENE_HOLD",
        severity: "info",
        sceneIndex: scene.index,
        message: `Câu cuối cảnh có cảm xúc: giữ hình ${(tailMs / 1000).toFixed(1)}s sau lời (thay vì ${(VOICE_TAIL_MS / 1000).toFixed(1)}s) để cảm xúc lắng trước khi chuyển cảnh.`,
        owner: "builder",
        autoFixed: true,
      });
    }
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
    /** Each word with when it sounds (voice time): what a puppet person's mouth follows. */
    const syllables = cueTimes ? syllablesOf(speechLines, cueTimes) : [];
    /** Until when (timeline) each puppet body was last shown with its changed face. */
    const faceHeldUntil = new Map<PuppetMedia, number>();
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

    // When the voice says the words each shot's pictures and on-screen words come on with (voice time). A cut never
    // leaves a shot's words to be spoken during the shot before it, nor its own words after it is gone (V4 27/11/2026:
    // s11's heading came on a sentence late — its words were said in shot 1; s14's three icons were on screen before
    // "hẹn hò, hôn nhân, công sở" were said, in shot 3).
    const cueSaid = (s: SceneShot): number[] => {
      if (!spokenAt) return [];
      const times: number[] = [];
      for (const a of imageAssets) {
        if (a.shot !== s.order || (a.type === "image" && a.layer !== "cutout")) continue;
        const phrases = [
          tagOf(a)?.cue?.trim(),
          ...(a.type === "graphic" ? wordPhrases(a.text ?? "") : []),
        ].filter((p): p is string => Boolean(p));
        for (const phrase of phrases) {
          const at = spokenAt(phrase, 0, Number.MAX_SAFE_INTEGER);
          if (at === null) continue;
          times.push(at);
          break;
        }
      }
      return times;
    };

    // RULE (V2 s1, 14/12/2026, "lời thoại lệch với cảnh, có thể ngắt nghỉ theo ngữ cảnh"): the scene step says which words
    // each shot begins on (its first planned sound's cue). When those words open a clause, the shot comes on just before
    // them, whatever a picture's tag says (the phone of shot 1 was tagged with shot 2's "với lấy điện thoại", so shot 1
    // stayed through it and the voice ran a shot ahead of the picture).
    const beginsAt = (s: SceneShot, after: number): number | null => {
      if (!spokenAt) return null;
      const cue =
        (scene.shots ?? [])
          .find((x) => x.order === s.order)
          ?.sounds?.map((x) => x.cue.trim())
          .find(Boolean) ?? (s === saidShot ? shownWords(s) : undefined);
      return cue && opensClause(narration, cue) ? spokenAt(cue, after, Number.MAX_SAFE_INTEGER) : null;
    };

    for (const shot of shots) {
      // A voiced scene shares what's left of the voice among the shots still to come
      // (a cut moved to a pause takes from or gives to them all — never just the last one).
      const plannedLeft = voicedShots
        .slice(Math.max(0, voicedShots.indexOf(shot)))
        .reduce((sum, s) => sum + weightMs(s), 0);
      let durationMs =
        (voicedMs
          ? Math.round(
              (weightMs(shot) *
                Math.max(0, sceneStart + voicedMs + inserted() - cursor)) /
                Math.max(1, plannedLeft),
            )
          : Math.round(plannedMs(shot) * stretch)) + carryMs;
      /** The cut after this shot falls just before the next shot's planned words. */
      let onWords = false;
      // The held reaction: its own time after the words.
      if (shot === heldShot) durationMs = HOLD_REACTION_MS;
      // The last shot ends exactly where the voice (plus its breath) does.
      else if (voicedMs && shot === lastVoiced)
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
        const left = voicedShots.length - 1 - voicedShots.indexOf(shot);
        // The end of a sentence (a long pause) beats a comma's breath a bit nearer: no cutting mid-sentence.
        const score = (c: { at: number; length: number }) =>
          Math.abs(c.at - plannedEnd) - SENTENCE_PAUSE_WEIGHT * c.length;
        // Where the voice pauses; and where one phrase ends and the next begins (read off the alignment) when the reader
        // doesn't pause there — a cut still falls between phrases, never in the middle of one.
        // RULE (V4 27/11/2026, user: "lời thoại không được cắt ngang, kể cả chuyển cảnh mà chưa đọc hết thì vẫn phải đọc
        // tiếp hoặc kéo dài cảnh đó ra"): only a line that ends a sentence or a clause (. ! ? … , ; :) is a place to cut —
        // a subtitle line broken for its length ("…trên ứng dụng hẹn hò người") is in the middle of the words. A pause of
        // the reader counts when it is at such an end; one anywhere else is a breath inside the sentence.
        const closes = (i: number) => /[.!?…,;:]["”'»)]*$/.test((speechLines[i] ?? "").trim());
        const lineEnds = (lineTimes ?? []).slice(0, -1).map(([, to], i) => ({
          at: valleyNear(to),
          length: 0,
          valley: true,
          clause: closes(i),
        }));
        const phraseEnds = lineEnds.filter((c) => c.clause);
        const clauseTimes = (lineTimes ?? []).slice(0, -1).flatMap(([, to], i) => (closes(i) ? [to] : []));
        const realPauses = innerPauses.map((p) => ({
          at: Math.max(
            p.startMs + CUT_BEFORE_PHRASE_MS,
            p.endMs - CUT_BEFORE_PHRASE_MS,
          ),
          length: p.endMs - p.startMs,
          valley: false,
          // (No alignment: every pause of the reader is taken as one between phrases, as before.)
          clause: !lineTimes || clauseTimes.some((t) => t >= p.startMs - 250 && t <= p.endMs + 250),
        }));
        /** Places between sentences/clauses, best first; then, only when there is none, the rest. */
        const clauseCuts = [...realPauses.filter((c) => c.clause), ...phraseEnds];
        const otherCuts = [...realPauses.filter((c) => !c.clause), ...lineEnds.filter((c) => !c.clause)];
        const roomFor = ({ at }: { at: number }) =>
          at > shotStart + MIN_SHOT_MS &&
          at < voicedMs - voiceOffset - left * MIN_SHOT_MS;
        // RULE (V4 20:25 export, 8–9 s: "như bị vấp"): a REAL pause of the reader (a comma's, a full stop's) is always
        // preferred, even a little further off — a quiet dip between two words is only the last resort, because silence
        // put there breaks the phrase ("là bố của | bạn gái Tùng, …": the comma after "Tùng" was the pause to cut on).
        // A picture is up at least MIN_PICTURE_MS (the check `VIS_TOO_FAST` says so too): of the places to cut, those that
        // leave it that long win; only when none does, a nearer one (V4 19:37 export: two 1.3 s shots in scene 3).
        type CutAt = { at: number; length: number; valley: boolean; clause?: boolean };
        const choose = (list: CutAt[]) => {
          const longEnough = list.filter(
            ({ at }) => at >= shotStart + MIN_PICTURE_MS,
          );
          return (longEnough.length > 0 ? longEnough : list).sort(
            (a, b) => score(a) - score(b),
          )[0];
        };
        const near = (c: CutAt, ms: number) => roomFor(c) && Math.abs(c.at - plannedEnd) <= ms;
        // (A sentence's end a little further off beats a cut inside the sentence: the shot is held longer instead.)
        const chosen: CutAt | undefined =
          choose(realPauses.filter((c) => c.clause && near(c, CUT_TO_PAUSE_MS))) ??
          choose(phraseEnds.filter((c) => near(c, Math.min(CUT_TO_PAUSE_MS, Math.max(900, durationMs / 2))))) ??
          choose(clauseCuts.filter((c) => near(c, CUT_TO_CLAUSE_MS))) ??
          choose(clauseCuts.filter((c) => roomFor(c))) ??
          choose(realPauses.filter((c) => !c.clause && near(c, CUT_TO_PAUSE_MS))) ??
          choose(lineEnds.filter((c) => !c.clause && near(c, Math.min(CUT_TO_PAUSE_MS, Math.max(900, durationMs / 2)))));
        // The cut keeps each shot's words in it: no later than the first words of the next shot's pictures, and (when
        // that leaves room) no sooner than MIN_ON_SCREEN_MS after this shot's last ones.
        const nextShot = shots[shots.indexOf(shot) + 1];
        const nextCues = nextShot ? cueSaid(nextShot) : [];
        const ownCues = cueSaid(shot);
        // (Words the next shot only repeats — a title already up in this shot — were said before: not its mark.)
        const ahead = nextCues.filter((c) => c > shotStart + MIN_SHOT_MS);
        const hiRaw = ahead.length ? Math.min(...ahead) : undefined;
        // The shot stays until the LINE that its words are in has been read (V4 s21/1, 27/11/2026: the three crossed-out
        // pictures left the screen just as the line about them began) — at least MIN_ON_SCREEN_MS after their words.
        const lineEnd = (at: number) =>
          (lineTimes ?? []).find(([from, to]) => at >= from && at < to)?.[1] ?? at;
        // (…the "1 s after the words" is capped by the next shot's first words: a label said at the end of its line used to
        // push the lower bound past the upper one, the bound was dropped and the pictures left before their words — V4
        // s14/2, 27/11/2026: heart, ring and briefcase on screen a sentence before "từ hẹn hò, hôn nhân, công sở".)
        const loRaw = ownCues.length
          ? Math.max(
              ...ownCues.map((c) =>
                Math.max(lineEnd(c), Math.min(c + MIN_ON_SCREEN_MS, hiRaw ?? Number.POSITIVE_INFINITY)),
              ),
            )
          : undefined;
        // The next shot's words in the middle of a sentence: the cut goes back to that sentence's start — or, when this
        // shot's own words are in the same sentence, waits for its end, and the next shot's pictures come on at the cut
        // (V4 s11, 27/11/2026: the cut fell on "tất cả" in "của tất cả mọi người đều công khai", where the next shot's
        // heading words began).
        // (Its words' LINE read is the firm bound; the extra second on screen gives way to a cut between sentences — V4
        // s10/1, s14/2, s22/1, 27/11/2026: that second pushed the cut past the sentence's end, into the next one.)
        const loHard = ownCues.length ? Math.max(...ownCues.map(lineEnd)) : undefined;
        let hi = hiRaw;
        if (hi !== undefined && lineTimes) {
          const before = clauseCuts.filter((c) => roomFor(c) && c.at <= hi! + CUT_BEFORE_PHRASE_MS).map((c) => c.at);
          const snap = before.length ? Math.max(...before) : undefined;
          hi = snap !== undefined && (loHard === undefined || snap >= loHard - CUT_BEFORE_PHRASE_MS) ? snap : undefined;
        }
        const lo =
          loRaw !== undefined && (hi === undefined || loRaw <= hi)
            ? loRaw
            : loHard !== undefined && (hi === undefined || loHard <= hi + CUT_BEFORE_PHRASE_MS)
              ? Math.min(loHard, hi ?? loHard)
              : undefined;
        const fits = (at: number) =>
          (lo === undefined || at >= lo) && (hi === undefined || at <= hi);
        const fitsHard = (at: number) =>
          (loHard === undefined || at >= loHard - CUT_BEFORE_PHRASE_MS) && (hi === undefined || at <= hi);
        let cut = chosen;
        const begins = nextShot ? beginsAt(nextShot, shotStart + MIN_SHOT_MS) : null;
        if (begins !== null && roomFor({ at: begins })) {
          onWords = true;
          const off = (p: { endMs: number }) => Math.abs(p.endMs - begins);
          const pause = innerPauses.filter((p) => off(p) <= SHOT_WORDS_PAUSE_MS).sort((a, b) => off(a) - off(b))[0];
          cut = pause
            ? { at: Math.max(pause.startMs + CUT_BEFORE_PHRASE_MS, pause.endMs - CUT_BEFORE_PHRASE_MS), length: pause.endMs - pause.startMs, valley: false, clause: true }
            : { at: valleyNear(begins), length: 0, valley: true, clause: true };
          if (cut.at !== chosen?.at)
            diag({
              ruleId: "PACE_SHOT_WORDS",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: "Cắt đúng chỗ lời đọc bắt đầu câu của shot sau (câu mốc ghi ở bước lên shot) — hình và lời đi cùng nhau.",
              owner: "builder",
              autoFixed: true,
            });
        } else if ((lo !== undefined || hi !== undefined) && (!cut || !fits(cut.at))) {
          // Between sentences above all: with both bounds, then this shot's line read, then the next shot's words not
          // yet said, then anywhere between sentences; only then inside one.
          cut =
            choose(clauseCuts.filter((c) => roomFor(c) && fits(c.at))) ??
            choose(clauseCuts.filter((c) => roomFor(c) && fitsHard(c.at))) ??
            choose(clauseCuts.filter((c) => roomFor(c) && (loHard === undefined || c.at >= loHard - CUT_BEFORE_PHRASE_MS))) ??
            choose(clauseCuts.filter((c) => roomFor(c) && (hi === undefined || c.at <= hi))) ??
            choose(clauseCuts.filter((c) => roomFor(c))) ??
            choose(otherCuts.filter((c) => roomFor(c) && fits(c.at)));
          const planned = chosen?.at ?? shotStart + durationMs;
          if (!cut && !fits(planned)) {
            const target = Math.min(hi ?? Infinity, Math.max(lo ?? -Infinity, planned));
            cut = { at: valleyNear(target), length: 0, valley: true, clause: false };
            if (!fits(cut.at)) cut = { at: target, length: 0, valley: true, clause: false };
          }
          if (cut && cut !== chosen)
            diag({
              ruleId: "PACE_CUT_ON_CUE",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Dời cú cắt để chữ/hình hiện đúng lúc lời đọc nói tới (${hi !== undefined ? "trước lời của shot sau" : "sau lời của chính shot này"}).`,
              owner: "builder",
            });
        }
        if (cut !== undefined && cut.at > shotStart) {
          durationMs = cut.at - shotStart;
          if (cut.valley) valleyCuts.push(cut.at);
        }
        // Measured: a cut that still falls inside a sentence (no sentence/clause end anywhere it could go) — the scene has
        // more shots than its words have places to cut.
        const cutAtVoice = cut !== undefined && cut.at > shotStart ? cut.at : shotStart + durationMs;
        if (!onWords && lineTimes && !clauseCuts.some((c) => Math.abs(c.at - cutAtVoice) <= CUT_BEFORE_PHRASE_MS + 40))
          diag({
            ruleId: "PACE_CUT_MID_SPEECH",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Cú cắt sau shot này rơi giữa câu (không có chỗ hết câu hay dấu phẩy nào đủ gần) — lời đọc bị cắt ngang. Cảnh có nhiều shot hơn số câu: gộp shot, hoặc lên shot lại để mỗi shot trọn một câu.`,
            owner: "scene-prompt",
          });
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
      const last = shot === shots[shots.length - 1] || shot === lastVoiced;
      // (As always: a picture with words, a diagram or people takes a little from the shots after.)
      if (readMs && durationMs < readMs && !last) {
        const left = voicedShots.length - 1 - voicedShots.indexOf(shot);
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
              actionHoldOf(own),
            );
      // An action shot may wait a little longer for its gesture at the reader's pause.
      const actionShot = actionHoldOf(own) > 0;
      // The items of this shot come on at their words: the reader's real pause just before each gets long enough for it.
      if (voicedMs && spokenAt) {
        const from = toVoice(cursor);
        const to = from + durationMs;
        const cues = scene.requiredAssets
          .filter((a) => a.shot === shot.order && !isCharacter(a) && (a.layer === "cutout" || a.type === "graphic"))
          .map((a) => tagOf(a)?.cue?.trim())
          .filter((c): c is string => Boolean(c));
        let added = 0;
        for (const cue of cues) {
          if (added >= ITEM_BREATHS_PER_SHOT) break;
          const v = spokenAt(cue, from, to);
          if (v === null) continue;
          const pause = innerPauses.find(
            (p) => p.endMs >= v - 300 && p.endMs <= v + 60 && p.startMs > from + 200 && p.endMs < to - 150,
          );
          if (!pause || gaps.some((g) => g.at >= pause.startMs && g.at <= pause.endMs)) continue;
          const have = pause.endMs - pause.startMs;
          const add = ITEM_BREATH_MS - have;
          if (add < MIN_BREATH_ADD_MS) continue;
          const at = Math.round(pause.startMs + have / 2);
          gaps.push({ at, ms: add, tl: toTimeline(at) });
          gaps.sort((a, b) => a.at - b.at);
          durationMs += add;
          added++;
          diag({
            ruleId: "PACE_ITEM_BREATH",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Nghỉ thêm ${(add / 1000).toFixed(1)}s trước "${cue}" để item kịp hiện ra.`,
            owner: "builder",
            autoFixed: true,
          });
        }
      }
      // RULE: the breath at a cut between phrases is a real one (a full stop's, a comma's), made longer when the reader's
      // is shorter — silence goes into the voice there, so a cut never lands on words running on.
      if (voicedMs && !last) {
        // (Read off the timeline: silence already put into this shot is not voice time.)
        const breathAt = toVoice(cursor + durationMs);
        const breathPause =
          innerPauses.find(
            (p) => breathAt >= p.startMs - 60 && breathAt <= p.endMs + 60,
          ) ??
          (valleyCuts.some((v) => Math.abs(v - breathAt) <= 60)
            ? { startMs: breathAt, endMs: breathAt }
            : undefined);
        if (breathPause) {
          const have = breathPause.endMs - breathPause.startMs;
          // RULE (V37 review, 28/11/2026: "setup → thông tin bất ngờ → phản ứng; thử nghỉ 0.3–0.7 giây"): the line cut
          // into a reaction shot is a punchline — it gets its beat before the face, even after a comma.
          const next = shots[shots.indexOf(shot) + 1];
          const intoReaction = next !== undefined && reactionShot(scene.index, next);
          const add =
            Math.max(
              have >= SENTENCE_PAUSE_MS ? SENTENCE_BREATH_MS : COMMA_BREATH_MS,
              intoReaction ? PUNCHLINE_BEAT_MS : 0,
            ) - have;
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
      if (durationMs < holdMs && shot !== heldShot) {
        // The same cut as the breath above: `toVoice(cursor) + durationMs` counted that breath as words read and put
        // the hold's silence inside the next phrase ("…thấy ⏸ một thông báo", 14/12/2026).
        const cutAt = toVoice(cursor + durationMs);
        const pauseHere = innerPauses.find(
          (p) => cutAt >= p.startMs - 60 && cutAt <= p.endMs + 60,
        );
        // (Where the next shot's words begin, the voice may always wait: it is a break the scene step made.)
        const atPause = !voicedMs || last || onWords || pauseHere !== undefined;
        if (atPause) {
          // Between sentences the reader may breathe longer; inside one (a comma) only a little.
          const sentenceEnd =
            last ||
            !voicedMs ||
            (pauseHere !== undefined &&
              pauseHere.endMs - pauseHere.startMs >= SENTENCE_PAUSE_MS);
          const ms = Math.min(
            onWords && actionShot
              ? SHOT_WORDS_WAIT_MS
              : (sentenceEnd ? MAX_SENTENCE_PAUSE_INSERT_MS : MAX_PAUSE_INSERT_MS) * (actionShot ? ACTION_PAUSE_GAIN : 1),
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
      if (actionShot && shot !== heldShot && durationMs < actionHoldOf(own) - ACTION_SHORT_SLACK_MS)
        diag({
          ruleId: "PACE_ACTION_SHORT",
          severity: "warning",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Shot có động tác (sprite phát một lượt) chỉ ${(durationMs / 1000).toFixed(1)} s, cần ~${(actionHoldOf(own) / 1000).toFixed(1)} s để động tác diễn hết và dừng một nhịp — lời của shot quá ngắn và không có chỗ ngắt để giữ hình: gộp với câu kề bên, hoặc để shot mang trọn một câu.`,
          owner: "scene-prompt",
        });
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
      // RULE (2/12/2026, "nhịp giữ phản ứng"): the held reaction is never bare — no words there, so it carries a sound:
      // its own planned ones (landing on its start, the words they answer were said before it), else a reaction sound by
      // meaning: a meme of the right shade in a comedy, the small real sound of what is seen in other genres (the library
      // lacking one is reported by the sound step, AUD_LIBRARY_GAP — never left silent).
      const asked = askedSounds.get(shot.order) ?? [];
      const shotSounds: PlannedSound[] =
        shot === heldShot && recipe.sfx.enabled && !shot.sounds?.length && !asked.length
          ? [
              video.videoGenre === "comedy"
                ? { cue: "", what: `phản ứng sau câu đùa: ${(shot.subject ?? "").slice(0, 120)}`, fn: "hài", material: "", size: "small", emotion: "hài" }
                : { cue: "", what: `âm nhỏ của việc đang thấy: ${(shot.subject ?? "").slice(0, 120)}`, fn: "phản ứng", material: "", size: "small", emotion: "trung tính" },
            ]
          : [...(shot.sounds ?? []), ...asked];
      const rings = shotSounds.find((s) => PHONE_RINGS.test(s.what));
      if (rings) ringing = rings;
      else if (ringing && recipe.sfx.enabled) {
        if (!phoneLeftRinging(scene.requiredAssets.filter((a) => a.shot === shot.order && !a.ambientOf).map((a) => a.description))) ringing = null;
        else {
          const rest = { untilMs: cursor + durationMs };
          sfxEvents.push({
            atMs: cursor,
            kind: "planned",
            meaning: "vibrate",
            about: `${ringing.what} (vẫn rung: chưa ai cầm máy)`.slice(0, 200),
            sceneIndex: scene.index,
            priority: 0,
            mustSound: true,
            rings: rest,
          });
          // (Up to the next cut: the silences put in at cuts belong to this shot — it still rings through them.)
          const end = toVoice(rest.untilMs);
          settle.push(() => (rest.untilMs = toTimeline(end)));
        }
      }
      // The planned sounds of this shot: each on its words in the shot (a comic accent just after the words
      // it closes), else at the shot's start.
      if ((planned || shot === heldShot || asked.length > 0) && recipe.sfx.enabled && shotSounds.length) {
        const from = toVoice(cursor);
        for (const sound of shotSounds) {
          // A comic accent (and, in a comedy video, every reaction's meme) lands after its words.
          const comic =
            comicPlanned(sound) ||
            (video.videoGenre === "comedy" && memeMeaningFor(sound) !== null);
          // RULE (22/11/2026, "sound ghép bị lệch"): the cue's first word is estimated from the line's length, so it may
          // fall a little before the cut — looked for from CUE_EARLY_MS before the shot. A comic accent's words are looked
          // for in the whole scene (it lands after them, never before its shot); an action's sound stays in its shot.
          // (The reaction said in its own shot: its sound answers those words.)
          const cue = sound.cue.trim() || (shot === saidShot && sound === shotSounds[0] ? (shownWords(shot) ?? "") : "");
          const words =
            cue && wordsAt
              ? wordsAt(
                  cue,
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
          // (The held reaction's sound lands a beat into the face — never a hole of 1.5 s on either side of it.)
          if (shot === heldShot && sound === shotSounds[0]) {
            event.atMs = cursor + HOLD_SOUND_AT_MS;
            event.mustSound = true;
            sfxEvents.push(event);
            continue;
          }
          // RULE (12/12/2026, giai đoạn 7 — V1 s4/6: the planned reaction shot the voice had room for played as a plain
          // shot, and its meme was thinned by the meme gap after the bleep 1.5 s before — a 2 s silent face): the scene's
          // reaction shot carries its sound whether or not it is held after the words — never thinned.
          if (sound === shotSounds[0] && isHoldReaction(scene, shots, shot)) event.mustSound = true;
          sfxEvents.push(event);
          // (A sound held to its shot's start stays after the silence put there — else a "ting" rang while the voice
          // still waited on the shot before, V2 s1/3, 14/12/2026.)
          if (at !== null)
            settle.push(
              () =>
                (event.atMs =
                  toTimeline(at, comic && at > from) + (comic ? PUNCHLINE_AFTER_MS : 0)),
            );
        }
      }
      // A shot with no pictures of its own continues the previous shot's picture —
      // its whole point is the camera move ("đẩy máy vào…"), so that move plays
      // even under a locked-off recipe.
      const carried = own.length === 0 && lastShot !== null;
      // RULE (V4 s25/2, 27/11/2026: the man across the table lost his head to the frame's top): an over-the-shoulder
      // picture with the people drawn into it has the faces near its edges — the camera neither tilts nor pushes in on
      // it (it would crop them further).
      const peopleDrawnIn =
        shot.angle === "overShoulder" &&
        !own.some((a) => a.layer === "cutout" && isCharacter(a));
      // RULE (V37 review, 28/11/2026: "zoom vẫn chạy trong lúc chữ nhỏ xuất hiện"): a shot with a screen, a form or a notice
      // to READ holds still — no push-in, no drift, no pan while the viewer reads (a shot carried on for its camera move keeps it).
      const holdForReading = !carried && own.some((a) => readableAsset(a) || tagOf(a)?.readable === true);
      if (holdForReading)
        diag({
          ruleId: "CAM_STILL_FOR_READING",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: "Shot có chữ/màn hình cần đọc: máy đứng yên (không đẩy, không trôi) để người xem đọc.",
          owner: "builder",
          autoFixed: true,
        });
      const moving =
        (recipe.camera.motion === "none" && !carried) || peopleDrawnIn || holdForReading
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
        !peopleDrawnIn &&
        !holdForReading &&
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
            !peopleDrawnIn &&
            !holdForReading &&
            durationMs >= (recipe.camera.holdDrift > 0 ? HOLD_DRIFT_FROM_MS : MIN_DRIFT_FROM_MS)
          ? // RULE (13/12/2026, the user's review of V2_code: "background gần như đứng yên tuyệt đối… như sticker đặt lên ảnh"):
            // no shot of 2 s or more stands frozen — at least a slow drift in (MIN_HOLD_DRIFT over the shot), whatever the recipe.
            driftKnots(
              durationMs,
              Math.max(recipe.camera.holdDrift, MIN_HOLD_DRIFT) * cameraGainFor(shot.shotSize),
            )
          : moving;
      if (moving.length === 0 && !pushIn && knots.length > 0)
        diag({
          ruleId: "CAM_MIN_DRIFT",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Shot ${(durationMs / 1000).toFixed(1)} s không có chuyển động máy theo kế hoạch: máy trôi vào chậm ${(Math.max(recipe.camera.holdDrift, MIN_HOLD_DRIFT) * 100).toFixed(1)}% cho khỏi đứng hình.`,
          owner: "builder",
          autoFixed: true,
        });
      let backdropKnots = pushIn
        ? pushInKnots(durationMs, target, pushGain / 2, pushMs)
        : knots;

      /** How much a background of this shot is blurred when a person is laid over it (0 = sharp), as a share of its width. */
      const backdropBlurOf = (asset: RequiredAsset): number =>
        ASKS_BLUR.test(asset.description.normalize("NFC"))
          ? BLUR_ASKED
          : shot.shotSize === "closeUp" || shot.shotSize === "extremeCloseUp"
            ? BLUR_CLOSE
            : shot.shotSize === "medium"
              ? BLUR_MEDIUM
              : 0;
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
        // RULE (V4 s21/1, 27/11/2026, user: "cảnh này đang thiếu bg"): a plain colour is only for a card of words. A shot
        // showing pictures stands on the video's paper texture (a "nền giấy" picture it already has), else it is reported.
        const pictured = own.some(
          (a) => a !== asset && !isEditorText(a) && !solidBackdropColor(a) && (a.layer === "cutout" || a.type === "image"),
        );
        if (solid && pictured) {
          const paper = await paperBackdrop();
          if (paper) {
            resolved.push({ asset, media: paper });
            diag({ ruleId: "VIS_PAPER_NOT_FLAT", severity: "info", sceneIndex: scene.index, shotOrder: shot.order, message: "Nền màu trơn của shot có hình → dùng nền giấy có vân của video.", owner: "builder", autoFixed: true });
            continue;
          }
          diag({
            ruleId: "VIS_FLAT_BACKDROP_WITH_ITEMS",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message:
              "Shot có hình nhưng nền chỉ là màu trơn và video chưa có ảnh nền giấy nào để dùng — lên shot lại cảnh này với một nền (nền giấy có vân hoặc nền của cảnh).",
            owner: "scene-prompt",
          });
        }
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
        // …but ONLY when a person is laid over it: a backdrop with the people drawn into it (an over-the-shoulder picture,
        // V4 s25/2, 27/11/2026) is already as soft as it was meant to be, and blurring it again took the face of the man
        // across the table.
        // RULE (13/12/2026, the reference film the user set — youtube Amiwz8EdTqQ): a medium or close shot of a person
        // has the room behind them out of focus even when the plan didn't ask (lighter for a medium shot): the person
        // reads as standing in the room, not pasted on a sharp picture.
        const blurBy = backdropBlurOf(asset);
        if (
          asset.layer !== "cutout" &&
          blurBy > 0 &&
          media.paths[0] &&
          own.some((a) => a.layer === "cutout" && isCharacter(a) && !isAmbient(a))
        ) {
          const paths = await blurredFrames(media.paths, media.width, blurBy).catch(() => null);
          if (paths) {
            media = { ...media, paths };
            diag({
              ruleId: "VIS_BLUR_BACKDROP",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `${ASKS_BLUR.test(asset.description.normalize("NFC")) ? "Nền xoá phông" : shot.shotSize === "medium" ? "Trung cảnh có người" : "Cận cảnh có người"} — làm mờ nền khi dựng: ${asset.description.slice(0, 60)}`,
              owner: "builder",
              autoFixed: true,
            });
          }
        }
        // Asset QA: a character that only blinks and talks — head, shoulders and hands never move — plays like a GIF.
        // (A puppet body is one drawing on purpose; what keeps it alive is its face sheet, checked in `withFace`.)
        const still = asset.puppet
          ? null
          : stillCharacter(asset, isCharacter(asset), media, shot.shotSize);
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
      const prevHadPeople = shotHadPeople;
      const prevHadOverlays = shotHadOverlays;
      const hasPeople = resolved.some(({ asset }) => asset.layer === "cutout" && isCharacter(asset));
      if (resolved.length > 0) shotHadPeople = hasPeople;
      shotHadOverlays = resolved.some(({ asset }) => asset.layer === "cutout");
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
        // RULE (12/12/2026, the user: "rung lắc", "nhân vật trôi so với nền"): a person drawn in several frames already
        // moves by its drawing; the breathing scale + sway on top slid the whole figure against a still background
        // (16 px across, 1.8% size in s3/1) and made it jump at a cut on the same background. Only a still breathes.
        if (media.paths.length > 1) return knots;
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
      /** A puppet person's clips: the mouth on the words (when they say them), a blink or the change of face. */
      const puppetSchedule = (puppet: PuppetMedia, from: number, to: number, seed: string) => {
        const said =
          puppet.face === "talk"
            ? (shotMs: number): Mouth => (speakingAt(shotMs) ? mouthAt(syllables, toVoice(cursor + shotMs)) : 1)
            : undefined;
        // (The sixth cell may have changed nothing: then there are no eye states to play.)
        const eyes = "m1e1" in puppet.frames ? puppet.eyes : undefined;
        // The same body carried on from the clip before keeps the face it changed to (no second "change").
        const held = Math.abs((faceHeldUntil.get(puppet) ?? -Infinity) - (cursor + from)) < 100;
        const slots = puppetSlots({ from, to, seed, held, ...(said ? { mouth: said } : {}), ...(eyes ? { eyes } : {}) });
        if (slots.at(-1)?.eyes && eyes !== "blink") faceHeldUntil.set(puppet, cursor + to);
        return slots.map((slot) => {
          const on = slot.eyes ? 1 : 0;
          const frame = puppet.frames[`m${slot.mouth}e${on}`] ?? puppet.frames[`m1e${on}`] ?? 0;
          return { from: slot.from, to: slot.to, frame };
        });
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
        /** Part of the background (an ambient sprite): moves with the backdrop's camera, not the layers'. */
        glued = false,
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
        // (Not an ambient sprite: a fan turning or ripples changing are its whole point — every frame loops.)
        if (loop === "loop" && !glued && shapes && shapes.length === sheet.paths.length) {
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
        // (`sheet`, not `media`: a loop cut down to its steady frames is a new object, and was taken for "not a person" —
        // it got no breathing at all, the figure stood like a statue: V4 s14/2, s15/1, s15/3, s16/1, s18/1, s19/2.)
        const person = role === "cutout" && shotPeople.has(sheet);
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
          : role === "background" || glued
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
        // A person talking while acting: its poses held, changing at the voice's breaks (`poseSwitches`).
        // (Only when some frames share a pose — a sheet of all-different drawings is one action, played as before — and
        // every pose can stay POSE_MIN_MS.)
        // (A pose of one drawing is the in-between of two poses: left out — held alone it is a statue, `MOT_HELD_STILL`.)
        const grouped =
          person && loop !== "loop" ? poseGroups(media.paths.length, media.motion?.frameShape).filter((g) => g.length >= 2) : [];
        const personPoses = grouped.length >= 2 && grouped.length * POSE_MIN_MS <= to - from ? grouped : [];
        if (personPoses.length >= 2)
          diag({
            ruleId: "MOT_POSE_ON_BREAK",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Người đổi ${personPoses.length} tư thế ở chỗ ngắt lời, giữa hai chỗ ngắt chỉ chạy khung cùng tư thế (không lướt cả tấm sprite): ${id}`,
            owner: "builder",
            autoFixed: true,
          });
        // A switch that found no break within POSE_SNAP_MS lands inside a word: the body jumps mid-phrase. The words
        // run on too long for this many poses — fewer poses on the sheet (step 2), or the shot cut at a break.
        const midWord = personPoses.length >= 2 ? poseSwitches(personPoses.length, from, to, speakingAt).filter((t) => speakingAt(t)) : [];
        if (midWord.length)
          diag({
            ruleId: "MOT_POSE_MID_WORD",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            layerIds: [id],
            message: `Người đổi tư thế giữa lời ở ${midWord.map((t) => `${(t / 1000).toFixed(1)} s`).join(", ")} (không có chỗ ngắt gần): vẽ lại sprite ít tư thế hơn — giữ đầu–vai–hông, chỉ đổi mắt, miệng, một tay.`,
            owner: "asset",
            autoFixed: false,
          });
        const puppet = media.puppet;
        (puppet
          ? puppetSchedule(puppet, from, to, id)
          : spriteSchedule(
              media.paths.length,
              from,
              to,
              frameMs,
              loop === "loop",
              person ? speakingAt : undefined,
              person && loop !== "loop" ? tailFrames(media.paths.length, media.motion?.frameShape) : [],
              personPoses,
            )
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
            // A person (it breathes): the held-still check judges these only. A puppet's body is still on purpose.
            ...(person && !puppet ? { person: true } : {}),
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
      const ledger = new ShotLedger();
      shotLedger = ledger;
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
      /**
       * Lays the ambient sprites of the shot's background (`RequiredAsset.ambientOf`) right above it: each where the AI
       * read its thing on the background as picked (`ambient-boxes.ts`), set exactly by its pixels when the two agree —
       * never by the scene plan's box, a guess made before the picture existed. One that can't be placed is left out (a
       * still fan beats two fans). Blurred with a blurred backdrop, moved by its camera, looped over the whole shot. No
       * layout rule sees them. Answers how many.
       */
      /** This shot's backdrop enlarged behind a cut-in, else null (drawn as it is). */
      let cutIn: ClipTransform | null = null;
      const layAmbient = async (bg: RequiredAsset): Promise<number> => {
        const mine = ambientAssets.filter((a) => a.ambientOf === bg.id);
        if (mine.length === 0) return 0;
        const bgPick = picks.get(bg.id);
        const bgImage = bgPick ? await localImageOf(bgPick, scene.index) : null;
        if (!bgImage) return 0;
        const blurBy = own.some((a) => a.layer === "cutout" && isCharacter(a) && !isAmbient(a)) ? backdropBlurOf(bg) : 0;
        const cover = coverOf(canvas, [bgImage.width, bgImage.height]);
        const pictured: { asset: RequiredAsset; picture: LocalImage }[] = [];
        for (const asset of mine) {
          const pick = picks.get(asset.id);
          const image = pick ? await localImageOf(pick, scene.index) : null;
          if (image) pictured.push({ asset, picture: image });
          else
            diag({
              ruleId: "VIS_AMBIENT_SPRITE",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Nền chưa có sprite vật chuyển động (chưa có ảnh): ${asset.description.slice(0, 90)}`,
              owner: "asset",
            });
        }
        const places = pictured.length ? await ambientBoxes(caller, bgImage, pictured) : new Map<string, AssetBox | null>();
        let laid = 0;
        for (const { asset, picture: image } of pictured) {
          const place = places.get(asset.id);
          if (!place) {
            diag({
              ruleId: "VIS_AMBIENT_SPRITE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                place === null
                  ? `Không xác định được chỗ của vật chuyển động trên ảnh nền — để nền đứng yên; vẽ lại sprite cho đúng như trong nền (bước 2): ${asset.description.slice(0, 80)}`
                  : `Chưa hỏi được AI chỗ đặt vật chuyển động của nền — để nền đứng yên, dựng lại để hỏi: ${asset.description.slice(0, 80)}`,
              owner: place === null ? "asset" : "builder",
            });
            continue;
          }
          let media = await mediaOf(asset, image, scene.index, shot.order);
          const locator = await ambientLocatorOf();
          const found = locator
            ? await locator.locate(
                { fileId: bgImage.fileId, path: bgImage.path },
                { fileId: image.fileId, path: image.path },
                gridFromDescription(asset.description),
                place,
                LOCATE_WAY_PLANNED,
              )
            : null;
          if (locator) await locator.save().catch(() => undefined);
          const read = cover.toFrame(place);
          const pixels =
            found?.found && found.box
              ? cover.toFrame({ left: found.box[0], top: found.box[1], width: found.box[2], height: found.box[3] })
              : null;
          const measured = pixels && againstBox(found!.score ?? 0, pixels, read).agreed ? pixels : null;
          const drawn = measured ?? read;
          const asDrawn = pictureBoxFromDrawing(drawn, media.drawings?.[measured ? (found?.frame ?? 0) : 0], false);
          const pictureBox = cutIn ? enlargedBy(asDrawn, cutIn) : asDrawn;
          // A cut-in can push the moving thing out of the picture with the edge of its background: nothing to lay.
          if (
            pictureBox.left + pictureBox.width <= 0 ||
            pictureBox.left >= 1 ||
            pictureBox.top + pictureBox.height <= 0 ||
            pictureBox.top >= 1
          )
            continue;
          if (blurBy > 0) {
            // As blurred as its background: the strength is a share of the FRAME's width, so it is counted on the
            // frame's width in the sprite's own pixels (a sprite shown small needs many of them).
            const frameInSpritePixels = media.width / Math.max(0.01, pictureBox.width);
            const paths = await blurredFrames(media.paths, frameInSpritePixels, blurBy).catch(() => null);
            if (paths) media = { ...media, paths };
          }
          pushLayer(
            `s${scene.index}-${shot.order}-a${laid + 1}`,
            media,
            1 + laid,
            "cutout",
            "contain",
            transformForBox(pictureBox, media, canvas),
            0,
            "loop",
            undefined,
            null,
            durationMs,
            false,
            true,
          );
          laid++;
          diag({
            ruleId: "VIS_AMBIENT_SPRITE",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: measured
              ? `Vật chuyển động của nền chạy lặp, đặt đúng chỗ đo trên ảnh nền (khớp ${(found!.score ?? 0).toFixed(2)}): ${asset.description.slice(0, 80)}`
              : `Vật chuyển động của nền chạy lặp, đặt theo chỗ AI đọc trên ảnh nền: ${asset.description.slice(0, 80)}`,
            owner: "builder",
            autoFixed: Boolean(measured),
          });
        }
        return laid;
      };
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
      /** Ambient sprites laid over this shot's background (the layers above start after them). */
      let ambientLayers = 0;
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
        // (A melt between two angles of one place or one talk is a cut: `cutInsteadOfMelt`.)
        const prevBackground = version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset);
        const curBackground = frame && background === frame.media ? frame.asset : undefined;
        // RULE (V39 2:29, 28/11/2026: the man's close-up at home still see-through over the café's wide shot with him in it):
        // a melt between two shots that BOTH show people puts one face over the other — it is a cut, whatever the place.
        const bothPeople = prevHadPeople && hasPeople;
        const sameMoment = shot !== shots[0] || samePlace(prevBackground, curBackground) || bothPeople;
        const meltCut =
          planned &&
          shot.transitionIn !== undefined &&
          lastBackgroundClipId !== undefined &&
          cutInsteadOfMelt(shot.transitionIn.type, shot.transitionIn.reason ?? "", sameMoment);
        if (meltCut)
          diag({
            ruleId: "TRANS_CUT_SAME_PLACE",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Đổi góc trong cùng nơi chốn/cùng cuộc nói chuyện: cắt thẳng thay cho ${shot.transitionIn!.type} (hoà hình làm hai khuôn mặt chồng lên nhau).`,
            owner: "builder",
            autoFixed: true,
          });
        const look =
          planned && shot.transitionIn && !meltCut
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
        } else if (
          // RULE (V4 27/11/2026, user: "đọc xong chữ biến mất thì chuyển cảnh cắt ngang như bị ngắt, cần làm nó liên kết
          // giữa các cảnh"): a new scene in another place, with no planned way in, melts out of the one before in a short
          // dissolve instead of a hard cut right after the last words — too short to read as a "transition".
          !look &&
          !meltCut &&
          shot === shots[0] &&
          lastBackgroundClipId &&
          background.paths[0] !== lastBackgroundPath &&
          !samePlace(prevBackground, curBackground) &&
          // (Not out of a shot with a person: they would fade see-through over the new place — 28/11 audit. Nor out of one
          // with any picture laid over its background — a hand, a phone: V1 12/12/2026, the phone in the hand faded over the
          // next scene's phone, two phones at once. Only a bare background melts; anything else is a clean cut.)
          !prevHadPeople &&
          !prevHadOverlays &&
          durationMs >= SOFT_JOIN_MS * 3 &&
          !transitions.some((t) => t.afterClipId === lastBackgroundClipId)
        ) {
          const ref = capcutRef(PLANNED_TRANSITIONS.dissolve!.key);
          if (ref) transitions.push({ afterClipId: lastBackgroundClipId, ref: { ...ref, durationMs: SOFT_JOIN_MS } });
          crossfadeEndingAt(visual, cursor, SOFT_JOIN_MS);
          wholeFrameIntro = { kind: "fade", durationMs: SOFT_JOIN_MS };
          diag({
            ruleId: "TRANS_SOFT_JOIN",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Sang cảnh mới ở nơi khác: hoà hình ${SOFT_JOIN_MS} ms thay vì cắt gắt sau câu cuối.`,
            owner: "builder",
            autoFixed: true,
          });
        }
        pendingTransition = null;
        // RULE (14/12/2026, user: "2 đoạn này chuyển cảnh như giật cục"): cut from a medium to a close shot of the same
        // person with the backdrop drawn at the same size, only the person grew and seemed to lunge at the camera.
        const presenter = resolved.find((r) => r.asset.layer === "cutout" && !isAmbient(r.asset) && isCharacter(r.asset));
        const personBox = presenter ? decidedBox(scene.index, shot.order, presenter.asset).box : undefined;
        const rank = SHOT_SIZES.indexOf(shot.shotSize ?? "medium");
        const backdrop = { path: background.paths[0]!, width: background.width, height: background.height };
        if (lastFramed && personBox && !misshapen && rank >= 2 && rank > lastFramed.rank && (await sameFraming(lastFramed.bg, backdrop))) {
          cutIn = cutInTransform(lastFramed.box, personBox);
          diag({
            ruleId: "CAM_CUT_IN_BACKDROP",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Cắt vào cận cùng người, nền cận vẽ cùng cỡ: phóng nền ${CUT_IN_ZOOM}× để máy tiến vào cả khung, không để người nhảy bổ tới.`,
            owner: "builder",
            autoFixed: true,
          });
        }
        lastFramed = personBox ? { box: personBox, bg: backdrop, rank } : null;
        pushLayer(
          `s${scene.index}-${shot.order}-bg`,
          background,
          0,
          "background",
          fit,
          cutIn ?? IDENTITY_TRANSFORM,
          0,
          loop,
        );
        lastBackgroundClipId = visual.at(-1)!.id;
        // Step 3's editor view: which picture this shot's background is (its clip has no asset index).
        if (frame && background === frame.media) lastBackgroundAsset = frame.asset.id;
        if (lastBackgroundAsset) backgroundAssets.set(`s${scene.index}-${shot.order}-bg`, lastBackgroundAsset);
        lastBackgroundPath = background.paths.at(-1)!;
        if (frame !== null && frame.media === background)
          lastBackgroundReal = isRealBackground(frame.asset);
        // RULE (13/12/2026, the user: "bg tạo ra các thành phần trong đó vẫn đứng đơ", "ví dụ sông thì cần có gợn sóng"):
        // the things of the background that move in life play as looping sprites over their own spots.
        if (frame !== null && frame.media === background && !misshapen)
          ambientLayers = await layAmbient(frame.asset);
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
          1 + ambientLayers,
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
          isTitle(r.asset) &&
          (headingHome.get(speechText(r.asset.text)) ?? scene.index) !==
            scene.index &&
          // Never when it would leave the shot with just one small picture (an empty chapter card).
          layered.filter((o) => o !== r && !o.media.text).length > 1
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
        // (A picture the filler step chose for a bare shot is there on purpose: never the one dropped as "the same idea".)
        const counted = cutouts.filter(
          (r) =>
            iconLike(r) &&
            !isCharacter(r.asset) &&
            !r.asset.id.startsWith("filler:"),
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
        // (A pair the voice names one by one — each icon with its own words — is two ideas, and both stay: V4 s15/2,
        // 27/11/2026: "về quyền riêng tư, về y tế" lost its medical icon.)
        const ownCues = new Set(
          icons.map((r) => tagOf(r.asset)?.cue?.trim().toLowerCase()).filter(Boolean),
        );
        const twoIdeas = icons.length === 2 && ownCues.size === 2;
        const drop = new Set(
          reacting || twoIdeas ? [] : counted.length === 2 ? icons.slice(1) : [],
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
      // (Every layer from its first box — the AI's, an edit's, the planner's — so the first rule that sets one is seen.)
      ledger.watch(
        "box",
        () =>
          new Map(
            cutouts.flatMap(({ asset }) => {
              const b = shotBoxes.get(asset.id) ?? screenBox(asset);
              return b ? [[asset.id, { x: b.left + b.width / 2, y: b.top + b.height / 2, size: b.height }] as const] : [];
            }),
          ),
      );
      ledger.mark("(khung ban đầu)");
      /** People lowered so a lamp of the backdrop clears their head: their box may reach past the bottom edge. */
      const loweredForHead = new Set<string>();
      // The house rules on the boxes (stage B, shot-layout/house-rules.ts).
      await applyHouseRules({
        boxByEdit,
        canvas,
        carried,
        continuedIds,
        cutouts,
        diag,
        fixedHere,
        freedRegion,
        isCharacter,
        isPresenter,
        lastBackgroundPath,
        loweredForHead,
        pinnedLayer,
        readableAsset,
        scene,
        screenBox,
        shot,
        shotBoxes,
        shownText,
        spokenAt,
        tagOf,
      });
      const placedBases: ClipTransform[] = [];
      ledger.watch(
        "placed",
        () =>
          new Map(
            cutouts.flatMap(({ asset, media }, i) => {
              const b = placedBases[i];
              if (!b) return [];
              const e = halfExtents(b, media, canvas);
              return [[asset.id, { x: (b.x + 1) / 2, y: (b.y + 1) / 2, size: e.hh }] as const];
            }),
          ),
      );
      const pinned: boolean[] = [];
      const grounded: boolean[] = [];
      /** Text already shown in an earlier shot of the scene: same place and size, no second entrance. */
      const held: boolean[] = [];
      /** Where the scene thumbnail puts each picture of the shot (measured, else read off it), before any growing. */
      const shotOriginalBoxes = new Map<string, AssetBox>();
      for (const { asset, media } of cutouts) {
        if (media.text) continue;
        const b = drawingOf(scene.index, shot.order, asset)?.box ?? (placing.fromThumbnail.has(asset.id) ? placing.boxes.get(asset.id) : undefined);
        if (b && isCharacter(asset)) shotOriginalBoxes.set(asset.id, { ...b });
      }
      for (const { asset, media } of cutouts) {
        // RULE (2/12/2026, "ghép cảnh ảnh phải chính xác như ảnh mẫu"): a picture measured on the shot's scene thumbnail is
        // laid at exactly its measurement — place, size (its first frame's drawing on the drawing's box) — with nothing
        // from the rules of this step (floors, edges, sprite growth, seating, carrying the shot before's place) on top.
        const drawn = media.text ? undefined : drawingOf(scene.index, shot.order, asset);
        // Not measured, but the layout AI read its box off the same thumbnail (and no edit boxed it): that box is the
        // drawing's box too ("ôm sát hình đó trong ảnh mẫu"), laid the same way — not through the plan's estimates (2/12/2026,
        // s4/3: the three girls' heads landed 12% higher than the thumbnail, their box taken as the sprite cell's).
        const readOff =
          drawn || media.text || !placing.fromThumbnail.has(asset.id) || boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`)
            ? undefined
            : placing.boxes.get(asset.id);
        if (drawn || readOff) {
          // RULE (2/12/2026, s2/3, s3/2, s4/1: a sprite cut at the chest/thigh laid at the thumbnail's head size ended 3–17%
          // above the bottom edge, a strip of stage under a flat cut — the thumbnail draws the body on to the edge): a
          // person cut flat at the bottom whose cut lands above the bottom edge grows about its top until the cut is on the
          // edge (×1.2 at most; more is the picture's fault, left as it is and reported by the stub/floating checks).
          const box = drawn?.box ?? readOff!;
          const bottom = box.top + box.height;
          if ((isCharacter(asset) || isLimbDescription(asset.description)) && (media.cutBottom || media.cut?.bottom) && bottom > 0.75 && bottom < 0.995) {
            // (2/12/2026, s4/1: three people each grown ×1.1–1.2 closed the thumbnail's gaps — the bride's hand in the
            // bridesmaid's hair.) It grows only as far as it keeps its gap to the people beside it (2% at least, or the
            // thumbnail's own when smaller); what the cut still lacks is made up by lowering it (10% at most).
            const CLEAR = 0.02;
            let side = Infinity;
            for (const [otherId, other] of shotOriginalBoxes) {
              if (otherId === asset.id || other.top > box.top + box.height || box.top > other.top + other.height) continue;
              const gap = other.left >= box.left + box.width / 2 ? other.left - (box.left + box.width) : box.left - (other.left + other.width);
              side = Math.min(side, Math.max(0, gap - Math.min(CLEAR, Math.max(0, gap))));
            }
            const k = Math.max(1, Math.min(1.2, (1 - box.top) / box.height, 1 + (2 * side) / box.width));
            const lowered = Math.min(0.1, Math.max(0, 1 - (box.top + box.height * k)));
            const grown = { left: box.left + (box.width * (1 - k)) / 2, top: box.top + lowered, width: box.width * k, height: box.height * k };
            if (drawn) drawn.box = grown;
            else placing.boxes.set(asset.id, grown);
            if (k > 1.005 || lowered > 0.005)
              fixedHere(
                "LAY_BUST_ON_EDGE",
                `${asset.description.slice(0, 40)}: đường cắt ở ${Math.round(bottom * 100)}% khung — ${k > 1.005 ? `phóng ×${k.toFixed(2)} quanh đỉnh đầu` : ""}${k > 1.005 && lowered > 0.005 ? ", " : ""}${lowered > 0.005 ? `hạ ${Math.round(lowered * 100)}%` : ""} cho chạm mép dưới như ảnh cảnh mẫu (giữ khoảng cách với người bên cạnh).`,
              );
          }
          const exact = drawn
            ? transformForBox(pictureBoxFromDrawing(drawn.box, media.drawings?.[drawn.frame], drawn.flipped), media, canvas)
            : transformForBox(pictureBoxFromDrawing(placing.boxes.get(asset.id)!, media.drawings?.[0], false), media, canvas);
          const before = laidBases.get(asset.id);
          placedBases.push(exact);
          pinned.push(true);
          grounded.push(false);
          // Carried on from the shot before at the same place: no second entrance.
          held.push(
            Boolean(
              (carried || continuedIds.has(asset.id)) &&
                before &&
                Math.abs(before.x - exact.x) < 0.005 &&
                Math.abs(before.y - exact.y) < 0.005 &&
                Math.abs(before.scale - exact.scale) < 0.005 * exact.scale,
            ),
          );
          continue;
        }
        const words =
          asset.type === "graphic"
            ? asset.text
              ? normalizedWords(asset.text)
              : quotedText(asset.description)
            : null;
        // Words already on screen keep their place — unless this shot has a box edit for them NEWER than the one
        // their place came from (V4 s17, 27/11/2026: an AI fix moving "SỚM" off "NHIỀU" was ignored in every shot
        // after the first, because held words never looked at the edits).
        const textRank = editRank.get(`${scene.index}/${shot.order}/${asset.id}`);
        const shown =
          words &&
          (textRank === undefined ||
            textRank < (shownTextRank.get(words) ?? -1))
            ? shownText.get(words)
            : undefined;
        if (shown) {
          placedBases.push(shown);
          pinned.push(true);
          grounded.push(false);
          held.push(true);
          continue;
        }
        // Carried on (a push-in on the same picture): exactly where the shot before laid it out — unless this shot has
        // a box edit NEWER than the one the shot before used (V4 s17/3, 26/11/2026: a strike line kept shot 2's box over
        // shot 3's own edit). An older edit of this shot gives way: one picture never jumps at a cut, the newest wins.
        const ownRank = editRank.get(`${scene.index}/${shot.order}/${asset.id}`);
        const rankBefore = laidEditRank.get(asset.id) ?? -1;
        const kept =
          (carried || continuedIds.has(asset.id)) &&
          !media.text &&
          (ownRank === undefined || ownRank < rankBefore)
            ? laidBases.get(asset.id)
            : undefined;
        if (kept) {
          keptRank.set(asset.id, rankBefore);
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
        // (Only a person placed by words: a box — the AI's, an edit's, the thumbnail's, or one the house rules above set —
        // already decided the size; growing it again here undid their caps and pushed heads into the words: 28/11 audit.)
        if (
          character &&
          !boxed &&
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
        if (boxed && spriteBoxGrow(media.subjectShare) > 1) {
          base = {
            ...base,
            scale:
              Math.round(
                base.scale * spriteBoxGrow(media.subjectShare) * 10000,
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
        // (…and any other thing whose words say it comes from a frame edge — a shaft of light "từ trên xuống" — cut by that
        // edge the same way: V4 s21/2, 27/11/2026.)
        const namedEdges =
          asset.layer === "cutout" && !isCharacter(asset) && !isLimbDescription(asset.description)
            ? namedEntryEdges(`${asset.description} ${asset.placement ?? ""}`)
            : undefined;
        const comesFromEdge = Boolean(
          namedEdges && (namedEdges.top || namedEdges.bottom || namedEdges.left || namedEdges.right),
        );
        // A locked box (an edit's, or one located in the scene thumbnail) is never moved to an edge: the thumbnail is the
        // target (2/12/2026, "Nếu - Thì" s5/1: a hand "vào từ mép dưới-trái" was pulled to the left edge, off the
        // thumbnail's centred hand, and every review fix was undone). It is reported for its owner instead, below.
        const lockedBox = Boolean(planBox) && pinnedLayer(scene.index, shot.order, asset);
        const limbCut =
          !lockedBox &&
          asset.layer === "cutout" && (isLimbDescription(asset.description) || comesFromEdge)
            ? (() => {
                const named = namedEntryEdges(
                  `${asset.description} ${asset.placement ?? ""}`,
                );
                const seen = comesFromEdge ? undefined : media.cut;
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
        if (lockedBox && planBox && asset.layer === "cutout" && isLimbDescription(asset.description)) {
          const cut = media.cut;
          const floating =
            (cut?.bottom && !boxTouches.bottom) ||
            (cut?.left && !boxTouches.left) ||
            (cut?.right && !boxTouches.right) ||
            (cut?.top && !boxTouches.top);
          if (floating)
            diag({
              ruleId: "LAY_LIMB_ON_EDGE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Tay/cánh tay bị cắt ở mép ảnh nhưng khung đã khoá (theo ảnh cảnh mẫu hoặc lệnh sửa) không chạm mép đó — giữ đúng khung, không dời; nếu đầu cắt lơ lửng thì vẽ lại tay cho khớp ảnh cảnh mẫu: ${asset.description.slice(0, 50)}`,
              owner: "asset",
              autoFixed: false,
            });
        }
        // On the frame's bottom edge: a picture cut at its bottom whose box reaches the edge, or any picture the plan
        // put on the edge (V3 20/11: POV hands with a phone, drawn with a margin under the sleeves, stopped 3% short of
        // the edge and floated — the check called them a prop blown up).
        // RULE (V4 s12/2, 28/11/2026, user: "tại sao nhân vật này lại bị xén đi nhiều vậy?"): a person cut flat at the
        // bottom (chest, waist) has nothing in the frame to hide that cut unless they sit behind the backdrop's desk — so the
        // cut goes on the frame's bottom edge even when the AI's box stopped short of it (the bust floated with the room
        // showing under the cut).
        const hiddenCut =
          placing.rests.get(asset.id)?.behind === true ||
          /\bsau\s+(?:bàn|quầy|mâm|vô\s+lăng)/iu.test(`${asset.placement ?? ""} ${asset.description}`);
        const bustToEdge = bust && character && !touches.bottom && !hiddenCut;
        if (bustToEdge)
          diag({
            ruleId: "LAY_BUST_ON_EDGE",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Người cắt ngang thân ở đáy ảnh mà khung không chạm đáy khung hình — đã dán đường cắt vào đáy khung: ${asset.description.slice(0, 50)}`,
            owner: "builder",
            autoFixed: true,
          });
        const onBottomEdge = bust
          ? touches.bottom || bustToEdge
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
      // (Changes made while placing by the boxes — height floors, edge snapping, sprite growth — have no rule name of
      // their own: put on this step.)
      ledger.mark("đặt theo khung (bước C)");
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
      ledger.mark("avoidOverlap");
      // Which pictures belong to another (a mark on a face, a cross on its paper, a bubble by its speaker), read now that
      // every picture has its place — the end of the shot puts each back by its host if the host moved
      // (`shot-layout/relations.ts`).
      const boxNow = (base: ClipTransform, media: Media): AssetBox => {
        const e = halfExtents(base, media, canvas);
        return { left: (base.x - e.hw + 1) / 2, top: (base.y - e.hh + 1) / 2, width: e.hw, height: e.hh };
      };
      const placedThen = new Map(
        cutouts.flatMap(({ asset, media }, i) => (bases[i] && !media.text ? [[asset.id, boxNow(bases[i]!, media)] as const] : [])),
      );
      const relations: Relation[] = [];
      {
        const pictures = cutouts.filter(({ media }) => !media.text);
        const people = pictures.filter(({ asset }) => isCharacter(asset));
        const things = pictures.filter(
          ({ asset }) => !isCharacter(asset) && !isMarkDescription(asset.description) && !tagOf(asset)?.relational && !tagOf(asset)?.bubble && !tagOf(asset)?.onFace,
        );
        const nearest = (box: AssetBox, among: typeof pictures) =>
          among
            .map((c) => ({ c, box: placedThen.get(c.asset.id) }))
            .filter((x): x is { c: (typeof pictures)[number]; box: AssetBox } => Boolean(x.box))
            .sort((a, b) => Math.abs(a.box.left + a.box.width / 2 - (box.left + box.width / 2)) - Math.abs(b.box.left + b.box.width / 2 - (box.left + box.width / 2)))[0];
        // What the layout AI said belongs to what comes first (giai đoạn 7); the guesses below are for the rest.
        const inShot = new Set(pictures.map(({ asset }) => asset.id));
        const said = new Set<string>();
        for (const r of placing.relations.get(`${scene.index}/${shot.order}`) ?? []) {
          if (r.kind === "labelOf" || !inShot.has(r.dependent) || !inShot.has(r.host)) continue;
          relations.push({ kind: r.kind, dependent: r.dependent, host: r.host });
          said.add(r.dependent);
        }
        for (const { asset } of pictures) {
          const box = placedThen.get(asset.id);
          if (!box || isCharacter(asset) || said.has(asset.id)) continue;
          const tag = tagOf(asset);
          if (tag?.onFace) {
            const host = nearest(box, people);
            if (host) relations.push({ kind: "faceMarkOf", dependent: asset.id, host: host.c.asset.id });
          } else if (tag?.bubble && tag.role !== "expressive") {
            const host = nearest(box, people);
            if (host) relations.push({ kind: "bubbleOf", dependent: asset.id, host: host.c.asset.id });
          } else if (isMarkDescription(asset.description) || tag?.relational) {
            const best = things
              .map((c) => ({ c, cover: placedThen.get(c.asset.id) ? coverage(box, placedThen.get(c.asset.id)!) : 0 }))
              .sort((a, b) => b.cover - a.cover)[0];
            if (best && best.cover >= 0.3) relations.push({ kind: "markOn", dependent: asset.id, host: best.c.asset.id });
          }
        }
      }
      // The ledger reads the layers where they are now (as shares of the frame), and later where they were laid.
      const shareOf = (base: ClipTransform, media: Media) => {
        const e = halfExtents(base, media, canvas);
        return { x: (base.x + 1) / 2, y: (base.y + 1) / 2, size: e.hh };
      };
      ledger.watch(
        "base",
        () => new Map(cutouts.flatMap(({ asset, media }, i) => (bases[i] ? [[asset.id, shareOf(bases[i]!, media)] as const] : []))),
      );
      ledger.watch(
        "laid",
        () =>
          new Map(
            [...shotLayers].flatMap(([key, layer]) => {
              const at = /-c(\d+)$/.exec(key);
              const owner = at ? cutouts[Number(at[1]) - 1] : undefined;
              if (!owner) return [];
              return [[owner.asset.id, { ...shareOf(layer.base, layer.media), flip: layer.clips[0]?.clip.flip?.horizontal === true }] as const];
            }),
          ),
      );
      ledger.watch(
        "text",
        () => new Map([...shotTexts].map(([key, t]) => [`chữ ${key}`, { x: (t.base.x + 1) / 2, y: (t.base.y + 1) / 2, size: t.base.scale || 1 }])),
      );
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
      // (Not when a node or the connector was placed by an edit or from the scene thumbnail: the shot keeps that layout —
      // giai đoạn 4.)
      if (
        nodes.length >= 2 &&
        nodes.length <= 3 &&
        !cutouts.some(({ asset, media }) => !media.text && pinnedLayer(scene.index, shot.order, asset))
      ) {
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
        !cutouts.some(({ asset }) => pinnedLayer(scene.index, shot.order, asset))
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
      // (…nor a shot laid out from its scene thumbnail; nor people standing beside people sitting — one height for all
      // made the seated presenter as tall as the lawyer standing by him, undoing GEO_PEOPLE_SCALE: 28/11 audit.)
      const postureWords = (a: RequiredAsset) => `${a.description} ${a.placement ?? ""}`.normalize("NFC");
      const hasWord = (text: string, word: string) => new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "iu").test(text);
      const charactersHere = cutouts.filter(({ asset, media }) => !media.text && isCharacter(asset));
      const mixedPosture =
        charactersHere.some(({ asset }) => hasWord(postureWords(asset), "đứng")) &&
        charactersHere.some(({ asset }) => hasWord(postureWords(asset), "ngồi"));
      const editedHere =
        mixedPosture || cutouts.some(({ asset }) => pinnedLayer(scene.index, shot.order, asset));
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
      // RULE (12/12/2026, V1 s3/2, the user: "cảnh này dựng sai hoàn toàn so với thumbnail"): a shot with a scene
      // thumbnail is laid as the thumbnail draws it — no piece lined up on a disc (the waves were grown ×1.8 → ×4.7 and
      // pushed off the frame) and no story camera panning to it (the backdrop slid until its edge showed).
      if (!shotThumbnails.has(thumbnailKey(scene.index, shot.order))) {
        for (const [j, c] of cutouts.entries()) {
          if (
            pinnedLayer(scene.index, shot.order, c.asset) ||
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
      const layerOf = (i: number) => stacking.indexOf(i) + 1 + (insert ? 1 : 0) + ambientLayers;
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
        if (words) {
          if (!shownText.has(words) || editRank.has(`${scene.index}/${shot.order}/${asset.id}`))
            shownTextRank.set(
              words,
              Math.max(
                shownTextRank.get(words) ?? -1,
                editRank.get(`${scene.index}/${shot.order}/${asset.id}`) ?? -1,
              ),
            );
          shownText.set(words, bases[i]!);
        }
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
        // Said just before this shot (the cut came a little after its words): on at the cut, not spread over the
        // shot's first 60% as if never said (V4 s11/2, 27/11/2026: the heading came on a sentence late).
        if (
          at === null &&
          phrase &&
          spokenAt &&
          spokenAt(phrase, Math.max(0, shotFrom - 6000), shotFrom) !== null
        )
          return min;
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
      // RULE (V25 26/11/2026, user: "item cần xuất hiện khớp với lời đọc"): each picture comes on at the words that
      // call it — the `cue` the tagging AI copied from the narration ("tình yêu" for a heart icon) — before any guess
      // from its description's words, which the voice seldom says as written.
      const cueAt = (asset: RequiredAsset) => {
        const cue = tagOf(asset)?.cue?.trim();
        return cue ? saidAt(cue) : null;
      };
      const spoken = cutouts.map(({ asset }) =>
        isCharacter(asset)
          ? null
          : (cueAt(asset) ?? spokenFallback(asset)),
      );
      function spokenFallback(asset: RequiredAsset): number | null {
        return asset.type === "graphic"
          ? (wordPhrases(asset.text ?? "")
              .map((p) => saidAt(p))
              .find((at) => at !== null) ??
              saidAt(quotedText(asset.description) ?? undefined))
          : // Set beside a line ("bên phải dòng “Mấy người”"): comes with that line's words, shown or not.
            (saidAt(quotedText(asset.placement ?? "") ?? undefined) ??
            // …or the words its description quotes (an eye "ý 'ai cũng xem được'" comes with them).
            saidAt(quotedText(asset.description) ?? undefined) ??
            saidAt(
              subjectWords(asset.description.replace(SPRITE_PREFIX, ""))
                .slice(0, 3)
                .join(" "),
            ));
      }
      // An icon is never what keeps the frame from being empty (the picture behind does): it pops on
      // when its words are said, like any other item.
      if (
        main >= 0 &&
        !isCharacter(cutouts[main]!.asset) &&
        (iconLike(cutouts[main]!) ||
          // …and so does any picture illustrating the words, over a backdrop that keeps the frame from being empty
          // (V25: half the items were standing there from the cut, no entrance, before the voice named them).
          (lastBackgroundPath !== null && cueAt(cutouts[main]!.asset) !== null)) &&
        spoken[main] !== null
      ) {
        anchor = -1;
        if (!iconLike(cutouts[main]!))
          fixedHere(
            "MOT_ITEM_ON_CUE",
            `Item vào khi lời đọc "${tagOf(cutouts[main]!.asset)?.cue ?? ""}", có hiệu ứng (không đứng sẵn từ cú cắt): ${cutouts[main]!.asset.description.slice(0, 50)}`,
          );
      }
      // With no subject, the first line is there from the cut only in a shot of words — a drawn
      // picture (an icon over a full-frame page) still waits for its words.
      if (main < 0 && !cutouts[0]?.media.text && spoken[0] !== null)
        anchor = -1;
      // RULE (V4 s11/2, s30/1, 27/11/2026: a second of bare paper after the cut, then the title and pictures; "item xuất
      // hiện chậm quá"): with no person on screen the frame is never empty for long — whatever the voice calls FIRST comes
      // on within HERO_WAIT_MS of the cut, even when its words are said later; the rest follow their words.
      if (
        !carried &&
        continuedIds.size === 0 &&
        !cutouts.some(({ asset }) => isCharacter(asset))
      ) {
        const early = cutouts
          .map((_, i) => i)
          .filter((i) => spoken[i] !== null)
          .sort((a, b) => spoken[a]! - spoken[b]!)[0];
        if (early !== undefined && spoken[early]! > lead + HERO_WAIT_MS) {
          spoken[early] = lead + HERO_WAIT_MS;
          diag({
            ruleId: "MOT_FIRST_ON_CUT",
            severity: "info",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: "Shot không có người: hình/chữ được gọi đầu tiên vào ngay sau cú cắt, không chờ lời đọc nói tới.",
            owner: "builder",
            autoFixed: true,
          });
        }
      }
      // RULE (V4 27/11/2026, user: "item cần xuất hiện luôn vì đó là item chính chứ không phải item minh họa cho câu
      // nói" — a close shot of the fruit basket and the plate of peels: the table alone after the cut, then the things
      // came on with words that weren't about them): in a shot with no person, the things set in the place and the
      // picture that IS the shot (its largest, SUBJECT_AREA of the frame or more) are there from the cut.
      const noPerson = !cutouts.some(({ asset }) => isCharacter(asset));
      const subjectOfShot = (i: number) => {
        const { asset, media } = cutouts[i]!;
        const tag = tagOf(asset);
        return (
          noPerson &&
          !carried &&
          !media.text &&
          asset.type !== "graphic" &&
          !tag?.enters &&
          !tag?.emerges &&
          // (Set in the place by its words — on the table, in a hand — not merely placed relative to something: a red X
          // crossing a picture out is an action that comes with its words.)
          !ILLUSTRATION_ROLES.has(tag?.role ?? "") &&
          (isSetPieceText(asset.placement ?? "") || (i === main && area(i) >= SUBJECT_AREA))
        );
      };
      const subjects = cutouts.map((_, i) => i).filter(subjectOfShot);
      if (subjects.includes(main)) anchor = main;
      // RULE (14/12/2026, user: the phone "cần để sát tay và xuất hiện cùng lúc với tay" — it came on a quarter second
      // after the hand reaching for it, at the word "điện thoại"): a thing in the shot of a hand reaching or holding is
      // there when the hand is, named by the voice or not. An illustration (icon, card, mark) still waits for its words.
      const limbAt = cutouts.findIndex((c) => c.asset.type !== "graphic" && isLimbDescription(c.asset.description));
      const reached = cutouts.map(({ asset, media }, i) => {
        const tag = tagOf(asset);
        return (
          limbAt >= 0 &&
          i !== limbAt &&
          !media.text &&
          asset.type !== "graphic" &&
          !isCharacter(asset) &&
          !tag?.enters &&
          !tag?.emerges &&
          !ILLUSTRATION_ROLES.has(tag?.role ?? "")
        );
      });
      if (reached.some(Boolean))
        fixedHere(
          "MOT_REACHED_ON_CUT",
          `Vật tay đang với/cầm có mặt cùng lúc với tay, không chờ lời — ${cutouts.filter((_, i) => reached[i]).map((c) => c.asset.description.slice(0, 30)).join("; ")}`,
        );
      if (subjects.length > 0)
        fixedHere(
          "MOT_SUBJECT_ON_CUT",
          `Shot không có người: chủ thể của shot có mặt từ cú cắt, không chờ lời — ${subjects.map((i) => cutouts[i]!.asset.description.slice(0, 30)).join("; ")}`,
        );
      // RULE: a thing set in the place (resting on a surface or held — a laptop on the desk, a phone in a hand)
      // that doesn't walk in and isn't named by the voice is there from the cut, like the room around it: it
      // never fades in half-way through a shot.
      const setPiece = (i: number) => {
        const { asset } = cutouts[i]!;
        const tag = tagOf(asset);
        if (subjects.includes(i)) return true;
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
      const firstAppear = (i: number): number =>
        reached[i] ? firstAppear(limbAt) :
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
      const plainAppear = (i: number) => listAt.get(i) ?? firstAppear(i);
      // RULE (V4 s21/1, 27/11/2026: the X over the stars was up from the cut, before the stars it crosses out): a mark laid
      // over another picture (an X, a strike, a circle) comes on MARK_AFTER_MS after that picture is fully on.
      const markOver = new Map<number, number>();
      cutouts.forEach(({ asset, media }, i) => {
        const tag = tagOf(asset);
        if (media.text || isCharacter(asset) || !tag?.relational || tag.role !== "symbol") return;
        const me = halfExtents(bases[i]!, media, canvas);
        const target = cutouts.findIndex(({ asset: other, media: om }, j) => {
          if (j === i || om.text || isCharacter(other) || tagOf(other)?.relational) return false;
          const o = halfExtents(bases[j]!, om, canvas);
          return (
            Math.abs(bases[i]!.x - bases[j]!.x) < me.hw + o.hw &&
            Math.abs(bases[i]!.y - bases[j]!.y) < me.hh + o.hh
          );
        });
        if (target >= 0) markOver.set(i, target);
      });
      const appearAt = (i: number): number => {
        const own = plainAppear(i);
        const target = markOver.get(i);
        if (target === undefined) return own;
        return Math.min(
          Math.max(0, durationMs - MIN_ON_SCREEN_MS / 2),
          Math.max(own, plainAppear(target) + ENTRANCE_MAX_MS + MARK_AFTER_MS),
        );
      };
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
          : carried || i === anchor || held[i] || reached[i] || setPiece(i)
            ? // (A thing the hand reaches for is solid from the first frame, as the hand is: no pop, no fade.)
              undefined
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
              // A heavy face is not bolded again (V4 27/11/2026: a fake-bold Coiny under a thick outline read as a smudge).
              bold: !HEAVY_FACE.test(face.name),
              font: face,
              // On a plate: dark words on paper, whatever is behind.
              // (No paper plate: the title's outline keeps it readable on any picture.)
              ...drawnText(true, darkBackdrop, media.text),
            },
            maxWidth,
            align: listLines.has(i) ? "left" : media.text.align,
            // Which of the scene's pictures these words are: the review moves words by boxing that picture.
            origin: {
              sceneIndex: scene.index,
              shotOrder: shot.order,
              ...(scene.requiredAssets.indexOf(asset) >= 0
                ? { assetIndex: scene.requiredAssets.indexOf(asset) }
                : {}),
            },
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
        // …and a person's one-off action the voice names ("ném", "vung", "giơ") plays on that word (2/12/2026, s4/1: the
        // bride threw the bouquet at the cut and stood with her arm out while "Bó hoa cưới được ném ra" was still read).
        const actionWord =
          !target && !quote && loop === "once" && media.paths.length > 1 && isCharacter(asset)
            ? actionVerbSaid(asset.description, narration)
            : null;
        const said = target || quote || actionWord ? speechText(narration).split(" ") : [];
        const k = target
          ? said.indexOf(speechText(target))
          : quote
            ? quoteSaidIndex(said, quote)
            : actionWord
              ? said.indexOf(speechText(actionWord))
              : -1;
        const revealAt =
          k >= 0 ? saidAt(said.slice(k, k + 2).join(" "), start) : null;
        const playFrom =
          revealAt !== null && quote
            ? Math.max(
                start + 300,
                revealAt - recipe.sprite.frameMs * media.paths.length,
              )
            : revealAt !== null && actionWord
              ? Math.max(start + 300, revealAt - recipe.sprite.frameMs * 2)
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
              : actionWord
                ? `Động tác "${actionWord}" chạy đúng lúc lời đọc nói tới nó: ${asset.description.slice(0, 50)}`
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
      // ---- the content zone (stage I, shot-layout/content-zone.ts) ----
      await layContentZone({
        aligned,
        badgeClips,
        bases,
        besideStickers,
        canvas,
        carried,
        crowd,
        cutouts,
        diag,
        faceWidthOf,
        fixedHere,
        flag,
        flush,
        freshTexts,
        held,
        iconLike,
        iconLine,
        isCharacter,
        isPhoto,
        knots,
        listLines,
        main,
        personKnots,
        pinned,
        pinnedLayer,
        plated,
        scene,
        screenBox,
        shot,
        shotBoxes,
        shotLayers,
        shotTexts,
        stickers,
        tagOf,
        tagging,
        textWords,
        texts,
      });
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
          scale *
          TEXT_FIT_MARGIN;
        let next = words.base;
        if (hw > SAFE_X) {
          next = { ...next, scale: (scale * SAFE_X) / hw };
          hw = SAFE_X;
        }
        const x = Math.max(-0.96 + hw, Math.min(0.96 - hw, next.x));
        // At rest inside is not enough: the camera's push-in and the pop's overshoot grow the words and carry them
        // outward (V4 s14/3, 27/11/2026: "SỨC KHỎE" inside at rest, cut by the right edge on screen). Measured on
        // every keyframe as animated, and moved in by what still hangs out.
        const restScale = next.scale || 1;
        const hangs = (frames: { x?: number; scale?: number }[], baseX: number) => {
          let over = 0;
          for (const f of frames) {
            const fx = f.x ?? baseX;
            const fhw = (hw * (f.scale ?? restScale)) / restScale;
            over = Math.max(over, fx + fhw - 0.96, -0.96 - (fx - fhw));
          }
          return over;
        };
        let placed = { ...next, x };
        let moved = animateLayer(knots, placed, words.from, words.to, words.intro);
        for (let tries = 0; tries < 3; tries++) {
          const frames = [moved.transform, ...(moved.keyframes ?? [])];
          const over = hangs(frames, moved.transform.x);
          if (over <= 0.002) break;
          const right = frames.some(
            (f) => (f.x ?? moved.transform.x) > 0,
          );
          placed = { ...placed, x: placed.x + (right ? -1 : 1) * (over + 0.005) };
          moved = animateLayer(knots, placed, words.from, words.to, words.intro);
        }
        if (
          next === words.base &&
          Math.abs(placed.x - next.x) < 0.005
        )
          continue;
        next = placed;
        words.base = next;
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
        // (Nor a locked one — measured on the scene thumbnail, or boxed by an edit: 2/12/2026, s1/1's hand under the
        // hook words was shrunk 4% after it had been laid exactly where the thumbnail draws it.)
        if (pinnedLayer(scene.index, shot.order, asset)) return;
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
      laidEditRank.clear();
      cutouts.forEach(({ asset, media }, i) => {
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        if (!layer || media.text) return;
        laidBases.set(asset.id, layer.base);
        const rank =
          keptRank.get(asset.id) ??
          editRank.get(`${scene.index}/${shot.order}/${asset.id}`);
        if (rank !== undefined) laidEditRank.set(asset.id, rank);
      });
      keptRank.clear();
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
        // Measured on the scene thumbnail: the thumbnail draws it past that edge (2/12/2026, s5/3: the fan's bun cut by
        // the top edge as in the thumbnail stopped the handover as "GEO_FACE_CLIPPED").
        if (drawingOf(scene.index, shot.order, asset)) return;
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
      // Which way each picture faces: one decision per picture (`shot-layout/facing.ts`) — an edit, then the scene
      // thumbnail (by its pixels, then by its facing), then the pair rule (two people face each other; V4 s24/1, s27/1:
      // "nhân vật nam ngồi phi logic, có thể lật ảnh để fix"). People are not pulled in towards a table (V29: "nhân vật
      // ghép đè lên bàn"). A flip the builder had to guess also goes back to the picture: it was drawn the wrong way.
      {
        const laidHere = cutouts
          .map(({ asset, media }, i) => ({ asset, media, layer: shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`) }))
          .filter(({ media, layer }) => layer && !media.text);
        const decisions = await decideFacing(
          laidHere.map(({ asset, media, layer }) => {
            const tagged = tagOf(asset)?.facing;
            const fromTag: -1 | 0 | 1 = tagged === "left" ? -1 : tagged === "right" ? 1 : 0;
            return {
              assetId: asset.id,
              person: isCharacter(asset) && !isGroup(asset),
              x: layer!.base.x,
              editFlip: flipByEdit.get(`${scene.index}/${shot.order}/${asset.id}`),
              mirrored: drawingOf(scene.index, shot.order, asset)?.flipped ?? placing.mirrored.has(asset.id),
              measured: Boolean(drawingOf(scene.index, shot.order, asset)),
              thumbnailFacing: placing.facing.get(asset.id),
              // The legs' lean; when it is unclear (a three-quarter pose), the lean, then the way the tagging AI saw it.
              measure: async () => (await legsFacingOf(media)) || (await facingOf(media, 0.55)) || fromTag,
              measureWeak: () => facingOf(media, 0.55, FACING_LEAN / 2),
            };
          }),
        );
        const message = {
          "thumbnail-pixels": "Lật ngang cho khớp ảnh cảnh mẫu (đo bằng điểm ảnh)",
          "thumbnail-facing": "Lật ngang cho đúng hướng trong ảnh cảnh mẫu",
          pair: "Lật ngang người quay lưng về người đối diện",
        } as const;
        decisions.forEach((d, k) => {
          const { asset, layer } = laidHere[k]!;
          if (d.flip) for (const { clip } of layer!.clips) clip.flip = { ...clip.flip, horizontal: true };
          else if (d.flip === false) for (const { clip } of layer!.clips) if (clip.flip) delete clip.flip.horizontal;
          if (d.rule && d.source && d.source !== "edit")
            fixedHere(d.rule, `${message[d.source]}: ${asset.description.slice(0, 40)}`);
          if (d.pictureFault)
            diag({
              ruleId: "AST_DRAWN_FACING_WRONG",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Ảnh vẽ quay ngược hướng cảnh cần (bộ dựng đã lật để chữa): ${asset.description.slice(0, 50)} — nên vẽ lại đúng hướng (chữ, tay thuận, chi tiết hai bên sẽ đúng).`,
              owner: "asset",
            });
        });
        ledger.mark("lật hướng (LAY_FACING_FROM_THUMBNAIL / LAY_FACE_THE_TABLE)");
      }
      // CHECK (28/11/2026, scene thumbnails): a layer of a shot laid out from its scene thumbnail ends where and as big as
      // it is there. A builder rule that moved it away (or a box the AI misread) shows here, with the numbers.
      {
        const off: string[] = [];
        cutouts.forEach(({ asset, media }, i) => {
          // (A layer measured on the thumbnail is checked to the drawing's numbers at the shot's end: LAY_OFF_DRAWING.)
          if (media.text || !placing.fromThumbnail.has(asset.id) || drawingOf(scene.index, shot.order, asset)) return;
          const target = placing.boxes.get(asset.id);
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          if (!target || !layer) return;
          const e = halfExtents(layer.base, media, canvas);
          const dx = Math.abs(layer.base.x - ((target.left + target.width / 2) * 2 - 1)) / 2;
          const dy = Math.abs(layer.base.y - ((target.top + target.height / 2) * 2 - 1)) / 2;
          const size = Math.max(e.hw / Math.max(0.01, target.width), e.hh / Math.max(0.01, target.height));
          if (Math.max(dx, dy) > THUMBNAIL_OFF_SHARE || size < 1 - THUMBNAIL_SIZE_SHARE || size > 1 + THUMBNAIL_SIZE_SHARE)
            off.push(
              `${asset.description.slice(0, 40)} (lệch ${Math.round(Math.max(dx, dy) * 100)}% khung, cỡ ×${size.toFixed(2)}${
                placing.unmeasured.has(`${scene.index}/${shot.order}/${asset.id}`)
                  ? ` — chưa đo được trên ảnh mẫu: ${placing.unmeasured.get(`${scene.index}/${shot.order}/${asset.id}`)}`
                  : ""
              })`,
            );
        });
        // Pictures of this thumbnail shot that could not be measured on it: laid by the AI's eye, not the drawing's numbers.
        const notMeasured = cutouts.flatMap(({ asset, media }) => {
          const why = media.text ? undefined : placing.unmeasured.get(`${scene.index}/${shot.order}/${asset.id}`);
          return why ? [`${asset.description.slice(0, 40)}: ${why}`] : [];
        });
        if (notMeasured.length)
          diag({
            ruleId: "LAY_NOT_MEASURED",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Lớp chưa đo được trên ảnh cảnh mẫu (đặt theo mắt AI, không theo số đo): ${notMeasured.join("; ")} — vẽ lại ảnh lớp cho giống trong ảnh mẫu (hoặc ảnh mẫu cho giống ảnh lớp) ở bước 2.`,
            owner: "asset",
          });
        if (off.length)
          diag({
            ruleId: "LAY_OFF_THUMBNAIL",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Lớp khác chỗ/cỡ so với ảnh cảnh mẫu: ${off.join("; ")}`,
            owner: "builder",
          });
      }
      // A presenter with exactly two illustrations stands in the middle with one on each side (V4 s14/3, 27/11/2026: the
      // presenter off to the left, the coin and the stethoscope both in the right half). Reported when both are on one side.
      {
        const people = cutouts.filter(({ asset, media }) => !media.text && isCharacter(asset) && !isGroup(asset));
        const items = cutouts
          .map(({ asset, media }, i) => ({ asset, media, layer: shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`) }))
          .filter(
            ({ asset, media, layer }) =>
              layer &&
              !media.text &&
              !isCharacter(asset) &&
              !isLimbDescription(asset.description) &&
              !tagOf(asset)?.onFace &&
              tagOf(asset)?.role !== "expressive" &&
              !tagOf(asset)?.relational &&
              !tagOf(asset)?.bubble,
          );
        const presenter = cutouts
          .map(({ asset, media }, i) => ({ asset, media, layer: shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`) }))
          .find(({ asset, media, layer }) => layer && !media.text && isCharacter(asset) && isPresenter(asset));
        if (people.length === 1 && presenter && items.length === 2) {
          const px = presenter.layer!.base.x;
          const sides = items.map((it) => Math.sign(it.layer!.base.x - px));
          if (sides[0] === sides[1] || Math.abs(px) > 0.15)
            diag({
              ruleId: "LAY_TWO_ITEMS_ONE_SIDE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Người dẫn với đúng hai hình minh hoạ phải đứng giữa, mỗi hình một bên (đối xứng) — ở đây ${sides[0] === sides[1] ? "cả hai hình nằm cùng một phía" : "người dẫn lệch khỏi giữa khung"}: lên shot lại hoặc đặt lại khung.`,
              owner: "scene-prompt",
            });
        }
      }
      // A shot on bare paper (or a flat colour) with almost nothing on it — a chapter card with one small picture — reads as
      // an empty page (V4 s22/1, 27/11/2026). Pictures there cover under 12% of the frame, no person, for 1.5 s or more.
      if (lastBackgroundAsset) {
        const bg = version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset);
        if (bg && PAPER_BACKDROP.test(bg.description) && durationMs >= 1500) {
          const people = cutouts.some(({ asset }) => isCharacter(asset));
          const area = cutouts.reduce((sum, { asset, media }, i) => {
            if (media.text || isCharacter(asset)) return sum;
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            if (!layer) return sum;
            const e = halfExtents(layer.base, media, canvas);
            return sum + e.hw * e.hh;
          }, 0);
          if (!people && area < 0.12)
            diag({
              ruleId: "VIS_NEAR_EMPTY",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Shot trên nền giấy trơn gần như trống: hình chỉ phủ ${Math.round(area * 100)}% khung, không có người, giữ ${(durationMs / 1000).toFixed(1)} s — thêm một hình minh hoạ hợp ý lời đọc (bước điền shot trơn) hoặc lên shot lại.`,
              owner: "scene-prompt",
            });
        }
      }
      // The one resolve pass (plan "tối ưu quy trình", giai đoạn 4): cards grown and gathered, words off pictures,
      // pictures apart, readable ones off the subtitles, labels under their pictures, marks and bubbles back by their host.
      resolveShot({
        scene,
        shot,
        cutouts,
        canvas,
        shotLayers,
        shotTexts,
        knots,
        version,
        lastBackgroundAsset,
        own,
        continuedIds,
        boxByEdit,
        relations,
        placedThen,
        isCharacter,
        tagOf,
        isTitle,
        faceWidthOf,
        pinnedLayer,
        fixedHere,
        diag,
        boxNow,
        labelHostOf: (id) => labelHosts.get(id),
      });
      // RULE (12/12/2026, V1 s4/6, the user: "chân không có bóng nhìn như dán vào bg"): a whole figure standing with its
      // feet in the frame gets a soft contact shadow on the floor under its feet — a dark ellipse ~60% of its width, just
      // under the person's layer, moving with the camera like it. Not a bust (cut by the frame), a person behind a desk, a
      // figure walking in or out, or one whose feet are off the frame.
      {
        const shadow = await contactShadow();
        for (const [i, { asset, media }] of cutouts.entries()) {
          if (media.text || !isCharacter(asset) || media.cutBottom) continue;
          const layerId = `s${scene.index}-${shot.order}-c${i + 1}`;
          const layer = shotLayers.get(layerId);
          if (!layer || layer.clips.length === 0 || layer.clips.some(({ clip }) => clip.walking)) continue;
          if (placing.rests.get(asset.id)?.behind) continue;
          const tag = tagOf(asset);
          if (tag ? tag.framing !== "full" : isBustAsset(asset)) continue;
          const e = halfExtents(layer.base, media, canvas);
          const feet = layer.base.y + e.hh;
          if (feet > SHADOW_FEET_MAX || feet < -0.6 || e.hh < SHADOW_MIN_HH) continue;
          const wantHw = Math.min(0.5, e.hw * SHADOW_WIDTH);
          const unit = halfExtents({ ...IDENTITY_TRANSFORM, scale: 1 }, shadow, canvas);
          const scale = wantHw / unit.hw;
          const own = halfExtents({ ...IDENTITY_TRANSFORM, scale }, shadow, canvas);
          // Its middle a little above the lowest drawn row: the soles sit in it.
          const base = { ...IDENTITY_TRANSFORM, x: layer.base.x, y: feet - own.hh * 0.3, scale };
          const from = Math.min(...layer.clips.map((c) => c.from));
          const to = Math.max(...layer.clips.map((c) => c.to));
          const first = layer.clips.find((c) => c.first)?.clip ?? layer.clips[0]!.clip;
          visual.push({
            id: `${layerId}-shadow`,
            mediaId: mediaFor(shadow.path, shadow, false),
            role: "cutout",
            layer: first.layer - 0.3,
            fit: "contain",
            startMs: cursor + from,
            durationMs: to - from,
            // (It comes on with its person: the same fade, no pop of its own.)
            ...animateLayer(knots, base, from, to, layer.intro && !layer.capcutIntro && layer.intro.kind !== "walk" ? layer.intro : undefined),
            origin: { sceneIndex: scene.index, shotOrder: shot.order },
          });
          fixedHere("VIS_CONTACT_SHADOW", `Bóng đổ dưới chân người đứng: ${asset.description.slice(0, 40)}`);
        }
      }
      // The person sitting behind a desk of the backdrop is cut ON the desk's edge: its FAR edge when the sprite has no desk
      // of its own (the strip was erased), its NEAR edge when it draws one. Checked against what the AI read off the picture
      // (V4 s12/1, s15/3, s17/1, 27/11/2026: the torso ran over the desk top to the frame's bottom). A presenter with no such
      // note in front of a backdrop that has a desk is reported too: the seating never ran for them.
      cutouts.forEach(({ asset, media }, i) => {
        if (media.text || !isCharacter(asset) || !isPresenter(asset)) return;
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        if (!layer) return;
        const rest = placing.rests.get(asset.id);
        const e = halfExtents(layer.base, media, canvas);
        const bottom = (layer.base.y + e.hh + 1) / 2;
        const fileId = /^\/api\/files\/([^/?#]+)/.exec(picks.get(asset.id)?.candidate.url ?? "")?.[1];
        const deskless = fileId ? isDesklessFile(fileId) : false;
        if (rest?.behind) {
          const edge = deskless ? rest.surfaceTop : rest.surfaceBottom;
          if (Math.abs(bottom - Math.min(1, edge)) > 0.03 && !(bottom >= 1 && edge >= 0.97))
            diag({
              ruleId: "LAY_CUT_NOT_ON_EDGE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              layerIds: [layer.clips[0]?.clip.id ?? ""],
              message: `Người dẫn ngồi sau ${rest.surface} nhưng đáy người ở ${Math.round(bottom * 100)}% khung, mép ${deskless ? "xa" : "gần"} của bàn ở ${Math.round(edge * 100)}% — người phải kết thúc đúng ở mép bàn.`,
              owner: "builder",
            });
        } else if (!rest && lastBackgroundAsset) {
          const bgText = version.scenes
            .flatMap((sc) => sc.requiredAssets)
            .find((a) => a.id === lastBackgroundAsset)?.description;
          if (bgText && /bàn|mặt bàn/i.test(bgText) && !asset.box)
            diag({
              ruleId: "LAY_NO_SURFACE_NOTE",
              severity: "info",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: "Nền có bàn nhưng AI dàn khung không ghi mặt bàn cho người dẫn (restsOn) — việc ngồi sát mép bàn không chạy cho shot này.",
              owner: "builder",
            });
        }
      });
      // A speech or thought bubble hangs by the head of whoever speaks it: its middle is within a person's width of that
      // person's. Reported when none is (V4 s24/1, 27/11/2026: "bubble chat ghép lệch" — it stood far up and left of the man's
      // head, its tail pointing at the gap between him and a plant).
      {
        const people = cutouts
          .map(({ asset, media }, i) => ({ asset, media, layer: shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`) }))
          .filter(({ asset, media, layer }) => layer && !media.text && isCharacter(asset) && !isGroup(asset));
        if (people.length > 0)
          cutouts.forEach(({ asset, media }, i) => {
            const text = asset.description.normalize("NFC");
            if (media.text || isCharacter(asset) || !(tagOf(asset)?.bubble || /bong bóng|bóng (?:thoại|nghĩ)|khung thoại/i.test(text))) return;
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            if (!layer) return;
            const me = halfExtents(layer.base, media, canvas);
            const gaps = people.map(({ media: pm, layer: pl }) => {
              const e = halfExtents(pl!.base, pm, canvas);
              return Math.abs(layer.base.x - pl!.base.x) - e.hw - me.hw;
            });
            if (Math.min(...gaps) <= 0.04) return;
            diag({
              ruleId: "LAY_BUBBLE_OFF_SPEAKER",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              layerIds: [layer.clips[0]?.clip.id ?? ""],
              message: `Bong bóng thoại/nghĩ cách xa người nói (nằm ngoài tầm đầu của mọi người trong shot): ${text.slice(0, 50)} — đặt ngay trên đầu người nói, đuôi chỉ vào đầu.`,
              owner: "builder",
            });
          });
      }
      // RULE (V4 27/11/2026, user: "chèn item minh họa thì bg phía sau cần tối giản để nổi bật item"; "nếu không đổi dc bg
      // thì cần làm hiệu ứng tối nền"): when an illustration comes on over a scene with people, the backdrop dims
      // (brightness 0 → DIM_BACKDROP over DIM_IN_MS as the first one comes on) and is back at the cut. People and the
      // illustrations are layers above it, so they stay bright. (`motion.md`: làm tối nền.)
      {
        const shotEnd = cursor + durationMs;
        const people = cutouts.some(({ asset }) => isCharacter(asset));
        // A story scene (people acting in their place, no presenter) dims only for a photo or portrait shown as evidence:
        // its speech bubbles and feelings are part of the scene (V4 2:32, 28/11/2026, user: "cảnh này làm tối nền thì vô
        // lí quá" — two people at a café table, a speech bubble came on and the whole café went dark).
        const storyScene = !cutouts.some(({ asset }) => isCharacter(asset) && isPresenter(asset));
        const firstItem = cutouts
          .map(({ asset, media }, i) => ({ asset, media, i }))
          .filter(
            ({ asset, media, i }) =>
              !media.text &&
              !isCharacter(asset) &&
              // (A thing set in the place — on the desk, in a hand — is part of the scene; one placed beside something,
              // "nổi cạnh màn hình", is still an illustration: V4 27/11/2026, the locked page over the wall got no dim.)
              !isSetPieceText(asset.placement ?? "") &&
              // RULE (V4 s19/2, 28/11/2026, user: "cảnh này không phải item minh họa không cần làm tối nền" — a "?" over the
              // presenter's head dimmed the room): only an ILLUSTRATION the voice is about dims the backdrop — not a feeling
              // by a head (?, !, sweat), a speech/thought bubble, a mark on another picture (a cross, a circle, an arrow) or
              // a small sign beside words.
              !DIM_SKIP_ROLES.has(tagOf(asset)?.role ?? "") &&
              !tagOf(asset)?.bubble &&
              !tagOf(asset)?.onFace &&
              !tagOf(asset)?.relational &&
              (!storyScene || DIM_STORY_ROLES.has(tagOf(asset)?.role ?? "")) &&
              (ILLUSTRATION_ROLES.has(tagOf(asset)?.role ?? "") ||
                // (An icon the tagger called the shot's "hero" is still an illustration when it is small beside people.)
                (tagOf(asset)?.role === "hero" &&
                  bases[i] !== undefined &&
                  screenArea(bases[i]!, media, canvas) < 0.2)),
          )
          .map(({ i }) => shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`)?.clips[0]?.clip.startMs)
          .filter((at): at is number => at !== undefined)
          // (A picture carried on from the shot before is already up: the dim starts at this shot's cut.)
          .map((at) => Math.max(at, cursor))
          .sort((a, b) => a - b)[0];
        // (Not on bare paper or a flat colour: nothing there is busy, and it only turned the card brown — V4 s22/1 test.)
        const plainBackdrop = Boolean(
          lastBackgroundAsset &&
            PAPER_BACKDROP.test(
              version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset)?.description ?? "",
            ),
        );
        if (people && !plainBackdrop && firstItem !== undefined && firstItem < shotEnd - DIM_IN_MS) {
          // A black layer between the backdrop and the people, fading in to BACKDROP_DIM_OPACITY as the first illustration comes on
          // and gone at the cut. (CapCut keeps a clip's brightness keyframes but does NOT apply them — measured on V29's MP4,
          // 27/11/2026: the backdrop stayed as bright; opacity keyframes do play.)
          const black = await solidFrame("#000000", canvas.width, canvas.height);
          visual.push({
            id: `s${scene.index}-${shot.order}-dim`,
            mediaId: mediaFor(black.path, { width: black.width, height: black.height }, false),
            role: "cutout",
            startMs: firstItem,
            durationMs: shotEnd - firstItem,
            layer: DIM_LAYER,
            fit: "cover",
            transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 0 },
            keyframes: [
              { atMs: 0, opacity: 0 },
              { atMs: DIM_IN_MS, opacity: BACKDROP_DIM_OPACITY, easing: "cubicOut" },
              { atMs: shotEnd - firstItem, opacity: BACKDROP_DIM_OPACITY },
            ],
          });
          fixedHere("VIS_DIM_BEHIND_ITEMS", "Làm tối nền (lớp phủ đen mờ) khi hình minh hoạ hiện ra, cho hình nổi lên");
        }
      }
      // RULE (V4 27/11/2026: a mic drawn on the shared podcast room's desk AND one drawn in front of the presenter's chest,
      // shot after shot): a thing there is only one of, named in the backdrop's words and a layer's, is shown twice —
      // unless the image tools already took it out of one of them ("bỏ micro…"). Reported with the fix: take it out of
      // the backdrop (the sprite's one lies over the person; erasing it would leave a hole).
      {
        // (The shot's own backdrop; the one carried on when it has none — `lastBackgroundAsset` is not always set.)
        const bgAsset =
          own.find((a) => a.layer !== "cutout" && a.type === "image") ??
          version.scenes.flatMap((s) => s.requiredAssets).find((a) => a.id === lastBackgroundAsset);
        const fileOf = (assetId: string) =>
          /^\/api\/files\/([^/?#]+)/.exec(picks.get(assetId)?.candidate.url ?? "")?.[1];
        const removed = (assetId: string) =>
          editOf(caller, fileOf(assetId) ?? "")?.note.toLowerCase() ?? "";
        const named = (text: string) =>
          SINGULAR_PROPS.filter(
            (p) =>
              p.re.test(text) &&
              !(p.not && p.not.test(text)) &&
              !new RegExp(`(?:không|chưa|chẳng)[^.,;]{0,12}(?:${p.re.source})`, "i").test(text),
          );
        if (bgAsset) {
          const inBg = named(bgAsset.description).filter((p) => !p.re.test(removed(bgAsset.id)));
          for (const { asset, media } of cutouts) {
            if (media.text) continue;
            const both = named(asset.description).filter(
              (p) => inBg.includes(p) && !p.re.test(removed(asset.id)),
            );
            // A person's picture that ends in a strip across its whole width drew its own desk, whatever its words say.
            const desk = inBg.find((p) => p.name === "bàn");
            if (desk && !both.includes(desk) && isCharacter(asset) && bottomKinds.get(fileOf(asset.id) ?? "") === "desk")
              both.push(desk);
            if (both.length === 0) continue;
            diag({
              ruleId: "AST_DUP_PROP",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `${both.map((p) => p.name).join(", ")} có cả trong nền và trong "${asset.description.slice(0, 40)}" — hiện hai cái.${both.some((p) => p.name === "bàn") ? " Với cái bàn: xoá dải bàn của SPRITE bằng \"Sửa tự động\" (thẻ \"sprite vẽ kèm bàn\" trong hộp lỗi), người sẽ ngồi ở mép xa của bàn nền." : ""} Xoá ở NỀN (bút xoá ảnh nền), hoặc vẽ lại nền không có ${both.map((p) => p.name).join(", ")}.`,
              owner: "asset",
            });
          }
        }
      }
      // A real photo standing in a row of drawn items reads as from another video (V4 s21/1, 27/11/2026: a photographed
      // camera between a drawn page and drawn stars). Reported for the picture step: draw it, or make them all photos.
      {
        const items = cutouts.filter(
          ({ asset, media }) => !media.text && !isCharacter(asset) && !isLimbDescription(asset.description),
        );
        const photos = items.filter(({ asset }) => isRealPhotoItem(asset) || isPhoto(asset));
        if (photos.length > 0 && items.length - photos.length >= 1 && items.length >= 3)
          diag({
            ruleId: "AST_PHOTO_AMONG_DRAWN",
            severity: "warning",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Ảnh chụp thật (${photos.map(({ asset }) => asset.description.slice(0, 30)).join(", ")}) đứng cùng hàng với hình vẽ — lệch phong cách. Vẽ lại vật đó theo phong cách nhà, hoặc dùng ảnh thật cho cả hàng.`,
            owner: "asset",
          });
      }
      // RULE (12/12/2026, V1 s3/2): a cut-out picture whose background is a drawn checkerboard (fake transparency) lays a
      // grey-and-white block over the scene — a fault of the picture, reported for step 2 (draw it again on one flat
      // colour, or take the background out with the image tools).
      for (const { asset, media } of cutouts) {
        if (media.text || asset.layer !== "cutout" || !media.paths[0]) continue;
        if (!(await checkerboardBackground(media.paths[0], media.width, media.height).catch(() => false))) continue;
        diag({
          ruleId: "AST_FAKE_TRANSPARENCY",
          severity: "error",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Ảnh "${asset.description.slice(0, 50)}" có nền bàn cờ vẽ giả (không trong suốt thật) — hiện thành một khối ô xám trên cảnh. Tạo lại trên nền một màu trơn, hoặc dùng "Xoá nền" trong công cụ ảnh.`,
          owner: "asset",
        });
      }
      // A hand or arm cut at the wrist/sleeve must keep its cut on the frame's edge through the whole shot: a cut
      // edge in the open reads as a hand floating in the air (V4 s22/2, s23/1, 27/11/2026 — not seen by the AI review).
      cutouts.forEach(({ asset, media }, i) => {
        if (asset.layer !== "cutout" || isCharacter(asset)) return;
        const named = namedEntryEdges(`${asset.description} ${asset.placement ?? ""}`);
        const comes = named.top || named.bottom || named.left || named.right;
        if (!isLimbDescription(asset.description) && !comes) return;
        const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
        const first = layer?.clips[0]?.clip;
        const cut = comes ? named : media.cut;
        if (!first || !cut) return;
        const states = [
          first.transform,
          ...(first.keyframes ?? []).map((k) => ({ ...first.transform, ...k })),
        ].filter((s) => (s.opacity ?? 1) >= 0.5);
        const floating = new Set<string>();
        for (const state of states) {
          const e = halfExtents(state, media, canvas);
          const gap = {
            top: state.y - e.hh + 1,
            bottom: 1 - (state.y + e.hh),
            left: state.x - e.hw + 1,
            right: 1 - (state.x + e.hw),
          };
          for (const side of ["top", "bottom", "left", "right"] as const)
            if (cut[side] && gap[side] > 0.03) floating.add(side);
        }
        if (floating.size === 0) return;
        // A pinned layer (measured on the scene thumbnail, or an edit's box) is where the drawing put it: a floating
        // cut there is the picture's fault (the hand drawn shorter than in the thumbnail) — step 2 redraws it; it
        // is not an edit error blocking handover (2/12/2026: s2/2, s3/1, s5/1).
        const pinned = pinnedLayer(scene.index, shot.order, asset);
        diag({
          ruleId: "LAY_STUB_FLOATING",
          severity: pinned ? "warning" : "error",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          layerIds: [first.id],
          atMs: first.startMs,
          message: pinned
            ? `Tay/cánh tay cụt lơ lửng: mép cắt (${[...floating].join(", ")}) không chạm mép khung ở chỗ ảnh cảnh mẫu đặt — vẽ lại ảnh tay cho cổ tay/ống tay ra tới mép như ảnh mẫu: ${asset.description.slice(0, 50)}`
            : `Tay/cánh tay cụt lơ lửng: mép cắt (${[...floating].join(", ")}) không chạm mép khung — ${asset.description.slice(0, 50)}`,
          owner: pinned ? "asset" : "builder",
        });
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
        [...shotTexts.values()].some(({ clip }) => isHeadingText(clip.text) && !isExclamation(clip.text))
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

      // Where each picture of the shot finally stands (after every pass above), for the check of what a review or a person
      // boxed: the drawing's own box, camera at rest — not a clip's start transform, which a push-in and an entrance move.
      // (A layer measured on the scene thumbnail: its first frame's drawing — what was measured — for the check below.)
      const measuredLaid = new Map<string, { laid: AssetBox; flipped: boolean }>();
      for (const [key, layer] of shotLayers) {
        const at = /-c(\d+)$/.exec(key);
        const owner = at ? cutouts[Number(at[1]) - 1] : undefined;
        const drawn = owner && !owner.media.text ? drawingOf(scene.index, shot.order, owner.asset) : undefined;
        if (!owner || !drawn) continue;
        const flipped = layer.clips[0]?.clip.flip?.horizontal === true;
        const laid = drawingBoxIn(boxOfTransform(layer.base, layer.media, canvas), layer.media.drawings?.[drawn.frame], flipped);
        measuredLaid.set(owner.asset.id, { laid, flipped });
        const round3 = (v: number) => Math.round(v * 1000) / 1000;
        const box: [number, number, number, number] = [round3(laid.left), round3(laid.top), round3(laid.width), round3(laid.height)];
        for (const { clip } of layer.clips) if (clip.origin) clip.origin = { ...clip.origin, laid: box };
      }
      for (const [key, layer] of shotLayers.entries()) {
        const at = /-c(\d+)$/.exec(key);
        if (at && measuredLaid.has(cutouts[Number(at[1]) - 1]?.asset.id ?? "")) continue;
        const e = halfExtents(layer.base, layer.media, canvas);
        const grow = spriteBoxGrow(layer.media.subjectShare);
        // The frame sits on its bottom edge and grows about its centre line: shrink the same way to get the drawing's box.
        const width = e.hw / grow;
        const height = e.hh / grow;
        const bottom = (layer.base.y + 1) / 2 + e.hh / 2;
        const round3 = (v: number) => Math.round(v * 1000) / 1000;
        const laid: [number, number, number, number] = [
          round3((layer.base.x + 1) / 2 - width / 2),
          round3(bottom - height),
          round3(width),
          round3(height),
        ];
        for (const { clip } of layer.clips)
          if (clip.origin) clip.origin = { ...clip.origin, laid };
      }

      // What the ledger saw: a layer property two or more rules changed in turn (they fight over it).
      ledger.mark("(cuối shot)");
      shotLedger = null;
      const fights = ledger.conflicts();
      // A fight the registry doesn't know (no order declared, not one of the old ones written down): a new rule is
      // fighting an old one — the registry says which is meant to win, or the rule is wrong.
      const undeclared = fights.flatMap((f) => {
        const rules = f.rules.filter((rule) => !rule.startsWith(STAGE_PREFIX));
        return rules.slice(1).flatMap((later, i) => {
          const earlier = rules[i]!;
          if (earlier === later || declaredAfter(later, earlier)) return [];
          if (RULE_BY_ID.get(later)?.legacyConflict || RULE_BY_ID.get(earlier)?.legacyConflict) return [];
          return [`${earlier} → ${later}`];
        });
      });
      if (undeclared.length)
        diagnostics.push({
          ruleId: "QA_RULE_UNDECLARED",
          severity: "warning",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Luật sửa đè nhau mà sổ đăng ký chưa khai thứ tự: ${[...new Set(undeclared)].join("; ")} — khai \`after\` trong rules/registry.ts hoặc sửa luật.`,
          owner: "builder",
          autoFixed: false,
        });
      // Where each picture got its place and what moved it after — for the reviewer (giai đoạn 7).
      for (const [i, { asset, media }] of cutouts.entries()) {
        const layerId = `s${scene.index}-${shot.order}-c${i + 1}`;
        if (media.text || !shotLayers.has(layerId)) continue;
        const moves = [
          ...new Set(
            ledger
              .entries()
              .filter((e) => e.layer === asset.id)
              .flatMap((e) => e.rules)
              .filter((r) => !r.startsWith(STAGE_PREFIX) && !r.startsWith("(") && !r.startsWith("đặt theo khung")),
          ),
        ];
        const aiRules = placing.ruleRefs.get(asset.id);
        const drawn = drawingOf(scene.index, shot.order, asset);
        const laidNow = measuredLaid.get(asset.id);
        const off = drawn && laidNow ? offDrawing(laidNow.laid, drawn.box) : undefined;
        const r4 = (b: AssetBox): AssetBox => ({
          left: Math.round(b.left * 10000) / 10000,
          top: Math.round(b.top * 10000) / 10000,
          width: Math.round(b.width * 10000) / 10000,
          height: Math.round(b.height * 10000) / 10000,
        });
        layoutTrace.push({
          layerId,
          source: decidedBox(scene.index, shot.order, asset).source,
          moves,
          ...(aiRules ? { aiRules } : {}),
          ...(drawn && laidNow
            ? { drawing: { box: drawn.box, flipped: drawn.flipped, score: drawn.score }, laid: r4(laidNow.laid), laidFlipped: laidNow.flipped, offBy: Math.round(off! * 10000) / 10000 }
            : {}),
          ...(placing.unmeasured.has(`${scene.index}/${shot.order}/${asset.id}`)
            ? { notMeasured: placing.unmeasured.get(`${scene.index}/${shot.order}/${asset.id}`)! }
            : {}),
        });
        // CHECK (2/12/2026, "ghép cảnh ảnh phải chính xác như ảnh mẫu"): a layer measured on the scene thumbnail ends at its
        // measurement (any edge within DRAWING_TOLERANCE of the frame) and mirrored as drawn. Off it, a builder rule moved a
        // locked layer — an error that stops the handover (`quality-score.ts`), with the numbers and the rules that did it.
        if (drawn && laidNow && (off! > DRAWING_TOLERANCE || laidNow.flipped !== drawn.flipped))
          diag({
            ruleId: "LAY_OFF_DRAWING",
            severity: "error",
            sceneIndex: scene.index,
            shotOrder: shot.order,
            message: `Lớp lệch bản vẽ (ảnh cảnh mẫu) ${Math.round(off! * 1000) / 10}%${laidNow.flipped !== drawn.flipped ? ", sai hướng lật" : ""}: ${asset.description.slice(0, 40)} — đo trên ảnh mẫu ${drawingBoxWords(drawn.box)}, bản dựng ${drawingBoxWords(laidNow.laid)}${moves.length ? `; luật đã dời: ${moves.join(" → ")}` : ""}.`,
            owner: "builder",
            autoFixed: false,
          });
      }
      // (A regression run can ask for the whole ledger of every shot.)
      if (process.env.SUNBEE_LEDGER_DUMP === "1" && ledger.entries().length)
        diagnostics.push({
          ruleId: "QA_RULE_LEDGER",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: ledger
            .entries()
            .map((e) => `${own.find((a) => a.id === e.layer)?.description.slice(0, 20) ?? e.layer} ${PROP_WORDS[e.prop]}: ${e.rules.join(" → ")}`)
            .join(" | "),
          owner: "builder",
          autoFixed: false,
        });
      if (fights.length)
        diagnostics.push({
          ruleId: "QA_RULE_CONFLICT",
          severity: "info",
          sceneIndex: scene.index,
          shotOrder: shot.order,
          message: `Nhiều luật cùng sửa một lớp: ${fights
            .map((f) => {
              const what = /^chữ /.test(f.layer) ? f.layer : (own.find((a) => a.id === f.layer)?.description.slice(0, 28) ?? f.layer);
              return `${what} (${PROP_WORDS[f.prop]}): ${f.rules.join(" → ")}`;
            })
            .join("; ")}`,
          owner: "builder",
          autoFixed: false,
        });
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
    // RULE (V37 review 02:29, 28/11/2026: "Anh chưa yêu ai bao giờ" in the speech bubble AND in the subtitles): a line
    // whose words are what a speech bubble of the scene already shows is not subtitled again — the viewer reads it once.
    const bubbleWords = scene.requiredAssets
      .filter((a) => tagging.elements.get(a.id)?.bubble || /bong bóng|bóng (?:thoại|nghĩ)|khung thoại/iu.test(a.description))
      .map((a) => plainWordsOf(a.text ?? quotedText(a.description) ?? ""))
      .filter((w) => w.length > 0);
    const inBubble = (text: string) => {
      const words = plainWordsOf(text);
      return (
        words.length > 0 &&
        bubbleWords.some((b) => {
          const shown = new Set(b);
          return words.filter((w) => shown.has(w)).length >= Math.max(2, Math.ceil(words.length * 0.8));
        })
      );
    };
    let bubbleSkipped = 0;
    const shown =
      voiceFile && voice
        ? onVoiceCues(cues, pauses, gaps)
        : cues.map((c, line) => ({ ...c, line, part: "" }));
    shown.forEach(({ from, to, text, part, line }) => {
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
          id: `t${scene.index}-${line + 1}${part}`,
          startMs: start,
          durationMs: Math.max(1, stop - start),
          text,
          origin: { sceneIndex: scene.index },
        };
        speech.push(cue);
        if (recipe.subtitles.enabled && inBubble(text)) bubbleSkipped += 1;
        else if (recipe.subtitles.enabled)
          subtitles.push({ ...cue, origin: { sceneIndex: scene.index } });
      }
    });
    if (bubbleSkipped)
      diag({
        ruleId: "TXT_NO_SUBTITLE_UNDER_BUBBLE",
        severity: "info",
        sceneIndex: scene.index,
        message: `Bỏ ${bubbleSkipped} dòng phụ đề trùng chữ trong bong bóng thoại (người xem chỉ đọc một lần).`,
        owner: "builder",
        autoFixed: true,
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
    // Step 3's editor view: this scene, laid, with where each of its pictures sits.
    emitSceneLaid({
      sceneIndex: scene.index,
      startMs: sceneStart,
      durationMs: sceneMs,
      visual,
      media,
      canvas,
      assetIds: scene.requiredAssets.map((a) => a.id),
      backgroundAssets,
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

  const plan = await finishPlan({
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
  return layoutTrace.length ? { ...plan, layoutTrace } : plan;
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
