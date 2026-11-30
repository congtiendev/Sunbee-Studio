import { randomUUID } from "node:crypto";
import {
  ease,
  transformAt,
  type AudioClip,
  type CapcutRef,
  type ClipTransform,
  type StickerClip,
  type SubtitleCue,
  type SubtitleStyle,
  type TextClip,
  type TextStyleRange,
  type Timeline,
  type TimelineCanvas,
  type TimelineKeyframe,
  type VisualClip,
} from "../../../shared/timeline.js";
import { emptyDraftInfo, emptyMaterials, type DraftMaterials } from "./template.js";

/**
 * Timeline → CapCut `draft_info.json` (pure: no files touched).
 *
 * Every object below has exactly the fields pyJianYingDraft / VectCutAPI
 * write — the drafts the Người Que pipeline opens in CapCut 9.3/9.5 — and
 * only the timeline's values are ours. CapCut units: microseconds; position
 * 1 = half the canvas, y UP; scale 1 = the media filling the canvas (media is
 * prepared to the canvas ratio first, see media.ts); rotation in degrees,
 * clockwise. Keyframes are "Line" only (the one curve type known to work):
 * eased moves are sampled into several linear steps.
 */

/** An image as it goes into the draft: already at the canvas ratio, inside the draft's assets folder. */
export interface DraftImage {
  /** Final absolute path (inside the draft folder). */
  path: string;
  /** Original file, kept as the material's `remote_url` like VectCutAPI does. */
  sourcePath: string;
  width: number;
  height: number;
}

export interface DraftAudio {
  path: string;
  sourcePath: string;
  durationMs: number;
}

/** A video as it goes into the draft: copied as-is (never re-encoded) into the draft's assets folder. */
export interface DraftVideo {
  path: string;
  sourcePath: string;
  width: number;
  height: number;
  durationMs: number;
}

export interface DraftContentInput {
  timeline: Timeline;
  draftId: string;
  /** Keyed by `imageKey(clip)`. */
  images: Map<string, DraftImage>;
  /** Keyed by media id. */
  audios: Map<string, DraftAudio>;
  /** Keyed by media id. */
  videos?: Map<string, DraftVideo>;
  /** Subtitle font: a CapCut library font (downloaded by CapCut on open), or CapCut's default. */
  subtitleFont: "nunito" | "default";
  /** Filled with clip id → CapCut segment id, so the project can be read back later (see `edit-sync.ts`). */
  segmentIds?: Map<string, string>;
}

/** One prepared image per media + fit (the same file can be used both as cover and contain). */
export function imageKey(clip: Pick<VisualClip, "mediaId" | "fit">): string {
  return `${clip.mediaId}:${clip.fit}`;
}

const us = (ms: number) => Math.round(ms * 1000);
const hexId = () => randomUUID().replace(/-/g, "");

/** Track z-order: video tracks by layer, audio at 0, text above everything (VectCutAPI imports subtitles at 15000 + 999). */
const TEXT_RENDER_INDEX = 15999;
/** Effect tracks sit above the picture, below text (pyJianYingDraft's effect track base). */
const EFFECT_RENDER_INDEX = 10000;
/** Filter, sticker track bases (pyJianYingDraft `Track_type`). */
const FILTER_RENDER_INDEX = 11000;
const STICKER_RENDER_INDEX = 14000;
/** Photos get a 3-hour material duration, as CapCut gives a still image. */
const PHOTO_DURATION_US = 10_800_000_000;
/** CapCut's library font the Người Que channel uses for subtitles. */
const NUNITO = { resourceId: "6807743644842332685", name: "Nunito" };
/**
 * Our subtitle style → CapCut text units, calibrated on the Người Que channel
 * standard: CapCut size 6 ≈ 0.05 of the height; outline 30/100 in CapCut's
 * panel (stored as 30/100 × 0.2 = 0.06) ≈ 0.08 of the text size.
 * Re-check against the ffmpeg renderer.
 */
const CAPCUT_TEXT_SIZE_PER_HEIGHT = 120;
const CAPCUT_STROKE_PER_SIZE = 0.75;
/**
 * Words on the picture (titles, labels, key words): CapCut's size is scaled by this so they come out the size the layout
 * planned and the preview renders (`review/frames.ts` EM_PER_SIZE = 1.07). Re-measured on V29's MP4 (27/11/2026, Hepta
 * Slab ExtraBold at plan size 0.075): at the old 1.35 the titles came out 1.19–1.30× the builder's width estimate
 * ("SỨC KHỎE" was cut by the frame's edge while the plan kept it inside); the old calibration (0.74) was made with an
 * earlier, narrower `textWidth` and counted the same width twice. Subtitles keep their own calibration.
 */
const POPUP_TEXT_GAIN = 1.07;
/** Eased keyframe moves become this many linear steps. */
const EASE_STEPS = 6;
/** Subtitles may not overlap in CapCut: a line ends this long before the next starts. */
const SUBTITLE_GAP_MS = 10;

