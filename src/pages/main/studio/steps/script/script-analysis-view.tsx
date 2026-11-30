import { useTranslations } from "@/i18n";
import type {
  ScriptAnalysisLive,
  ScriptAnalysisLiveScene,
  ScriptAnalysisPassage,
} from "@shared/types";
import { cn } from "@/utils";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Card, StepRow, type StepState } from "./script-live-parts";

import { FLIGHT_MS, fly, isVisible, reducedMotion } from "./fly-chip";
import { formatClock } from "./format-clock";
import { LiveCursors, crewSize, type LiveAgent } from "./live-cursors";
import { useAnalysisLive } from "./use-script-live";

type Translate = ReturnType<typeof useTranslations>;

const PANEL =
  "flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
const HEAD =
  "flex h-9 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";
/** A thin bar that runs while the work goes on. */
const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";
/** The analysis team, for the finale (the members of the live view below). */
const TEAM = [
  { name: "Reader", member: 0 },
  { name: "Caster", member: 1 },
  { name: "Splitter", member: 2 },
  { name: "Saver", member: 4 },
];
/** How long the Reader stays on a line of the script. */
const READ_LINE_MS = 240;
/** A list item that a chip brings shows up when the chip lands. */
const arrival = (k: number): CSSProperties => ({
  animationDelay: `${k * 140 + FLIGHT_MS - 150}ms`,
  animationFillMode: "both",
});
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Step 1 while the script is being ANALYSED into scenes, in the workspace's own three columns (the same layout as
 * while it was written): the passages the script was cut into on the left, the scenes as the AI writes them in the
 * middle (each card fills as its answer comes), where the work stands, the characters and objects found and the
 * figures on the right — all reported by the server. What moves is what really happens: the Reader runs down the
 * script, the cuts between passages appear in it and fly to the left, the characters found fly from the line that
 * names them to the right, each finished scene flies to the count, and the cards are stamped as they are saved.
 * Other long jobs of this step (telling the narration apart, planning the edit) report nothing, so the middle only
 * says what is being done.
 *
 * When the analysis has come back, `ended` plays the finale (the team gathers, "done", it scatters) and then
 * `onFinished` hands the workspace back.
 */
