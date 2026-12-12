import {
  SWARM_COLORS,
  SWARM_NAMES,
  seeded,
  type SwarmTuning,
} from "./swarm-motion.js";

/**
 * "Bầy con trỏ dựng giả" — written for Sunbee from scratch, after watching how the swarm-cursors extension looks:
 *
 * 1. The finished page shows, then fades to white.
 * 2. Cursors fly in from the sides and circle a mark in the middle as two flocks on opposite sides.
 * 3. Rulers slide in; the cursors share out the elements and build them like a design tool — fly there on a curve
 *    (turned toward where they go), become a crosshair and drag a grey box open (thin blue outline, corner handles,
 *    a "W × H" badge, dotted lines out to the rulers), or become an I-beam and type a line; a picture fades into its
 *    box; red guides flash where edges line up.
 * 4. Everything takes its colour, the rulers leave, the cursors fly off.
 *
 * A plan of timed segments per cursor and timings per element, so any moment can be drawn (`cursorAt`, `elementAt`).
 * Canvas pixels and milliseconds throughout.
 */

export type BuildElementKind = "rect" | "text" | "image";

export interface BuildElement {
  id: string;
  kind: BuildElementKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** rect: its colour (it is drawn grey, then takes this colour). */
  fill?: string;
  radius?: number;
  /** text: the line typed. */
  text?: string;
  fontPx?: number;
  fontWeight?: number;
  textColor?: string;
  /** image: what appears in the box once it is drawn (absent: the placeholder stays). */
  src?: string;
  /** What the team calls it in the activity feed ("Tiêu đề", "Nút"…). */
  label?: string;
}

export type CursorShape = "arrow" | "cross" | "ibeam";

interface Point {
  x: number;
  y: number;
}

type Segment =
  | {
      kind: "path";
      start: number;
      end: number;
      points: Point[];
      stepMs: number;
    }
  | {
      kind: "move";
      start: number;
      end: number;
      from: Point;
      to: Point;
      ctrl: Point;
      shape: CursorShape;
    }
  | {
      kind: "drag";
      start: number;
      end: number;
      from: Point;
      to: Point;
      shape: CursorShape;
    }
  | { kind: "hold"; start: number; end: number; at: Point; shape: CursorShape }
  | {
      kind: "leave";
      start: number;
      end: number;
      from: Point;
      to: Point;
      ctrl: Point;
    };

export interface BuildCursor {
  name: string;
  color: string;
  segments: Segment[];
  /** Phase of the little sway while it waits. */
  sway: number;
}

export interface ElementTiming {
  element: BuildElement;
  /** The cursor that builds it. */
  cursor: number;
  /** When it was taken (the builder sets off; its dashed claim shows until the drawing starts). */
  claimAt: number;
  drawStart: number;
  drawEnd: number;
  /** text: typing (after the box is drawn). */
  typeStart: number;
  typeEnd: number;
  /** Built (drawn and typed, colour on its way). */
  doneAt: number;
  /** The blue outline, handles, badge and dotted lines stay this long. */
  selectedUntil: number;
  /** Red guides to elements it lines up with, shown just after it is drawn. */
  guides: { x1: number; y1: number; x2: number; y2: number }[];
  /** Another cursor looks it over once it is built, then ticks it. */
  review?: { cursor: number; arriveAt: number; checkAt: number };
}

