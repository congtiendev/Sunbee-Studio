/**
 * Hand edits to a video's edit plan, kept apart from the builder.
 *
 * The builder (`server/modules/edit-plan/build-timeline.ts`) makes the timeline from the script; a
 * person then fixes what it got wrong — in CapCut or in Sunbee. Those fixes are a list of operations
 * saved per video and applied to the freshly built timeline (`applyEdits`), so they survive building
 * the next version instead of being lost with the old draft.
 *
 * Operations name what they change in a way that outlives a rebuild:
 * - pictures and texts by their clip id (`s3-2-bg-1`, `t4-1`: scene/shot/line numbers, stable),
 * - sounds by WHICH file plays WHERE: an anchor = a subtitle line + the offset from its start
 *   (sound clips are numbered `sfx-N` by the builder, which is not stable),
 * - times as DELTAS on the rebuilt clip (a cut moved 200 ms later stays 200 ms later even when the
 *   voice changed a little), not as absolute times.
 */

import type { OverlayImage, OverlayLook } from "./film-overlays.js";

/** Where a sound plays: this long after a subtitle line starts (negative: before it). */
export interface SoundAnchor {
  /** `SubtitleCue.id`, e.g. "t4-2". */
  cueId: string;
  offsetMs: number;
}

/** A sound file on this machine (system library, Sunbee's file store). */
export interface SoundRef {
  /** Absolute path of the source file. */
  path: string;
  /** For display. */
  name: string;
  /** The whole file's length (a timeline audio clip must know it). */
  durationMs: number;
  /** Music only: the track's integrated loudness (LUFS), measured when the edit was saved. */
  lufs?: number | null;
}

/** An automatic sound clip: which file, where. Matches the rebuilt clip within a few hundred ms. */
export interface SoundTarget {
  path: string;
  anchor: SoundAnchor;
  /** A film's sounds keep their ids from build to build: of two clips of one file at one moment, this one is meant. */
  clipId?: string;
}

export type EditOp =
  /**
   * `ambience`: a place's background sound of `durationMs`, looped when its file is shorter. An effect with `durationMs`
   * plays that long (at most to its file's end); `sourceStartMs`: from that far into the file (a copy of a cut sound,
   * the second half of a split one); fades as set by hand.
   */
  | {
      kind: "sfx.add";
      sound: SoundRef;
      anchor: SoundAnchor;
      volume: number;
      ambience?: boolean;
      durationMs?: number;
      sourceStartMs?: number;
      fadeInMs?: number;
      fadeOutMs?: number;
      /** On the music track (a piece of a film's music, cut or copied by hand). */
      music?: boolean;
      /** Starts its file again when it is longer than the file (music played on a loop). */
      loop?: boolean;
      /**
       * Music added from the library: `volume` scales the level the track gets from its measured loudness (1 = the
       * film's music level under the voice), so every track sits the same, however loud its file.
       */
      leveled?: boolean;
    }
  | { kind: "sfx.remove"; target: SoundTarget }
  /** Moved to start at `anchor`; `durationMs`: also made this long; `sourceDeltaMs`: its start cut (or given back) this much into its file. */
  | {
      kind: "sfx.move";
      target: SoundTarget;
      anchor: SoundAnchor;
      durationMs?: number;
      sourceDeltaMs?: number;
    }
  /** Its level, its fades when set (0 = none), and whether it loops (stretched past its file, the file starts again). */
  | { kind: "sfx.volume"; target: SoundTarget; volume: number; fadeInMs?: number; fadeOutMs?: number; loop?: boolean }
  /** The music bed: off, replaced by another track, and/or its level scaled (1 = as built). */
  | { kind: "music.set"; off?: boolean; volume?: number; sound?: SoundRef }
  /** One stretch of music that plays only where the situation needs it, found by the line it starts at: off, another track, and/or its level scaled. */
  | {
      kind: "music.cue";
      anchor: SoundAnchor;
      off?: boolean;
      volume?: number;
      sound?: SoundRef;
    }
  /** A new stretch of music from one subtitle line to another. */
  | {
      kind: "music.add";
      from: SoundAnchor;
      to: SoundAnchor;
      sound: SoundRef;
      volume?: number;
    }
  | {
      kind: "visual.trim";
      clipId: string;
      startDeltaMs: number;
      durationDeltaMs: number;
      /** A moving picture: how far CapCut moved where it starts in its file (a cut at its start); absent = not moved. */
      sourceStartDeltaMs?: number;
    }
  | { kind: "visual.remove"; clipId: string }
  /** A subtitle line (`t4-1`) or a pop-up text (its clip id). */
  | {
      kind: "text.edit";
      clipId: string;
      text?: string;
      startDeltaMs?: number;
      durationDeltaMs?: number;
    }
  /** The font and size (share of the frame's height) of all the subtitles of a film drawn by code. */
  | {
      kind: "text.style";
      font?: { id: string; name: string };
      size?: number;
      /** Up/down, as `SubtitleStyle.y` (canvas-centred: −1 top, 1 bottom). */
      y?: number;
    }
  /** The silence between voice clip `afterVoiceClip` and the next is `ms` (everything after it moves). */
  | { kind: "gap.set"; afterVoiceClip: string; ms: number }
  /** Applied while building (not on the built timeline): this planned shot is left out of the video. */
  | { kind: "shot.drop"; sceneIndex: number; shotOrder: number }
  /** Applied while building: this picture's box on screen in this shot (shares of the frame) — it wins over the layout. */
  | {
      kind: "layer.box";
      sceneIndex: number;
      shotOrder: number;
      assetId: string;
      box: { left: number; top: number; width: number; height: number };
    }
  /** Applied while building: this picture mirrored left↔right in this shot (a person sitting with their back to the table). */
  | {
      kind: "layer.flip";
      sceneIndex: number;
      shotOrder: number;
      assetId: string;
      flip: boolean;
    }
  /**
   * Applied while building: this picture (one item of a shot, not the shot) is left out — wherever it was planned.
   * For a detail made again and again and still wrong (user 24/11/2026: "chi tiết nào sửa nhiều lần không được thì
   * bỏ item đó"): the shot plays on without it, and nothing asks for it to be made again.
   */
  | { kind: "layer.drop"; sceneIndex: number; assetId: string }
  /** A picture laid over the film by hand (no AI): shown `look.startMs` → end, at its place and size, fading in/out. Its clip is `overlay-<op id>`. */
  | { kind: "overlay.add"; image: OverlayImage; look: OverlayLook }
  /** An overlay laid before: a new look, or taken away. */
  | { kind: "overlay.set"; clipId: string; look?: OverlayLook; remove?: boolean };