export function ScriptAnalysisStage({
  videoId,
  scriptText,
  analyzing,
  elapsedSec,
  ended,
  onFinished,
  className,
}: {
  videoId: string;
  /** The script being analysed: shown, and read by the Reader, until the first scene comes. */
  scriptText: string;
  /** The scene analysis itself is running (not another job of this step). */
  analyzing: boolean;
  elapsedSec: number;
  /** The analysis is back: the finale plays. */
  ended: boolean;
  onFinished: () => void;
  className?: string;
}) {
  const t = useTranslations("videoStudio.script");
  const polled = useAnalysisLive(videoId, analyzing);
  // The last answer of the run: the columns keep it through the finale.
  const [lastLive, setLastLive] = useState<ScriptAnalysisLive | null>(null);
  if (polled && polled !== lastLive) setLastLive(polled);
  const live = polled ?? (analyzing || ended ? lastLive : null);
  const [hadLive] = useState(() => analyzing);
  const reporting = analyzing || (ended && hadLive);
  const root = useRef<HTMLDivElement>(null);
  const passages = useMemo(() => live?.passages ?? [], [live]);
  const scenes = useMemo(() => live?.scenes ?? [], [live]);
  const roster = live?.roster ?? null;
  const reading = analyzing && scenes.length === 0 && live?.phase !== "saving";
  const saved = ended || live?.phase === "saving";

  // ---- chips that carry what was found to where it is counted (only for what the server just reported)
  // The cuts: from the script to the passages on the left.
  const passageCount = passages.length;
  const seenPassages = useRef(0);
  useEffect(() => {
    const before = seenPassages.current;
    seenPassages.current = passageCount;
    const el = root.current;
    if (!el || passageCount <= before) return;
    for (let k = before; k < Math.min(passageCount, before + 6); k++) {
      const cut = el.querySelector(`[data-cut="${k}"]`);
      const from =
        cut && isVisible(cut, el)
          ? cut
          : (el.querySelector("[data-live=reading]") ??
            el.querySelector("[data-scroll=scenes]"));
      fly(
        el,
        from,
        el.querySelector(`[data-live=passage-${k}]`),
        t("analysisView.passage", { n: k + 1 }),
        "#B7791F",
        (k - before) * 140,
      );
    }
  }, [passageCount, t]);
  // The characters and objects: from the line that names them to the list on the right.
  const rosterKey = roster
    ? [...roster.characters, ...roster.objects].map((r) => r.name).join("|")
    : "";
  const seenRoster = useRef("");
  useEffect(() => {
    const before = seenRoster.current;
    seenRoster.current = rosterKey;
    const el = root.current;
    if (!el || !rosterKey || before) return;
    const lines = [...el.querySelectorAll<HTMLElement>("[data-line]")];
    rosterKey
      .split("|")
      .slice(0, 10)
      .forEach((name, k) => {
        const from =
          lines.find(
            (line) => line.textContent?.includes(name) && isVisible(line, el),
          ) ??
          el.querySelector("[data-live=reading]") ??
          el.querySelector("[data-scroll=scenes]");
        fly(
          el,
          from,
          el.querySelector(`[data-roster="${CSS.escape(name)}"]`),
          name,
          "#7C5CD6",
          k * 140,
        );
      });
  }, [rosterKey]);
  // Each scene the AI finished: from its card to the count.
  const doneKey = scenes.map((s) => (s.done ? 1 : 0)).join("");
  const seenDone = useRef("");
  useEffect(() => {
    const before = seenDone.current;
    seenDone.current = doneKey;
    const el = root.current;
    if (!el) return;
    const fresh = doneKey
      .split("")
      .flatMap((d, i) => (d === "1" && before[i] !== "1" ? [i] : []))
      .slice(0, 4);
    fresh.forEach((i, k) => {
      const badge = el.querySelector(`[data-scene-badge="${i}"]`);
      if (badge && isVisible(badge, el))
        fly(
          el,
          badge,
          el.querySelector("[data-stat=scenes]"),
          t("analysisView.sceneChip", { n: i + 1 }),
          "#2D8CEB",
          k * 160,
        );
    });
  }, [doneKey, t]);

  // ---- the agents at work: each stands for a job the server reports right now, on the thing that job works on.
  // What the agents glance at while they wait: the passages and scenes already on screen, the steps.
  const ROAM = ['[data-live^="passage-"]', "[data-live=passages]", "[data-live=step-roster]", "[data-live=step-saving]"];
  const agents: LiveAgent[] = [];
  if (analyzing && polled) {
    const phase = polled.phase;
    if (reading)
      agents.push({
        id: "read",
        name: "Reader",
        member: 0,
        targets: ["[data-live=reading]", "[data-live=passages]"],
        roam: ROAM,
      });
    if (phase === "roster")
      agents.push({
        id: "roster",
        name: "Caster",
        member: 1,
        targets: ["[data-near]", "[data-live=step-roster]"],
        walk: true,
        roam: ROAM,
      });
    polled.passages.forEach((passage, i) => {
      if (passage.state !== "working") return;
      agents.push({
        id: `passage${i}`,
        name: polled.passages.length > 1 ? `Splitter ${i + 1}` : "Splitter",
        member: 2 + i,
        targets: [`[data-live=caret-${i}]`, `[data-live=passage-${i}]`],
        roam: ROAM,
        // The text cursor while it types a scene of this passage; an arrow while it waits on the card.
        shape: polled.scenes.some((scene) => scene.passage === i && !scene.done)
          ? "ibeam"
          : undefined,
      });
    });
    if (phase === "saving")
      agents.push({
        id: "saving",
        name: "Saver",
        member: 4,
        targets: ["[data-live=stamping]", "[data-live=step-saving]"],
        roam: ROAM,
      });
  }

  const hint = t(
    ended
      ? "assembly.analyzed"
      : !analyzing
        ? "analyzingHint"
        : live?.phase === "roster"
          ? "analysisView.rosterHint"
          : live?.phase === "saving"
            ? "analysisView.savingHint"
            : "analysisView.sceneHint",
  );

  return (
    <div
      ref={root}
      role="status"
      aria-live="polite"
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      <div className="grid min-h-0 flex-1 grid-cols-[290px_minmax(0,1fr)_minmax(360px,34%)] gap-2 p-2">
        {/* Left: the passages analysed side by side */}
        <section className={PANEL} data-live="passages">
          <div className={HEAD}>{t("analysisView.passagesTitle")}</div>
          <ul className="flex custom-scrollbar min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
            {passages.length === 0 && (
              <li className="flex items-center gap-2 px-1 py-2 text-xs text-[#8A8A8A]">
                {analyzing && (
                  <span className="size-3 animate-spin rounded-full border-2 border-white/15 border-t-[#4BA3FF]" />
                )}
                {reporting ? t("analysisView.passagesWaiting") : hint}
              </li>
            )}
            {passages.map((passage, i) => (
              <PassageCard
                key={i}
                n={i + 1}
                passage={passage}
                t={t}
                style={arrival(i)}
              />
            ))}
          </ul>
        </section>

        {/* Middle: the scenes filling in — the script itself, being read, before the first one */}
        {reporting ? (
          <ScenesPanel
            live={live}
            scriptText={scriptText}
            reading={reading}
            running={analyzing}
            saved={saved}
            t={t}
          />
        ) : (
          <section className={PANEL}>
            <div className={HEAD}>{t("scriptLabel")}</div>
            <div className={RUNNING_BAR} />
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-sm text-[#B5B5B5]">
              <span className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-[#4BA3FF]" />
              <span>{hint}</span>
            </div>
          </section>
        )}

        {/* Right: where the work stands, who and what was found, the figures */}
        <section className={cn(PANEL, "overflow-y-auto")}>
          <div className="flex custom-scrollbar min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 [&>section]:border-[#2E2E2E] [&>section]:bg-[#1F1F1F]">
            <ProgressPanel live={live} t={t} ended={ended} />
            <RosterPanel live={live} t={t} />
            <StatsPanel live={live} t={t} />
          </div>
        </section>
      </div>

      <LiveCursors
        agents={agents}
        crew={crewSize(polled ? polled.passages.length * 4 + polled.scenes.length : 0, 4)}
        finale={
          ended
            ? { text: t("assembly.analyzed"), team: TEAM, onDone: onFinished }
            : null
        }
      />

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#2A2A2A] px-4 py-2 text-xs">
        <p className="min-w-0 flex-1 text-[#B5B5B5]">{hint}</p>
        {!ended && (
          <p className="font-jetbrains-mono text-[#8A8A8A]">
            {formatClock(elapsedSec)}
          </p>
        )}
        {!ended && <p className="text-[#F5C76A]">{t("doNotLeaveHint")}</p>}
      </div>
    </div>
  );
}

const PASSAGE_STATE_KEY = {
  waiting: "passageWaiting",
  working: "passageWorking",
  done: "passageDone",
} as const;

function PassageCard({
  n,
  passage,
  t,
  style,
}: {
  n: number;
  passage: ScriptAnalysisPassage;
  t: Translate;
  style?: CSSProperties;
}) {
  return (
    <li
      data-live={`passage-${n - 1}`}
      style={style}
      className={cn(
        "animate-in overflow-hidden rounded-md border bg-[#222] transition-[border-color,box-shadow] duration-500 fade-in-0 slide-in-from-left-3",
        passage.state === "working"
          ? "border-[#2D8CEB]/60 shadow-[0_0_18px_rgba(45,140,235,0.15)]"
          : passage.state === "done"
            ? "border-[#3FB950]/35"
            : "border-[#2E2E2E]",
      )}
    >
      <div className="px-3 pt-2 pb-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#E5E5E5]">
            {t("analysisView.passage", { n })}
          </span>
          <span
            className={cn(
              "flex items-center gap-1",
              passage.state === "done"
                ? "text-[#3FB950]"
                : passage.state === "working"
                  ? "text-[#4BA3FF]"
                  : "text-[#6E6E6E]",
            )}
          >
            {passage.state === "working" && (
              <span className="size-1.5 animate-pulse rounded-full bg-[#4BA3FF]" />
            )}
            {passage.state === "done" && (
              <TickIcon className="size-3 animate-in duration-300 zoom-in-50" />
            )}
            {t(`analysisView.${PASSAGE_STATE_KEY[passage.state]}`)}
          </span>
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs break-words text-[#8A8A8A]">
          {passage.head}
        </p>
        <p className="mt-1 text-[11px] text-[#6E6E6E] tabular-nums">
          {passage.chars.toLocaleString("vi-VN")} ·{" "}
          {/* The count bumps each time it grows. */}
          <span
            key={passage.sceneCount}
            className="inline-block animate-in font-semibold text-[#B5B5B5] duration-300 zoom-in-150"
          >
            {passage.sceneCount}
          </span>{" "}
          {t("analysisView.boardTitle").toLowerCase()}
        </p>
      </div>
      {/* Its own bar: empty while it waits, running while the AI writes it, full when it is done. */}
      <div className="h-1 bg-[#2A2A2A]">
        {passage.state === "working" && (
          <div className={cn(RUNNING_BAR, "h-full")} />
        )}
        {passage.state === "done" && (
          <div className="h-full animate-in bg-[#3FB950] duration-500 slide-in-from-left-full" />
        )}
      </div>
    </li>
  );
}

/** The scenes in the order of the script, each as far as the AI has written it. */
function ScenesPanel({
  live,
  scriptText,
  reading,
  running,
  saved,
  t,
}: {
  live: ScriptAnalysisLive | null;
  scriptText: string;
  /** The AI is reading the script (no scene yet): the Reader runs down it. */
  reading: boolean;
  running: boolean;
  /** The scenes are being saved (or are): the cards are stamped. */
  saved: boolean;
  t: Translate;
}) {
  const scenes = live?.scenes ?? [];
  const lastContent = scenes.at(-1)?.content;
  const box = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  // Follows the newest scene down the list, unless the user scrolled up to read.
  useEffect(() => {
    const el = box.current;
    if (scenes.length <= 1) following.current = true;
    if (el && following.current && scenes.length > 0)
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [scenes.length, lastContent]);

  // Saving: the last cards on screen are stamped one after the other, top to bottom.
  const firstStamped = Math.max(0, scenes.length - 8);

  return (
    <section className={cn(PANEL, "min-w-0")}>
      <div className={cn(HEAD, "justify-between")}>
        <span>{t("analysisView.boardTitle")}</span>
        <span
          key={scenes.length}
          className="animate-in font-medium tracking-normal normal-case tabular-nums duration-300 zoom-in-125"
        >
          {t("analysisView.scenesCount", { count: scenes.length })}
        </span>
      </div>
      {running ? (
        <div className={RUNNING_BAR} />
      ) : (
        <div className="h-0.5 shrink-0" />
      )}
      <div
        ref={box}
        data-scroll="scenes"
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="custom-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3"
      >
        {scenes.length === 0 && (
          <ScriptPreview
            text={scriptText}
            passages={live?.passages ?? []}
            reading={reading}
            t={t}
          />
        )}
        {scenes.map((scene, i) => (
          <SceneCard
            key={i}
            n={i + 1}
            scene={scene}
            t={t}
            stampDelay={saved ? Math.max(0, i - firstStamped) * 110 : null}
            stamping={saved && i === scenes.length - 1}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Before the first scene: the script itself, the very text being analysed. The Reader runs down its lines (the line
 * it is on lit, the ones it passed brighter) and, once the server has cut it, the cuts between passages show in it.
 */
function ScriptPreview({
  text,
  passages,
  reading,
  t,
}: {
  text: string;
  passages: ScriptAnalysisPassage[];
  reading: boolean;
  t: Translate;
}) {
  const lines = useMemo(() => {
    const out: { text: string; start: number }[] = [];
    let at = 0;
    for (const raw of text.split(/\n+/)) {
      const start = text.indexOf(raw, at);
      at = start + raw.length;
      if (raw.trim()) out.push({ text: raw, start });
    }
    return out;
  }, [text]);
  // Where each cut falls: the passages' lengths laid over the text (scaled, the server counts a little differently).
  const cutBefore = useMemo(() => {
    const cuts = new Map<number, number>();
    const total = passages.reduce((sum, p) => sum + p.chars, 0);
    if (passages.length < 2 || total === 0) return cuts;
    let sum = 0;
    passages.slice(0, -1).forEach((p, k) => {
      sum += p.chars;
      const at = (sum / total) * text.length;
      const line = lines.findIndex((l) => l.start >= at);
      if (line > 0 && !cuts.has(line)) cuts.set(line, k + 1);
    });
    return cuts;
  }, [passages, lines, text.length]);

  const [at, setAt] = useState(0);
  const refs = useRef<(HTMLParagraphElement | null)[]>([]);
  useEffect(() => {
    if (!reading || lines.length === 0) return;
    const timer = window.setInterval(
      () => setAt((now) => (now + 1) % lines.length),
      READ_LINE_MS,
    );
    return () => window.clearInterval(timer);
  }, [reading, lines.length]);
  // Keeps the line being read a third of the way down the box.
  useEffect(() => {
    const el = refs.current[at];
    const scroller = el?.closest("[data-scroll]");
    if (!el || !scroller) return;
    const delta =
      el.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      scroller.clientHeight * 0.35;
    if (Math.abs(delta) > 4)
      scroller.scrollBy({ top: delta, behavior: "smooth" });
  }, [at]);

  return (
    <div className="space-y-1.5">
      <p className="px-1 text-xs text-[#8A8A8A]">
        {t("analysisView.scenesWaiting")}
      </p>
      {lines.map((line, i) => {
        const cut = cutBefore.get(i);
        const current = reading && i === at;
        return (
          <div key={i}>
            {cut !== undefined && (
              <div
                data-cut={cut}
                className="my-2 flex animate-in items-center gap-2 text-[10.5px] font-semibold tracking-wide text-[#F5B83D] uppercase duration-500 fade-in-0 zoom-in-95"
              >
                <ScissorsIcon className="size-3.5" />
                <span className="h-px flex-1 border-t border-dashed border-[#F5B83D]/60" />
                {t("analysisView.passage", { n: cut + 1 })}
                <span className="h-px flex-1 border-t border-dashed border-[#F5B83D]/60" />
              </div>
            )}
            <p
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-line=""
              data-live={current ? "reading" : "line"}
              {...(reading && Math.abs(i - at) <= 3 && i !== at
                ? { "data-near": "" }
                : {})}
              className={cn(
                "rounded-md border-s-2 px-3 py-1.5 text-[13px] leading-relaxed break-words transition-colors duration-300",
                current
                  ? "border-[#2D8CEB] bg-[#2D8CEB]/15 text-[#F2F2F2]"
                  : reading && i < at
                    ? "border-[#2D8CEB]/30 bg-[#222] text-[#D4D4D4]"
                    : "border-transparent bg-[#222] text-[#9A9A9A]",
              )}
            >
              {line.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function SceneCard({
  n,
  scene,
  t,
  stampDelay,
  stamping,
}: {
  n: number;
  scene: ScriptAnalysisLiveScene;
  t: Translate;
  /** Saving: when this card gets its stamp (ms); null while not saving. */
  stampDelay: number | null;
  /** The card the Saver stands on. */
  stamping: boolean;
}) {
  return (
    <article
      data-live={stamping ? "stamping" : undefined}
      className={cn(
        "relative flex animate-in gap-3 rounded-md border bg-[#222] p-3 transition-[border-color,box-shadow] duration-500 fade-in-0 slide-in-from-bottom-4",
        scene.done
          ? "border-[#2E2E2E]"
          : "border-[#2D8CEB]/50 shadow-[0_0_0_1px_rgba(45,140,235,0.2),0_0_26px_rgba(45,140,235,0.12)]",
      )}
    >
      <span
        key={scene.done ? "done" : "working"}
        data-scene-badge={n - 1}
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white tabular-nums",
          scene.done
            ? "animate-in bg-[#2D8CEB] duration-300 zoom-in-50"
            : "animate-pulse bg-[#2D8CEB]/60 ring-2 ring-[#4BA3FF]/40",
        )}
      >
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8A8A8A]">
          {scene.role && (
            <span className="animate-in font-semibold text-[#E5E5E5] fade-in-0">
              {t(`narrativeRoles.${scene.role}`)}
            </span>
          )}
          {scene.shotSize && (
            <span className="animate-in fade-in-0">
              {t(`shotSizes.${scene.shotSize}`)}
            </span>
          )}
          {scene.durationSec !== undefined && (
            <span className="animate-in tabular-nums fade-in-0">
              {t("analysisView.seconds", { count: scene.durationSec })}
            </span>
          )}
        </div>
        {scene.content ? (
          <p className="text-sm break-words text-[#F2F2F2]">
            {scene.content}
            {!scene.done && !scene.narration && (
              <Caret passage={scene.passage} />
            )}
          </p>
        ) : (
          <p className="text-sm">
            <Caret passage={scene.passage} />
          </p>
        )}
        {scene.narration && (
          <p className="animate-in text-xs break-words text-[#C8C8C8] italic fade-in-0">
            “{scene.narration}
            {scene.done || scene.visualDescription ? (
              "”"
            ) : (
              <Caret passage={scene.passage} />
            )}
          </p>
        )}
        {scene.visualDescription && (
          <p className="animate-in text-xs break-words text-[#9A9A9A] fade-in-0">
            {scene.visualDescription}
            {!scene.done && !scene.characters && (
              <Caret passage={scene.passage} />
            )}
          </p>
        )}
        {scene.characters && scene.characters.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {scene.characters.map((name, i) => (
              <span
                key={`${name}-${i}`}
                style={{
                  animationDelay: `${i * 70}ms`,
                  animationFillMode: "both",
                }}
                className="animate-in rounded-full bg-[#2D8CEB]/15 px-2 py-0.5 text-[11px] text-[#7DB9F5] duration-300 zoom-in-75"
              >
                {name}
              </span>
            ))}
          </div>
        )}
      </div>
      {stampDelay !== null && (
        <span
          style={{
            animationDelay: `${stampDelay}ms`,
            animationFillMode: "both",
          }}
          className="absolute end-2 top-2 flex animate-in items-center gap-1 rounded-full bg-[#3FB950]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#3FB950] duration-300 zoom-in-150"
        >
          <TickIcon className="size-2.5" />
          {t("analysisView.saved")}
        </span>
      )}
    </article>
  );
}

function Caret({ passage }: { passage: number }) {
  return (
    <span
      data-live={`caret-${passage}`}
      className="ms-0.5 inline-block h-[1.05em] w-[2px] translate-y-[2px] animate-caret-blink bg-[#4BA3FF]"
    />
  );
}

function TickIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M2.5 6.3l2.3 2.3 4.7-5" />
    </svg>
  );
}

function ScissorsIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <circle cx="4" cy="4.5" r="2" />
      <circle cx="4" cy="11.5" r="2" />
      <path d="M5.6 5.6 14 12M5.6 10.4 14 4" />
    </svg>
  );
}

/** Where the work stands, from what the server reports. */
function ProgressPanel({
  live,
  t,
  ended = false,
}: {
  live: ScriptAnalysisLive | null;
  t: Translate;
  /** The analysis is back: every step is done. */
  ended?: boolean;
}) {
  const phase = live?.phase ?? "reading";
  const passages = live?.passages ?? [];
  const doneCount = passages.filter((p) => p.state === "done").length;
  const sceneCount = live?.scenes.length ?? 0;
  const afterRoster = phase === "scenes" || phase === "saving";
  const state = (active: boolean, done: boolean): StepState =>
    done || ended ? "done" : active ? "active" : "waiting";

  const rows: {
    key: string;
    state: StepState;
    label: string;
    note?: string;
  }[] = [
    {
      key: "read",
      state: passages.length > 0 || ended ? "done" : "active",
      label: t("analysisView.stage.read"),
      note: live
        ? t("analysisView.readNote", {
            chars: live.scriptChars.toLocaleString("vi-VN"),
            count: passages.length,
          })
        : undefined,
    },
    {
      key: "roster",
      state: state(phase === "roster", afterRoster),
      label: t("analysisView.stage.roster"),
      note: live?.roster
        ? t("analysisView.rosterNote", {
            characters: live.roster.characters.length,
            objects: live.roster.objects.length,
          })
        : undefined,
    },
    {
      key: "scenes",
      state: state(phase === "scenes", phase === "saving"),
      label: t("analysisView.stage.scenes"),
      note:
        afterRoster && passages.length > 0
          ? t("analysisView.scenesNote", {
              done: doneCount,
              total: passages.length,
              scenes: sceneCount,
            })
          : undefined,
    },
    {
      key: "saving",
      state: state(phase === "saving", false),
      label: t("analysisView.stage.saving"),
    },
  ];
  // The share of the work done, for the bar under the steps: each step a quarter, the scenes by passages done.
  const share = ended
    ? 1
    : phase === "saving"
      ? 0.9
      : phase === "scenes"
        ? 0.5 +
          0.35 *
            (passages.length
              ? (doneCount +
                  0.5 * passages.filter((p) => p.state === "working").length) /
                passages.length
              : 0)
        : phase === "roster"
          ? 0.3
          : passages.length
            ? 0.15
            : 0.05;
  return (
    <Card title={t("analysisView.progressTitle")}>
      <ul className="px-3.5 py-2">
        {rows.map(({ key, ...row }) => (
          <StepRow key={key} mark={`step-${key}`} {...row} />
        ))}
      </ul>
      <div className="mx-3.5 mb-3 h-1.5 overflow-hidden rounded-full bg-[#2A2A2A]">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-700 ease-out",
            ended ? "bg-[#3FB950]" : "bg-[#2D8CEB]",
          )}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
    </Card>
  );
}

/** The people and recurring things the AI found when it read the whole script once. */
function RosterPanel({
  live,
  t,
}: {
  live: ScriptAnalysisLive | null;
  t: Translate;
}) {
  const roster = live?.roster;
  if (!roster) return null;
  const rows = [
    ...roster.characters.map((c) => ({ ...c, kind: "character" })),
    ...roster.objects.map((o) => ({ ...o, kind: "object" })),
  ];
  if (rows.length === 0) return null;
  return (
    <Card title={t("analysisView.rosterTitle")}>
      <ul className="custom-scrollbar max-h-56 space-y-1.5 overflow-y-auto px-3.5 py-2.5">
        {rows.map((row, k) => (
          <li
            key={`${row.kind}-${row.name}`}
            data-roster={row.name}
            style={arrival(Math.min(k, 10))}
            className="animate-in text-xs duration-300 fade-in-0 slide-in-from-right-3"
          >
            <span className="font-semibold text-[#E5E5E5]">{row.name}</span>
            <span className="ms-1.5 text-[10px] text-[#6E6E6E] uppercase">
              {t(`analysisView.${row.kind}`)}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-[#8A8A8A]">
              {row.appearance}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A number that counts up (or down) to `target` instead of jumping, after `delayMs`. */
function useCountUp(target: number, delayMs = 0): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reducedMotion()) {
      from.current = target;
      const raf = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(raf);
    }
    const start = performance.now() + delayMs;
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - start) / 600));
      const v = a + (target - a) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, delayMs]);
  return shown;
}

function StatsPanel({
  live,
  t,
}: {
  live: ScriptAnalysisLive | null;
  t: Translate;
}) {
  const scenes = live?.scenes ?? [];
  const doneScenes = scenes.filter((s) => s.done).length;
  // Scenes and their length count up when the chip of a finished scene lands; the characters when theirs do.
  const sceneCount = useCountUp(doneScenes, FLIGHT_MS - 100);
  const seconds = useCountUp(
    scenes.reduce((sum, s) => sum + (s.done ? (s.durationSec ?? 0) : 0), 0),
    FLIGHT_MS - 100,
  );
  const characters = useCountUp(
    live?.roster?.characters.length ?? 0,
    FLIGHT_MS,
  );
  const rows: [string, string, string][] = [
    ["scenes", t("analysisView.statScenes"), String(Math.round(sceneCount))],
    [
      "duration",
      t("analysisView.statDuration"),
      formatClock(Math.round(seconds)),
    ],
    [
      "characters",
      t("analysisView.statCharacters"),
      String(Math.round(characters)),
    ],
  ];
  return (
    <Card title={t("analysisView.statsTitle")}>
      <dl className="px-3.5 py-2">
        {rows.map(([key, name, value]) => (
          <div
            key={key}
            className="flex items-baseline justify-between border-b border-[#2A2A2A] py-1.5 last:border-b-0"
          >
            <dt className="text-xs text-[#8A8A8A]">{name}</dt>
            <dd
              data-stat={key}
              className="origin-right text-lg font-semibold text-[#F2F2F2] tabular-nums"
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
