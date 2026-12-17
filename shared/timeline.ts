import type { FrameRatio } from "./types.js";

/**
 * The edit plan as data: ONE renderer-neutral timeline built from a video's
 * shots, picked images and voice, then turned into a video by a writer — a
 * CapCut draft (`server/services/capcut/`) or an ffmpeg render. Writers only
 * translate; every creative decision (which image, where, how it moves, when
 * a line is on screen) is made here, once, so both outputs look the same.
 *
 * Conventions (writers convert to their own):
 * - Time: integer milliseconds. Clip times are absolute on the timeline;
 *   keyframe times are relative to their clip's start.
 * - Position: canvas-centred and normalised — (0, 0) is the centre, x = ±1 the
 *   left/right edge, y = ±1 the top/bottom edge (y grows DOWN, like screen pixels).
 * - Scale: 1 = the media fitted to the canvas by its clip's `fit`.
 */

export const TIMELINE_VERSION = 1;

export interface TimelineCanvas {
  ratio: FrameRatio;
  width: number;
  height: number;
  fps: number;
}

export type TimelineMediaKind = "image" | "video" | "audio";

/** A source file used by one or more clips. */
export interface TimelineMedia {
  id: string;
  kind: TimelineMediaKind;
  /** Absolute local path — both writers need a real file on disk. */
  path: string;
  /** Pixel size (image/video); writers that need it probe the file when absent. */
  width?: number;
  height?: number;
  /** Audio/video length; required for audio so a clip can't run past its file. */
  durationMs?: number;
  /** Image has transparency (a cutout PNG): composited over what's under it. */
  hasAlpha?: boolean;
  /** Video media: a still of it, for the editor's lists and timeline (a video file is not a picture). */
  poster?: string;
}

/** The transform of a visual clip at one moment. Omitted fields keep the clip's base value. */
export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** 0..1 */
  opacity: number;
}

/**
 * How a value moves from the previous keyframe to this one. `cubicOut` (fast, then slowing: what the editing videos pick
 * for almost everything coming on or going off) and `backOut` (the same, passing its mark by about 3% and settling back
 * — `motion.md`: a bounce of at most 3%) join the quadratic ones.
 */
export type KeyframeEasing =
  "linear" | "easeIn" | "easeOut" | "easeInOut" | "cubicOut" | "backOut";

/** `backOut`'s constant: the curve overshoots 1 by 3% (1.0299) at most. */
export const BACK_OUT = 0.9;

/** Picture adjustments a keyframe can animate: -1..1, 0 = unchanged. */
export interface ClipAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface TimelineKeyframe
  extends Partial<ClipTransform>, Partial<ClipAdjust> {
  /** Relative to the clip's start; 0..clip.durationMs. */
  atMs: number;
  /** Video clips: their own sound at this moment, 1 = original level. */
  volume?: number;
  /** How the value moves from the previous keyframe to this one. */
  easing?: KeyframeEasing;
}

/** Where a clip comes from in the plan, so the UI can link a clip back to its shot. */
export interface ClipOrigin {
  sceneIndex: number;
  /** `SceneShot.order`; absent when the scene wasn't broken into shots. */
  shotOrder?: number;
  /** Index in the scene's `requiredAssets`. */
  assetIndex?: number;
  /**
   * Where the builder finally laid this picture, as shares of the frame [left, top, width, height]: the drawing itself,
   * with the camera at rest and the intro played out — what a box set for the picture (by the AI's review or a person)
   * is compared with. A clip's own transform can't answer that: it is where the picture is at the clip's START (a
   * push-in has already grown it, an entrance moved it) and a sprite's frame is a little bigger than its drawing.
   */
  laid?: [number, number, number, number];
}

export type VisualClipRole = "background" | "cutout";