/** Operations the builder itself applies (before the timeline exists); `applyEdits` leaves them. */
export const BUILD_TIME_OPS = new Set<string>([
  "shot.drop",
  "layer.box",
  "layer.flip",
  "layer.drop",
]);

/** The pictures left out by `layer.drop` edits (asset ids). */
export function droppedLayerIds(ops: readonly EditOp[]): Set<string> {
  return new Set(
    ops.flatMap((op) => (op.kind === "layer.drop" ? [op.assetId] : [])),
  );
}

/** A sound named by its id in Sunbee's system library: the server resolves it to the file. */
export interface SystemSoundRef {
  systemId: string;
}

/** What the editor sends: like `EditOp`, but a sound may be named by its system-library id. */
export type EditOpInput =
  | Exclude<
      EditOp,
      | { kind: "sfx.add" }
      | { kind: "music.set" }
      | { kind: "music.cue" }
      | { kind: "music.add" }
    >
  | {
      kind: "sfx.add";
      sound: SoundRef | SystemSoundRef;
      anchor: SoundAnchor;
      volume: number;
      ambience?: boolean;
      durationMs?: number;
      sourceStartMs?: number;
      fadeInMs?: number;
      fadeOutMs?: number;
      music?: boolean;
      loop?: boolean;
    }
  | {
      kind: "music.set";
      off?: boolean;
      volume?: number;
      sound?: SoundRef | SystemSoundRef;
    }
  | {
      kind: "music.cue";
      anchor: SoundAnchor;
      off?: boolean;
      volume?: number;
      sound?: SoundRef | SystemSoundRef;
    }
  | {
      kind: "music.add";
      from: SoundAnchor;
      to: SoundAnchor;
      sound: SoundRef | SystemSoundRef;
      volume?: number;
    };

export type EditOpKind = EditOp["kind"];

/** A saved operation. */
/** Where an operation came from: pulled from CapCut, made in Sunbee by hand, or by the AI's own look at the build. */
export type EditOpSource = "capcut" | "sunbee" | "ai-review";
export type StoredEditOp = EditOp & {
  id: string;
  createdAt: string;
  source: EditOpSource;
};

/** What `applyEdits` did, for the UI. */
export interface EditApplyReport {
  applied: number;
  /** Operations whose target no longer exists in the rebuilt timeline (the script changed): kept, not applied. */
  orphaned: StoredEditOp[];
  /** Operations of a kind not applied yet. */
  unsupported: StoredEditOp[];
}

/** One change found in a CapCut draft, to be reviewed before it's saved. */
export interface PulledChange {
  /** Index in this pull (for the checkboxes). */
  id: string;
  op: EditOp;
  /** What happened, in Vietnamese, for the list. */
  label: string;
  /** False: seen but not supported yet (listed, can't be applied). */
  supported: boolean;
}

export interface PullResponse {
  folderName: string;
  /** When CapCut last saved the project. */
  savedAt: string;
  changes: PulledChange[];
}

/** A CapCut project written by Sunbee for this video. */
export interface CapcutDraftInfo {
  folderName: string;
  createdAt: string;
  /** When CapCut last saved the project (null: never opened in CapCut). */
  savedAt: string | null;
}
