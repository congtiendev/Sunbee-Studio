import { anchorAt } from "@shared/edit-anchors";
import type { EditOpInput, SoundAnchor, SoundRef } from "@shared/edit-overrides";
import { addOverlay, clampLook, setLook, type OverlayImage, type OverlayLook } from "@shared/film-overlays";
import type { Timeline } from "@shared/timeline";

/**
 * Edits made in the editor but not saved yet. Each control changes this; "save" turns it into the operations
 * the server keeps (`toOps`), so a dozen nudges are one save and one rebuild, not a dozen.
 */
export interface Staged {
  /**
   * Sound clips (effects and ambience) by clip id. `shiftMs` moves it, `durationMs` is its new length, `sourceDeltaMs`
   * cuts its start into the file (its left edge dragged); the volume is times the file's own level; fades in ms (0 = none).
   */
  sfx: Record<string, { volume?: number; shiftMs?: number; durationMs?: number; sourceDeltaMs?: number; fadeInMs?: number; fadeOutMs?: number; loop?: boolean; remove?: boolean }>;
  adds: StagedAdd[];
  music: { off?: boolean; scale?: number; systemId?: string };
  /** Stretches of situational music by the line they start at (`cueKey`): off, another track, a level (1 = as built). */
  musicCues: Record<string, { anchor: SoundAnchor; off?: boolean; scale?: number; systemId?: string; name?: string }>;
  /** New stretches of music for a scene, from one line to another. */
  musicAdds: { systemId: string; name: string; from: SoundAnchor; to: SoundAnchor; volume: number; sceneIndex: number }[];
  /** Pictures by clip id: deltas on the rebuilt clip. */
  visual: Record<string, { startDeltaMs: number; durationDeltaMs: number }>;
  text: Record<
    string,
    { text?: string; startDeltaMs: number; durationDeltaMs: number }
  >;
  /** Silence after a voice clip, in ms. */
  gaps: Record<string, number>;
  /** The font and size of all the subtitles (a film drawn by code). */
  style?: { font?: { id: string; name: string }; size?: number; y?: number };
  /** Pictures laid over the film before (saved), by clip id: a new look, or taken away. */
  overlays?: Record<string, { look?: OverlayLook; remove?: boolean }>;
  /** Pictures laid over the film and not saved yet (their clips are `new-overlay-<index>`). */
  overlayAdds?: { image: OverlayImage; look: OverlayLook }[];
}

/** The clip id an unsaved overlay has on the editor's timeline. */
export const NEW_OVERLAY = "new-overlay-";

/** The timeline with the overlays staged (laid, moved, taken away) — what the monitor and the tracks show. */
export function withOverlays(timeline: Timeline, staged: Staged): Timeline {
  const edits = Object.entries(staged.overlays ?? {});
  const adds = staged.overlayAdds ?? [];
  if (!edits.length && !adds.length) return timeline;
  const out: Timeline = { ...timeline, media: [...timeline.media], visual: timeline.visual.map((c) => (c.overlay && staged.overlays?.[c.id] ? structuredClone(c) : c)) };
  for (const [id, edit] of edits) {
    const clip = out.visual.find((c) => c.id === id && c.overlay);
    if (!clip) continue;
    if (edit.remove) out.visual = out.visual.filter((c) => c !== clip);
    else if (edit.look) setLook(clip, clampLook(edit.look, out.durationMs));
  }
  adds.forEach((add, i) => addOverlay(out, `${NEW_OVERLAY}${i}`, add.image, add.look));
  return out;
}

