import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import type { ScriptLive } from "@shared/types";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { formatClock } from "./format-clock";
import { LiveCursors, crewSize, type LiveAgent } from "./live-cursors";
import { groupsOf } from "./script-assembly";
import { DocumentPanel, ProgressPanel, SourcesPanel, StatsPanel } from "./script-writing-view";
import { StageFinale } from "./stage-finale";
import { useScriptLive } from "./use-script-live";

/** The cursors that carry paragraphs at the same time (few: they land in reading order). */
const AGENTS = 2;
/** A paragraph card in the tray. */
const CARD_H = 58;
const CARD_GAP = 6;
const ARROW_PX = 22;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => (v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const PANEL = "flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
/** The writing team, for the finale: the two who put the script together, and the ones who wrote it. */
const TEAM = [
  { name: "Assembler 1", member: 0 },
  { name: "Assembler 2", member: 1 },
  { name: "Writer", member: 5 },
  { name: "Checker", member: 3 },
  { name: "Reviewer", member: 7 },
];
const HEAD = "flex h-9 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";

/**
 * Step 1 from the moment the script is asked for until it is on the page, in ONE layout — the workspace's own three
 * columns, nothing swapped in between:
 * - while it is made (fetched, transcribed, written): what the AI was given on the left, the text as it writes in the
 *   middle, where the work stands and the text's figures on the right — all reported by the server;
 * - once it has arrived: its real paragraphs lie on the left in reading order, and cursors carry them one by one onto
 *   the page in the middle, in order, so it can be read as it fills; the right keeps the steps, the last one
 *   "putting it together";
 * - once it is all on the page: the team gathers in the middle, "done" shows, it scatters — then `onFinished` hands the
 *   workspace back.
 */
export function ScriptMakingStage({
  making,
  videoId,
  text,
  elapsedSec,
  onFinished,
  className,
}: {
  /** What is under way; null once the script has arrived (then it is being put together). */
  making: "fetching" | "transcribing" | "writing" | null;
  videoId: string;
  /** The script that arrived. */
  text: string;
  elapsedSec: number;
  onFinished: () => void;
  className?: string;
}) {
  const t = useTranslations("videoStudio.script");
  const tw = useTranslations("videoStudio.script.writingView");
  const live = useScriptLive(videoId, making === "writing");
  // The last answer of the run: the right column keeps showing the steps once the run is over.
  const [lastLive, setLastLive] = useState<ScriptLive | null>(null);
  if (live && live !== lastLive) setLastLive(live);
  const shown = live ?? lastLive;

  // ---- putting it together
  const groups = useMemo(() => (making ? [] : groupsOf(text)), [making, text]);
  const plan = useMemo(() => {
    const real = groups.map((g, group) => ({ g, group })).filter(({ g }) => g.body.trim().length > 0);
    // Readable as it fills: a piece every ~0.3–0.5 s, the whole thing 4–14 s.
    const step = Math.max(160, Math.min(500, 9000 / Math.max(1, real.length)));
    const travel = step * AGENTS * 0.85;
    const pieces = real.map(({ g, group }, k) => ({ group, text: g.body.trim(), agent: k % AGENTS, startMs: 500 + k * step, travelMs: travel }));
    const endMs = Math.max(0, ...pieces.map((p) => p.startMs + p.travelMs)) + 500;
    return { pieces, step, endMs };
  }, [groups]);

  const root = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLSpanElement | null)[]>([]);
  const trayY = useRef(new Map<number, number>());
  const [frame, setFrame] = useState<{
    cards: { group: number; x: number; y: number; w: number; opacity: number; agent: number; text: string; moving: boolean }[];
    cursors: { id: number; x: number; y: number; opacity: number }[];
    landed: number;
  }>({ cards: [], cursors: [], landed: 0 });
  const done = useRef(onFinished);
  useEffect(() => {
    done.current = onFinished;
  }, [onFinished]);
  /** Everything is on the page: the finale plays. */
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (making || plan.pieces.length === 0) return;
    const started = performance.now();
    let raf = 0;
    let finished = false;
    trayY.current.clear();
    const loop = (now: number) => {
      if (finished) return;
      raf = requestAnimationFrame(loop);
      const rootEl = root.current;
      const trayEl = tray.current;
      const docEl = doc.current;
      if (!rootEl || !trayEl || !docEl) return;
      const ms = now - started;
      const base = rootEl.getBoundingClientRect();
      const trayRect = trayEl.getBoundingClientRect();
      const docRect = docEl.getBoundingClientRect();
      const trayLeft = trayRect.left - base.left + 8;
      const trayTop = trayRect.top - base.top + 8;
      const trayW = trayRect.width - 16;
      const trayBottom = trayRect.bottom - base.top;
      // The page follows the paragraph being carried in (the first one not yet on the page): it glides so its place sits
      // in the middle of the page, all the way down (never back up, so what was put together stays in reading order).
      const carried = plan.pieces.find((p) => ms < p.startMs + p.travelMs) ?? plan.pieces.at(-1);
      const place = carried ? slots.current[carried.group] : null;
      if (place) {
        const rect = place.getClientRects()[0] ?? place.getBoundingClientRect();
        const want = docEl.scrollTop + rect.top - docRect.top - docRect.height * 0.5;
        const max = docEl.scrollHeight - docEl.clientHeight;
        const goal = Math.min(max, Math.max(0, want));
        if (goal > docEl.scrollTop + 0.5) docEl.scrollTop += Math.max(0.5, (goal - docEl.scrollTop) * 0.1);
      }
      const slotOf = (group: number) => {
        const el = slots.current[group];
        const rect = el?.getClientRects()[0] ?? el?.getBoundingClientRect();
        if (!rect) return null;
        return { x: rect.left - base.left, y: rect.top - base.top, w: Math.min(Math.max(rect.width, 160), docRect.width - 40) };
      };

      const cards: (typeof frame)["cards"] = [];
      let landed = 0;
      // Still in the tray: stacked in reading order, closing up as the first ones are taken.
      let rank = 0;
      for (const p of plan.pieces) {
        if (ms >= p.startMs) continue;
        const target = trayTop + rank * (CARD_H + CARD_GAP);
        const was = trayY.current.get(p.group) ?? target;
        const y = was + (target - was) * 0.2;
        trayY.current.set(p.group, y);
        rank++;
        if (y + CARD_H > trayBottom - 4) continue;
        cards.push({ group: p.group, x: trayLeft, y, w: trayW, opacity: 1, agent: p.agent, text: p.text, moving: false });
      }
      // On the way, then on the page.
      for (const p of plan.pieces) {
        if (ms < p.startMs) continue;
        const slot = slotOf(p.group);
        if (!slot) continue;
        const k = clamp01((ms - p.startMs) / p.travelMs);
        if (k >= 1) {
          landed++;
          const fade = clamp01(1 - (ms - p.startMs - p.travelMs) / 200);
          if (fade > 0) cards.push({ group: p.group, x: slot.x, y: slot.y, w: slot.w, opacity: fade, agent: p.agent, text: p.text, moving: true });
          continue;
        }
        const e = ease(k);
        const from = { x: trayLeft, y: trayY.current.get(p.group) ?? trayTop };
        cards.push({
          group: p.group,
          x: lerp(from.x, slot.x, e),
          y: lerp(from.y, slot.y, e) - Math.sin(Math.PI * e) * 30,
          w: lerp(trayW, slot.w, e),
          opacity: 1,
          agent: p.agent,
          text: p.text,
          moving: true,
        });
      }

      // Each cursor carries its card; between cards it goes back to the top of the tray for the next one.
      const cursors: (typeof frame)["cursors"] = [];
      for (let a = 0; a < AGENTS; a++) {
        const mine = plan.pieces.filter((p) => p.agent === a);
        const carrying = mine.find((p) => ms >= p.startMs && ms < p.startMs + p.travelMs);
        if (carrying) {
          const card = cards.find((c) => c.group === carrying.group);
          if (card) cursors.push({ id: a, x: card.x + 24, y: card.y + 14, opacity: 1 });
          continue;
        }
        const next = mine.find((p) => ms < p.startMs);
        const before = [...mine].reverse().find((p) => ms >= p.startMs + p.travelMs);
        const lastSlot = before ? slotOf(before.group) : null;
        const restAt = lastSlot ? { x: lastSlot.x + 24, y: lastSlot.y + 14 } : { x: trayLeft + trayW / 2, y: trayTop - 4 };
        if (!next) {
          if (before) cursors.push({ id: a, ...restAt, opacity: 1 });
          continue;
        }
        const reach = Math.min(plan.step * AGENTS * 0.6, next.startMs);
        const k = ease(clamp01((ms - (next.startMs - reach)) / reach));
        const grab = { x: trayLeft + 24, y: (trayY.current.get(next.group) ?? trayTop) + 14 };
        cursors.push({ id: a, x: lerp(restAt.x, grab.x, k), y: lerp(restAt.y, grab.y, k), opacity: 1 });
      }
      setFrame({ cards, cursors, landed });
      if (ms >= plan.endMs) {
        finished = true;
        cancelAnimationFrame(raf);
        setEnded(true);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [making, plan]);

  // ---- the agents while the script is written (only jobs the server reports)
  const ROAM = ["[data-live=source]", "[data-live=prev-par]", "[data-live=stats]", "[data-live=goal]"];
  const agents: LiveAgent[] = [];
  if (making === "writing" && live) {
    const rewriting = !live.text && live.previous !== "";
    if (!live.text && live.phase !== "measuring")
      agents.push(
        rewriting
          ? { id: "review", name: "Reviewer", member: 7, targets: ["[data-live=prev-par]"], walk: true, roam: ROAM }
          : { id: "read", name: "Reader", member: 0, targets: ["[data-live=source]"], walk: true, roam: ROAM },
      );
    if (live.phase === "measuring") agents.push({ id: "check", name: "Checker", member: 3, targets: ["[data-live=goal]", "[data-live=stats]"], roam: ROAM });
    else {
      agents.push({ id: "write", name: "Writer", member: 5, targets: ["[data-live=caret]", "[data-live=doc-start]"], shape: "ibeam" });
      // A second pair of eyes goes over the goal and the sources while the text comes in (for looks).
      if (live.text) agents.push({ id: "watch", name: "Checker", member: 3, targets: ["[data-live=goal]", "[data-live=stats]"], roam: ROAM });
    }
  }

  const hint = ended
    ? t("assembly.written")
    : !making
    ? t("assembly.hint", { count: plan.pieces.length })
    : making === "fetching"
      ? t("fetchingHint")
      : making === "transcribing"
        ? t("transcribingHint")
        : t(
            live?.phase === "writing"
              ? "writingView.writingHint"
              : live?.phase === "measuring"
                ? "writingView.measuringHint"
                : live?.sources.some((source) => source.kind === "template")
                  ? "writingView.templateHint"
                  : "writingView.thinkingHint",
          );
  const total = plan.pieces.length;
  const assembleRow = making
    ? []
    : [{ key: "assemble", state: frame.landed >= total ? ("done" as const) : ("active" as const), label: t("assembly.stepLabel"), note: t("assembly.stepNote", { done: frame.landed, total }) }];

  const column = (title: ReactNode, body: ReactNode, bodyRef?: Ref<HTMLDivElement>) => (
    <section className={PANEL}>
      <div className={HEAD}>{title}</div>
      <div ref={bodyRef} className="custom-scrollbar relative min-h-0 flex-1 overflow-y-auto">
        {body}
      </div>
    </section>
  );

  return (
    <div ref={root} role="status" aria-live="polite" className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
      <div className="grid min-h-0 flex-1 grid-cols-[290px_minmax(0,1fr)_minmax(360px,34%)] gap-2 p-2">
        {/* Left: what the AI was given — then the paragraphs, in reading order */}
        {making
          ? column(tw("sourcesTitle"), <div className="[&>section]:rounded-none [&>section]:border-0 [&>section]:bg-transparent [&>section>header]:hidden"><SourcesPanel sources={shown?.sources ?? []} t={tw} /></div>)
          : column(t("assembly.trayTitle", { count: Math.max(0, total - frame.landed - frame.cards.filter((c) => c.moving && c.opacity === 1).length) }), null, tray)}

        {/* Middle: the text as it is written — then the page it is put together on */}
        {making === "writing" ? (
          <div className="flex min-h-0 [&>section]:min-h-0 [&>section]:flex-1 [&>section]:rounded-lg [&>section]:border-[#2E2E2E] [&>section]:bg-[#1B1B1B]">
            <DocumentPanel
              text={live?.text ?? ""}
              previous={live?.previous ?? ""}
              attempt={live?.attempt ?? 1}
              ask={live?.sources.find((source) => source.kind === "idea" || source.kind === "brief")?.detail ?? ""}
              phase={live?.phase ?? "reading"}
              t={tw}
            />
          </div>
        ) : making ? (
          column(
            t("scriptLabel"),
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-[#B5B5B5]">
              <span className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-[#4BA3FF]" />
              <span>{hint}</span>
            </div>,
          )
        ) : (
          <section className={PANEL}>
            <div className={HEAD}>{t("scriptLabel")}</div>
            <div ref={doc} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-[#D4D4D4]">
              {groups.map((g, k) => (
                <span key={k}>
                  <span
                    ref={(el) => {
                      slots.current[k] = el;
                    }}
                    className="transition-opacity duration-200"
                    style={{ opacity: g.body.trim() && !landedOf(plan.pieces, k, frame.landed) ? 0 : 1 }}
                  >
                    {g.body}
                  </span>
                  {g.sep}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Right: where the work stands, the whole way */}
        <section className={cn(PANEL, "overflow-y-auto")}>
          <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 [&>section]:border-[#2E2E2E] [&>section]:bg-[#1F1F1F]">
            <ProgressPanel live={shown} t={tw} after={assembleRow} />
            <StatsPanel live={shown} t={tw} {...(making ? {} : { text })} />
          </div>
        </section>
      </div>

      {/* The cursors: the agents at work while writing, the ones carrying paragraphs after */}
      {making ? (
        <LiveCursors agents={agents} crew={crewSize(live ? live.sources.length * 3 + live.text.length / 700 : 0, 3)} />
      ) : (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {frame.cards.map((card) => (
            <div
              key={card.group}
              className={cn("absolute overflow-hidden rounded-md border bg-[#262626] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#E5E5E5]", card.moving ? "border-[#4A4A4A] shadow-[0_8px_24px_rgba(0,0,0,0.5)]" : "border-[#333]")}
              style={{
                left: card.x,
                top: card.y,
                width: card.w,
                height: card.moving ? undefined : CARD_H,
                maxHeight: CARD_H,
                opacity: card.opacity,
                borderLeft: `3px solid ${SWARM_COLORS[card.agent % SWARM_COLORS.length]}`,
              }}
            >
              <span className="line-clamp-3">{card.text}</span>
            </div>
          ))}
          {ended && (
            <StageFinale
              from={frame.cursors.map((cursor) => ({ name: `Assembler ${cursor.id + 1}`, member: cursor.id, x: cursor.x, y: cursor.y }))}
              team={TEAM}
              text={t("assembly.written")}
              onDone={onFinished}
            />
          )}
          {!ended && frame.cursors.map((cursor) => (
            <SwarmCursor
              key={cursor.id}
              name="Assembler"
              color={SWARM_COLORS[cursor.id % SWARM_COLORS.length]!}
              arrowPx={ARROW_PX}
              x={cursor.x}
              y={cursor.y}
              opacity={cursor.opacity}
              label={`Assembler ${cursor.id + 1}`}
            />
          ))}
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#2A2A2A] px-4 py-2 text-xs">
        <p className="min-w-0 flex-1 text-[#B5B5B5]">{hint}</p>
        {making && <p className="font-jetbrains-mono text-[#8A8A8A]">{formatClock(elapsedSec)}</p>}
        {making ? (
          <p className="text-[#F5C76A]">{t("doNotLeaveHint")}</p>
        ) : ended ? null : (
          <button type="button" onClick={() => done.current()} className="h-7 cursor-pointer rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] hover:bg-[#353535]">
            {t("assembly.skip")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Whether paragraph `group` is on the page: the first `landed` pieces are (they land in order). */
function landedOf(pieces: { group: number }[], group: number, landed: number): boolean {
  const at = pieces.findIndex((p) => p.group === group);
  return at >= 0 && at < landed;
}