export interface SwarmBuildPlan {
  durationMs: number;
  /** The finished page fades to white over this long at the start. */
  fadeMs: number;
  /** The cursors circle the mark until then. */
  introMs: number;
  /** The mark in the middle the cursors circle. */
  mark: Point & { size: number };
  /** Rulers in at `rulersIn`, out from `rulersOut`. */
  rulersIn: number;
  rulersOut: number;
  cursors: BuildCursor[];
  elements: ElementTiming[];
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const bezier = (a: Point, c: Point, b: Point, t: number): Point => ({
  x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
});
/** Width of a typed line, near enough for a sans. */
export const typedWidth = (text: string, fontPx: number) =>
  text.length * fontPx * 0.56;
/** One "pixel" of the overlays: the look is tuned on a 1280-wide page. */
export const overlayUnit = (canvas: { width: number; height: number }) =>
  Math.max(canvas.width, canvas.height) / 1280;
/** The cursor's size (`swarmCursorLayout` units ×20) at this canvas size. */
export const buildCursorPx = (
  canvas: { width: number; height: number },
  tuning: SwarmTuning = {},
) => overlayUnit(canvas) * 21 * (tuning.size ?? 1);

const caretX = (e: BuildElement, chars: number) =>
  e.x +
  Math.min(e.w, typedWidth((e.text ?? "").slice(0, chars), e.fontPx ?? 32));

/**
 * The opening: cursors come in from the sides and circle the mark as two flocks on opposite sides of it, each cursor
 * steering after its place in its flock (so they stream, bunch and spread a little, never sit on a perfect ring).
 */
function flockAround(
  canvas: { width: number; height: number },
  count: number,
  untilMs: number,
  mark: Point,
  rand: () => number,
  tuning: SwarmTuning,
  stepMs: number,
): Point[][] {
  const { width: W, height: H } = canvas;
  const between = (lo: number, hi: number) => lo + (hi - lo) * rand();
  const R = Math.min(W, H) * 0.2 * (tuning.ring ?? 1);
  const dir = rand() < 0.5 ? 1 : -1;
  const omega = dir * 2.1 * (tuning.spin ?? 1);
  const base = between(0, Math.PI * 2);
  const agents = Array.from({ length: count }, (_, i) => {
    const flock = i % 2;
    const fromLeft = rand() < 0.5;
    return {
      x: fromLeft ? -W * between(0.03, 0.2) : W * between(1.03, 1.2),
      y: H * between(0.1, 0.9),
      vx: 0,
      vy: 0,
      flock,
      // Place in the flock: a little ahead or behind, a little in or out.
      lead: between(-0.55, 0.55),
      reach: between(0.82, 1.22),
      wobble: between(0, Math.PI * 2),
      maxSpeed: H * between(1.3, 1.9),
      maxForce: H * between(6, 10),
    };
  });
  const tracks: Point[][] = agents.map(() => []);
  const dt = 1 / 60;
  let next = 0;
  for (let t = 0; t <= untilMs / 1000 + 1e-9; t += dt) {
    if (t * 1000 >= next - 1e-6) {
      agents.forEach((a, i) => tracks[i]!.push({ x: a.x, y: a.y }));
      next += stepMs;
    }
    for (const a of agents) {
      const angle = base + a.flock * Math.PI + omega * t + a.lead;
      const r = R * a.reach * (1 + 0.1 * Math.sin(2.3 * t + a.wobble));
      const tx = mark.x + Math.cos(angle) * r;
      const ty = mark.y + Math.sin(angle) * r;
      let wx = (tx - a.x) * 5;
      let wy = (ty - a.y) * 5;
      const w = Math.hypot(wx, wy);
      if (w > a.maxSpeed) {
        wx = (wx / w) * a.maxSpeed;
        wy = (wy / w) * a.maxSpeed;
      }
      let ax = (wx - a.vx) * 6;
      let ay = (wy - a.vy) * 6;
      const near = R * 0.16;
      for (const b of agents) {
        if (b === a) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < near) {
          ax += (dx / d) * (1 - d / near) * H * 5;
          ay += (dy / d) * (1 - d / near) * H * 5;
        }
      }
      const f = Math.hypot(ax, ay);
      if (f > a.maxForce) {
        ax = (ax / f) * a.maxForce;
        ay = (ay / f) * a.maxForce;
      }
      a.vx += ax * dt;
      a.vy += ay * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
    }
  }
  return tracks;
}

