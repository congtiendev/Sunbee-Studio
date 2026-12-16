import type { AudioClip } from "../../../shared/timeline.js";

/**
 * Stretches of the video where nothing sounds: no voice and no sound effect (the ambience bed is not counted — it is
 * the room, not something happening). A viewer hears a hole there; V4 22/11/2026 ("một số cảnh bị im lặng, không thu hút
 * người xem"): a silent reaction shot held 3.4 s with nothing under it, and a scene with no sound at all.
 */

/** A hole at least this long is reported. */
export const DEAD_AIR_MS = 1500;

export interface Hole {
  startMs: number;
  endMs: number;
}

/** The holes in [0, totalMs] not covered by any voice or effect clip (ambience clips, id `amb-…`, don't cover — except the
 * video's opening taste of its place, `amb-…-open`, which is meant to be heard on its own before the voice). */
export function deadAir(audio: Pick<AudioClip, "id" | "role" | "startMs" | "durationMs">[], totalMs: number, minMs = DEAD_AIR_MS): Hole[] {
  const covers = audio
    .filter((clip) => clip.id.endsWith("-open") || (!clip.id.startsWith("amb-") && !clip.id.startsWith("bed-")))
    .map((clip) => [clip.startMs, clip.startMs + clip.durationMs] as const)
    .sort((a, b) => a[0] - b[0]);
  const holes: Hole[] = [];
  let at = 0;
  for (const [from, to] of covers) {
    if (from - at >= minMs) holes.push({ startMs: at, endMs: from });
    at = Math.max(at, to);
  }
  if (totalMs - at >= minMs) holes.push({ startMs: at, endMs: totalMs });
  return holes;
}
