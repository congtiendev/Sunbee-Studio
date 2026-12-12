/**
 * "Bầy con trỏ" — the motion and the look, shared by the builder (which turns it into CapCut clips with keyframes,
 * `server/modules/edit-plan/swarm-cursors.ts`) and the test page (which plays it in the browser). Pure code: a seeded
 * seek/orbit/separate steering run at 60 Hz, sampled every `SWARM_KEY_STEP_MS`. Written for Sunbee from scratch.
 */

export const SWARM_MS = 3400;
export const SWARM_CURSORS = 14;
/** One sample (one keyframe in the build) per this much time, linear between them. */
export const SWARM_KEY_STEP_MS = 80;

/** The agents' names: each is named for the job it does, in English (user, 29/11/2026). */
export const SWARM_NAMES = [
  "Narrator",
  "Timer",
  "Placer",
  "Curator",
  "Foley",
  "Composer",
  "Atmos",
  "Typesetter",
  "Animator",
  "Mixer",
  "Reviewer",
  "Exporter",
  "Indexer",
  "Validator",
  "Parser",
  "Tracer",
  "Sampler",
  "Auditor",
  "Linker",
  "Cacher",
];
export const SWARM_COLORS = [
  "#EF4444",
  "#F97316",
  "#EAB308",
  "#22C55E",
  "#06B6D4",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#A855F7",
  "#0EA5E9",
  "#F43F5E",
];

/** Knobs the test page turns (1 = what a build uses). */
export interface SwarmTuning {
  /** Size of the ring the cursors circle. */
  ring?: number;
  /** How fast they go round. */
  spin?: number;
  /** Size of the cursors. */
  size?: number;
}

/** Height of the pointer on a canvas this tall. */
export const swarmArrowPx = (canvasHeight: number, tuning: SwarmTuning = {}) =>
  canvasHeight * 0.042 * (tuning.size ?? 1);

/** A small seeded generator (FNV-1a → mulberry32): the same video and scene give the same swarm on every build. */
export function seeded(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The pointer: a dart with a notched tail, tip at (0, 0), pointing up-left (a symmetric dart pointing up — wings at
 * (±6.5, 15), notch at (0, 11) — turned 45°), in units of 1/20 of the cursor's size.
 */
export const SWARM_ARROW: readonly (readonly [number, number])[] = [
  [0, 0],
  [15.2, 6],
  [7.8, 7.8],
  [6, 15.2],
];

/** Where the pointer and the name tag go in one cursor picture of pointer height `arrowPx` (pixels). */
export function swarmCursorLayout(name: string, arrowPx: number) {
  const u = arrowPx / 20;
  const fontPx = Math.round(arrowPx * 0.5);
  const tagH = Math.round(fontPx * 1.55);
  const tagW = Math.round(
    name.normalize("NFC").length * fontPx * 0.6 + fontPx * 1.1,
  );
  const pad = Math.ceil(3 * u);
  const tagLeft = Math.round(pad + 10.5 * u);
  const tagTop = Math.round(pad + 15 * u);
  return {
    unit: u,
    fontPx,
    pad,
    /** The pointer's tip in the picture. */
    hotX: pad,
    hotY: pad,
    tag: {
      left: tagLeft,
      top: tagTop,
      width: tagW,
      height: tagH,
      radius: tagH * 0.32,
    },
    stroke: 1.7 * u,
    width: tagLeft + tagW + pad,
    height: tagTop + tagH + pad,
  };
}

/** Dark text on light tags (the yellow one), white on the rest. */
export function swarmTextColor(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) =>
    parseInt(color.slice(i, i + 2), 16),
  ) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? "#1f2937" : "#ffffff";
}

export interface SwarmFlight {
  name: string;
  color: string;
  /** The pointer's tip in canvas pixels, every `SWARM_KEY_STEP_MS` from 0. */
  points: { x: number; y: number }[];
  /** Still in the frame at the end: it fades out over the last 160 ms instead of vanishing. */
  fadesOut: boolean;
}

/** One flight of the swarm: who flies and where each tip is over time. */
export function swarmFlights(
  canvas: { width: number; height: number },
  count: number,
  durationMs: number,
  seed: string,
  tuning: SwarmTuning = {},
): SwarmFlight[] {
  const names = seeded(`${seed}|names`);
  const order = SWARM_NAMES.map((name) => ({ name, k: names() }))
    .sort((a, b) => a.k - b.k)
    .map((n) => n.name);
  const tracks = simulateSwarm(canvas, count, durationMs, seed, tuning);
  return tracks.map((points, i) => {
    const end = points.at(-1)!;
    return {
      name: order[i % order.length]!,
      color: SWARM_COLORS[i % SWARM_COLORS.length]!,
      points,
      fadesOut:
        end.x > -40 &&
        end.x < canvas.width + 40 &&
        end.y > -40 &&
        end.y < canvas.height + 40,
    };
  });
}