/**
 * Layers from here up are decoration over the whole picture (the swarm of cursors), not part of any shot: the layout
 * checks, the AI's look at the frames and its fixes leave them alone. (300, not 100: the pictures of a dissolve are
 * lifted by 100 (or 200) to a layer of their own and are still part of their shot — at 100 they counted as decoration and the
 * frame previews and checks left them out; V4 s14/3 test, 28/11/2026.)
 */
export const DECOR_LAYER = 300;

/**
 * A CapCut built-in (clip animation, transition, video effect) referenced by
 * its ids — CapCut downloads it when the draft opens. Other writers (ffmpeg)
 * approximate it or leave it out.
 */
export interface CapcutRef {
  key: string;
  name: string;
  resourceId: string;
  effectId: string;
  durationMs: number;
  /** Transitions: the two clips overlap during it. */
  overlap?: boolean;
  /** Effects: parameters at their defaults. */
  params?: { name: string; default: number; min: number; max: number }[];
  /** Effects, filters, voice effects: chosen parameter values, in `params` order (absent = the default). */
  paramValues?: (number | undefined)[];
  /** Masks: the shape ("circle", "rectangle"…). */
  resourceType?: string;
  /** Masks: the shape's width / height at its default size. */
  aspectRatio?: number;
}

/** A CapCut colour filter at an intensity (0–1). */
export interface ClipFilter {
  ref: CapcutRef;
  intensity: number;
}

/**
 * A CapCut mask over a clip. Position in canvas units like `ClipTransform`
 * ((0, 0) centre, ±1 the edges, y down); `size` is the shape's height as a
 * share of the canvas height.
 */
export interface ClipMask {
  ref: CapcutRef;
  centerX: number;
  centerY: number;
  size: number;
  /** Rectangle only: width as a share of the canvas width (default `size`). */
  rectWidth?: number;
  /** Rectangle only: corner rounding 0–1. */
  roundCorner?: number;
  /** Degrees, clockwise. */
  rotation?: number;
  /** Edge softness 0–1. */
  feather?: number;
  /** Keep the outside instead of the inside. */
  invert?: boolean;
}

/** What fills the canvas around a clip that doesn't cover it (bottom track only). */
export type BackgroundFill =
  { type: "blur"; blur: number } | { type: "color"; color: string };

export interface VisualClip {
  id: string;
  mediaId: string;
  role: VisualClipRole;
  startMs: number;
  durationMs: number;
  /**
   * Stacking order: 0 = bottom (backgrounds), higher draws on top. Clips on
   * the same layer must not overlap in time — writers map each layer to one track.
   */
  layer: number;
  /** How the media is sized at scale 1: cover the canvas (crop), fit inside it, or its own pixel size. */
  fit: "cover" | "contain" | "none";
  transform: ClipTransform;
  /** Motion over the clip (camera movement for backgrounds, animation for cutouts). Sorted by `atMs`. */
  keyframes?: TimelineKeyframe[];
  /** Video media only: where in the source to start. */
  sourceStartMs?: number;
  /** Video media only: its own sound, 1 = original level. Default 0 (b-roll plays muted under the voice). */
  volume?: number;
  /** Video media only: playback speed (2 = twice as fast: the clip uses `durationMs × speed` of the source). Default 1. */
  speed?: number;
  /** Mirror the picture. */
  flip?: { horizontal?: boolean; vertical?: boolean };
  /** A figure walking into or out of the frame: at the start or the end of its time it is beyond the edge by design. */
  walking?: boolean;
  /** A picture laid over the film by hand ("Chèn ảnh" in Dựng): its fades, which its opacity keyframes are made from. */
  overlay?: { name: string; fadeInMs: number; fadeOutMs: number };
  /** A person (a character): it breathes, and must not stand still on one drawing for long. */
  person?: boolean;
  /** A CapCut intro animation played as the clip comes on (instead of keyframed intros). */
  capcutIntro?: CapcutRef;
  /** A CapCut outro animation played as the clip goes off. */
  capcutOutro?: CapcutRef;
  /** A CapCut combo animation over the whole clip (replaces intro/outro). */
  capcutCombo?: CapcutRef;
  /** CapCut video effects on this clip only. */
  clipEffects?: CapcutRef[];
  /** CapCut colour filters on this clip. */
  filters?: ClipFilter[];
  mask?: ClipMask;
  /** Bottom track only. */
  backgroundFill?: BackgroundFill;
  origin?: ClipOrigin;
}