export function buildDraftContent(input: DraftContentInput): Record<string, unknown> {
  const { timeline } = input;
  const materials = emptyMaterials();
  const tracks: Record<string, unknown>[] = [];

  // ---- images & videos: one video track per layer, bottom first ----
  const mediaKind = new Map(timeline.media.map((item) => [item.id, item.kind]));
  const photoMaterialIds = new Map<string, string>();
  const videoMaterialIds = new Map<string, string>();
  const segmentOfClip = new Map<string, { extra_material_refs: string[] }>();
  const layers = [...new Set(timeline.visual.map((clip) => clip.layer))].sort((a, b) => a - b);
  for (const [rank, layer] of layers.entries()) {
    const clips = timeline.visual.filter((clip) => clip.layer === layer).sort((a, b) => a.startMs - b.startMs);
    const segments = clips.map((clip) => {
      let segment: ReturnType<typeof visualSegment>;
      if (mediaKind.get(clip.mediaId) === "video") {
        const video = input.videos?.get(clip.mediaId);
        if (!video) throw new Error(`No video file for clip ${clip.id} (${clip.mediaId})`);
        let materialId = videoMaterialIds.get(clip.mediaId);
        if (!materialId) {
          materialId = hexId();
          videoMaterialIds.set(clip.mediaId, materialId);
          materials.videos.push(videoMaterial(materialId, video));
        }
        // Videos go in untouched: CapCut fits them inside the canvas at scale 1,
        // so the clip's `fit` becomes a scale factor instead of a prepared file.
        segment = visualSegment(scaledBy(clip, fitScale(clip.fit, video, timeline.canvas)), materialId, materials, timeline.canvas, {
          sourceStartMs: clip.sourceStartMs ?? 0,
          speed: clip.speed ?? 1,
          volume: clip.volume ?? 0,
        });
      } else {
        const key = imageKey(clip);
        const image = input.images.get(key);
        if (!image) throw new Error(`No prepared image for clip ${clip.id} (${key})`);
        let materialId = photoMaterialIds.get(key);
        if (!materialId) {
          materialId = hexId();
          photoMaterialIds.set(key, materialId);
          materials.videos.push(photoMaterial(materialId, image));
        }
        segment = visualSegment(clip, materialId, materials, timeline.canvas);
      }
      segmentOfClip.set(clip.id, segment);
      input.segmentIds?.set(clip.id, (segment as unknown as { id: string }).id);
      return segment;
    });
    tracks.push(track("video", rank === 0 ? "sunbee_background" : `sunbee_layer_${rank}`, segments, rank));
  }

  // ---- CapCut transitions: on the clip before the change ----
  for (const { afterClipId, ref } of timeline.transitions ?? []) {
    const segment = segmentOfClip.get(afterClipId);
    if (!segment) continue;
    const id = hexId();
    materials.transitions.push({
      category_id: "",
      category_name: "",
      duration: us(ref.durationMs),
      effect_id: ref.effectId,
      id,
      is_overlap: Boolean(ref.overlap),
      name: ref.name,
      platform: "all",
      resource_id: ref.resourceId,
      type: "transition",
    });
    segment.extra_material_refs.push(id);
  }

  // ---- CapCut video effects: their own track, over the whole picture ----
  const effects = timeline.effects ?? [];
  if (effects.length) {
    const segments = [...effects]
      .sort((a, b) => a.startMs - b.startMs)
      .map((effect) => {
        const id = hexId();
        materials.video_effects.push(videoEffectMaterial(id, effect.ref, 2));
        return baseSegment(id, effect.startMs, effect.durationMs);
      });
    tracks.push(track("effect", "effects", segments, EFFECT_RENDER_INDEX));
  }

  // ---- CapCut colour filters over the whole picture: their own track ----
  const filters = [...(timeline.filters ?? [])].sort((a, b) => a.startMs - b.startMs);
  if (filters.length) {
    const segments = filters.map((filter) => {
      const id = hexId();
      materials.effects.push(filterMaterial(id, filter.ref, filter.intensity));
      return baseSegment(id, filter.startMs, filter.durationMs);
    });
    tracks.push(track("filter", "filters", segments, FILTER_RENDER_INDEX));
  }

  // ---- CapCut stickers: above the pictures, below the text (a track per overlap) ----
  const stickers = [...(timeline.stickers ?? [])].sort((a, b) => a.startMs - b.startMs);
  for (const [i, lane] of lanesOf(stickers).entries()) {
    const segments = lane.map((clip) => stickerSegment(clip, materials));
    tracks.push(track("sticker", i === 0 ? "stickers" : `stickers_${i + 1}`, segments, STICKER_RENDER_INDEX + i));
  }

  // ---- audio: one track per role, more when clips of a role overlap ----
  const audioMaterialIds = new Map<string, string>();
  // pyJianYingDraft flags an audio file used with a voice effect (check_flag 3).
  const withVoiceEffect = new Set(timeline.audio.filter((clip) => clip.voiceEffects?.length).map((clip) => clip.mediaId));
  for (const role of ["voice", "music", "sfx"] as const) {
    const clips = timeline.audio.filter((clip) => clip.role === role).sort((a, b) => a.startMs - b.startMs);
    const lanes: AudioClip[][] = [];
    for (const clip of clips) {
      const lane = lanes.find((list) => {
        const last = list[list.length - 1];
        return last.startMs + last.durationMs <= clip.startMs;
      });
      if (lane) lane.push(clip);
      else lanes.push([clip]);
    }
    for (const [i, lane] of lanes.entries()) {
      const segments = lane.map((clip) => {
        const audio = input.audios.get(clip.mediaId);
        if (!audio) throw new Error(`No audio file for clip ${clip.id} (${clip.mediaId})`);
        let materialId = audioMaterialIds.get(clip.mediaId);
        if (!materialId) {
          materialId = hexId();
          audioMaterialIds.set(clip.mediaId, materialId);
          materials.audios.push(audioMaterial(materialId, audio, withVoiceEffect.has(clip.mediaId)));
        }
        const segment = audioSegment(clip, materialId, materials);
        input.segmentIds?.set(clip.id, segment.id);
        return segment;
      });
      tracks.push(track("audio", i === 0 ? role : `${role}_${i + 1}`, segments));
    }
  }

  // ---- subtitles ----
  const cues = nonOverlapping(timeline.subtitles);
  if (cues.length) {
    const segments = cues.map((cue) => {
      const segment = textSegment(cue, timeline.subtitleStyle, input.subtitleFont, materials);
      input.segmentIds?.set(cue.id, segment.id);
      return segment;
    });
    tracks.push(track("text", "subtitles", segments, TEXT_RENDER_INDEX));
  }

  // ---- pop-up text (key words): one track, below the subtitles ----
  const texts = [...(timeline.texts ?? [])].sort((a, b) => a.startMs - b.startMs);
  // Overlapping texts can't share a track: each goes on the first track free at its start.
  lanesOf(texts).forEach((lane, i) => {
    const segments = lane.map((clip) => {
      const segment = popupTextSegment(clip, input.subtitleFont, materials);
      input.segmentIds?.set(clip.id, (segment as unknown as { id: string }).id);
      return segment;
    });
    tracks.push(track("text", i === 0 ? "callouts" : `callouts_${i + 1}`, segments, TEXT_RENDER_INDEX - 100 + i));
  });

  const durationUs = Math.max(
    0,
    ...[...timeline.visual, ...timeline.audio, ...cues, ...texts, ...stickers, ...filters, ...effects].map((clip) =>
      us(clip.startMs + clip.durationMs),
    ),
  );
  return {
    ...emptyDraftInfo(),
    id: input.draftId,
    fps: timeline.canvas.fps,
    duration: durationUs,
    canvas_config: {
      background: null,
      height: timeline.canvas.height,
      ratio: timeline.canvas.ratio,
      width: timeline.canvas.width,
    },
    materials,
    tracks,
  };
}

