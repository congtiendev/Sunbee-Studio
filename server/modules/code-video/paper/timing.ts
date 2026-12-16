import type { PaperShot } from "../../../../shared/paper-film.js";

/** The times of a paper scene: pure arithmetic, no files, no AI. */

/** Quiet before the voice starts and after it ends. */
export const LEAD_MS = 400;
export const TAIL_MS = 700;
/** A shot's length (skill papercraft, motion.md §11: "Shot structure (4-8 s)"). */
export const SHOT_MIN_SEC = 4;
export const SHOT_MAX_SEC = 8;
const FPS = 30;

const frames = (ms: number) => Math.round((ms * FPS) / 1000);
const msOf = (frame: number) => Math.round((frame * 1000) / FPS);

/**
 * The storyboard's shots laid end to end on whole frames: each 4–8 s as asked; the scene is never shorter than its
 * voice with its quiet (the shots stretch in proportion when they would be).
 */
export function layShots<S extends { seconds: number }>(planned: S[], voiceMs: number): (S & { order: number; startMs: number; durationMs: number })[] {
  if (planned.length === 0) return [];
  const asked = planned.map((s) => Math.min(SHOT_MAX_SEC, Math.max(SHOT_MIN_SEC, s.seconds || SHOT_MIN_SEC)) * 1000);
  const total = asked.reduce((a, b) => a + b, 0);
  const needed = voiceMs > 0 ? LEAD_MS + voiceMs + TAIL_MS : 0;
  const stretch = needed > total ? needed / total : 1;
  let at = 0;
  let cut = 0;
  return planned.map((shot, i) => {
    at += asked[i]! * stretch;
    const end = frames(at);
    const startMs = msOf(cut);
    const durationMs = msOf(end) - startMs;
    cut = end;
    return { ...shot, order: i + 1, startMs, durationMs };
  });
}

export const sceneMs = (shots: Pick<PaperShot, "startMs" | "durationMs">[]) => shots.reduce((end, s) => Math.max(end, s.startMs + s.durationMs), 0);

/** The hex colours of the spec's PALETTE line(s), for `measure.py --palette` (none: the gates run without one). */
export function paletteOf(spec: string): string[] {
  const block = /PALETTE\b([\s\S]*?)(?=\n\s*(?:LIGHT|LENS|FORMAT|GROUND|LAYOUT|MOTION|LIFE|TYPES|CAST|PLACES)\b|$)/.exec(spec)?.[1] ?? "";
  return [...new Set((block.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((hex) => hex.toLowerCase()))].slice(0, 12);
}

/** `data.js` of a scene: what its program times itself by (seconds). */
export function sceneData(
  shots: Pick<PaperShot, "order" | "startMs" | "durationMs" | "what" | "camera">[],
  lines: { fromMs: number; toMs: number; text: string }[],
): string {
  const sec = (ms: number) => Math.round(ms) / 1000;
  const SHOTS = shots.map((s) => ({ order: s.order, from: sec(s.startMs), to: sec(s.startMs + s.durationMs), what: s.what, camera: s.camera }));
  const LINES = lines.map((l) => ({ from: sec(l.fromMs + LEAD_MS), to: sec(l.toMs + LEAD_MS), text: l.text }));
  return `export const DURATION = ${sec(sceneMs(shots))};\nexport const SHOTS = ${JSON.stringify(SHOTS, null, 1)};\nexport const LINES = ${JSON.stringify(LINES, null, 1)};\n`;
}