export type AudioClipRole = "voice" | "music" | "sfx";

export interface AudioClip {
  id: string;
  mediaId: string;
  role: AudioClipRole;
  startMs: number;
  durationMs: number;
  /** Where in the audio file to start. */
  sourceStartMs: number;
  /** 1 = original level. */
  volume: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Playback speed (the clip uses `durationMs × speed` of the file). Default 1. */
  speed?: number;
  /** Volume over the clip (relative to its start), on top of `volume`. Sorted by `atMs`. */
  volumeKeyframes?: { atMs: number; volume: number }[];
  /** CapCut voice effects (one per kind: voice filter, voice character, speech-to-song). */
  voiceEffects?: CapcutRef[];
  /** The file starts again when it ends (an ambience longer than its recording). */
  loop?: boolean;
  origin?: ClipOrigin;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  durationMs: number;
  text: string;
  /** Key words styled apart (code-point ranges), on top of the subtitle style. */
  ranges?: TextStyleRange[];
  origin?: ClipOrigin;
}

export interface SubtitleStyle {
  /** Text height as a fraction of the canvas height (0.05 ≈ 54px on 1080p). */
  size: number;
  bold: boolean;
  /** "#rrggbb" */
  color: string;
  /** "#rrggbb"; no outline when absent. */
  strokeColor?: string;
  /** Outline thickness as a fraction of the text size. */
  strokeWidth?: number;
  /** Vertical position of the text's centre, same units as `ClipTransform.y` (0.82 = low in the frame). */
  y: number;
  /** A CapCut library font (from the catalog); CapCut's default (or Nunito for subtitles) when absent. */
  font?: CapcutRef;
  italic?: boolean;
  underline?: boolean;
  /** Text opacity 0–1 (default 1). */
  alpha?: number;
  /** CapCut's letter / line spacing steps (default 0). */
  letterSpacing?: number;
  lineSpacing?: number;
  /** A box behind the text. */
  background?: TextBackground;
  shadow?: TextShadow;
}

/** A box behind text (CapCut "Background"). Sizes and offsets in CapCut's 0–1 panel units. */
export interface TextBackground {
  /** "#rrggbb" */
  color: string;
  /** 0–1, default 1. */
  alpha?: number;
  /** 0–1, default 0. */
  roundRadius?: number;
  /** CapCut's two box styles. */
  style?: 1 | 2;
  /** Padding, 0–1 (default 0.14). */
  height?: number;
  width?: number;
  /** 0–1, 0.5 = centred (default). */
  offsetX?: number;
  offsetY?: number;
}

/** A drop shadow under text (CapCut "Shadow"). */
export interface TextShadow {
  /** "#rrggbb" */
  color: string;
  /** 0–1, default 0.9. */
  alpha?: number;
  /** Degrees, default -45. */
  angle?: number;
  /** Default 5. */
  distance?: number;
  /** Blur 0–1, default 0.45. */
  smoothing?: number;
}

/** Part of a text styled differently (a highlighted word): code points `start` (inclusive) to `end` (exclusive). */
export interface TextStyleRange {
  start: number;
  end: number;
  /** Text height as a fraction of the canvas height (default: the text's). */
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** "#rrggbb" */
  color?: string;
  alpha?: number;
  /** "#rrggbb"; no outline when absent. */
  strokeColor?: string;
  strokeWidth?: number;
  font?: CapcutRef;
}