// ---------- tracks & segments ----------

/** Clips spread over as few lanes (tracks) as possible: each goes on the first lane free at its start. */
function lanesOf<T extends { startMs: number; durationMs: number }>(sorted: T[]): T[][] {
  const lanes: T[][] = [];
  for (const clip of sorted) {
    const lane = lanes.find((l) => l.at(-1)!.startMs + l.at(-1)!.durationMs <= clip.startMs);
    if (lane) lane.push(clip);
    else lanes.push([clip]);
  }
  return lanes;
}

/** A track; its render index (z-order) is stamped on each of its segments, as pyJianYingDraft does. */
function track(
  type: "video" | "audio" | "text" | "effect" | "filter" | "sticker",
  name: string,
  segments: Record<string, unknown>[],
  index = 0,
) {
  return {
    attribute: 0,
    flag: 0,
    id: hexId(),
    is_default_name: false,
    name,
    segments: segments.map((segment) => ({ ...segment, render_index: index })),
    type,
  };
}

function timerange(startMs: number, durationMs: number) {
  return { start: us(startMs), duration: us(durationMs) };
}

/** Fields every segment has (pyJianYingDraft `Base_segment`). */
function baseSegment(materialId: string, startMs: number, durationMs: number, keyframes: unknown[] = []) {
  return {
    enable_adjust: true,
    enable_color_correct_adjust: false,
    enable_color_curves: true,
    enable_color_match_adjust: false,
    enable_color_wheels: true,
    enable_lut: true,
    enable_smart_color_adjust: false,
    last_nonzero_volume: 1.0,
    reverse: false,
    track_attribute: 0,
    track_render_index: 0,
    visible: true,
    id: hexId(),
    material_id: materialId,
    target_timerange: timerange(startMs, durationMs),
    common_keyframes: keyframes,
    keyframe_refs: [],
  };
}

/** Each media/text segment carries its own speed material, referenced first in `extra_material_refs`. */
function speedMaterial(materials: DraftMaterials, speed = 1.0): string {
  const id = hexId();
  materials.speeds.push({ curve_speed: null, id, mode: 0, speed, type: "speed" });
  return id;
}

type Flip = { horizontal?: boolean; vertical?: boolean } | undefined;

function clipJson(transform: ClipTransform, flip?: Flip) {
  return {
    alpha: transform.opacity,
    flip: { horizontal: Boolean(flip?.horizontal), vertical: Boolean(flip?.vertical) },
    rotation: transform.rotation,
    scale: { x: transform.scale, y: transform.scale },
    // Timeline y grows down; CapCut's grows up.
    transform: { x: transform.x, y: -transform.y },
  };
}

/** How much bigger than CapCut's own "fit inside the canvas" a video must be drawn for the clip's `fit`. */
function fitScale(fit: VisualClip["fit"], media: { width: number; height: number }, canvas: TimelineCanvas): number {
  if (!media.width || !media.height) return 1;
  const contain = Math.min(canvas.width / media.width, canvas.height / media.height);
  if (fit === "cover") return Math.max(canvas.width / media.width, canvas.height / media.height) / contain;
  if (fit === "none") return 1 / contain;
  return 1;
}

