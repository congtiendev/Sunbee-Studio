import type { SoundAnchor } from "./edit-overrides.js";

/**
 * Where a moment of the video sits against the subtitle lines: the line it falls in, else the last one
 * that started before it (a sound in a pause belongs to the line before the pause), else the first line.
 */
export function anchorAt(
  cues: { id: string; startMs: number }[],
  atMs: number,
): SoundAnchor | null {
  if (cues.length === 0) return null;
  let found = cues[0]!;
  for (const cue of cues) {
    if (cue.startMs <= atMs && cue.startMs >= found.startMs) found = cue;
  }
  return { cueId: found.id, offsetMs: Math.round(atMs - found.startMs) };
}

/** The moment an anchor points at in this timeline (null: its subtitle line isn't there any more). */
export function timeOfAnchor(
  cues: { id: string; startMs: number }[],
  anchor: SoundAnchor,
): number | null {
  const cue = cues.find((c) => c.id === anchor.cueId);
  return cue ? Math.max(0, cue.startMs + anchor.offsetMs) : null;
}