/** White bold text with a black outline, low in the frame — readable over any image. */
export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  size: 0.05,
  bold: true,
  color: "#ffffff",
  strokeColor: "#000000",
  strokeWidth: 0.08,
  y: 0.82,
};

/**
 * Text placed like a picture (a pop-up key word), written with the editor's own
 * text tool so it stays editable there. Scale 1 = `style.size`.
 */
export interface TextClip {
  id: string;
  startMs: number;
  durationMs: number;
  text: string;
  transform: ClipTransform;
  /** Motion over the clip (a pop-in). Sorted by `atMs`. */
  keyframes?: TimelineKeyframe[];
  style: Omit<SubtitleStyle, "y">;
  /** Lines wrap at this share of the canvas width. */
  maxWidth: number;
  /** Line alignment; centred when absent. */
  align?: "left" | "center" | "right";
  /** Parts styled differently (highlighted words), non-overlapping. */
  ranges?: TextStyleRange[];
  /** CapCut text animations: in, out, and a loop between them. */
  capcutIntro?: CapcutRef;
  capcutOutro?: CapcutRef;
  capcutLoop?: CapcutRef;
  /** A CapCut text bubble / word-art ("花字") by its ids (from a CapCut project; no catalog). */
  bubble?: { effectId: string; resourceId: string };
  wordArt?: { effectId: string };
  origin?: ClipOrigin;
}

/** A CapCut library sticker, placed like a picture. */
export interface StickerClip {
  id: string;
  /** The sticker's CapCut resource id (from a CapCut project). */
  resourceId: string;
  startMs: number;
  durationMs: number;
  transform: ClipTransform;
  keyframes?: TimelineKeyframe[];
  flip?: { horizontal?: boolean; vertical?: boolean };
  origin?: ClipOrigin;
}

/**
 * A timeline as it's shown and exported: with the video's subtitle switch off, the narration's subtitle lines are left
 * out (on-screen words stay, and `speech` keeps the times everything else follows). Never save the result.
 */
export function shownTimeline<T extends Timeline>(timeline: T, subtitlesOff: boolean | undefined): T {
  return subtitlesOff ? { ...timeline, subtitles: [], speech: timeline.speech ?? timeline.subtitles } : timeline;
}

export interface Timeline {
  version: typeof TIMELINE_VERSION;
  videoId: string;
  /** Display name for the output (CapCut project name, file name). */
  name: string;
  canvas: TimelineCanvas;
  /** End of the last clip. */
  durationMs: number;
  media: TimelineMedia[];
  visual: VisualClip[];
  audio: AudioClip[];
  subtitles: SubtitleCue[];
  /**
   * Where the voice speaks, line by line — the subtitles before any are hidden (a headline saying the same
   * words) or turned off. Levels and pauses follow it (effects under speech, music swelling in pauses),
   * never what happens to be shown. Absent on timelines built before it existed: use `subtitles`.
   */
  speech?: SubtitleCue[];
  subtitleStyle: SubtitleStyle;
  /** CapCut transitions on the background track, each between `afterClipId` and the clip after it. */
  transitions?: { afterClipId: string; ref: CapcutRef }[];
  /** CapCut video effects over the whole picture for a stretch of time (shake on a hit…). */
  effects?: {
    id: string;
    startMs: number;
    durationMs: number;
    ref: CapcutRef;
  }[];
  /** CapCut colour filters over the whole picture for a stretch of time. */
  filters?: {
    id: string;
    startMs: number;
    durationMs: number;
    ref: CapcutRef;
    intensity: number;
  }[];
  /** Pop-up text (key words), above the pictures and below the subtitles. */
  texts?: TextClip[];
  /** CapCut library stickers, above the pictures, below the text. */
  stickers?: StickerClip[];
  /** The music bed's own facts, so it can be swapped or re-laid after hand edits (see `applyEdits`). */
  musicBed?: {
    name: string;
    path: string;
    durationMs: number;
    lufs: number | null;
    targetLufs: number;
  };
  /** Music only on the stretches that need it (laid out again from these after edits move the timeline). */
  musicCues?: MusicCue[];
}