/** The clip with its scale (and every scale keyframe) multiplied by `factor`. */
function scaledBy(clip: VisualClip, factor: number): VisualClip {
  if (factor === 1) return clip;
  return {
    ...clip,
    transform: { ...clip.transform, scale: clip.transform.scale * factor },
    keyframes: clip.keyframes?.map((frame) => (frame.scale === undefined ? frame : { ...frame, scale: frame.scale * factor })),
  };
}

/** One CapCut animation entry: video clips ("in"/"out"/"group") or text ("in"/"out"/"loop"). */
function animationEntry(ref: CapcutRef, type: string, startMs: number, durationMs: number, forText: boolean) {
  return {
    anim_adjust_params: null,
    platform: "all",
    panel: forText ? "" : "video",
    material_type: forText ? "sticker" : "video",
    name: ref.name,
    id: ref.effectId,
    type,
    resource_id: ref.resourceId,
    start: us(startMs),
    duration: us(durationMs),
  };
}

/** The segment's animations as one material (pyJianYingDraft `Segment_animations`); its id, or null with none. */
function animationsMaterial(materials: DraftMaterials, animations: ReturnType<typeof animationEntry>[]): string | null {
  if (animations.length === 0) return null;
  const id = hexId();
  materials.material_animations.push({ id, type: "sticker_animation", multi_language_current: "none", animations });
  return id;
}

/** CapCut clip animations: intro at the start, outro at the end, or a combo over the whole clip. */
function clipAnimations(clip: VisualClip) {
  if (clip.capcutCombo) return [animationEntry(clip.capcutCombo, "group", 0, clip.durationMs, false)];
  const list = [];
  if (clip.capcutIntro) list.push(animationEntry(clip.capcutIntro, "in", 0, Math.min(clip.capcutIntro.durationMs, clip.durationMs), false));
  if (clip.capcutOutro) {
    const length = Math.min(clip.capcutOutro.durationMs, clip.durationMs);
    list.push(animationEntry(clip.capcutOutro, "out", clip.durationMs - length, length, false));
  }
  return list;
}

function visualSegment(
  clip: VisualClip,
  materialId: string,
  materials: DraftMaterials,
  canvas: TimelineCanvas,
  media: { sourceStartMs: number; speed: number; volume: number } = { sourceStartMs: 0, speed: 1, volume: 1 },
) {
  const refs = [speedMaterial(materials, media.speed)];
  const animations = animationsMaterial(materials, clipAnimations(clip));
  if (animations) refs.push(animations);
  for (const ref of clip.clipEffects ?? []) {
    const id = hexId();
    materials.video_effects.push(videoEffectMaterial(id, ref, 0));
    refs.push(id);
  }
  for (const filter of clip.filters ?? []) {
    const id = hexId();
    materials.effects.push(filterMaterial(id, filter.ref, filter.intensity));
    refs.push(id);
  }
  if (clip.mask) {
    const id = hexId();
    materials.common_mask.push(maskMaterial(id, clip.mask, canvas));
    refs.push(id);
  }
  if (clip.backgroundFill) {
    const id = hexId();
    const fill = clip.backgroundFill;
    materials.canvases.push({
      id,
      type: fill.type === "blur" ? "canvas_blur" : "canvas_color",
      blur: fill.type === "blur" ? fill.blur : 0,
      color: fill.type === "color" ? fill.color : "#00000000",
      source_platform: 0,
    });
    refs.push(id);
  }
  return {
    ...baseSegment(materialId, clip.startMs, clip.durationMs, visualKeyframes(clip)),
    source_timerange: timerange(media.sourceStartMs, clip.durationMs * media.speed),
    speed: media.speed,
    volume: media.volume,
    extra_material_refs: refs,
    clip: clipJson(transformAt(clip, 0), clip.flip),
    uniform_scale: { on: true, value: 1.0 },
    hdr_settings: { intensity: 1.0, mode: 1, nits: 1000 },
  };
}

function audioSegment(clip: AudioClip, materialId: string, materials: DraftMaterials) {
  const speed = clip.speed ?? 1;
  const refs = [speedMaterial(materials, speed)];
  if (clip.fadeInMs || clip.fadeOutMs) {
    const id = hexId();
    materials.audio_fades.push({
      id,
      fade_in_duration: us(clip.fadeInMs ?? 0),
      fade_out_duration: us(clip.fadeOutMs ?? 0),
      fade_type: 0,
      type: "audio_fade",
    });
    refs.push(id);
  }
  for (const ref of clip.voiceEffects ?? []) {
    const id = hexId();
    materials.audio_effects.push(audioEffectMaterial(id, ref));
    refs.push(id);
  }
  const volumeFrames = [...(clip.volumeKeyframes ?? [])].sort((a, b) => a.atMs - b.atMs);
  const keyframes = volumeFrames.length
    ? // CapCut's volume keyframe REPLACES the segment's volume (it isn't on top of it, as on the
      // timeline): written bare, a bed meant at 7% played at 100–200% — louder than the voice.
      [keyframeList("KFTypeVolume", volumeFrames.map((frame) => ({ atMs: frame.atMs, value: Math.round(clip.volume * frame.volume * 1000) / 1000 })))]
    : [];
  return {
    ...baseSegment(materialId, clip.startMs, clip.durationMs, keyframes),
    source_timerange: timerange(clip.sourceStartMs, clip.durationMs * speed),
    speed,
    volume: clip.volume,
    extra_material_refs: refs,
    clip: null,
    hdr_settings: null,
  };
}

