import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { useEffect, useMemo, useRef, useState } from "react";

/** The most cursors that work at the same time. */
const MAX_AGENTS = 4;
/** About how long the whole assembly lasts. */
const TOTAL_MS = 4200;
/** More paragraphs than this are taken in groups, so a long script is still a few seconds. */
const MAX_PIECES = 40;
const CARD_W = 230;
const ARROW_PX = 22;

/** The script cut into the pieces that get dragged, each with the line break that follows it. */
export interface Group {
  body: string;
  sep: string;
}

export function groupsOf(text: string): Group[] {
  const parts = text.split(/(\n+)/);
  const paras: string[] = [];
  const seps: string[] = [];
  parts.forEach((part, k) => (k % 2 === 0 ? paras : seps).push(part));
  const size = Math.max(1, Math.ceil(paras.length / MAX_PIECES));
  const groups: Group[] = [];
  for (let a = 0; a < paras.length; a += size) {
    const end = Math.min(a + size, paras.length);
    let body = paras[a]!;
    for (let b = a + 1; b < end; b++) body += seps[b - 1]! + paras[b]!;
    groups.push({ body, sep: seps[end - 1] ?? "" });
  }
  return groups;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) =>
  v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** A steady pseudo-random number in 0–1 for piece `i` and purpose `n`. */