export function planSwarmBuild(
  canvas: { width: number; height: number },
  elements: BuildElement[],
  opts: { count: number; seed: string; speed?: number; tuning?: SwarmTuning },
): SwarmBuildPlan {
  const rand = seeded(`${opts.seed}|build`);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rand();
  const speed = opts.speed ?? 1;
  const tuning = opts.tuning ?? {};
  const fadeMs = 550;
  const introStart = 250;
  const introMs = introStart + 2200;
  const unit = overlayUnit(canvas);
  const mark = {
    x: canvas.width / 2,
    y: canvas.height * 0.46,
    size: unit * 46,
  };
  const stepMs = 40;
  const flight = flockAround(
    canvas,
    opts.count,
    introMs - introStart,
    mark,
    rand,
    tuning,
    stepMs,
  );
  const names = seeded(`${opts.seed}|names`);
  const order = SWARM_NAMES.map((name) => ({ name, k: names() }))
    .sort((a, b) => a.k - b.k)
    .map((n) => n.name);
  const cursors: BuildCursor[] = flight.map((points, i) => ({
    name: order[i % order.length]!,
    color: SWARM_COLORS[i % SWARM_COLORS.length]!,
    sway: between(0, Math.PI * 2),
    segments: [
      {
        kind: "hold",
        start: 0,
        end: introStart,
        at: points[0]!,
        shape: "arrow",
      },
      { kind: "path", start: introStart, end: introMs, points, stepMs },
    ],
  }));
  const pace = cursors.map(() => between(0.8, 1.25) * speed);
  const free = cursors.map((c, i) => ({
    t: introMs + i * 25,
    at: {
      ...(c.segments[1] as Extract<Segment, { kind: "path" }>).points.at(-1)!,
    },
  }));

  const curve = (from: Point, to: Point): Point => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const bend =
      between(0.05, 0.16) * Math.min(d, 600 * unit) * (rand() < 0.5 ? -1 : 1);
    return {
      x: (from.x + to.x) / 2 + (-dy / d) * bend,
      y: (from.y + to.y) / 2 + (dx / d) * bend,
    };
  };
  const travel = (from: Point, to: Point, i: number) =>
    clamp(
      160 + Math.sqrt(Math.hypot(to.x - from.x, to.y - from.y) / unit) * 24,
      200,
      950,
    ) / pace[i]!;

  const timings: ElementTiming[] = [];
  /** Nothing starts over the backdrop before the backdrop has started (the rest is built while it grows). */
  let backdropStarted = introMs;
  for (const [n, element] of elements.entries()) {
    const startPoint =
      element.kind === "text"
        ? { x: element.x, y: element.y + element.h / 2 }
        : { x: element.x, y: element.y };
    // Whoever gets there first takes it.
    let best = 0;
    let bestArrive = Infinity;
    for (let i = 0; i < cursors.length; i++) {
      const arrive = free[i]!.t + travel(free[i]!.at, startPoint, i);
      if (arrive < bestArrive) {
        bestArrive = arrive;
        best = i;
      }
    }
    const c = cursors[best]!;
    const f = free[best]!;
    const last = c.segments.at(-1)!.end;
    if (f.t > last)
      c.segments.push({
        kind: "hold",
        start: last,
        end: f.t,
        at: f.at,
        shape: "arrow",
      });
    const moveEnd = f.t + travel(f.at, startPoint, best);
    const shape: CursorShape = element.kind === "text" ? "ibeam" : "cross";
    c.segments.push({
      kind: "move",
      start: f.t,
      end: moveEnd,
      from: f.at,
      to: startPoint,
      ctrl: curve(f.at, startPoint),
      shape,
    });
    const ready = Math.max(moveEnd, n === 0 ? moveEnd : backdropStarted);
    const press = 70;
    const drawStart = ready + press;
    c.segments.push({
      kind: "hold",
      start: moveEnd,
      end: drawStart,
      at: startPoint,
      shape,
    });
    if (element.kind === "text") {
      // The I-beam drags the box open along the line, comes back to its start and types.
      const dragMs =
        clamp(180 + (element.w / unit) * 0.35, 220, 560) / pace[best]!;
      const drawEnd = drawStart + dragMs;
      const across = { x: element.x + element.w, y: startPoint.y };
      c.segments.push({
        kind: "drag",
        start: drawStart,
        end: drawEnd,
        from: startPoint,
        to: across,
        shape,
      });
      const back = drawEnd + 140;
      c.segments.push({
        kind: "move",
        start: drawEnd,
        end: back,
        from: across,
        to: startPoint,
        ctrl: {
          x: (across.x + startPoint.x) / 2,
          y: startPoint.y - element.h * 0.3,
        },
        shape,
      });
      const chars = (element.text ?? "").length;
      const typeStart = back + 80;
      const typeEnd = typeStart + (chars * between(30, 46)) / pace[best]!;
      const caret = { x: caretX(element, chars), y: startPoint.y };
      c.segments.push({
        kind: "hold",
        start: back,
        end: typeStart,
        at: startPoint,
        shape,
      });
      c.segments.push({
        kind: "drag",
        start: typeStart,
        end: typeEnd,
        from: startPoint,
        to: caret,
        shape,
      });
      c.segments.push({
        kind: "hold",
        start: typeEnd,
        end: typeEnd + 160,
        at: caret,
        shape,
      });
      free[best] = { t: typeEnd + 160, at: caret };
      timings.push({
        element,
        cursor: best,
        claimAt: f.t,
        drawStart,
        drawEnd,
        typeStart,
        typeEnd,
        doneAt: typeEnd,
        selectedUntil: typeEnd + 500,
        guides: [],
      });
      if (n === 0) backdropStarted = drawStart + 250;
    } else {
      const dragMs =
        clamp(
          260 + Math.sqrt((element.w * element.h) / (unit * unit)) * 1.1,
          340,
          1150,
        ) / pace[best]!;
      const drawEnd = drawStart + dragMs;
      const corner = { x: element.x + element.w, y: element.y + element.h };
      c.segments.push({
        kind: "drag",
        start: drawStart,
        end: drawEnd,
        from: startPoint,
        to: corner,
        shape,
      });
      c.segments.push({
        kind: "hold",
        start: drawEnd,
        end: drawEnd + 180,
        at: corner,
        shape,
      });
      free[best] = { t: drawEnd + 180, at: corner };
      timings.push({
        element,
        cursor: best,
        claimAt: f.t,
        drawStart,
        drawEnd,
        typeStart: drawEnd,
        typeEnd: drawEnd,
        doneAt: drawEnd,
        selectedUntil: drawEnd + 700,
        guides: [],
      });
      if (n === 0) backdropStarted = drawStart + 250;
    }
  }

  // Red guides: an element that ends up on the same edge line as one built before it (not the backdrop).
  for (const [k, t] of timings.entries()) {
    if (k === 0) continue;
    const e = t.element;
    for (const o of timings.slice(1, k)) {
      const p = o.element;
      if (t.guides.length >= 2) break;
      if (Math.abs(e.x - p.x) < 3)
        t.guides.push({
          x1: e.x,
          y1: Math.min(e.y, p.y),
          x2: e.x,
          y2: Math.max(e.y + e.h, p.y + p.h),
        });
      else if (Math.abs(e.y - p.y) < 3)
        t.guides.push({
          x1: Math.min(e.x, p.x),
          y1: e.y,
          x2: Math.max(e.x + e.w, p.x + p.w),
          y2: e.y,
        });
    }
  }

  // Review: once a part is built, another cursor (whoever is free first) flies over, looks, and ticks it.
  for (const timing of [...timings]
    .slice(1)
    .sort((a, b) => a.doneAt - b.doneAt)) {
    const e = timing.element;
    const spot = { x: e.x + e.w, y: e.y };
    let who = -1;
    let arrive = Infinity;
    for (let i = 0; i < cursors.length; i++) {
      if (i === timing.cursor) continue;
      const leaveAt = Math.max(free[i]!.t, timing.doneAt + 200);
      const at = leaveAt + travel(free[i]!.at, spot, i);
      if (at < arrive) {
        arrive = at;
        who = i;
      }
    }
    if (who < 0) continue;
    const c = cursors[who]!;
    const f = free[who]!;
    const leaveAt = Math.max(f.t, timing.doneAt + 200);
    const last = c.segments.at(-1)!.end;
    if (leaveAt > last)
      c.segments.push({
        kind: "hold",
        start: last,
        end: leaveAt,
        at: f.at,
        shape: "arrow",
      });
    c.segments.push({
      kind: "move",
      start: leaveAt,
      end: arrive,
      from: f.at,
      to: spot,
      ctrl: curve(f.at, spot),
      shape: "arrow",
    });
    const checkAt = arrive + 420;
    c.segments.push({
      kind: "hold",
      start: arrive,
      end: checkAt + 120,
      at: spot,
      shape: "arrow",
    });
    free[who] = { t: checkAt + 120, at: spot };
    timing.review = { cursor: who, arriveAt: arrive, checkAt };
  }

  // Done: everyone flies off, outwards from the middle, a little apart.
  const lastWork = Math.max(...free.map((f) => f.t), introMs);
  let durationMs = lastWork;
  for (const [i, c] of cursors.entries()) {
    const f = free[i]!;
    const start = Math.max(f.t, lastWork + 300 + i * 35);
    const last = c.segments.at(-1)!.end;
    if (start > last)
      c.segments.push({
        kind: "hold",
        start: last,
        end: start,
        at: f.at,
        shape: "arrow",
      });
    const dx = f.at.x - canvas.width / 2;
    const dy = f.at.y - canvas.height / 2;
    const d = Math.hypot(dx, dy) || 1;
    const out = {
      x: f.at.x + (dx / d) * canvas.width * 0.9,
      y: f.at.y + (dy / d) * canvas.width * 0.9,
    };
    const end = start + between(650, 900);
    c.segments.push({
      kind: "leave",
      start,
      end,
      from: f.at,
      to: out,
      ctrl: curve(f.at, out),
    });
    durationMs = Math.max(durationMs, end);
  }
  return {
    durationMs: durationMs + 200,
    fadeMs,
    introMs,
    mark,
    rulersIn: introMs - 150,
    rulersOut: lastWork + 250,
    cursors,
    elements: timings,
  };
}