function textSegment(cue: SubtitleCue, style: SubtitleStyle, font: DraftContentInput["subtitleFont"], materials: DraftMaterials) {
  const materialId = hexId();
  materials.texts.push(textMaterial(materialId, cue.text, style, font, undefined, undefined, cue.ranges));
  return {
    ...baseSegment(materialId, cue.startMs, cue.durationMs),
    source_timerange: null,
    speed: 1.0,
    volume: 1.0,
    extra_material_refs: [speedMaterial(materials)],
    clip: clipJson({ x: 0, y: style.y, scale: 1, rotation: 0, opacity: 1 }),
    uniform_scale: { on: true, value: 1.0 },
  };
}

/** CapCut text animations: in at the start, out at the end, loop over what's between (pyJianYingDraft's rule). */
function textAnimations(clip: TextClip) {
  const list = [];
  const inMs = clip.capcutIntro ? Math.min(clip.capcutIntro.durationMs, clip.durationMs) : 0;
  const outMs = clip.capcutOutro ? Math.min(clip.capcutOutro.durationMs, clip.durationMs) : 0;
  if (clip.capcutIntro) list.push(animationEntry(clip.capcutIntro, "in", 0, inMs, true));
  if (clip.capcutOutro) list.push(animationEntry(clip.capcutOutro, "out", clip.durationMs - outMs, outMs, true));
  // The loop starts where the intro starts (0) and runs until the outro, as pyJianYingDraft writes it.
  if (clip.capcutLoop) list.push(animationEntry(clip.capcutLoop, "loop", 0, Math.max(0, clip.durationMs - outMs), true));
  return list;
}

/** A pop-up text: positioned and keyframed like a picture, styled by its own style. */
function popupTextSegment(clip: TextClip, font: DraftContentInput["subtitleFont"], materials: DraftMaterials) {
  const materialId = hexId();
  const refs = [speedMaterial(materials)];
  const animations = animationsMaterial(materials, textAnimations(clip));
  if (animations) refs.push(animations);
  if (clip.bubble) {
    const id = hexId();
    materials.effects.push({
      apply_target_type: 0,
      effect_id: clip.bubble.effectId,
      id,
      resource_id: clip.bubble.resourceId,
      type: "text_shape",
      value: 1.0,
    });
    refs.push(id);
  }
  if (clip.wordArt) {
    const id = hexId();
    materials.effects.push({
      apply_target_type: 0,
      effect_id: clip.wordArt.effectId,
      id,
      resource_id: clip.wordArt.effectId,
      type: "text_effect",
      value: 1.0,
      source_platform: 1,
    });
    refs.push(id);
  }
  materials.texts.push(
    textMaterial(
      materialId,
      clip.text,
      { ...clip.style, size: clip.style.size * POPUP_TEXT_GAIN, y: 0 },
      font,
      clip.maxWidth,
      clip.align,
      clip.ranges?.map((r) => (r.size === undefined ? r : { ...r, size: r.size * POPUP_TEXT_GAIN })),
      clip.wordArt?.effectId,
    ),
  );
  const motion = { ...clip, keyframes: clip.keyframes ?? [] } as unknown as VisualClip;
  return {
    ...baseSegment(materialId, clip.startMs, clip.durationMs, visualKeyframes(motion)),
    source_timerange: null,
    speed: 1.0,
    volume: 1.0,
    extra_material_refs: refs,
    clip: clipJson(transformAt(motion, 0)),
    uniform_scale: { on: true, value: 1.0 },
  };
}

/** A CapCut library sticker: a minimal sticker material, placed and keyframed like a picture. */
function stickerSegment(clip: StickerClip, materials: DraftMaterials) {
  const materialId = hexId();
  materials.stickers.push({
    id: materialId,
    resource_id: clip.resourceId,
    sticker_id: clip.resourceId,
    source_platform: 1,
    type: "sticker",
  });
  const motion = { ...clip, keyframes: clip.keyframes ?? [] } as unknown as VisualClip;
  return {
    ...baseSegment(materialId, clip.startMs, clip.durationMs, visualKeyframes(motion)),
    source_timerange: null,
    speed: 1.0,
    volume: 1.0,
    extra_material_refs: [speedMaterial(materials)],
    clip: clipJson(transformAt(motion, 0), clip.flip),
    uniform_scale: { on: true, value: 1.0 },
  };
}

/** CapCut rejects overlapping subtitles: each line ends just before the next begins (as Người Que's clean_srt). */
export function nonOverlapping(cues: SubtitleCue[]): SubtitleCue[] {
  const sorted = [...cues].sort((a, b) => a.startMs - b.startMs).map((cue) => ({ ...cue }));
  for (let i = 0; i < sorted.length - 1; i++) {
    const end = Math.min(sorted[i].startMs + sorted[i].durationMs, sorted[i + 1].startMs - SUBTITLE_GAP_MS);
    sorted[i].durationMs = end - sorted[i].startMs;
  }
  return sorted.filter((cue) => cue.durationMs > 0);
}

// ---------- keyframes ----------

