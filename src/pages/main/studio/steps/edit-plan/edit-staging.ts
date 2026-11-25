import { anchorAt } from "@shared/edit-anchors";
import type { EditOpInput, SoundAnchor } from "@shared/edit-overrides";
import type { Timeline } from "@shared/timeline";

/**
 * Edits made in the editor but not saved yet. Each control changes this; "save" turns it into the operations
 * the server keeps (`toOps`), so a dozen nudges are one save and one rebuild, not a dozen.
 */
export interface Staged {
  /** Sound clips by clip id. `shiftMs` moves it; the volume is 0–2 (1 = the file's own level). */
  sfx: Record<string, { volume?: number; shiftMs?: number; remove?: boolean }>;
  adds: {
    systemId: string;
    name: string;
    cueId: string;
    offsetMs: number;
    volume: number;
    /** The sound clip it replaces (that clip is staged as removed): shown on its row. */
    replaces?: string;
  }[];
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
    Object.keys(s.gaps).length
  );
}

/** The operations for what is staged (against the timeline the user is looking at). */
export function toOps(staged: Staged, timeline: Timeline): EditOpInput[] {
  const ops: EditOpInput[] = [];
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const cues = timeline.subtitles;

  for (const [clipId, edit] of Object.entries(staged.sfx)) {
    const clip = timeline.audio.find((c) => c.id === clipId);
    const path = clip ? media.get(clip.mediaId)?.path : undefined;
    const anchor = clip ? anchorAt(cues, clip.startMs) : null;
    if (!clip || !path || !anchor) continue;
    const target = { path, anchor };
    if (edit.remove) {
      ops.push({ kind: "sfx.remove", target });
      continue;
    }
    // The volume first: its target is where the sound is now; the move changes that.
    if (
      edit.volume !== undefined &&
      Math.abs(edit.volume - clip.volume) > 0.001
    )
      ops.push({ kind: "sfx.volume", target, volume: edit.volume });
    if (edit.shiftMs) {
      const to = anchorAt(cues, clip.startMs + edit.shiftMs);
      if (to) ops.push({ kind: "sfx.move", target, anchor: to });
    }
  }
  for (const add of staged.adds) {
    ops.push({
      kind: "sfx.add",
      sound: { systemId: add.systemId },
      anchor: { cueId: add.cueId, offsetMs: add.offsetMs },
      volume: add.volume,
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
  for (const [afterVoiceClip, ms] of Object.entries(staged.gaps))
    ops.push({ kind: "gap.set", afterVoiceClip, ms });
  return ops;
}

/** The key of a music stretch in `Staged.musicCues`: the line it starts at and the offset into it. */
export const cueKey = (anchor: SoundAnchor) => `${anchor.cueId}:${anchor.offsetMs}`;