/** The arrow's own direction (its tip points up-left). */
const ARROW_HEADING = -135;
const headingOf = (dx: number, dy: number) =>
  (Math.atan2(dy, dx) * 180) / Math.PI;
const turn = (heading: number) => {
  let r = heading - ARROW_HEADING;
  while (r > 180) r -= 360;
  while (r < -180) r += 360;
  return r;
};

export interface CursorFrame {
  x: number;
  y: number;
  /** Degrees: turned toward where it flies, straight while it works. */
  rotation: number;
  shape: CursorShape;
  /** 0..1, how pressed (a small squeeze while dragging). */
  press: number;
}

export function cursorAt(c: BuildCursor, at: number): CursorFrame {
  const ms = Math.max(0, Number.isFinite(at) ? at : 0);
  const seg = c.segments.find((s) => ms < s.end) ?? c.segments.at(-1)!;
  const t = clamp((ms - seg.start) / Math.max(1, seg.end - seg.start), 0, 1);
  switch (seg.kind) {
    case "path": {
      const k = clamp(
        Math.floor((ms - seg.start) / seg.stepMs),
        0,
        seg.points.length - 1,
      );
      const a = seg.points[k]!;
      const b = seg.points[Math.min(seg.points.length - 1, k + 1)]!;
      const f = clamp((ms - seg.start - k * seg.stepMs) / seg.stepMs, 0, 1);
      // The heading looks a few samples ahead, so a turn reads smoothly.
      const ahead = seg.points[Math.min(seg.points.length - 1, k + 3)]!;
      const behind = seg.points[Math.max(0, k - 1)]!;
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        rotation: turn(headingOf(ahead.x - behind.x, ahead.y - behind.y)),
        shape: "arrow",
        press: 0,
      };
    }
    case "move": {
      const e = easeInOut(t);
      const p = bezier(seg.from, seg.ctrl, seg.to, e);
      const q = bezier(seg.from, seg.ctrl, seg.to, Math.min(1, e + 0.03));
      // Turned toward where it goes, straightening as it lands; it becomes the tool just before.
      const settle = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      return {
        ...p,
        rotation: turn(headingOf(q.x - p.x, q.y - p.y)) * settle,
        shape: t > 0.82 ? seg.shape : "arrow",
        press: 0,
      };
    }
    case "drag": {
      const e = seg.shape === "ibeam" ? t : easeInOut(t);
      return {
        x: seg.from.x + (seg.to.x - seg.from.x) * e,
        y: seg.from.y + (seg.to.y - seg.from.y) * e,
        rotation: 0,
        shape: seg.shape,
        press: 1,
      };
    }
    case "hold": {
      const s = (ms / 1000) * 2.1 + c.sway;
      return {
        x: seg.at.x + Math.sin(s) * 1.5,
        y: seg.at.y + Math.cos(s * 1.3) * 1.2,
        rotation: 0,
        shape: seg.shape,
        press: 0,
      };
    }
    case "leave": {
      const e = easeInOut(t) * 0.5 + t * 0.5;
      const p = bezier(seg.from, seg.ctrl, seg.to, e);
      const q = bezier(seg.from, seg.ctrl, seg.to, Math.min(1, e + 0.03));
      return {
        ...p,
        rotation: turn(headingOf(q.x - p.x, q.y - p.y)),
        shape: "arrow",
        press: 0,
      };
    }
  }
}