const noise = (i: number, n: number) => {
  const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

interface Piece {
  /** Index of its group in the text. */
  group: number;
  text: string;
  agent: number;
  startMs: number;
  travelMs: number;
  /** Where it lies in the tray (0–1 across the free space) and how it is turned. */
  trayX: number;
  trayY: number;
  rot: number;
}

interface Frame {
  cards: {
    group: number;
    x: number;
    y: number;
    w: number;
    rot: number;
    opacity: number;
    agent: number;
    text: string;
  }[];
  cursors: { id: number; x: number; y: number; opacity: number }[];
  landed: boolean[];
}

/**
 * The script as it arrives: its own paragraphs lie in a tray on the left and a few cursors drag them, one after
 * another, onto the page on the right where each one belongs — then the page is the finished script. Nothing here is
 * made up: the cards are the script's real paragraphs, and the page is laid out exactly like the script view, so when
 * it ends nothing moves.
 */
export function ScriptAssembly({
  text,
  onDone,
}: {
  text: string;
  onDone: () => void;
}) {
  const t = useTranslations("videoStudio.script");
  const groups = useMemo(() => groupsOf(text), [text]);
  const plan = useMemo(() => {
    const real = groups
      .map((g, group) => ({ g, group }))
      .filter(({ g }) => g.body.trim().length > 0);
    const agents = Math.min(MAX_AGENTS, Math.max(1, real.length));
    const rounds = Math.ceil(real.length / agents);
    const unit = Math.max(260, Math.min(900, TOTAL_MS / rounds));
    const pieces: Piece[] = real.map(({ g, group }, k) => ({
      group,
      text: g.body.trim(),
      agent: k % agents,
      startMs: Math.floor(k / agents) * unit + (k % agents) * 70,
      travelMs: unit * 0.72,
      trayX: noise(k, 1),
      trayY: noise(k, 2),
      rot: (noise(k, 3) - 0.5) * 16,
    }));
    const endMs =
      Math.max(0, ...pieces.map((p) => p.startMs + p.travelMs)) + 450;
    return { pieces, agents, unit, endMs };
  }, [groups]);

  const root = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLSpanElement | null)[]>([]);
  const [frame, setFrame] = useState<Frame>({
    cards: [],
    cursors: [],
    landed: [],
  });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const started = performance.now();
    let raf = 0;
    let finished = false;
    const scrolled = new Set<number>();

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const rootEl = root.current;
      const trayEl = tray.current;
      const docEl = doc.current;
      if (!rootEl || !trayEl || !docEl) return;
      const ms = now - started;
      const base = rootEl.getBoundingClientRect();
      const trayRect = trayEl.getBoundingClientRect();
      const docRect = docEl.getBoundingClientRect();

      const slotOf = (group: number) => {
        const el = slots.current[group];
        const rect = el?.getClientRects()[0] ?? el?.getBoundingClientRect();
        if (!rect) return null;
        return {
          x: rect.left - base.left,
          y: rect.top - base.top,
          w: Math.min(rect.width, docRect.width - 40),
        };
      };
      const trayPos = (p: Piece) => ({
        x:
          trayRect.left -
          base.left +
          14 +
          p.trayX * Math.max(0, trayRect.width - CARD_W - 28),
        y:
          trayRect.top -
          base.top +
          52 +
          p.trayY * Math.max(0, trayRect.height - 52 - 90),
      });

      const cards: Frame["cards"] = [];
      const landed: boolean[] = groups.map((g) => g.body.trim().length === 0);
      for (const p of plan.pieces) {
        const slot = slotOf(p.group);
        if (!slot) continue;
        const from = trayPos(p);
        const k = clamp01((ms - p.startMs) / p.travelMs);
        // Bring the page to the place where this piece lands, once, as it is picked up.
        if (ms >= p.startMs && !scrolled.has(p.group)) {
          scrolled.add(p.group);
          const top = slot.y - (docRect.top - base.top);
          if (top < 20 || top > docRect.height - 80)
            docEl.scrollTop += top - 60;
        }
        if (k >= 1) {
          landed[p.group] = true;
          const fade = clamp01(1 - (ms - p.startMs - p.travelMs) / 160);
          if (fade > 0)
            cards.push({
              group: p.group,
              x: slot.x,
              y: slot.y,
              w: slot.w,
              rot: 0,
              opacity: fade,
              agent: p.agent,
              text: p.text,
            });
          continue;
        }
        const e = ease(k);
        cards.push({
          group: p.group,
          x: lerp(from.x, slot.x, e),
          y: lerp(from.y, slot.y, e) - Math.sin(Math.PI * e) * 36,
          w: lerp(CARD_W, slot.w, e),
          rot: lerp(p.rot, 0, e),
          opacity: 1,
          agent: p.agent,
          text: p.text,
        });
      }

      // Each cursor: reaches for the next card in its row, holds it while it travels, then goes for the next.
      const cursors: Frame["cursors"] = [];
      const approach = plan.unit * 0.28;
      for (let a = 0; a < plan.agents; a++) {
        const mine = plan.pieces.filter((p) => p.agent === a);
        const upcoming = mine.findIndex((p) => ms < p.startMs + p.travelMs);
        const lastDone = mine[mine.length - 1];
        if (upcoming === -1) {
          const slot = lastDone ? slotOf(lastDone.group) : null;
          const fade = lastDone
            ? clamp01(1 - (ms - lastDone.startMs - lastDone.travelMs) / 300)
            : 0;
          if (slot && fade > 0)
            cursors.push({
              id: a,
              x: slot.x + 24,
              y: slot.y + 12,
              opacity: fade,
            });
          continue;
        }
        const q = mine[upcoming]!;
        const grab = (p: Piece) => {
          const pos = trayPos(p);
          return { x: pos.x + 26, y: pos.y + 12 };
        };
        if (ms >= q.startMs) {
          const card = cards.find((c) => c.group === q.group);
          if (card)
            cursors.push({ id: a, x: card.x + 26, y: card.y + 12, opacity: 1 });
          continue;
        }
        const before = upcoming > 0 ? mine[upcoming - 1]! : null;
        const startPoint = before
          ? (() => {
              const s = slotOf(before.group);
              return s ? { x: s.x + 26, y: s.y + 12 } : grab(q);
            })()
          : {
              x: trayRect.left - base.left + trayRect.width / 2,
              y: trayRect.top - base.top + 20,
            };
        const k = ease(clamp01((ms - (q.startMs - approach)) / approach));
        const target = grab(q);
        cursors.push({
          id: a,
          x: lerp(startPoint.x, target.x, k),
          y: lerp(startPoint.y, target.y, k),
          opacity: 1,
        });
      }

      setFrame({ cards, cursors, landed });
      if (!finished && ms >= plan.endMs) {
        finished = true;
        done.current();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [groups, plan]);

  return (
    <div
      ref={root}
      className="absolute inset-0 flex flex-col bg-white text-gray-800 dark:bg-gray-900 dark:text-white/90"
    >
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,15rem)_minmax(0,1fr)] gap-3 p-3">
        <div
          ref={tray}
          className="rounded-xl border border-dashed border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03]"
        >
          <p className="px-3.5 py-2 text-[13px] font-semibold">
            {t("assembly.trayTitle", { count: plan.pieces.length })}
          </p>
        </div>
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <header className="border-b border-gray-200 px-4 py-2 text-[13px] font-semibold dark:border-gray-800">
            {t("scriptLabel")}
          </header>
          <div
            ref={doc}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-gray-700 dark:text-gray-300"
          >
            {groups.map((g, k) => (
              <span key={k}>
                <span
                  ref={(el) => {
                    slots.current[k] = el;
                  }}
                  className="transition-opacity duration-200"
                  style={{ opacity: frame.landed[k] ? 1 : 0 }}
                >
                  {g.body}
                </span>
                {g.sep}
              </span>
            ))}
          </div>
        </section>
      </div>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {frame.cards.map((card) => (
          <div
            key={card.group}
            className="absolute line-clamp-3 rounded-lg border border-gray-200 bg-white p-2 text-xs text-gray-700 shadow-theme-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            style={{
              left: card.x,
              top: card.y,
              width: card.w,
              opacity: card.opacity,
              transform: `rotate(${card.rot}deg)`,
              borderLeft: `3px solid ${SWARM_COLORS[card.agent % SWARM_COLORS.length]}`,
            }}
          >
            {card.text}
          </div>
        ))}
        {frame.cursors.map((cursor) => (
          <SwarmCursor
            key={cursor.id}
            name="Assembler"
            color={SWARM_COLORS[cursor.id % SWARM_COLORS.length]!}
            arrowPx={ARROW_PX}
            x={cursor.x}
            y={cursor.y}
            opacity={cursor.opacity}
            label={plan.agents > 1 ? `Assembler ${cursor.id + 1}` : "Assembler"}
          />
        ))}
      </div>

      <div className="flex items-center gap-3 border-t border-gray-200 px-4 py-2 text-xs dark:border-white/10">
        <p className="min-w-0 flex-1 text-gray-600 dark:text-gray-300">
          {t("assembly.hint", { count: plan.pieces.length })}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-full"
          onClick={() => done.current()}
        >
          {t("assembly.skip")}
        </Button>
      </div>
    </div>
  );
}