/** One stretch of background music: the track, where it plays and how it comes in and goes out. */
export interface MusicCue {
  name: string;
  path: string;
  /** The track's length. */
  durationMs: number;
  /** Loudness of the part that plays, and where it's levelled to under the voice. */
  lufs: number | null;
  targetLufs: number;
  startMs: number;
  endMs: number;
  /** Where in the track it starts (more than 0 when back-timed to end on the track's own ending). */
  sourceStartMs: number;
  fadeInMs: number;
  fadeOutMs: number;
  /** Why the stretch needs music, and the music's mood (AI). */
  need: string;
  mood: string;
  /** The level a hand edit set for this stretch, on top of the levelling (1 or absent: as built). */
  gain?: number;
}

/** Shorter than a frame at 30 fps: not a clip (the builder and hand edits both drop or stretch to it). */
export const MIN_CLIP_MS = 34;

/**
 * Music played on a loop joins its passes with a crossfade, not a hard cut (the user, 17/12/2026: "thêm hoà tiếng ở
 * chỗ nối khi lặp nhạc"): each new pass comes in over the last this many ms of the one before, equal-power so the
 * level doesn't dip. A short track crossfades over a quarter of itself at most.
 */
export const LOOP_CROSSFADE_MS = 1500;
export function loopCrossfadeMs(fileMs: number): number {
  return Math.max(0, Math.min(LOOP_CROSSFADE_MS, Math.floor(fileMs / 4)));
}
/** The windows a track's level is measured in to find where its ending fades out (`loopEndMs`). */
export const LOOP_LEVEL_WINDOW_MS = 100;
/**
 * Where a looped pass of a track ends: before the fade-out most library tracks end with (1–4 s quieter and quieter),
 * so the next pass comes in over the music, not over its dying tail. `levelsDb`: the track's level per
 * `LOOP_LEVEL_WINDOW_MS` window. The tail is the run of windows at the end 9 dB or more under the track's median
 * level, 8 s at most; no tail: the whole file.
 */
export function loopEndMs(levelsDb: number[]): number {
  const fileMs = levelsDb.length * LOOP_LEVEL_WINDOW_MS;
  const heard = levelsDb.filter((db) => db > -60).sort((a, b) => a - b);
  if (heard.length < 20) return fileMs;
  const median = heard[Math.floor(heard.length / 2)]!;
  let end = levelsDb.length;
  while (end > 0 && levelsDb[end - 1]! < median - 9 && (levelsDb.length - end) * LOOP_LEVEL_WINDOW_MS < 8000) end--;
  return Math.max(Math.floor(fileMs / 2), end * LOOP_LEVEL_WINDOW_MS);
}
/** A track's level per `LOOP_LEVEL_WINDOW_MS` window (dB RMS), from its samples. */
export function levelsOf(samples: Float32Array, sampleRate: number): number[] {
  const size = Math.max(1, Math.round((sampleRate * LOOP_LEVEL_WINDOW_MS) / 1000));
  const out: number[] = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i++) sum += samples[i]! * samples[i]!;
    out.push(10 * Math.log10(sum / size + 1e-12));
  }
  return out;
}
/** Music on a loop (not an ambience, which lies on the music role too and loops as a plain bed). */
export function crossfadesLoop(clip: { role: string; id: string; loop?: boolean }): boolean {
  return !!clip.loop && clip.role === "music" && !clip.id.startsWith("amb-") && !clip.id.startsWith("bed-");
}

export const IDENTITY_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
};

/** Pixel canvas for a frame ratio (1080p on the short side). */
export const TIMELINE_CANVAS: Record<
  FrameRatio,
  Omit<TimelineCanvas, "fps" | "ratio">
> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:3": { width: 1440, height: 1080 },
};