const KEYFRAME_PROPERTIES = [
  // Uniform scale is written as ScaleX with `uniform_scale.on` (pyJianYingDraft's UNIFORM_SCALE).
  { key: "scale", type: "KFTypeScaleX", toCapcut: (v: number) => v },
  { key: "x", type: "KFTypePositionX", toCapcut: (v: number) => v },
  { key: "y", type: "KFTypePositionY", toCapcut: (v: number) => -v },
  { key: "rotation", type: "KFTypeRotation", toCapcut: (v: number) => v },
  { key: "opacity", type: "KFTypeAlpha", toCapcut: (v: number) => v },
  { key: "saturation", type: "KFTypeSaturation", toCapcut: (v: number) => v },
  { key: "contrast", type: "KFTypeContrast", toCapcut: (v: number) => v },
  { key: "brightness", type: "KFTypeBrightness", toCapcut: (v: number) => v },
  { key: "volume", type: "KFTypeVolume", toCapcut: (v: number) => v },
] as const satisfies readonly { key: keyof TimelineKeyframe; type: string; toCapcut: (v: number) => number }[];

/** One CapCut keyframe list (pyJianYingDraft `Keyframe_list`): linear points of one property. */
function keyframeList(type: string, samples: { atMs: number; value: number }[]) {
  return {
    id: hexId(),
    keyframe_list: samples.map((sample) => ({
      curveType: "Line",
      graphID: "",
      left_control: { x: 0.0, y: 0.0 },
      right_control: { x: 0.0, y: 0.0 },
      id: hexId(),
      time_offset: us(sample.atMs),
      values: [round(sample.value)],
    })),
    material_id: "",
    property_type: type,
  };
}

/** The clip's keyframes as CapCut `common_keyframes`: one list per animated property, linear steps only. */
export function visualKeyframes(clip: Pick<VisualClip, "keyframes">): unknown[] {
  const frames = [...(clip.keyframes ?? [])].sort((a, b) => a.atMs - b.atMs);
  if (frames.length === 0) return [];
  const lists: unknown[] = [];
  for (const property of KEYFRAME_PROPERTIES) {
    const points = frames.filter((frame) => frame[property.key] !== undefined);
    if (points.length === 0) continue;
    // Sample eased moves into linear steps; times stay inside the clip.
    const samples: { atMs: number; value: number }[] = [];
    for (const [i, point] of points.entries()) {
      const value = point[property.key]!;
      const prev = points[i - 1];
      const easing = point.easing ?? "linear";
      if (prev && easing !== "linear") {
        const from = prev[property.key]!;
        for (let step = 1; step < EASE_STEPS; step++) {
          const t = step / EASE_STEPS;
          samples.push({
            atMs: prev.atMs + (point.atMs - prev.atMs) * t,
            value: from + (value - from) * ease(easing, t),
          });
        }
      }
      samples.push({ atMs: point.atMs, value });
    }
    lists.push(keyframeList(property.type, samples.map((s) => ({ atMs: s.atMs, value: property.toCapcut(s.value) }))));
  }
  return lists;
}

const round = (value: number) => Math.round(value * 10000) / 10000;

// ---------- materials ----------

function photoMaterial(id: string, image: DraftImage) {
  return {
    audio_fade: null,
    category_id: "",
    category_name: "local",
    check_flag: 63487,
    crop: {
      upper_left_x: 0.0,
      upper_left_y: 0.0,
      upper_right_x: 1.0,
      upper_right_y: 0.0,
      lower_left_x: 0.0,
      lower_left_y: 1.0,
      lower_right_x: 1.0,
      lower_right_y: 1.0,
    },
    crop_ratio: "free",
    crop_scale: 1.0,
    duration: PHOTO_DURATION_US,
    height: image.height,
    id,
    local_material_id: "",
    material_id: id,
    material_name: fileName(image.path),
    media_path: "",
    path: image.path,
    remote_url: image.sourcePath,
    type: "photo",
    width: image.width,
  };
}

function videoMaterial(id: string, video: DraftVideo) {
  return {
    ...photoMaterial(id, { path: video.path, sourcePath: video.sourcePath, width: video.width, height: video.height }),
    duration: us(video.durationMs),
    type: "video",
  };
}

/** An effect's parameters: chosen values (`paramValues`) or the defaults. */
function adjustParams(ref: CapcutRef) {
  return (ref.params ?? []).map((param, index) => ({
    default_value: param.default,
    max_value: param.max,
    min_value: param.min,
    name: param.name,
    parameterIndex: index,
    portIndex: 0,
    value: ref.paramValues?.[index] ?? param.default,
  }));
}

/** A CapCut video effect; `applyTo` 2 = the whole picture (own track), 0 = one clip. Character effects are "face_effect". */
function videoEffectMaterial(id: string, ref: CapcutRef, applyTo: 0 | 2) {
  return {
    adjust_params: adjustParams(ref),
    apply_target_type: applyTo,
    apply_time_range: null,
    category_id: "",
    category_name: "",
    common_keyframes: [],
    disable_effect_faces: [],
    effect_id: ref.effectId,
    formula_id: "",
    id,
    name: ref.name,
    platform: "all",
    render_index: 11000,
    resource_id: ref.resourceId,
    source_platform: 0,
    time_range: null,
    track_render_index: 0,
    type: ref.key.startsWith("character:") ? "face_effect" : "video_effect",
    value: 1.0,
    version: "",
  };
}

