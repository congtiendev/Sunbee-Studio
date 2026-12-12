import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import type { CursorShape } from "@shared/swarm-build";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { Fragment, useEffect, useRef, useState } from "react";
import { StageFinale } from "./stage-finale";

/** The size of a cursor's arrow, in screen pixels. */
const ARROW_PX = 22;
/** How fast a cursor closes on its target each frame (0–1). */
const GLIDE = 0.16;
/** An activity never shows fewer cursors than this: the agents at work, and helpers going round with them. */
export const MIN_CREW = 3;
/** …and never more, however big the job: past this a screen is only a swarm. */
export const MAX_CREW = 10;

/**
 * How many cursors an activity of this size deserves: the least (MIN_CREW) for a small job, one more each time the
 * work doubles — `units` is how much there is to do (scenes to plan, pictures to check, passages to analyse…) and
 * `perCursor` how much one cursor is a fair share of for that kind of job (a heavy job: few units each).
 * At 4 units a cursor: up to 11 units → 3; 12 → 4; 36 → 5; 84 → 6; 180 → 7; 372 → 8; capped at MAX_CREW.
 */
export function crewSize(units: number, perCursor = 4): number {
  const share = Math.max(0, units) / Math.max(1, perCursor);
  return Math.min(MAX_CREW, MIN_CREW + Math.floor(Math.log2(1 + share / 3)));
}
/** How fast a helper closes on where its move takes it, and how many positions a light trail keeps. */
const HELPER_GLIDE = 0.14;
const TRAIL_LENGTH = 26;
/**
 * The helpers' jobs, in the order they join an activity: each has its own (named for it, in English) and works in its
 * own part of the view — they never go round in a flock.
 */
const HELPERS = ["Indexer", "Validator", "Parser", "Profiler", "Sampler", "Auditor", "Linker", "Cacher", "Tracer"];
/** What a helper can be seen doing on a thing of the view, and the word its tag shows meanwhile. */
type HelperMove = "scan" | "click" | "select" | "type" | "hover" | "zigzag" | "lasso" | "double" | "drag" | "flick";
const MOVE_WORD: Record<HelperMove, string> = {
  scan: "scanning",
  click: "checking",
  select: "selecting",
  type: "annotating",
  hover: "inspecting",
  zigzag: "reading",
  lasso: "circling",
  double: "opening",
  drag: "dragging",
  flick: "comparing",
};
const MOVE_MS: Record<HelperMove, number> = {
  scan: 1500,
  click: 1100,
  select: 1500,
  type: 1700,
  hover: 1100,
  zigzag: 2100,
  lasso: 1600,
  double: 1100,
  drag: 1500,
  flick: 1700,
};
const HELPER_MOVES: HelperMove[] = ["scan", "click", "select", "type", "hover", "zigzag", "lasso", "double", "drag", "flick", "scan", "click"];
/** A working agent's own small moves while its job runs, one after the other (see `busyMove`). */
const BUSY_CYCLE_S = 2.6;
/** The things of a view a helper may work on (anything with content: text, pictures, controls, rows). */
const SPOTS =
  "button, a, img, video, canvas, input, textarea, li, p, h1, h2, h3, h4, td, figure, [role=row], [role=listitem], [data-slot=card]";

/** A helper's current move: on what, which, and when it started / ends. */
interface HelperState {
  el: Element | null;
  move: HelperMove;
  start: number;
  until: number;
  /** Where it was when the move began (a select drags from there). */
  wander?: { x: number; y: number };
}

/**
 * One agent of a live view: a named cursor that stands for a job the AI is REALLY doing right now (reading the
 * sources, writing, measuring, one passage being analysed…). It is only here while that job is under way, and it sits
 * on the thing the job works on: the end of the text being typed, the scene being written, the step being done.
 */