/**
 * A keyframed value `atMs` into a clip (keyframes sorted by `atMs`), each easing applied between a keyframe and the
 * next. `undefined` when no keyframe sets `key`. The ONE interpolation: the CapCut writer, the editor's player and the
 * code renderer all read keyframes through it.
 */
export function keyframeValue(
  frames: readonly TimelineKeyframe[] | undefined,
  key: "x" | "y" | "scale" | "rotation" | "opacity" | keyof ClipAdjust,
  atMs: number,
): number | undefined {
  const points = (frames ?? []).filter((frame) => frame[key] !== undefined);
  if (points.length === 0) return undefined;
  const next = points.findIndex((frame) => frame.atMs >= atMs);
  if (next === -1) return points[points.length - 1][key]!;
  if (next === 0) return points[0][key]!;
  const a = points[next - 1];
  const b = points[next];
  const t = ease(
    b.easing ?? "linear",
    (atMs - a.atMs) / Math.max(1, b.atMs - a.atMs),
  );
  return a[key]! + (b[key]! - a[key]!) * t;
}

/** The transform of a clip at `atMs` (relative to its start), interpolating its keyframes. */
export function transformAt(
  clip: Pick<VisualClip, "transform" | "keyframes">,
  atMs: number,
): ClipTransform {
  const result = { ...clip.transform };
  for (const key of ["x", "y", "scale", "rotation", "opacity"] as const) {
    result[key] = keyframeValue(clip.keyframes, key, atMs) ?? result[key];
  }
  return result;
}

export function ease(easing: KeyframeEasing, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (easing) {
    case "easeIn":
      return x * x;
    case "easeOut":
      return 1 - (1 - x) * (1 - x);
    case "easeInOut":
      return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
    case "cubicOut":
      return 1 - (1 - x) ** 3;
    case "backOut":
      return 1 + (BACK_OUT + 1) * (x - 1) ** 3 + BACK_OUT * (x - 1) ** 2;
    default:
      return x;
  }
}

/**
 * Problems that would make a writer produce a broken output, as readable
 * messages (empty = valid). Writers call this first and refuse on any.
 */