/** A CapCut colour filter (pyJianYingDraft `Filter`); intensity 0–1. */
function filterMaterial(id: string, ref: CapcutRef, intensity: number) {
  return {
    adjust_params: [],
    algorithm_artifact_path: "",
    apply_target_type: 0,
    bloom_params: null,
    category_id: "",
    category_name: "",
    color_match_info: { source_feature_path: "", target_feature_path: "", target_image_path: "" },
    effect_id: ref.effectId,
    enable_skin_tone_correction: false,
    exclusion_group: [],
    face_adjust_params: [],
    formula_id: "",
    id,
    intensity_key: "",
    multi_language_current: "",
    name: ref.name,
    panel_id: "",
    platform: "all",
    resource_id: ref.resourceId,
    source_platform: 1,
    sub_type: "none",
    time_range: null,
    type: "filter",
    value: intensity,
    version: "",
  };
}

/**
 * A CapCut mask (pyJianYingDraft `Mask`, in CapCut's `common_mask`). Centre in
 * half-canvas units with y up; width of a non-rectangle follows the shape's
 * aspect ratio on the canvas (CapCut sizes masks against the canvas).
 */
function maskMaterial(id: string, mask: NonNullable<VisualClip["mask"]>, canvas: TimelineCanvas) {
  const ratio = mask.ref.aspectRatio ?? 1;
  const isRect = mask.ref.resourceType === "rectangle";
  const aspect = canvas.height / canvas.width;
  return {
    config: {
      aspectRatio: ratio,
      centerX: mask.centerX,
      centerY: -mask.centerY,
      feather: mask.feather ?? 0,
      height: mask.size,
      invert: Boolean(mask.invert),
      rotation: mask.rotation ?? 0,
      roundCorner: isRect ? (mask.roundCorner ?? 0) : 0,
      width: isRect ? (mask.rectWidth ?? mask.size) : mask.size * ratio * aspect,
    },
    category: "video",
    category_id: "",
    category_name: "",
    id,
    name: mask.ref.name,
    platform: "all",
    position_info: "",
    resource_type: mask.ref.resourceType ?? "",
    resource_id: mask.ref.resourceId,
    type: "mask",
  };
}

/** The kind of a CapCut voice effect, from its catalog key (pyJianYingDraft `Audio_effect`). */
const VOICE_CATEGORIES: Record<string, { id: string; name: string }> = {
  voice: { id: "sound_effect", name: "Voice filters" },
  voicechar: { id: "tone", name: "Voice characters" },
  song: { id: "speech_to_song", name: "Speech to song" },
};

function audioEffectMaterial(id: string, ref: CapcutRef) {
  const category = VOICE_CATEGORIES[ref.key.split(":")[0]] ?? VOICE_CATEGORIES.voice;
  return {
    audio_adjust_params: adjustParams(ref),
    category_id: category.id,
    category_name: category.name,
    id,
    is_ugc: false,
    name: ref.name,
    production_path: "",
    resource_id: ref.resourceId,
    speaker_id: "",
    sub_type: 1,
    time_range: { duration: 0, start: 0 },
    type: "audio_effect",
  };
}

function audioMaterial(id: string, audio: DraftAudio, hasVoiceEffect = false) {
  return {
    app_id: 0,
    category_id: "",
    category_name: "local",
    check_flag: hasVoiceEffect ? 3 : 1,
    copyright_limit_type: "none",
    duration: us(audio.durationMs),
    effect_id: "",
    formula_id: "",
    id,
    intensifies_path: "",
    is_ai_clone_tone: false,
    is_text_edit_overdub: false,
    is_ugc: false,
    local_material_id: id,
    music_id: id,
    name: fileName(audio.path),
    path: audio.path,
    remote_url: audio.sourcePath,
    query: "",
    request_id: "",
    resource_id: "",
    search_id: "",
    source_from: "",
    source_platform: 0,
    team_id: "",
    text_id: "",
    tone_category_id: "",
    tone_category_name: "",
    tone_effect_id: "",
    tone_effect_name: "",
    tone_platform: "",
    tone_second_category_id: "",
    tone_second_category_name: "",
    tone_speaker: "",
    tone_type: "",
    type: "extract_music",
    video_id: "",
    wave_points: [],
  };
}

/** A font as a text style references it (CapCut downloads the library font by id; the path is a placeholder). */
type StyleFont = { resourceId: string; name: string };

/** One style item of a text's `content.styles`: a range of code points and how it looks. */
function styleItem(
  range: [number, number],
  look: { size: number; bold: boolean; italic: boolean; underline: boolean; color: string; alpha: number },
  strokeColor: string | undefined,
  strokeWidth: number | undefined,
  font: StyleFont | undefined,
  shadow: SubtitleStyle["shadow"],
  wordArtId: string | undefined,
) {
  const item: Record<string, unknown> = {
    fill: { alpha: 1.0, content: { render_type: "solid", solid: { alpha: look.alpha, color: rgb(look.color) } } },
    range,
    size: round(look.size * CAPCUT_TEXT_SIZE_PER_HEIGHT),
    bold: look.bold,
    italic: look.italic,
    underline: look.underline,
    strokes:
      strokeColor && strokeWidth
        ? [{ content: { solid: { alpha: 1.0, color: rgb(strokeColor) } }, width: round(strokeWidth * CAPCUT_STROKE_PER_SIZE) }]
        : [],
  };
  if (shadow) {
    item.shadows = [
      {
        diffuse: (shadow.smoothing ?? 0.45) / 6,
        angle: shadow.angle ?? -45,
        content: { solid: { color: rgb(shadow.color) } },
        distance: shadow.distance ?? 5,
        alpha: shadow.alpha ?? 0.9,
      },
    ];
  }
  if (font) item.font = { id: font.resourceId, path: `C:/${font.name}.ttf` };
  if (wordArtId) item.effectStyle = { id: wordArtId, path: "C:" };
  return item;
}