export interface LiveAgent {
  id: string;
  /** Its name: the job it does, in English ("Reader", "Writer"…), shown in the tag beside the cursor. */
  name: string;
  /** Index into the team's colours. */
  member: number;
  /** Where it stands: the first of these (CSS selectors inside the view) that exists. */
  targets: string[];
  /** With several matches of a target, walk through them one after the other (an agent reading a list). */
  walk?: boolean;
  shape?: CursorShape;
  /** A thing it drags (a CSS selector among `targets`): while it is there, the cursor holds it — no lag, no sway. */
  holds?: string;
  /**
   * Things it glances at between the moves of its real job (CSS selectors): every few seconds it drifts to one of
   * them that is on screen, rests there a moment, clicks it once, and goes back to work. Only for looks — nothing is
   * pressed and nothing changes; a view with long waits uses it so the cursors never stand dead still.
   */
  roam?: string[];
}

/** An agent's current glance (see `LiveAgent.roam`). */
interface Glance {
  el: Element | null;
  /** When the glance ends / the next one starts / the click lands (stamps). */
  until: number;
  next: number;
  clickAt: number;
}

interface Placed {
  x: number;
  y: number;
  opacity: number;
  member: number;
  name: string;
  shape?: CursorShape;
  /** 1 at the moment of a click, back to 0 a beat later. */
  press: number;
  /** A helper (a job of its own beside the real ones): left out of the finale. */
  helper?: boolean;
  /** What it is doing now, shown in its tag ("Validator · checking"). */
  verb?: string;
  /** The box it is selecting, while it drags one. */
  select?: { x: number; y: number; w: number; h: number };
  /** Where it has just been (oldest first): drawn as a fading light behind it. */
  trail: { x: number; y: number }[];
}

/**
 * The cursors of a live view, drawn over it. Each glides to where its job is (measured from the page every frame, so
 * it follows text that grows, lists that scroll and panels that resize) and rests a little between moves. Nothing here
 * is staged: no agent shows without a job, and a job is only reported by the server.
 */
