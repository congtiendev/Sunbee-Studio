/**
 * Keyframes of a clip whose length changes by hand. Dropping the ones past the new end (as before) left a
 * push-in or a fade-out stopped half-way. Instead:
 * - a clip stretched or squeezed with the timeline (a cut silence) keeps its whole motion, re-timed to fit;
 * - a trimmed clip keeps the motion of the part that's left, its values at the new edges interpolated —
 *   and a clip that faded out at its end still fades out at its new end.
 */

type Key = { atMs: number };
/** A keyframe's fields by name (they are plain numbers besides atMs/easing). */
const fieldsOf = (k: Key) => k as unknown as Record<string, unknown>;

/** A fade-out at the end lasts this long when it's put back (5 frames, as the builder's outro). */
const REFADE_MS = 170;

/** Every keyframe of a clip `oldMs` long, re-timed onto `newMs`. */
export function scaleKeyframes<K extends Key>(keys: K[] | undefined, oldMs: number, newMs: number): K[] | undefined {
  if (!keys || oldMs <= 0 || oldMs === newMs) return keys;
  const ratio = newMs / oldMs;
  return keys.map((k) => ({ ...k, atMs: Math.round(k.atMs * ratio) }));
}

/** The keyframe values at `t` (linear between the two around it, held outside them). */
function valueAt<K extends Key>(keys: K[], t: number): Record<string, number> {
  const fields = new Set(keys.flatMap((k) => Object.keys(k).filter((f) => f !== "atMs" && typeof fieldsOf(k)[f] === "number")));
  const out: Record<string, number> = {};
  for (const field of fields) {
    const points = keys.filter((k) => typeof fieldsOf(k)[field] === "number").sort((a, b) => a.atMs - b.atMs);
    if (points.length === 0) continue;
    const before = [...points].reverse().find((k) => k.atMs <= t);
    const after = points.find((k) => k.atMs >= t);
    if (!before) out[field] = fieldsOf(after!)[field] as number;
    else if (!after || after.atMs === before.atMs) out[field] = fieldsOf(before)[field] as number;
    else {
      const p = (t - before.atMs) / (after.atMs - before.atMs);
      out[field] = (fieldsOf(before)[field] as number) + ((fieldsOf(after)[field] as number) - (fieldsOf(before)[field] as number)) * p;
    }
  }
  return out;
}

/**
 * The keyframes of the part [cutMs, cutMs + newMs) of a clip `oldMs` long, on the trimmed clip's own time.
 * Edge values are interpolated; a fade-out the clip ended on (opacity to 0 at its end) is kept at the new end.
 */
export function trimKeyframes<K extends Key>(keys: K[] | undefined, oldMs: number, cutMs: number, newMs: number): K[] | undefined {
  if (!keys || keys.length === 0) return keys;
  const sorted = [...keys].sort((a, b) => a.atMs - b.atMs);
  const from = Math.max(0, cutMs);
  const to = from + newMs;
  const inside = sorted.filter((k) => k.atMs > from && k.atMs < to).map((k) => ({ ...k, atMs: Math.round(k.atMs - from) }));
  const template = sorted[0]!;
  const edge = (t: number, at: number) => ({ ...template, ...valueAt(sorted, t), atMs: at }) as K;
  let out: K[] = [edge(from, 0), ...inside, edge(to, Math.round(newMs))];
  // It faded out at its old end and that end was cut off: fade out at the new one.
  const last = sorted.at(-1)!;
  const fadedOut = fieldsOf(last).opacity === 0 && last.atMs >= oldMs - 1;
  if (fadedOut && to < oldMs - 1 && newMs > 2 * REFADE_MS) {
    const fadeFrom = Math.round(newMs - REFADE_MS);
    out = out.filter((k) => k.atMs < fadeFrom);
    out.push({ ...edge(from + fadeFrom, fadeFrom) }, { ...edge(to, Math.round(newMs)), opacity: 0 } as K);
  }
  // Two keyframes on one moment: keep the later.
  return out.filter((k, i) => i === out.length - 1 || out[i + 1]!.atMs !== k.atMs);
}
