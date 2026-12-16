import {
  DECOR_LAYER,
  keyframeValue,
  transformAt,
  type SubtitleStyle,
  type TextStyleRange,
  type Timeline,
  type TimelineMedia,
} from "./timeline.js";

/**
 * What the video shows at one moment, worked out from the Timeline alone: which pictures are on screen, in what order,
 * where, how large, how dim, and which words. No pixels and no fonts — a renderer (the code renderer, the editor's
 * player, the review's still frames) draws what this says, so none of them decides anything on its own.
 *
 * Time is the Timeline's: milliseconds from the start. A clip is on screen from `startMs` up to (not including)
 * `startMs + durationMs`; its keyframes are read `ms − startMs` into it, with their easing (`keyframeValue`).
 */

/** One picture on screen. Position and scale are the Timeline's (canvas-centred, ±1 at the edges; 1 = the clip's `fit`). */
export interface FrameLayer {
  clipId: string;
  mediaId: string;
  media: TimelineMedia;
  /** Stacking order: draw in ascending order. */
  layer: number;
  fit: "cover" | "contain" | "none";
  x: number;
  y: number;
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
  opacity: number;
  flipH: boolean;
  /** −1..1, 0 = as drawn (the backdrop dimmed while illustrations are on). */
  brightness: number;
  /** Video media only (`video` option): the moment of the file that shows now. */
  sourceMs?: number;
}

/** Words on screen: a pop-up text or a subtitle. */
export interface FrameWord {
  id: string;
  kind: "text" | "subtitle";
  text: string;
  x: number;
  y: number;
  /** A pop-up's scale over its time (1 for a subtitle). */
  scale: number;
  /** Already multiplied by the style's own alpha. */
  opacity: number;
  style: Omit<SubtitleStyle, "y">;
  /** Key words styled apart (code points of `text`, line breaks counted). */
  ranges?: TextStyleRange[];
}

export interface Frame {
  ms: number;
  layers: FrameLayer[];
  words: FrameWord[];
}

export interface FrameOptions {
  /** Include decoration layers (`DECOR_LAYER` and above: the swarm of cursors). Default false. */
  decor?: boolean;
  /** Include video clips, each with its `sourceMs` (the editor's player; the code renderer draws pictures only). */
  video?: boolean;
}

const live = (clip: { startMs: number; durationMs: number }, ms: number) =>
  clip.startMs <= ms && ms < clip.startMs + clip.durationMs;

/** A function for one Timeline: the same sorting and lookups are made once, then each moment is answered cheaply. */
export function createFrameAt(
  timeline: Timeline,
  options: FrameOptions = {},
): (ms: number) => Frame {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const visual = timeline.visual
    .filter((clip) => options.decor || clip.layer < DECOR_LAYER)
    .filter((clip) => {
      const kind = media.get(clip.mediaId)?.kind;
      return kind === "image" || (options.video === true && kind === "video");
    })
    .sort((a, b) => a.layer - b.layer || a.startMs - b.startMs);
  const { subtitleStyle } = timeline;
  const { y: subtitleY, ...subtitleLook } = subtitleStyle;

  return (ms) => {
    const layers: FrameLayer[] = [];
    for (const clip of visual) {
      if (!live(clip, ms)) continue;
      const rel = ms - clip.startMs;
      const tr = transformAt(clip, rel);
      layers.push({
        clipId: clip.id,
        mediaId: clip.mediaId,
        media: media.get(clip.mediaId)!,
        layer: clip.layer,
        fit: clip.fit,
        x: tr.x,
        y: tr.y,
        scale: tr.scale,
        rotation: tr.rotation,
        opacity: tr.opacity,
        flipH: clip.flip?.horizontal === true,
        brightness: keyframeValue(clip.keyframes, "brightness", rel) ?? 0,
        ...(media.get(clip.mediaId)!.kind === "video"
          ? { sourceMs: (clip.sourceStartMs ?? 0) + rel * (clip.speed ?? 1) }
          : {}),
      });
    }
    const words: FrameWord[] = [];
    for (const text of timeline.texts ?? []) {
      if (!live(text, ms)) continue;
      const tr = transformAt(text, ms - text.startMs);
      words.push({
        id: text.id,
        kind: "text",
        text: text.text,
        x: tr.x,
        y: tr.y,
        scale: tr.scale,
        opacity: tr.opacity * (text.style.alpha ?? 1),
        style: text.style,
        ...(text.ranges ? { ranges: text.ranges } : {}),
      });
    }
    for (const cue of timeline.subtitles) {
      if (!live(cue, ms)) continue;
      words.push({
        id: cue.id,
        kind: "subtitle",
        text: cue.text,
        x: 0,
        y: subtitleY,
        scale: 1,
        opacity: subtitleStyle.alpha ?? 1,
        style: subtitleLook,
        ...(cue.ranges ? { ranges: cue.ranges } : {}),
      });
    }
    return { ms, layers, words };
  };
}

/** One moment of a Timeline (for many moments, make the function once with `createFrameAt`). */
export function frameAt(
  timeline: Timeline,
  ms: number,
  options?: FrameOptions,
): Frame {
  return createFrameAt(timeline, options)(ms);
}