export function LiveCursors({
  agents,
  crew = MIN_CREW,
  finale,
}: {
  agents: LiveAgent[];
  /** How many cursors the activity shows in all (see `crewSize`): the agents at work and helpers filling up to it. */
  crew?: number;
  /** The work is over: the team gathers where the cursors stood, circles the middle while `text` shows, then leaves. */
  finale?: { text: string; team: { name: string; member: number }[]; onDone: () => void } | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(agents);
  const placed = useRef(new Map<string, Placed>());
  const glances = useRef(new Map<string, Glance>());
  const helperStates = useRef(new Map<string, HelperState>());
  const spots = useRef<{ at: number; list: Element[] }>({ at: -1e9, list: [] });
  const crewRef = useRef(crew);
  const [drawn, setDrawn] = useState<(Placed & { id: string })[]>([]);

  useEffect(() => {
    latest.current = agents;
    crewRef.current = crew;
  }, [agents, crew]);

  useEffect(() => {
    let frame = 0;
    let last = 0;
    const loop = (stamp: number) => {
      frame = requestAnimationFrame(loop);
      const dragging = latest.current.some((a) => a.holds !== undefined && root.current?.parentElement?.querySelector(a.holds));
      if (!dragging && stamp - last < 33) return;
      last = stamp;
      const overlay = root.current;
      const view = overlay?.parentElement;
      if (!overlay || !view) return;
      const base = overlay.getBoundingClientRect();
      const live = new Set<string>();
      for (const agent of latest.current) {
        live.add(agent.id);
        const glance = glanceOf(view, agent, base, stamp, glances.current);
        const spot = glance?.point ?? targetOf(view, agent, base, stamp);
        // While its job waits (nothing to glance at), it works the spot: every few seconds a short pass along it, as
        // if reading or checking, then back — never off to another agent's work.
        const busy = !glance && agent.holds === undefined ? busyMove(stamp, agent.member, !agent.walk) : null;
        const point = spot
          ? { x: Math.min(base.width - 10, Math.max(10, spot.x + (busy?.dx ?? 0))), y: Math.max(10, spot.y + (busy?.dy ?? 0)) }
          : null;
        const now = placed.current.get(agent.id);
        const holding = agent.holds !== undefined && view.querySelector(agent.holds) !== null;
        const wobble = holding ? 0 : Math.sin(stamp / 420 + agent.member) * 2.5;
        const glide = holding ? 1 : GLIDE;
        if (!point) {
          if (now) now.opacity = Math.max(0, now.opacity - 0.12);
          continue;
        }
        if (!now) {
          placed.current.set(agent.id, {
            x: point.x,
            y: point.y,
            opacity: 0,
            member: agent.member,
            name: agent.name,
            shape: agent.shape,
            press: 0,
            trail: [],
          });
          continue;
        }
        now.x += (point.x - now.x) * glide;
        now.y += (point.y + wobble - now.y) * glide;
        now.opacity = Math.min(1, now.opacity + 0.12);
        now.name = agent.name;
        now.member = agent.member;
        now.shape = agent.shape;
        now.press = glance?.press ?? busy?.press ?? 0;
      }
      // Helpers: an activity with fewer cursors than its crew gets some more, each with a job of its own in its own strip
      // of the view (left to right), going from thing to thing there — scanning a line, checking a control, selecting a
      // block, annotating, looking over — so a wait never looks like a flock circling one arrow. They only show while
      // real work is under way.
      const owners = latest.current.filter((a) => (placed.current.get(a.id)?.opacity ?? 0) > 0.2);
      const missing = owners.length === 0 ? 0 : Math.max(0, Math.min(MAX_CREW, Math.max(MIN_CREW, crewRef.current)) - latest.current.length);
      if (missing > 0 && stamp - spots.current.at > 1000) {
        spots.current = {
          at: stamp,
          list: [...view.querySelectorAll(SPOTS)].filter((el) => {
            if (overlay.contains(el)) return false;
            const r = el.getBoundingClientRect();
            return r.width * r.height >= 400 && pointOn(el, base) !== null;
          }),
        };
      }
      const busy = new Set<Element>();
      for (const h of helperStates.current.values()) if (h.el) busy.add(h.el);
      for (let j = 0; j < missing; j++) {
        const id = `helper~${j}`;
        live.add(id);
        const zone = { from: (j / missing) * base.width, to: ((j + 1) / missing) * base.width };
        let h = helperStates.current.get(id);
        if (!h || stamp >= h.until || (h.el && !h.el.isConnected)) {
          if (h?.el) busy.delete(h.el);
          const inZone = spots.current.list.filter((el) => {
            if (busy.has(el)) return false;
            const r = el.getBoundingClientRect();
            const cx = r.left + r.width / 2 - base.left;
            return cx >= zone.from && cx < zone.to;
          });
          const pool = inZone.length ? inZone : spots.current.list.filter((el) => !busy.has(el));
          const el = pool[Math.floor(Math.random() * pool.length)] ?? null;
          const move = HELPER_MOVES[Math.floor(Math.random() * HELPER_MOVES.length)]!;
          const mate = placed.current.get(id);
          h = {
            el,
            move,
            start: stamp,
            until: stamp + MOVE_MS[move] + Math.random() * 900,
            wander: mate ? { x: mate.x, y: mate.y } : undefined,
          };
          helperStates.current.set(id, h);
          if (el) busy.add(el);
        }
        const p = Math.min(1, (stamp - h.start) / (h.until - h.start));
        const r = h.el?.getBoundingClientRect();
        const box = r
          ? {
              x: Math.max(4, r.left - base.left),
              y: Math.max(4, r.top - base.top),
              w: Math.max(12, Math.min(r.width, base.width - 8)),
              h: Math.max(12, Math.min(r.height, base.height - 8)),
            }
          : { x: zone.from + 20, y: base.height * 0.3, w: Math.max(40, zone.to - zone.from - 40), h: base.height * 0.4 };
        const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        // Where the move takes it now (it first travels there, then does it).
        const work = Math.max(0, Math.min(1, (p - 0.2) / 0.7));
        let goal: { x: number; y: number };
        let shape: CursorShape | undefined;
        let press = 0;
        let select: Placed["select"];
        switch (h.move) {
          case "scan":
            goal = { x: box.x + 8 + (box.w - 16) * ease(work), y: box.y + Math.min(box.h / 2, 18) };
            break;
          case "click":
            goal = { x: box.x + Math.min(40, box.w / 3), y: box.y + Math.min(24, box.h / 2) };
            press = p > 0.55 && p < 0.62 ? 1 : 0;
            break;
          case "select": {
            const from = { x: box.x + 4, y: box.y + 4 };
            const to = { x: box.x + box.w * 0.85, y: box.y + Math.min(box.h, 140) * 0.9 };
            goal = { x: from.x + (to.x - from.x) * ease(work), y: from.y + (to.y - from.y) * ease(work) };
            shape = "cross";
            if (work > 0 && p < 0.95) select = { x: from.x, y: from.y, w: goal.x - from.x, h: goal.y - from.y };
            break;
          }
          case "type":
            goal = { x: box.x + 12 + Math.min(180, box.w - 24) * work, y: box.y + Math.min(20, box.h / 2) };
            shape = "ibeam";
            break;
          case "zigzag": {
            // Reads three lines: left to right, a quick hop back and down, again.
            const lines = 3;
            const at = Math.min(lines - 1e-6, work * lines);
            const line = Math.floor(at);
            const along = at - line;
            const reading = Math.min(1, along / 0.8);
            const lineH = Math.min(22, Math.max(10, box.h / (lines + 1)));
            goal = {
              x: box.x + 8 + (Math.min(box.w, 320) - 16) * (along < 0.8 ? ease(reading) : 1 - (along - 0.8) / 0.2),
              y: box.y + 10 + lineH * (line + (along >= 0.8 ? (along - 0.8) / 0.2 : 0)),
            };
            shape = "ibeam";
            break;
          }
          case "lasso": {
            const a = work * Math.PI * 2.2 - Math.PI / 2;
            const rx = Math.min(box.w / 2, 120) + 8;
            const ry = Math.min(box.h / 2, 60) + 8;
            const cx = box.x + Math.min(box.w / 2, 120);
            const cy = box.y + Math.min(box.h / 2, 60);
            goal = work > 0 ? { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry } : { x: cx, y: box.y };
            break;
          }
          case "double":
            goal = { x: box.x + Math.min(48, box.w / 2), y: box.y + Math.min(22, box.h / 2) };
            press = (p > 0.5 && p < 0.56) || (p > 0.62 && p < 0.68) ? 1 : 0;
            break;
          case "drag": {
            // Picks it up, carries it a little to the side and puts it back where it was.
            const start = { x: box.x + Math.min(30, box.w / 3), y: box.y + Math.min(18, box.h / 2) };
            const out = work < 0.5 ? ease(work * 2) : 1 - ease((work - 0.5) * 2);
            goal = { x: start.x + 70 * out, y: start.y + 24 * out };
            press = work > 0 && work < 1 ? 1 : 0;
            break;
          }
          case "flick": {
            // Looks at three places of it in turn, quick hops between them.
            const spots3 = [
              { x: box.x + box.w * 0.15, y: box.y + Math.min(box.h * 0.3, 30) },
              { x: box.x + box.w * 0.8, y: box.y + Math.min(box.h * 0.5, 60) },
              { x: box.x + box.w * 0.45, y: box.y + Math.min(box.h * 0.8, 90) },
            ];
            const k = Math.min(2, Math.floor(work * 3));
            goal = spots3[k]!;
            press = work > 0 && (work * 3) % 1 > 0.7 && (work * 3) % 1 < 0.78 ? 1 : 0;
            break;
          }
          default:
            goal = {
              x: box.x + box.w / 2 + Math.sin(stamp / 500 + j) * 10,
              y: box.y + Math.min(box.h / 2, 40) + Math.cos(stamp / 640 + j) * 6,
            };
        }
        goal = { x: Math.min(base.width - 10, Math.max(10, goal.x)), y: Math.min(base.height - 10, Math.max(10, goal.y)) };
        const mate = placed.current.get(id);
        if (!mate) {
          // It comes in from its own side of the view, not from where the others are.
          placed.current.set(id, {
            x: j % 2 ? base.width + 30 : -30,
            y: goal.y,
            opacity: 0,
            member: (owners[0]?.member ?? 0) + 2 + j,
            name: HELPERS[j % HELPERS.length]!,
            press: 0,
            helper: true,
            trail: [],
          });
          continue;
        }
        mate.x += (goal.x - mate.x) * HELPER_GLIDE;
        mate.y += (goal.y - mate.y) * HELPER_GLIDE;
        mate.opacity = Math.min(0.95, mate.opacity + 0.08);
        mate.press = press;
        mate.shape = shape;
        mate.verb = MOVE_WORD[h.move];
        mate.select = select;
      }
      for (const id of [...helperStates.current.keys()]) if (!live.has(id)) helperStates.current.delete(id);
      // A job that is over: its cursor fades out where it stood, then goes.
      for (const [id, now] of placed.current) {
        if (live.has(id)) continue;
        now.opacity -= 0.1;
        if (now.opacity <= 0) placed.current.delete(id);
      }
      for (const now of placed.current.values()) {
        now.trail.push({ x: now.x, y: now.y });
        if (now.trail.length > TRAIL_LENGTH) now.trail.shift();
      }
      setDrawn([...placed.current].map(([id, p]) => ({ ...p, id, trail: [...p.trail] })));
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={root}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {finale && (
        <StageFinale
          from={drawn.filter((p) => p.opacity > 0.3 && !p.helper).map(({ name, member, x, y }) => ({ name, member, x, y }))}
          team={finale.team}
          text={finale.text}
          onDone={finale.onDone}
        />
      )}
      {!finale && (
        <svg className="absolute inset-0 size-full overflow-visible" aria-hidden>
          {drawn.map((p) => {
            const color = SWARM_COLORS[p.member % SWARM_COLORS.length]!;
            // The light a cursor leaves: thin and faint at its old end, thicker and brighter at the cursor.
            return p.trail.slice(1).map((point, i, rest) => {
              const from = p.trail[i]!;
              const k = (i + 1) / rest.length;
              return (
                <line
                  key={`${p.id}-${i}`}
                  x1={from.x}
                  y1={from.y}
                  x2={point.x}
                  y2={point.y}
                  stroke={color}
                  strokeWidth={1 + 5 * k}
                  strokeLinecap="round"
                  opacity={0.75 * k * k * p.opacity}
                />
              );
            });
          })}
        </svg>
      )}
      {!finale && drawn.map((p) => {
        const color = SWARM_COLORS[p.member % SWARM_COLORS.length]!;
        return (
          <Fragment key={p.id}>
            {p.select && (
              <span
                className="absolute rounded-[3px]"
                style={{
                  left: Math.min(p.select.x, p.select.x + p.select.w),
                  top: Math.min(p.select.y, p.select.y + p.select.h),
                  width: Math.abs(p.select.w),
                  height: Math.abs(p.select.h),
                  border: `1.5px dashed ${color}`,
                  background: `${color}1A`,
                  opacity: p.opacity,
                }}
              />
            )}
            {p.press > 0 && (
              <span
                className="absolute rounded-full"
                style={{
                  left: p.x - 13,
                  top: p.y - 13,
                  width: 26,
                  height: 26,
                  border: `2px solid ${color}`,
                  opacity: 0.75 * p.opacity,
                }}
              />
            )}
            <SwarmCursor
              name={p.name}
              color={color}
              arrowPx={ARROW_PX}
              x={p.x}
              y={p.y}
              opacity={p.opacity}
              shape={p.shape}
              press={p.press}
              label={p.verb ? `${p.name} · ${p.verb}` : p.name}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

/** How long a glance rests on its thing before the click, and how long it lasts in all (ms). */
const GLANCE_CLICK_MS = 750;
const GLANCE_MIN_MS = 1300;
const GLANCE_SPAN_MS = 1200;
/** The quiet between two glances (ms). */
const QUIET_MIN_MS = 1300;
const QUIET_SPAN_MS = 2200;

/**
 * What a working agent does on its own spot between glances, so it never stands dead: one small move every
 * `BUSY_CYCLE_S` — a sweep along the line, a little circle, a click, reading two lines, a nudge — its own order from its
 * colour, so a team never moves in step. `wide`: it may sweep across (an agent walking a list keeps to small moves).
 */
function busyMove(stamp: number, member: number, wide: boolean): { dx: number; dy: number; press: number } {
  const t = stamp / 1000 + member * 1.7;
  const cycle = Math.floor(t / BUSY_CYCLE_S);
  const p = (t % BUSY_CYCLE_S) / BUSY_CYCLE_S;
  const kind = (cycle * 7 + member * 3) % 5;
  const bell = Math.sin(Math.min(1, p / 0.6) * Math.PI);
  switch (kind) {
    case 0:
      return { dx: (wide ? 80 : 26) * bell, dy: 0, press: 0 };
    case 1: {
      const a = Math.min(1, p / 0.7) * Math.PI * 2;
      return { dx: Math.sin(a) * 14, dy: (1 - Math.cos(a)) * 9, press: 0 };
    }
    case 2:
      return { dx: 4, dy: 3, press: p > 0.35 && p < 0.42 ? 1 : 0 };
    case 3: {
      const line = p < 0.5 ? 0 : 1;
      const along = (p % 0.5) / 0.5;
      return { dx: (wide ? 60 : 22) * Math.sin(along * Math.PI * 0.5), dy: line * 16, press: 0 };
    }
    default:
      return { dx: Math.sin(t * 9) * 3, dy: Math.cos(t * 7) * 2, press: 0 };
  }
}
/** How long the click squeezes the cursor (ms). */
const CLICK_MS = 190;

/**
 * A glance of `agent` (see `LiveAgent.roam`): where it is looking now, and whether it is clicking. Null while it works
 * — and always for an agent with nothing to glance at. The state of each agent's glance lives in `memory`.
 */
function glanceOf(
  view: HTMLElement,
  agent: LiveAgent,
  base: DOMRect,
  stamp: number,
  memory: Map<string, Glance>,
): { point: { x: number; y: number }; press: number } | null {
  if (!agent.roam || agent.roam.length === 0) return null;
  let g = memory.get(agent.id);
  if (!g) {
    // Each agent starts its first glance at its own time, so a team never looks round all at once.
    g = { el: null, until: 0, next: stamp + 900 + Math.random() * 2600, clickAt: 0 };
    memory.set(agent.id, g);
  }
  if (g.el && (stamp >= g.until || !g.el.isConnected)) {
    g.el = null;
    g.next = stamp + QUIET_MIN_MS + Math.random() * QUIET_SPAN_MS;
  }
  if (!g.el && stamp >= g.next) {
    const seen = agent.roam
      .flatMap((selector) => [...view.querySelectorAll(selector)])
      .filter((el) => pointOn(el, base) !== null);
    const pick = seen[Math.floor(Math.random() * seen.length)];
    if (pick) {
      g.el = pick;
      g.until = stamp + GLANCE_MIN_MS + Math.random() * GLANCE_SPAN_MS;
      g.clickAt = stamp + GLANCE_CLICK_MS;
    } else g.next = stamp + 1200;
  }
  if (!g.el) return null;
  const point = pointOn(g.el, base);
  if (!point) {
    g.el = null;
    g.next = stamp + 1200;
    return null;
  }
  return { point, press: stamp >= g.clickAt && stamp < g.clickAt + CLICK_MS ? 1 : 0 };
}

/** A spot on `el`, in the overlay's own pixels; null when it is not on screen. */
function pointOn(el: Element, base: DOMRect): { x: number; y: number } | null {
  const rect = el.getBoundingClientRect();
  const x = rect.left - base.left;
  const y = rect.top - base.top;
  const inside =
    (rect.width > 0 || rect.height > 0) &&
    rect.bottom > base.top &&
    rect.top < base.bottom &&
    rect.right > base.left &&
    rect.left < base.right;
  if (!inside) return null;
  // A caret or a point: its own spot. A card or a panel: a little inside it, near its text.
  return rect.width < 8
    ? { x: x + rect.width / 2, y: y + rect.height / 2 }
    : {
        x: x + Math.min(36, rect.width / 3),
        y: y + Math.min(30, rect.height / 2),
      };
}

/** Where `agent` stands, in the overlay's own pixels; null when what it works on is not on screen. */
function targetOf(
  view: HTMLElement,
  agent: LiveAgent,
  base: DOMRect,
  stamp: number,
): { x: number; y: number } | null {
  for (const selector of agent.targets) {
    const found = [...view.querySelectorAll(selector)];
    if (found.length === 0) continue;
    const el = agent.walk
      ? found[Math.floor(stamp / 1500) % found.length]!
      : found[found.length - 1]!;
    return pointOn(el, base);
  }
  return null;
}
