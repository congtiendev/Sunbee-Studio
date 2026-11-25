import { spawn } from "node:child_process";
import type { AudioClip } from "../../../shared/timeline.js";
import { fileMemo } from "../../services/file-memo.js";

/**
 * Laying music under the narration: a track levelled well under the voice, ducked while it speaks and
 * swelling a little in the pauses, dipping under clusters of effects. It plays over a SPAN: a music cue
 * on the stretch that needs it (`music-cues.ts`), or the whole video when someone picks a track for it.
 */

/** A track shorter than this loops in passes at least this long. */
const MIN_BED_SEC = 30;
/** Boost / cut a track by at most this much to reach its level (a track needing more is a poor recording). */
const MAX_BOOST_DB = 12;
const MAX_CUT_DB = 30;
/** Under a cluster of effects (or a big one) the bed goes down this much, over this long — stacked layers clip otherwise. */
export const DIP_DB = 3;
const DIP_RAMP_MS = 150;
/** In a pause the bed comes up this much (the swell), over this long. */
const SWELL_DB = 6;
const RAMP_MS = 350;
/** Only silences this long count as pauses worth a swell (the ramps need room). */
const MIN_PAUSE_MS = 900;
const FADE_IN_MS = 1000;
const FADE_OUT_MS = 2500;
/** A track shorter than the video loops, each pass cross-fading into the next this long. */
const LOOP_CROSSFADE_MS = 1500;

export interface MusicBed {
  id: string;
  name: string;
  path: string;
  durationMs: number;
  /** Integrated loudness (LUFS) of the part that plays. */
  lufs: number | null;
  reason: string;
}

export function integratedLufs(path: string, seconds: number, fromSec = 0): Promise<number | null> {
  return fileMemo("lufs", path, `${fromSec}|${seconds}`, () => measureLufs(path, seconds, fromSec), (value) => value !== null);
}

function measureLufs(path: string, seconds: number, fromSec: number): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(fromSec), "-t", String(seconds), "-i", path, "-af", "ebur128", "-f", "null", "-"]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => resolve(null));
    child.on("close", () => {
      const summary = err.slice(err.lastIndexOf("Summary:"));
      const found = /I:\s*(-?[\d.]+) LUFS/.exec(summary);
      resolve(found && Number.isFinite(Number(found[1])) ? Number(found[1]) : null);
    });
  });
}

/** Three accents starting within this long are a cluster (stacked layers: the bed makes room)… */
const CLUSTER_WINDOW_MS = 1500;
const CLUSTER_MIN = 3;
/** …and so is one long accent on its own (a riser, a braam, a boom's tail). */
const BIG_ACCENT_MS = 1500;
/** Dips closer than this are one. */
const DIP_JOIN_MS = 400;

/**
 * Where the music bed dips under the effects: a cluster of accents or one long one ("thêm nhiều sound
 * effect thì nhạc phải giảm đi −3 dB", or the mix clips). Read off the effect clips themselves, so a bed
 * laid out again after edits dips in the same places. Ambience (`amb-`) and scene beds (`bed-`) don't count.
 */
export function effectDips(audio: AudioClip[]): { startMs: number; endMs: number }[] {
  const accents = audio.filter((c) => c.role === "sfx" && !/^(?:amb|bed)-/.test(c.id)).sort((a, b) => a.startMs - b.startMs);
  const spans: { startMs: number; endMs: number }[] = [];
  for (const [i, a] of accents.entries()) {
    if (a.durationMs >= BIG_ACCENT_MS) spans.push({ startMs: a.startMs, endMs: a.startMs + a.durationMs });
    const group = accents.slice(i).filter((b) => b.startMs < a.startMs + CLUSTER_WINDOW_MS);
    if (group.length >= CLUSTER_MIN) spans.push({ startMs: a.startMs, endMs: Math.max(...group.map((b) => b.startMs + b.durationMs)) });
  }
  spans.sort((a, b) => a.startMs - b.startMs);
  const merged: { startMs: number; endMs: number }[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.startMs <= last.endMs + DIP_JOIN_MS) last.endMs = Math.max(last.endMs, span.endMs);
    else merged.push({ ...span });
  }
  return merged;
}

/** Where the voice speaks (cues merged across short breaths) → the silences long enough to swell into. */
export function pausesBetween(speaking: { startMs: number; endMs: number }[], totalMs: number): { startMs: number; endMs: number }[] {
  const sorted = [...speaking].sort((a, b) => a.startMs - b.startMs);
  const pauses: { startMs: number; endMs: number }[] = [];
  let at = 0;
  for (const s of sorted) {
    if (s.startMs - at >= MIN_PAUSE_MS) pauses.push({ startMs: at, endMs: s.startMs });
    at = Math.max(at, s.endMs);
  }
  if (totalMs - at >= MIN_PAUSE_MS) pauses.push({ startMs: at, endMs: totalMs });
  return pauses;
}

/** Where a track plays: the span, where in the file it starts, its fades, and the id its clips take. */
export interface MusicSpan {
  startMs: number;
  endMs: number;
  /** 0 = from the track's own intro; more when it's back-timed so its own ending lands on `endMs`. */
  sourceStartMs: number;
  fadeInMs: number;
  fadeOutMs: number;
  idPrefix: string;
}

