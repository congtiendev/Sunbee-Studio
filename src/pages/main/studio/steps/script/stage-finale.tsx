import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { useEffect, useRef, useState } from "react";

const ARROW_PX = 22;
const GATHER_MS = 800;
const CIRCLE_MS = 1500;
const LEAVE_MS = 600;
const END_MS = GATHER_MS + CIRCLE_MS + LEAVE_MS + 150;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** A cursor where it stood when the work ended (in the overlay's pixels). */
export interface FinaleStart {
  name: string;
  member: number;
  x: number;
  y: number;
}

interface Drawn {
  name: string;
  member: number;
  x: number;
  y: number;
  opacity: number;
}

/**
 * The end of a live stage of step 1, as at the end of step 3's build: the whole team gathers in the middle — the
 * cursors that were at work from where they stood, the others flying in — circles it while `text` shows, then each
 * flies off the screen. `onDone` comes when the last one is gone.
 */
export function StageFinale({
  from,
  team,
  text,
  onDone,
}: {
  from: FinaleStart[];
  /** The stage's whole team, in order; members not in `from` fly in from the edges. */
  team: { name: string; member: number }[];
  text: string;
  onDone: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  // Where everyone starts is read once: the finale is not re-planned while it plays.
  const [starts] = useState(() => {
    const byName = new Map(from.map((c) => [c.name, c]));
    const names = new Set(team.map((m) => m.name));
    return [...from.filter((c) => !names.has(c.name)), ...team.map((m) => byName.get(m.name) ?? { ...m, x: Number.NaN, y: Number.NaN })];
  });
  const [frame, setFrame] = useState<{ cursors: Drawn[]; badge: number; dim: number }>({ cursors: [], badge: 0, dim: 0 });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const began = performance.now();
    let raf = 0;
    let finished = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const el = root.current;
      if (!el) return;
      const ms = now - began;
      const { width: w, height: h } = el.getBoundingClientRect();
      const mid = { x: w / 2, y: h / 2 };
      const n = starts.length;
      const rx = Math.min(190, w * 0.16);
      const ry = Math.min(120, h * 0.14);
      const ring = (i: number, sec: number) => {
        const angle = (i / n) * Math.PI * 2 + sec * 2.4;
        const r = i % 2 ? 1 : 0.8;
        return { x: mid.x + Math.cos(angle) * rx * r, y: mid.y + Math.sin(angle) * ry * r };
      };
      const cursors = starts.map((c, i): Drawn => {
        // A member who was not at work comes in from beyond the edge, on its own side of the ring.
        const away = Number.isNaN(c.x);
        const side = (i / n) * Math.PI * 2;
        const start = away ? { x: mid.x + Math.cos(side) * w * 0.7, y: mid.y + Math.sin(side) * h * 0.7 } : { x: c.x, y: c.y };
        if (ms < GATHER_MS) {
          const k = ease(clamp01(ms / GATHER_MS));
          const to = ring(i, 0);
          return { name: c.name, member: c.member, x: lerp(start.x, to.x, k), y: lerp(start.y, to.y, k) - Math.sin(Math.PI * k) * 24, opacity: away ? clamp01(k * 2) : 1 };
        }
        const circled = Math.min(ms - GATHER_MS, CIRCLE_MS);
        const at = ring(i, circled / 1000);
        const leaveAt = GATHER_MS + CIRCLE_MS + i * 40;
        if (ms < leaveAt) return { name: c.name, member: c.member, ...at, opacity: 1 };
        const k = ease(clamp01((ms - leaveAt) / LEAVE_MS));
        const angle = Math.atan2(at.y - mid.y, at.x - mid.x);
        const out = { x: mid.x + Math.cos(angle) * w * 0.8, y: mid.y + Math.sin(angle) * h * 0.8 };
        return { name: c.name, member: c.member, x: lerp(at.x, out.x, k), y: lerp(at.y, out.y, k), opacity: 1 - k };
      });
      const shownFor = ms - GATHER_MS * 0.7;
      const left = GATHER_MS + CIRCLE_MS + LEAVE_MS * 0.6 - ms;
      const badge = Math.min(clamp01(shownFor / 300), clamp01(left / 350));
      setFrame({ cursors, badge, dim: Math.min(clamp01(ms / 400), clamp01((END_MS - ms) / 400)) });
      if (!finished && ms >= END_MS) {
        finished = true;
        done.current();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [starts]);

  return (
    <div ref={root} aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ background: `rgba(0,0,0,${0.35 * frame.dim})` }}>
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className="flex items-center gap-2.5 rounded-[10px] px-[18px] py-2.5 text-[17px] font-bold text-white shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
          style={{ background: "rgba(36,128,56,0.95)", opacity: frame.badge, transform: `scale(${0.85 + 0.15 * frame.badge})` }}
        >
          <svg width={18} height={18} viewBox="0 0 12 12" fill="none" aria-hidden>
            <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {text}
        </span>
      </div>
      {frame.cursors.map((c, i) => (
        <SwarmCursor key={`${c.name}-${i}`} name={c.name} color={SWARM_COLORS[c.member % SWARM_COLORS.length]!} arrowPx={ARROW_PX} x={c.x} y={c.y} opacity={c.opacity} label={c.name} />
      ))}
    </div>
  );
}