/** A sound added by hand and not saved yet: from the library, or a copy of a sound already on the timeline. */
export interface StagedAdd {
  /** The library sound ("" when `file` is set). */
  systemId: string;
  /** A file already on the timeline (a copy, a split, a paste): played and saved by its path. */
  file?: SoundRef;
  name: string;
  cueId: string;
  offsetMs: number;
  volume: number;
  /** The whole file's length, when known (how far the clip may be stretched). */
  fileMs?: number;
  /** The sound clip it replaces (that clip is staged as removed): shown on its row. */
  replaces?: string;
  /** An ambience: `durationMs` long, starting again when its file is shorter. */
  ambience?: boolean;
  /** On the music track (a piece of a film's music, cut or copied). */
  music?: boolean;
  /** Music added from the library: `volume` scales the level the server gives it by its loudness (1 = as the film's music). */
  leveled?: boolean;
  /** Played on a loop: may be stretched past its file's end (the file starts again). */
  loop?: boolean;
  /** Its length (an effect: at most to its file's end). Absent: an effect plays its file. */
  durationMs?: number;
  /** From this far into the file. */
  sourceStartMs?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
}

/** The longest an added effect plays when nobody cut it (the server's `PICKED_SFX_MAX_MS`). */
export const ADD_EFFECT_MAX_MS = 8000;

/** How long an added sound plays, as far as the editor knows. */
export function addLength(add: StagedAdd): number {
  if (add.ambience) return add.durationMs ?? 10_000;
  if ((add.music || add.loop) && add.durationMs !== undefined) return add.durationMs;
  const file = add.fileMs !== undefined ? Math.max(100, add.fileMs - (add.sourceStartMs ?? 0)) : undefined;
  if (add.durationMs !== undefined) return file !== undefined ? Math.min(add.durationMs, file) : add.durationMs;
  return Math.min(file ?? 1500, ADD_EFFECT_MAX_MS);
}

export const EMPTY_STAGED: Staged = {
  sfx: {},
  adds: [],
  music: {},
  musicCues: {},
  musicAdds: [],
  visual: {},
  text: {},
  gaps: {},
};

/** How many separate edits are staged (for the save button). */
export function stagedCount(s: Staged): number {
  return (
    Object.keys(s.sfx).length +
    s.adds.length +
    Object.keys(s.music).length +
    Object.keys(s.musicCues).length +
    s.musicAdds.length +
    Object.keys(s.visual).length +
    Object.keys(s.text).length +
    Object.keys(s.gaps).length +
    (s.style ? 1 : 0) +
    Object.keys(s.overlays ?? {}).length +
    (s.overlayAdds?.length ?? 0)
  );
}

/** The lines sounds are anchored on: where the voice speaks, whatever the subtitles on screen were retimed to. */
export const spokenLines = (timeline: Timeline) => timeline.speech ?? timeline.subtitles;