export function validateTimeline(timeline: Timeline): string[] {
  const errors: string[] = [];
  if (timeline.version !== TIMELINE_VERSION)
    errors.push(
      `version ${String(timeline.version)} ≠ ${String(TIMELINE_VERSION)}`,
    );
  const { width, height, fps } = timeline.canvas;
  if (!(width > 0 && height > 0 && fps > 0))
    errors.push("canvas needs positive width, height and fps");

  const media = new Map(timeline.media.map((item) => [item.id, item]));
  if (media.size !== timeline.media.length) errors.push("duplicate media ids");
  for (const item of timeline.media) {
    if (!item.path) errors.push(`media ${item.id}: no path`);
    if (item.kind === "audio" && !(item.durationMs && item.durationMs > 0)) {
      errors.push(`media ${item.id}: audio needs durationMs`);
    }
  }

  const timing = (
    label: string,
    clip: { startMs: number; durationMs: number },
  ) => {
    if (!Number.isInteger(clip.startMs) || clip.startMs < 0)
      errors.push(`${label}: startMs must be a non-negative integer`);
    if (!Number.isInteger(clip.durationMs) || clip.durationMs <= 0)
      errors.push(`${label}: durationMs must be a positive integer`);
  };

  const positiveSpeed = (label: string, speed: number | undefined) => {
    if (speed !== undefined && !(speed > 0))
      errors.push(`${label}: speed must be positive`);
  };
  const keyframesInside = (
    label: string,
    clip: { durationMs: number; keyframes?: { atMs: number }[] },
  ) => {
    for (const frame of clip.keyframes ?? []) {
      if (frame.atMs < 0 || frame.atMs > clip.durationMs)
        errors.push(
          `${label}: keyframe at ${frame.atMs}ms is outside the clip`,
        );
    }
  };

  for (const clip of timeline.texts ?? []) {
    const label = `text ${clip.id}`;
    timing(label, clip);
    if (!clip.text.trim()) errors.push(`${label}: empty`);
    keyframesInside(label, clip);
    const length = Array.from(clip.text).length;
    const ranges = [...(clip.ranges ?? [])].sort((a, b) => a.start - b.start);
    for (const [i, range] of ranges.entries()) {
      if (!(
        range.start >= 0 &&
        range.end > range.start &&
        range.end <= length
      )) {
        errors.push(
          `${label}: style range ${range.start}–${range.end} is outside the text`,
        );
      }
      if (i > 0 && range.start < ranges[i - 1].end)
        errors.push(`${label}: style ranges overlap`);
    }
  }

  for (const clip of timeline.stickers ?? []) {
    const label = `sticker ${clip.id}`;
    timing(label, clip);
    if (!clip.resourceId) errors.push(`${label}: no resourceId`);
    keyframesInside(label, clip);
  }
  for (const filter of timeline.filters ?? [])
    timing(`filter ${filter.id}`, filter);

  const bottomLayer = Math.min(...timeline.visual.map((clip) => clip.layer));
  const byLayer = new Map<number, VisualClip[]>();
  for (const clip of timeline.visual) {
    const label = `visual ${clip.id}`;
    timing(label, clip);
    positiveSpeed(label, clip.speed);
    const source = media.get(clip.mediaId);
    if (!source) errors.push(`${label}: unknown media ${clip.mediaId}`);
    else if (source.kind === "audio")
      errors.push(`${label}: media ${clip.mediaId} is audio`);
    else if (source.kind === "video" && source.durationMs) {
      const used =
        (clip.sourceStartMs ?? 0) + clip.durationMs * (clip.speed ?? 1);
      if (used > source.durationMs + 1)
        errors.push(`${label}: runs past the end of its video`);
    }
    if (clip.capcutCombo && (clip.capcutIntro || clip.capcutOutro)) {
      errors.push(
        `${label}: a combo animation can't be combined with an intro/outro`,
      );
    }
    if (clip.backgroundFill && clip.layer !== bottomLayer)
      errors.push(`${label}: backgroundFill only works on the bottom layer`);
    keyframesInside(label, clip);
    byLayer.set(clip.layer, [...(byLayer.get(clip.layer) ?? []), clip]);
  }
  for (const [layer, clips] of byLayer) {
    const sorted = [...clips].sort((a, b) => a.startMs - b.startMs);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      if (sorted[i].startMs < prev.startMs + prev.durationMs) {
        errors.push(`layer ${layer}: ${prev.id} overlaps ${sorted[i].id}`);
      }
    }
  }

  for (const clip of timeline.audio) {
    const label = `audio ${clip.id}`;
    timing(label, clip);
    const source = media.get(clip.mediaId);
    if (!source) errors.push(`${label}: unknown media ${clip.mediaId}`);
    else if (source.kind !== "audio")
      errors.push(`${label}: media ${clip.mediaId} is not audio`);
    else if (
      source.durationMs &&
      !clip.loop &&
      clip.sourceStartMs + clip.durationMs * (clip.speed ?? 1) >
        source.durationMs + 1
    ) {
      errors.push(`${label}: runs past the end of its file`);
    }
    positiveSpeed(label, clip.speed);
    for (const frame of clip.volumeKeyframes ?? []) {
      if (frame.atMs < 0 || frame.atMs > clip.durationMs)
        errors.push(
          `${label}: volume keyframe at ${frame.atMs}ms is outside the clip`,
        );
    }
  }

  for (const cue of timeline.subtitles) {
    timing(`subtitle ${cue.id}`, cue);
    if (!cue.text.trim()) errors.push(`subtitle ${cue.id}: empty text`);
  }
  return errors;
}