/** The bed's clips for a whole video `totalMs` long (a track someone chose for all of it). */
export function musicBedClips(
  bed: MusicBed,
  mediaId: string,
  totalMs: number,
  pauses: { startMs: number; endMs: number }[],
  targetLufs: number,
  dips: { startMs: number; endMs: number }[] = [],
): AudioClip[] {
  return musicSpanClips(bed, mediaId, { startMs: 0, endMs: totalMs, sourceStartMs: 0, fadeInMs: FADE_IN_MS, fadeOutMs: FADE_OUT_MS, idPrefix: "music" }, pauses, targetLufs, dips);
}

/**
 * A track's clips over `span`: levelled so its played part sits at `targetLufs` while the voice speaks,
 * with volume keyframes that swell it up in every pause and dip it under each stretch in `dips` (a
 * cluster of effects, a big hit). A track shorter than the span loops with cross-fades.
 */
export function musicSpanClips(
  bed: MusicBed,
  mediaId: string,
  span: MusicSpan,
  pauses: { startMs: number; endMs: number }[],
  targetLufs: number,
  dips: { startMs: number; endMs: number }[] = [],
): AudioClip[] {
  const gainDb = bed.lufs === null ? -24 : Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, targetLufs - bed.lufs));
  const volume = Math.round(10 ** (gainDb / 20) * 1000) / 1000;
  const swell = Math.round(10 ** (SWELL_DB / 20) * 1000) / 1000;
  const { startMs: from, endMs: to } = span;
  // The envelope (absolute time, multiplier on the clip's volume): 1 under speech, `swell` in pauses.
  const knots: { atMs: number; v: number }[] = [{ atMs: from, v: 1 }];
  for (const p of pauses) {
    const a = p.startMs + 100;
    const b = p.endMs - 50;
    if (a < from || b > to || b - a < 2 * RAMP_MS) continue;
    knots.push({ atMs: a, v: 1 }, { atMs: a + RAMP_MS, v: swell }, { atMs: b - RAMP_MS, v: swell }, { atMs: b, v: 1 });
  }
  knots.push({ atMs: to, v: 1 });
  // The dips: down DIP_DB just before a cluster, back up just after it.
  const dip = Math.round(10 ** (-DIP_DB / 20) * 1000) / 1000;
  const dipKnots: { atMs: number; v: number }[] = [{ atMs: from, v: 1 }];
  for (const d of [...dips].sort((a, b) => a.startMs - b.startMs)) {
    if (d.endMs < from || d.startMs > to) continue;
    const start = Math.max(dipKnots.at(-1)!.atMs, d.startMs - DIP_RAMP_MS);
    const end = Math.max(start + 2 * DIP_RAMP_MS, d.endMs + DIP_RAMP_MS);
    dipKnots.push({ atMs: start, v: 1 }, { atMs: start + DIP_RAMP_MS, v: dip }, { atMs: end - DIP_RAMP_MS, v: dip }, { atMs: end, v: 1 });
  }
  dipKnots.push({ atMs: Math.max(to, dipKnots.at(-1)!.atMs), v: 1 });
  const curve = (points: { atMs: number; v: number }[], t: number) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      if (t <= b.atMs) return b.atMs === a.atMs ? b.v : a.v + ((b.v - a.v) * (t - a.atMs)) / (b.atMs - a.atMs);
    }
    return 1;
  };
  const at = (t: number) => curve(knots, t) * curve(dipKnots, t);
  // Every corner of either curve is a keyframe of the product.
  const corners = [...new Set([...knots, ...dipKnots].map((k) => k.atMs))].sort((a, b) => a - b);
  const clips: AudioClip[] = [];
  const trackMs = Math.max(MIN_BED_SEC * 1000, bed.durationMs);
  let start = from;
  let source = Math.max(0, Math.min(span.sourceStartMs, bed.durationMs - 1000));
  for (let n = 0; start < to; n++) {
    const passMs = trackMs - source;
    const last = start + passMs >= to;
    const length = last ? to - start : passMs;
    const end = start + length;
    const inside = corners.filter((t) => t > start && t < end).map((t) => ({ atMs: t - start, volume: Math.round(at(t) * 1000) / 1000 }));
    const keyframes = [{ atMs: 0, volume: Math.round(at(start) * 1000) / 1000 }, ...inside, { atMs: length, volume: Math.round(at(end) * 1000) / 1000 }];
    clips.push({
      id: `${span.idPrefix}-${n + 1}`,
      mediaId,
      role: "music",
      startMs: start,
      durationMs: length,
      sourceStartMs: source,
      volume,
      fadeInMs: Math.min(n === 0 ? span.fadeInMs : LOOP_CROSSFADE_MS, Math.floor(length / 2)),
      fadeOutMs: Math.min(last ? span.fadeOutMs : LOOP_CROSSFADE_MS, Math.floor(length / 2)),
      volumeKeyframes: keyframes,
    });
    // The next pass starts before this one ends: a cross-fade, not a seam.
    start = last ? to : end - LOOP_CROSSFADE_MS;
    source = 0;
  }
  return clips;
}
