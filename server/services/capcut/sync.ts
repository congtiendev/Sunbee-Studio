import type { Timeline } from "../../../shared/timeline.js";

/**
 * What Sunbee wrote into a CapCut project, kept next to it (`sunbee-sync.json`) so a later read of the
 * project can tell what a person changed: for every segment CapCut holds, which clip of the timeline
 * it is and what it looked like when written. CapCut keeps segment ids when it saves, so the two are
 * compared by id.
 */
export const SYNC_FILE = "sunbee-sync.json";
const SYNC_VERSION = 1;

export type SyncKind = "visual" | "voice" | "sfx" | "music" | "subtitle" | "text";

export interface SyncSegment {
  /** CapCut's segment id. */
  segmentId: string;
  /** The timeline clip it was written from. */
  clipId: string;
  kind: SyncKind;
  startMs: number;
  durationMs: number;
  /** Audio: the segment's volume. */
  volume?: number;
  /** Audio: the source file Sunbee played (CapCut's copy lives in the project's assets). */
  path?: string;
  /** Audio: the whole file's length. */
  fileMs?: number;
  /** Subtitles and pop-up texts. */
  text?: string;
  /** A moving picture: where in its file it starts (a pull compares it with CapCut's to tell a cut from a move). */
  sourceStartMs?: number;
}

export interface SyncSnapshot {
  version: typeof SYNC_VERSION;
  videoId: string;
  draftId: string;
  createdAt: string;
  /** The subtitle lines (as written): sounds are anchored to them. */
  cues: { id: string; startMs: number; durationMs: number }[];
  segments: SyncSegment[];
}

export { anchorAt, timeOfAnchor } from "../../../shared/edit-anchors.js";

/** The record to write beside a draft: `segmentIds` maps clip id → CapCut segment id. */
export function snapshotOf(timeline: Timeline, segmentIds: Map<string, string>, draftId: string): SyncSnapshot {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const segments: SyncSegment[] = [];
  const add = (clipId: string, kind: SyncKind, rest: Omit<SyncSegment, "segmentId" | "clipId" | "kind">) => {
    const segmentId = segmentIds.get(clipId);
    if (segmentId) segments.push({ segmentId, clipId, kind, ...rest });
  };
  for (const clip of timeline.visual)
    add(clip.id, "visual", {
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      ...(media.get(clip.mediaId)?.kind === "video" ? { sourceStartMs: clip.sourceStartMs ?? 0 } : {}),
    });
  for (const clip of timeline.audio) {
    const file = media.get(clip.mediaId);
    add(clip.id, clip.role === "voice" ? "voice" : clip.role === "music" ? "music" : "sfx", {
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      volume: clip.volume,
      path: file?.path,
      fileMs: file?.durationMs,
    });
  }
  for (const cue of timeline.subtitles) add(cue.id, "subtitle", { startMs: cue.startMs, durationMs: cue.durationMs, text: cue.text });
  for (const clip of timeline.texts ?? []) add(clip.id, "text", { startMs: clip.startMs, durationMs: clip.durationMs, text: clip.text });
  return {
    version: SYNC_VERSION,
    videoId: timeline.videoId,
    draftId,
    createdAt: new Date().toISOString(),
    // Sounds are anchored to the spoken lines (shown or not), so hiding a subtitle doesn't orphan them.
    cues: (timeline.speech ?? timeline.subtitles).map((c) => ({ id: c.id, startMs: c.startMs, durationMs: c.durationMs })),
    segments,
  };
}

/** Parses a `sunbee-sync.json` (null when it isn't one this version understands). */
export function parseSnapshot(raw: string): SyncSnapshot | null {
  try {
    const value = JSON.parse(raw) as SyncSnapshot;
    return value && value.version === SYNC_VERSION && Array.isArray(value.segments) && Array.isArray(value.cues) ? value : null;
  } catch {
    return null;
  }
}