export interface ElementFrame {
  visible: boolean;
  /** The box drawn so far. */
  box: { x: number; y: number; w: number; h: number };
  /** rect/image: 0 while grey, 1 once it has its colour / picture. */
  filled: number;
  /** text: characters typed so far; caret shown while typing. */
  typed: number;
  caret: boolean;
  /** Outline, corner handles and badge in the builder's colour. */
  selected: boolean;
  /** Being dragged open right now (the dotted lines out to the rulers show only then). */
  drawing: boolean;
  /** Taken but not started: a dashed outline in the builder's colour. */
  claimed: boolean;
  /** Ticked by the reviewer (0..1, the tick pops in). */
  checked: number;
  guides: ElementTiming["guides"];
}

export function elementAt(e: ElementTiming, ms: number): ElementFrame {
  const el = e.element;
  const none = {
    visible: false,
    box: { x: el.x, y: el.y, w: 0, h: 0 },
    filled: 0,
    typed: 0,
    caret: false,
    selected: false,
    drawing: false,
    claimed: false,
    checked: 0,
    guides: [],
  };
  if (ms < e.drawStart) return { ...none, claimed: ms >= e.claimAt + 120 };
  const d = clamp(
    (ms - e.drawStart) / Math.max(1, e.drawEnd - e.drawStart),
    0,
    1,
  );
  const grow = el.kind === "text" ? easeOut(d) : easeInOut(d);
  const box =
    el.kind === "text"
      ? { x: el.x, y: el.y, w: el.w * grow, h: el.h }
      : { x: el.x, y: el.y, w: el.w * grow, h: el.h * grow };
  const chars = (el.text ?? "").length;
  const typed =
    el.kind === "text"
      ? Math.round(
          chars *
            clamp(
              (ms - e.typeStart) / Math.max(1, e.typeEnd - e.typeStart),
              0,
              1,
            ),
        )
      : 0;
  return {
    visible: true,
    box,
    filled: el.kind === "text" ? 1 : clamp((ms - e.drawEnd - 150) / 380, 0, 1),
    typed: ms < e.typeStart ? 0 : typed,
    caret: el.kind === "text" && ms >= e.typeStart && ms < e.selectedUntil,
    selected: ms < e.selectedUntil,
    drawing: ms < e.drawEnd + 150,
    claimed: false,
    checked: e.review ? clamp((ms - e.review.checkAt) / 220, 0, 1) : 0,
    guides: ms >= e.drawEnd && ms < e.drawEnd + 520 ? e.guides : [],
  };
}