/** Where one cursor's tip is at `ms` (linear between samples, as CapCut plays the keyframes) and how visible it is. */
export function swarmFlightAt(
  flight: SwarmFlight,
  ms: number,
  durationMs: number,
): { x: number; y: number; opacity: number } {
  const { points } = flight;
  const at = Math.max(0, Math.min(durationMs, ms));
  const k = Math.min(points.length - 1, Math.floor(at / SWARM_KEY_STEP_MS));
  const a = points[k]!;
  const b = points[Math.min(points.length - 1, k + 1)]!;
  const bAt = Math.min(durationMs, (k + 1) * SWARM_KEY_STEP_MS);
  const f =
    bAt > k * SWARM_KEY_STEP_MS
      ? (at - k * SWARM_KEY_STEP_MS) / (bAt - k * SWARM_KEY_STEP_MS)
      : 0;
  const fadeFrom = durationMs - 160;
  const opacity =
    flight.fadesOut && at > fadeFrom
      ? Math.max(0, 1 - (at - fadeFrom) / 160)
      : 1;
  return {
    x: a.x + (b.x - a.x) * Math.min(1, f),
    y: a.y + (b.y - a.y) * Math.min(1, f),
    opacity,
  };
}

/** Where each pointer's tip is, in canvas pixels, every `SWARM_KEY_STEP_MS`. */
export function simulateSwarm(
  canvas: { width: number; height: number },
  count: number,
  durationMs: number,
  seed: string,
  tuning: SwarmTuning = {},
): { x: number; y: number }[][] {
  const { width: W, height: H } = canvas;
  const ring = tuning.ring ?? 1;
  const spinBy = tuning.spin ?? 1;
  const rand = seeded(seed);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rand();
  const dt = 1 / 60;
  const D = durationMs / 1000;
  const turn = rand() < 0.5 ? 1 : -1;
  const exitAt = Math.max(0.5, D - 1.05);
  const agents = Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0;
    const x = left
      ? -0.06 * W - between(0, 0.3) * W
      : W * 1.06 + between(0, 0.3) * W;
    const y = H * between(0.12, 0.88);
    return {
      x,
      y,
      vx: (left ? 1 : -1) * H * between(0.2, 0.5),
      vy: 0,
      maxSpeed: H * between(0.95, 1.6),
      maxForce: H * between(4, 7.5),
      radius: H * 0.36 * ring * between(0.88, 1.12),
      angle: between(0, Math.PI * 2),
      spin: turn * spinBy * between(0.95, 1.45),
      phase: between(0, Math.PI * 2),
      exitDelay: between(0, 0.35),
    };
  });
  const tracks: { x: number; y: number }[][] = agents.map(() => []);
  const stepEvery = SWARM_KEY_STEP_MS / 1000;
  let nextKey = 0;
  for (let t = 0; t <= D + 1e-9; t += dt) {
    if (t >= nextKey - 1e-9) {
      agents.forEach((a, i) => tracks[i]!.push({ x: a.x, y: a.y }));
      nextKey += stepEvery;
    }
    // The middle drifts a little, so the ring never looks pinned.
    const cx = W * (0.5 + 0.05 * Math.sin(0.9 * t));
    const cy = H * (0.46 + 0.05 * Math.sin(1.3 * t + 1));
    for (const a of agents) {
      const leaving = t >= exitAt + a.exitDelay;
      let px: number;
      let py: number;
      let speed = a.maxSpeed;
      if (leaving) {
        // Out the way it is facing from the middle, past the edge.
        const dx = a.x - cx;
        const dy = a.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        px = a.x + (dx / d) * W;
        py = a.y + (dy / d) * W;
        speed *= 1.9;
      } else {
        a.angle += a.spin * dt;
        // A ring AROUND the middle (where the person usually is), never a clump over their face.
        const r = a.radius * (1 + 0.08 * Math.sin(1.7 * t + a.phase));
        px = cx + Math.cos(a.angle) * r * 1.35;
        py = cy + Math.sin(a.angle) * r * 0.8;
      }
      let wx = (px - a.x) * 4.5;
      let wy = (py - a.y) * 4.5;
      const w = Math.hypot(wx, wy);
      if (w > speed) {
        wx = (wx / w) * speed;
        wy = (wy / w) * speed;
      }
      let ax = (wx - a.vx) * 5;
      let ay = (wy - a.vy) * 5;
      // Keep apart: cursors don't sit on each other's tags.
      const near = H * 0.075;
      for (const b of agents) {
        if (b === a) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < near) {
          ax += (dx / d) * (1 - d / near) * H * 7;
          ay += (dy / d) * (1 - d / near) * H * 7;
        }
      }
      const f = Math.hypot(ax, ay);
      const cap = a.maxForce * (leaving ? 1.8 : 1);
      if (f > cap) {
        ax = (ax / f) * cap;
        ay = (ay / f) * cap;
      }
      a.vx += ax * dt;
      a.vy += ay * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
    }
  }
  return tracks;
}