/** The operations for what is staged (against the timeline the user is looking at). `stableIds`: clip ids outlive a rebuild (a film drawn by code). */
export function toOps(staged: Staged, timeline: Timeline, stableIds = false): EditOpInput[] {
  const ops: EditOpInput[] = [];
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const cues = spokenLines(timeline);

  for (const [clipId, edit] of Object.entries(staged.sfx)) {
    const clip = timeline.audio.find((c) => c.id === clipId);
    const path = clip ? media.get(clip.mediaId)?.path : undefined;
    const anchor = clip ? anchorAt(cues, clip.startMs) : null;
    if (!clip || !path || !anchor) continue;
    const target = { path, anchor, ...(stableIds ? { clipId } : {}) };
    if (edit.remove) {
      ops.push({ kind: "sfx.remove", target });
      continue;
    }
    // The volume first: its target is where the sound is now; the move changes that.
    const volumeChanged = edit.volume !== undefined && Math.abs(edit.volume - clip.volume) > 0.001;
    if (volumeChanged || edit.fadeInMs !== undefined || edit.fadeOutMs !== undefined || edit.loop !== undefined)
      ops.push({
        kind: "sfx.volume",
        target,
        volume: edit.volume ?? clip.volume,
        ...(edit.fadeInMs !== undefined ? { fadeInMs: edit.fadeInMs } : {}),
        ...(edit.fadeOutMs !== undefined ? { fadeOutMs: edit.fadeOutMs } : {}),
        ...(edit.loop !== undefined ? { loop: edit.loop } : {}),
      });
    if (edit.shiftMs || edit.durationMs !== undefined || edit.sourceDeltaMs) {
      const to = anchorAt(cues, Math.max(0, clip.startMs + (edit.shiftMs ?? 0)));
      if (to)
        ops.push({
          kind: "sfx.move",
          target,
          anchor: to,
          ...(edit.durationMs !== undefined ? { durationMs: edit.durationMs } : {}),
          ...(edit.sourceDeltaMs ? { sourceDeltaMs: edit.sourceDeltaMs } : {}),
        });
    }
  }
  for (const add of staged.adds) {
    ops.push({
      kind: "sfx.add",
      sound: add.file ?? { systemId: add.systemId },
      anchor: { cueId: add.cueId, offsetMs: add.offsetMs },
      volume: add.volume,
      ...(add.ambience ? { ambience: true } : {}),
      ...(add.music ? { music: true } : {}),
      ...(add.music && add.leveled ? { leveled: true } : {}),
      ...(add.loop && !add.ambience ? { loop: true } : {}),
      ...(add.durationMs !== undefined ? { durationMs: add.durationMs } : {}),
      ...(add.sourceStartMs ? { sourceStartMs: add.sourceStartMs } : {}),
      ...(add.fadeInMs !== undefined ? { fadeInMs: add.fadeInMs } : {}),
      ...(add.fadeOutMs !== undefined ? { fadeOutMs: add.fadeOutMs } : {}),
    });
  }
  if (staged.music.off) ops.push({ kind: "music.set", off: true });
  else if (staged.music.systemId || staged.music.scale !== undefined) {
    ops.push({
      kind: "music.set",
      ...(staged.music.scale !== undefined
        ? { volume: staged.music.scale }
        : {}),
      ...(staged.music.systemId
        ? { sound: { systemId: staged.music.systemId } }
        : {}),
    });
  }
  for (const edit of Object.values(staged.musicCues)) {
    if (edit.off) ops.push({ kind: "music.cue", anchor: edit.anchor, off: true });
    else if (edit.systemId || (edit.scale !== undefined && edit.scale !== 1)) {
      ops.push({
        kind: "music.cue",
        anchor: edit.anchor,
        ...(edit.scale !== undefined && edit.scale !== 1 ? { volume: edit.scale } : {}),
        ...(edit.systemId ? { sound: { systemId: edit.systemId } } : {}),
      });
    }
  }
  for (const add of staged.musicAdds) {
    ops.push({ kind: "music.add", from: add.from, to: add.to, sound: { systemId: add.systemId }, volume: add.volume });
  }
  for (const [clipId, d] of Object.entries(staged.visual)) {
    if (d.startDeltaMs || d.durationDeltaMs)
      ops.push({
        kind: "visual.trim",
        clipId,
        startDeltaMs: d.startDeltaMs,
        durationDeltaMs: d.durationDeltaMs,
      });
  }
  for (const [clipId, d] of Object.entries(staged.text)) {
    if (d.text !== undefined || d.startDeltaMs || d.durationDeltaMs) {
      ops.push({
        kind: "text.edit",
        clipId,
        ...(d.text !== undefined ? { text: d.text } : {}),
        ...(d.startDeltaMs ? { startDeltaMs: d.startDeltaMs } : {}),
        ...(d.durationDeltaMs ? { durationDeltaMs: d.durationDeltaMs } : {}),
      });
    }
  }
  if (staged.style) ops.push({ kind: "text.style", ...staged.style });
  for (const [clipId, edit] of Object.entries(staged.overlays ?? {})) {
    if (edit.remove) ops.push({ kind: "overlay.set", clipId, remove: true });
    else if (edit.look) ops.push({ kind: "overlay.set", clipId, look: edit.look });
  }
  for (const add of staged.overlayAdds ?? []) ops.push({ kind: "overlay.add", image: add.image, look: add.look });
  for (const [afterVoiceClip, ms] of Object.entries(staged.gaps))
    ops.push({ kind: "gap.set", afterVoiceClip, ms });
  return ops;
}

/** The key of a music stretch in `Staged.musicCues`: the line it starts at and the offset into it. */
export const cueKey = (anchor: SoundAnchor) => `${anchor.cueId}:${anchor.offsetMs}`;
