import { DECOR_LAYER, MIN_CLIP_MS, type Timeline, type TimelineKeyframe, type TimelineMedia, type VisualClip } from "./timeline.js";

/**
 * Pictures laid over a film by hand (Dựng → "Chèn ảnh"): no AI, just a picture shown from one moment to another, at a
 * place and a size, fading in and out. The server puts saved ones on the timeline (`overlay.add` / `overlay.set`), the
 * editor its unsaved ones the same way — so the monitor shows what the MP4 will.
 */

/** An image file Sunbee holds (the user's file store), with its pixel size. */
export interface OverlayImage {
  path: string;
  name: string;
  width: number;
  height: number;
}

/** Where and how an overlay shows: times in the video's ms; `x`/`y` its centre (−1..1); `scale` 1 = fits the frame. */
export interface OverlayLook {
  startMs: number;
  durationMs: number;
  x: number;
  y: number;
  scale: number;
  fadeInMs: number;
  fadeOutMs: number;
}

/** The first layer overlays use: over the film (layer 0), under the decoration layers. */
export const OVERLAY_LAYER = 100;
/** How long a new overlay shows, and its fades. */
export const OVERLAY_DEFAULT_MS = 3000;
export const OVERLAY_DEFAULT_FADE_MS = 300;
export const OVERLAY_DEFAULT_SCALE = 0.6;

/** A look kept inside the video and the frame (a picture partly beyond the edge is allowed, never all of it). */
export function clampLook(look: OverlayLook, totalMs: number): OverlayLook {
  const startMs = Math.round(Math.max(0, Math.min(totalMs - MIN_CLIP_MS, look.startMs)));
  const durationMs = Math.round(Math.max(MIN_CLIP_MS, Math.min(totalMs - startMs, look.durationMs)));
  const half = Math.floor(durationMs / 2);
  return {
    startMs,
    durationMs,
    x: Math.max(-1.5, Math.min(1.5, look.x)),
    y: Math.max(-1.5, Math.min(1.5, look.y)),
    scale: Math.max(0.05, Math.min(3, look.scale)),
    fadeInMs: Math.round(Math.max(0, Math.min(half, look.fadeInMs))),
    fadeOutMs: Math.round(Math.max(0, Math.min(half, look.fadeOutMs))),
  };
}

/** Its opacity over its time: 0 → 1 over the fade in, 1 → 0 over the fade out. */
function fadeKeyframes(look: OverlayLook): TimelineKeyframe[] | undefined {
  if (!look.fadeInMs && !look.fadeOutMs) return undefined;
  const frames: TimelineKeyframe[] = [];
  if (look.fadeInMs) frames.push({ atMs: 0, opacity: 0 }, { atMs: look.fadeInMs, opacity: 1 });
  if (look.fadeOutMs) frames.push({ atMs: look.durationMs - look.fadeOutMs, opacity: 1 }, { atMs: look.durationMs, opacity: 0 });
  return frames;
}

/** The look of an overlay clip on a timeline. */
export function lookOf(clip: VisualClip): OverlayLook {
  return {
    startMs: clip.startMs,
    durationMs: clip.durationMs,
    x: clip.transform.x,
    y: clip.transform.y,
    scale: clip.transform.scale,
    fadeInMs: clip.overlay?.fadeInMs ?? 0,
    fadeOutMs: clip.overlay?.fadeOutMs ?? 0,
  };
}

/** Gives an overlay clip a (new) look. */
export function setLook(clip: VisualClip, look: OverlayLook): void {
  clip.startMs = look.startMs;
  clip.durationMs = look.durationMs;
  clip.transform = { ...clip.transform, x: look.x, y: look.y, scale: look.scale, opacity: 1 };
  clip.overlay = { name: clip.overlay?.name ?? "", fadeInMs: look.fadeInMs, fadeOutMs: look.fadeOutMs };
  clip.keyframes = fadeKeyframes(look);
}

/** Lays a picture over the film on `timeline` (changed in place) as clip `id`; returns the clip. */
export function addOverlay(timeline: Timeline, id: string, image: OverlayImage, look: OverlayLook): VisualClip {
  let media: TimelineMedia | undefined = timeline.media.find((m) => m.kind === "image" && m.path === image.path);
  if (!media) {
    media = { id: `ov-media-${timeline.media.length + 1}`, kind: "image", path: image.path, width: image.width, height: image.height };
    timeline.media.push(media);
  }
  // Each on a layer of its own, the newest on top (an overlay may show at the same time as another).
  const layer = Math.min(DECOR_LAYER - 1, Math.max(OVERLAY_LAYER - 1, ...timeline.visual.filter((c) => c.overlay).map((c) => c.layer)) + 1);
  const clip: VisualClip = {
    id,
    mediaId: media.id,
    role: "cutout",
    startMs: 0,
    durationMs: 0,
    layer,
    fit: "contain",
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    overlay: { name: image.name, fadeInMs: 0, fadeOutMs: 0 },
  };
  setLook(clip, clampLook(look, timeline.durationMs));
  timeline.visual.push(clip);
  return clip;
}

/** Its box on the frame in pixels (what the export draws): size of the picture contained in the frame × scale. */
export function overlayBox(timeline: Timeline, clip: VisualClip): { width: number; height: number; left: number; top: number } | null {
  const media = timeline.media.find((m) => m.id === clip.mediaId);
  if (!media?.width || !media.height) return null;
  const { width: cw, height: ch } = timeline.canvas;
  const fit = Math.min(cw / media.width, ch / media.height) * clip.transform.scale;
  // Even sizes: the encoder's colour format needs them.
  const width = Math.max(2, Math.round((media.width * fit) / 2) * 2);
  const height = Math.max(2, Math.round((media.height * fit) / 2) * 2);
  return { width, height, left: Math.round(((clip.transform.x + 1) / 2) * cw - width / 2), top: Math.round(((clip.transform.y + 1) / 2) * ch - height / 2) };
}