/** How many elements are built at `ms`, and the cursors busy most recently (for the status bar). */
export function buildProgress(
  plan: SwarmBuildPlan,
  ms: number,
): { built: number; recent: number[] } {
  const built = plan.elements.filter((e) => e.doneAt <= ms).length;
  const recent = [...plan.elements]
    .filter((e) => e.drawStart <= ms)
    .sort((a, b) => b.drawStart - a.drawStart)
    .map((e) => e.cursor)
    .filter((c, i, all) => all.indexOf(c) === i)
    .slice(0, 5);
  return { built, recent };
}

export type CursorRole = "layout" | "copy" | "review";

/** What a cursor is doing at `ms` (its tag shows it), or null while it only flies or waits. */
export function cursorRole(
  plan: SwarmBuildPlan,
  cursor: number,
  ms: number,
): CursorRole | null {
  for (const t of plan.elements) {
    if (t.cursor === cursor && ms >= t.claimAt && ms < t.doneAt + 200)
      return t.element.kind === "text" ? "copy" : "layout";
    if (
      t.review?.cursor === cursor &&
      ms >= t.review.arriveAt - 150 &&
      ms < t.review.checkAt + 150
    )
      return "review";
  }
  return null;
}

export type PartStage =
  "queued" | "claimed" | "drawing" | "typing" | "filling" | "review" | "done";

/**
 * How far one part is at `ms`, for the progress panel: taken 0–10%, drawn up to 60% (a box with no words up to 85%),
 * typed up to 90%, coloured/filled, then checked up to 100%.
 */
export function partProgress(
  e: ElementTiming,
  ms: number,
): { stage: PartStage; percent: number } {
  const span = (from: number, to: number) =>
    clamp((ms - from) / Math.max(1, to - from), 0, 1);
  const text = e.element.kind === "text";
  if (ms < e.claimAt) return { stage: "queued", percent: 0 };
  if (ms < e.drawStart)
    return { stage: "claimed", percent: 10 * span(e.claimAt, e.drawStart) };
  const drawnTo = text ? 30 : 85;
  if (ms < e.drawEnd)
    return {
      stage: "drawing",
      percent: 10 + (drawnTo - 10) * span(e.drawStart, e.drawEnd),
    };
  if (text && ms < e.typeEnd)
    return { stage: "typing", percent: 30 + 60 * span(e.typeStart, e.typeEnd) };
  const filledAt = text ? e.typeEnd : e.drawEnd + 530;
  if (!text && ms < filledAt)
    return { stage: "filling", percent: 85 + 5 * span(e.drawEnd, filledAt) };
  if (!e.review) return { stage: "done", percent: 100 };
  if (ms < e.review.checkAt)
    return {
      stage: "review",
      percent:
        90 +
        10 *
          span(Math.max(filledAt, e.review.arriveAt - 400), e.review.checkAt),
    };
  return { stage: "done", percent: 100 };
}