/** A text's look (pyJianYingDraft `Text_segment.export_material`): styles per range, box, shadow, spacing. */
function textMaterial(
  id: string,
  text: string,
  style: SubtitleStyle,
  font: DraftContentInput["subtitleFont"],
  maxWidth = 0.82,
  align: "left" | "center" | "right" = "center",
  ranges: TextStyleRange[] = [],
  wordArtId?: string,
) {
  // Ranges count code points (CapCut is fed by Python, whose len() does).
  const length = Array.from(text).length;
  const baseFont: StyleFont | undefined = style.font ?? (font === "nunito" ? NUNITO : undefined);
  const base = {
    size: style.size,
    bold: style.bold,
    italic: Boolean(style.italic),
    underline: Boolean(style.underline),
    color: style.color,
    alpha: style.alpha ?? 1.0,
  };
  const baseItem = (from: number, to: number) =>
    styleItem([from, to], base, style.strokeColor, style.strokeWidth, baseFont, style.shadow, wordArtId);

  // Highlighted parts take their own look (unset fields fall back to the text's);
  // the gaps between them keep the text's own style.
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const styles: Record<string, unknown>[] = [];
  let at = 0;
  for (const range of sorted) {
    if (range.start > at) styles.push(baseItem(at, range.start));
    styles.push(
      styleItem(
        [range.start, range.end],
        {
          size: range.size ?? base.size,
          bold: range.bold ?? base.bold,
          italic: range.italic ?? base.italic,
          underline: range.underline ?? base.underline,
          color: range.color ?? base.color,
          alpha: range.alpha ?? base.alpha,
        },
        range.strokeColor,
        range.strokeWidth,
        range.font ?? baseFont,
        style.shadow,
        wordArtId,
      ),
    );
    at = range.end;
  }
  if (at < length || styles.length === 0) styles.push(baseItem(at, length));

  const hasStroke = Boolean(style.strokeColor && style.strokeWidth);
  const material: Record<string, unknown> = {
    id,
    content: JSON.stringify({ styles, text }),
    typesetting: 0,
    // CapCut: 0 left, 1 centre, 2 right.
    alignment: align === "left" ? 0 : align === "right" ? 2 : 1,
    letter_spacing: round((style.letterSpacing ?? 0) * 0.05),
    line_spacing: round(0.02 + (style.lineSpacing ?? 0) * 0.05),
    line_feed: 1,
    line_max_width: maxWidth,
    force_apply_line_max_width: false,
    // 7 base; +8 outline, +16 background box, +32 shadow.
    check_flag: 7 | (hasStroke ? 8 : 0) | (style.background ? 16 : 0) | (style.shadow ? 32 : 0),
    type: "text",
    fixed_width: -1,
    fixed_height: -1,
    font_category_id: "",
    font_category_name: "",
    font_id: "",
    font_name: "",
    font_path: "",
    font_resource_id: "",
    font_size: 15.0,
    font_source_platform: 0,
    font_team_id: "",
    font_title: "none",
    font_url: "",
    // With styled ranges, CapCut lists each range's font (pyJianYingDraft's `fonts`).
    fonts: sorted.flatMap((range) => {
      const used = range.font ?? baseFont;
      return used ? [fontEntry(used)] : [];
    }),
  };
  if (style.background) {
    const box = style.background;
    Object.assign(material, {
      background_style: box.style === 2 ? 2 : 0,
      background_color: box.color,
      background_alpha: box.alpha ?? 1.0,
      background_round_radius: box.roundRadius ?? 0,
      background_height: box.height ?? 0.14,
      background_width: box.width ?? 0.14,
      background_horizontal_offset: round((box.offsetX ?? 0.5) * 2 - 1),
      background_vertical_offset: round((box.offsetY ?? 0.5) * 2 - 1),
    });
  }
  if (style.shadow) {
    const shadow = style.shadow;
    Object.assign(material, {
      has_shadow: true,
      shadow_alpha: shadow.alpha ?? 0.9,
      shadow_angle: shadow.angle ?? -45,
      shadow_color: shadow.color,
      shadow_distance: shadow.distance ?? 5,
      shadow_smoothing: round((shadow.smoothing ?? 0.45) * 3),
    });
  }
  return material;
}

/** A `fonts` entry of a text material (pyJianYingDraft writes these fixed preset fields). */
function fontEntry(font: StyleFont) {
  return {
    category_id: "preset",
    category_name: "剪映预设",
    effect_id: font.resourceId,
    file_uri: "",
    id: "BFBA9655-1FE5-41A0-A85D-577EFFF17BDD",
    path: `C:/${font.name}.ttf`,
    request_id: "20250713102314DA3D8F267527925ADC9A",
    resource_id: font.resourceId,
    source_platform: 0,
    team_id: "",
    title: font.name,
  };
}

function rgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => round(parseInt(value.slice(i, i + 2), 16) / 255)) as [number, number, number];
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
