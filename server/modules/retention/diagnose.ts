import type {
  RetentionCliff,
  RetentionDiagnosis,
  RetentionPoint,
  RetentionScene,
} from "../../../shared/retention.js";

/**
 * Reads a retention curve in plain code (no AI) and names ONE problem and its owner step:
 * - HOOK LEAK: the share of the starting audience gone by 30 s — healthy under 25% → step 1 (the script's first lines);
 * - CLIFFS: the steepest drops after the hook (points lost per second), top 3 → the scene playing then;
 * - SLIDE: the average loss per minute over the middle (30 s → 90% of the video) → cut, don't rewrite;
 * - none of these: the people who click stay, so fewer click → the packaging (title/thumbnail, step 1's "Đóng gói").
 */

export const HOOK_SEC = 30;
export const HOOK_HEALTHY_LOSS_PCT = 25;
/** The middle ends here (the end screen's drop is not a problem). */
const MIDDLE_END_SHARE = 0.9;
/** Points of the starting audience lost per minute over the middle at or under which the slide counts as flat. */
export const SLIDE_FLAT_PER_MIN = 3;
/** A drop counts as a cliff when it loses at least this many points… */
const CLIFF_MIN_DROP = 2;
/** …and falls at least this many times faster than the middle's average slope. */
const CLIFF_RATE_FACTOR = 3;
const CLIFF_COUNT = 3;
/** A drop is listed at all only when it falls this many times faster than the middle's average slope. */
const LIST_RATE_FACTOR = 1.5;
/** A cliff is measured over at least this long (a 1%-of-video step of a short video is ~0.5 s: noise). */
const CLIFF_WINDOW_SEC = 3;

/** The curve's value at a time (straight line between points). */
export function valueAt(points: RetentionPoint[], sec: number): number {
  if (sec <= points[0]!.sec) return points[0]!.pct;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (sec <= b.sec) return b.sec === a.sec ? b.pct : a.pct + ((b.pct - a.pct) * (sec - a.sec)) / (b.sec - a.sec);
  }
  return points[points.length - 1]!.pct;
}

/** The scene playing at a time. */
export function sceneAt(scenes: RetentionScene[], sec: number): RetentionScene | undefined {
  return scenes.find((s) => sec >= s.startSec && sec < s.startSec + s.durationSec) ?? [...scenes].reverse().find((s) => s.startSec <= sec);
}

const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

export function diagnoseRetention(points: RetentionPoint[], durationSec: number, scenes: RetentionScene[]): RetentionDiagnosis {
  const start = points[0]!.pct || 100;
  // A share of the starting audience, so a curve starting above 100% (rewatches) reads the same.
  const share = (pct: number) => (pct / start) * 100;
  const hookEndSec = Math.min(HOOK_SEC, durationSec / 2);
  const hookLossPct = round(100 - share(valueAt(points, hookEndSec)));
  const hookHealthy = hookLossPct < HOOK_HEALTHY_LOSS_PCT;

  const middle = { fromSec: round(hookEndSec), toSec: round(Math.max(hookEndSec, durationSec * MIDDLE_END_SHARE)) };
  const middleMin = (middle.toSec - middle.fromSec) / 60;
  const middleLoss = share(valueAt(points, middle.fromSec)) - share(valueAt(points, middle.toSec));
  const slidePerMin = middleMin > 0 ? round(Math.max(0, middleLoss) / middleMin, 2) : 0;
  const slideFlat = slidePerMin <= SLIDE_FLAT_PER_MIN;
  const averageRate = middleMin > 0 ? Math.max(0, middleLoss) / (middleMin * 60) : 0;

  // Drops over windows of the curve's own steps (at least CLIFF_WINDOW_SEC), inside the middle.
  const inMiddle = points.filter((p) => p.sec >= middle.fromSec && p.sec <= middle.toSec);
  const candidates: RetentionCliff[] = [];
  for (let i = 0; i < inMiddle.length; i++) {
    const from = inMiddle[i]!;
    const to = inMiddle.slice(i + 1).find((p) => p.sec - from.sec >= CLIFF_WINDOW_SEC);
    if (!to) break;
    const dropPct = share(from.pct) - share(to.pct);
    const ratePerSec = dropPct / (to.sec - from.sec);
    // The curve's usual slope is not a drop worth listing.
    if (dropPct <= 0 || ratePerSec < LIST_RATE_FACTOR * averageRate) continue;
    candidates.push({
      fromSec: from.sec,
      toSec: to.sec,
      dropPct: round(dropPct),
      ratePerSec: round(ratePerSec, 2),
      significant: dropPct >= CLIFF_MIN_DROP && ratePerSec >= CLIFF_RATE_FACTOR * averageRate,
    });
  }
  // The steepest, never two over the same stretch.
  const cliffs: RetentionCliff[] = [];
  for (const c of candidates.sort((a, b) => b.ratePerSec - a.ratePerSec)) {
    if (cliffs.length >= CLIFF_COUNT) break;
    if (cliffs.some((k) => c.fromSec < k.toSec && c.toSec > k.fromSec)) continue;
    const scene = sceneAt(scenes, (c.fromSec + c.toSec) / 2);
    cliffs.push(scene ? { ...c, sceneIndex: scene.sceneIndex, narration: scene.narration } : c);
  }
  cliffs.sort((a, b) => a.fromSec - b.fromSec);

  // The ONE problem: the worst against its own threshold; none over → the packaging.
  const worstCliff = cliffs.reduce<number | undefined>(
    (best, c, i) => (c.significant && (best === undefined || c.dropPct > cliffs[best]!.dropPct) ? i : best),
    undefined,
  );
  const severity = {
    hook: hookHealthy ? 0 : hookLossPct / HOOK_HEALTHY_LOSS_PCT,
    cliff: worstCliff === undefined ? 0 : cliffs[worstCliff]!.dropPct / CLIFF_MIN_DROP / 2,
    slide: slideFlat ? 0 : slidePerMin / SLIDE_FLAT_PER_MIN,
  };
  const top = (Object.entries(severity) as [keyof typeof severity, number][]).sort((a, b) => b[1] - a[1])[0]!;
  const problem = top[1] > 0 ? top[0] : "packaging";

  const base = { hookEndSec: round(hookEndSec), hookLossPct, hookHealthy, cliffs, middle, slidePerMin, slideFlat };
  switch (problem) {
    case "hook":
      return { ...base, problem, owner: "script" };
    case "cliff":
      return { ...base, problem, owner: "script", cliff: worstCliff };
    case "slide": {
      const longScenes = scenes
        .filter((s) => s.startSec >= middle.fromSec && s.startSec + s.durationSec <= middle.toSec + 1)
        .sort((a, b) => b.durationSec - a.durationSec)
        .slice(0, 5);
      return { ...base, problem, owner: "edit", longScenes };
    }
    default:
      return { ...base, problem: "packaging", owner: "packaging" };
  }
}
