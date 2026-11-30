import { useTranslations } from "@/i18n";
import { CameraIcon, CheckIcon } from "@/icons";
import { fly } from "@/pages/main/studio/steps/script/fly-chip";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import {
  LiveCursors,
  crewSize,
  type LiveAgent,
} from "@/pages/main/studio/steps/script/live-cursors";
import {
  Card,
  StepRow,
  type StepState,
} from "@/pages/main/studio/steps/script/script-live-parts";
import { cn } from "@/utils";
import { SWARM_COLORS } from "@shared/swarm-motion";
import type {
  ThreadsCaptureSlot,
  ThreadsCaptureStatus,
} from "@shared/threads-video";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** The team of a run of screenshots, for the finale (the members of the agents below). */
const TEAM = [
  { name: "Reader", member: 0 },
  { name: "Camera", member: 1 },
  { name: "Saver", member: 4 },
];

/** What the cursors glance at while they wait: the steps, the pictures already taken, the counters. */
const ROAM = [
  '[data-live^="step-"]',
  "[data-live=slot-done]",
  "[data-live=stats]",
];

const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#465fff,transparent)] bg-[length:45%_100%] bg-no-repeat";

/**
 * The cards while their pictures are taken, as it really goes: the steps with where each stands, and every card of the
 * run in its own frame — waiting with the words it starts with, the one the browser is on now under a viewfinder, and
 * each picture appearing the moment it is taken. The agents' cursors stand on what the server says is under way
 * (reading the comments, the card being photographed, the saving); when the run is over the team gathers (`ended`) and
 * `onFinished` hands the screen back.
 */
export function CaptureView({
  status,
  ended,
  onFinished,
}: {
  /** Where the run stands; null before the first answer. */
  status: ThreadsCaptureStatus | null;
  /** The run is over: the finale plays. */
  ended: boolean;
  onFinished: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.live");
  const root = useRef<HTMLDivElement>(null);
  const slots = status?.slots ?? [];
  const phase = status?.phase ?? "comments";
  const total = status?.total ?? 0;
  const done = status?.done ?? 0;

  // The clock: from when the run started.
  const startedAt = status?.startedAt ? Date.parse(status.startedAt) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (ended) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ended]);
  const elapsed = startedAt
    ? Math.max(0, Math.floor((now - startedAt) / 1000))
    : 0;

  // A picture that has just been taken sends a chip to the counter.
  const seen = useRef(new Set<string>());
  const doneKey = slots
    .filter((s) => s.state === "done")
    .map((s) => s.code)
    .join("|");
  useEffect(() => {
    const el = root.current;
    if (!el || !doneKey) return;
    let k = 0;
    for (const code of doneKey.split("|")) {
      if (seen.current.has(code)) continue;
      seen.current.add(code);
      const slot = slots.find((s) => s.code === code);
      fly(
        el,
        el.querySelector(`[data-slot="${CSS.escape(code)}"]`),
        el.querySelector("[data-stat=cards]"),
        `@${slot?.username ?? ""}`,
        "#465fff",
        k++ * 140,
      );
    }
    // `slots` changes with every poll; the keys above say when something is new.
  }, [doneKey]);

  // ---- the agents at work: each stands for a stage the server reports right now.
  const agents: LiveAgent[] = [];
  if (!ended) {
    // The Reader goes through the comments (the ghosts of them while they are read, the cards once they are listed).
    if (phase === "comments")
      agents.push({
        id: "read",
        name: "Reader",
        member: 0,
        targets: [
          "[data-live=ghost]",
          "[data-live=step-comments]",
          "[data-live=stage]",
        ],
        walk: true,
        roam: ROAM,
      });
    // The Camera is on the card the browser is photographing; while it is still finding the page it looks over the
    // cards that wait.
    if (phase === "capture")
      agents.push({
        id: "camera",
        name: "Camera",
        member: 1,
        targets: [
          "[data-live=slot-working]",
          "[data-live=slot]",
          "[data-live=step-capture]",
        ],
        walk: true,
        roam: ROAM,
      });
    // The Saver keeps each picture the moment it is taken, so it goes over the ones that are done.
    if (phase === "capture" && done > 0)
      agents.push({
        id: "keep",
        name: "Saver",
        member: 4,
        targets: ["[data-live=slot-done]"],
        walk: true,
        roam: ROAM,
      });
    if (phase === "saving")
      agents.push({
        id: "save",
        name: "Saver",
        member: 4,
        targets: [
          "[data-live=slot-done]",
          "[data-live=step-saving]",
          "[data-live=stats]",
        ],
        walk: true,
        roam: ROAM,
      });
  }

  const step = (active: boolean, finished: boolean): StepState =>
    finished ? "done" : active ? "active" : "waiting";
  const rows: {
    key: string;
    state: StepState;
    label: string;
    note?: string;
  }[] = [
    {
      key: "comments",
      state: step(phase === "comments", phase !== "comments"),
      label: t("steps.comments"),
      note:
        status?.commentsRead !== undefined
          ? t("notes.comments", { n: status.commentsRead })
          : undefined,
    },
    {
      key: "capture",
      state: step(phase === "capture", phase === "saving" || phase === "done"),
      label: t("steps.capture"),
      note: total > 0 ? t("notes.capture", { done, total }) : undefined,
    },
    {
      key: "saving",
      state: step(phase === "saving", phase === "done"),
      label: t("steps.saving"),
    },
  ];
  const share =
    phase === "done"
      ? 1
      : phase === "saving"
        ? 0.95
        : phase === "capture"
          ? 0.1 + 0.8 * (total ? done / total : 0)
          : 0.05;

  const hint = ended
    ? t("hint.done", { n: slots.filter((s) => s.state === "done").length })
    : t(`hint.${phase}`);

  return (
    <div
      ref={root}
      role="status"
      aria-live="polite"
      className="dark relative flex min-h-[32rem] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-[#121212] text-[#E5E5E5] dark:border-gray-800"
    >
      <div className="flex items-center gap-2 border-b border-[#2E2E2E] bg-[#1B1B1B] px-4 py-2.5">
        <span className="flex size-7 items-center justify-center rounded-lg bg-linear-to-br from-brand-400 to-brand-600 text-white">
          <CameraIcon className="size-4" />
        </span>
        <h3 className="text-sm font-semibold">{t("title")}</h3>
      </div>
      {ended ? (
        <div className="h-0.5 shrink-0" />
      ) : (
        <div className={RUNNING_BAR} />
      )}

      <AgentStrip
        phase={phase}
        ended={ended}
        commentsRead={status?.commentsRead}
        done={done}
        total={total}
      />

      <div
        data-live="stage"
        className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[17rem_minmax(0,1fr)]"
      >
        <div className="flex flex-col gap-3">
          <Card title={t("progressTitle")}>
            <ul className="px-3.5 py-2">
              {rows.map(({ key, ...row }) => (
                <StepRow key={key} mark={`step-${key}`} {...row} />
              ))}
            </ul>
            <div className="mx-3.5 mb-3 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-700 ease-out",
                  phase === "done" ? "bg-green-500" : "bg-brand-500",
                )}
                style={{ width: `${Math.round(share * 100)}%` }}
              />
            </div>
          </Card>

          <Card title={t("statsTitle")} mark="stats">
            <dl className="px-3.5 py-2 text-xs">
              <Stat name={t("stats.cards")} stat="cards">
                <span
                  key={done}
                  className="inline-block animate-in duration-300 zoom-in-125"
                >
                  {done}
                </span>
                <span className="text-gray-400"> / {total || "–"}</span>
              </Stat>
              <Stat name={t("stats.comments")}>
                {status?.commentsRead !== undefined ? status.commentsRead : "–"}
              </Stat>
              <Stat name={t("stats.time")}>
                <span className="font-jetbrains-mono">
                  {formatClock(elapsed)}
                </span>
              </Stat>
            </dl>
          </Card>
        </div>

        <section className="flex min-h-0 flex-col gap-2">
          <h4 className="text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
            {t("slotsTitle")}
          </h4>
          {slots.length === 0 ? (
            <GhostCards caption={t("readingComments")} />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {slots.map((slot, i) => (
                <Slot key={slot.code} slot={slot} index={i} />
              ))}
            </ul>
          )}
        </section>
      </div>

      <LiveCursors
        agents={agents}
        crew={Math.max(5, crewSize(total, 3))}
        finale={ended ? { text: hint, team: TEAM, onDone: onFinished } : null}
      />

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#2E2E2E] bg-[#1B1B1B] px-4 py-2 text-xs">
        <p className="min-w-0 flex-1 text-gray-600 dark:text-gray-300">
          {hint}
        </p>
        {!ended && (
          <p className="text-amber-600 dark:text-amber-400">
            {t("doNotLeave")}
          </p>
        )}
      </div>
    </div>
  );
}

function Stat({
  name,
  stat,
  children,
}: {
  name: string;
  stat?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between border-b border-gray-100 py-1.5 last:border-b-0 dark:border-white/5">
      <dt className="text-gray-500 dark:text-gray-400">{name}</dt>
      <dd
        data-stat={stat}
        className="text-base font-semibold text-gray-800 tabular-nums dark:text-white/90"
      >
        {children}
      </dd>
    </div>
  );
}

/** One card of the run, in the state the server says it is in. */
function Slot({ slot, index }: { slot: ThreadsCaptureSlot; index: number }) {
  const t = useTranslations("threadsVideo.make.cards");
  const working = slot.state === "working";
  return (
    <li
      data-slot={slot.code}
      data-live={
        working ? "slot-working" : slot.state === "done" ? "slot-done" : "slot"
      }
      className={cn(
        "relative flex aspect-[4/3] flex-col overflow-hidden rounded-xl border transition-[border-color,box-shadow] duration-500",
        slot.state === "done" &&
          "border-green-500/40 bg-white shadow-[0_0_0_1px_rgba(63,185,80,0.25)] dark:border-green-500/40",
        slot.state === "waiting" &&
          "border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03]",
        working &&
          "border-transparent bg-[#171717] shadow-[0_0_30px_rgba(70,95,255,0.35)]",
        slot.state === "missing" &&
          "border-dashed border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.02]",
      )}
    >
      {slot.state === "done" && slot.fileId ? (
        <>
          <img
            src={`/api/files/${slot.fileId}`}
            alt=""
            className="size-full animate-in bg-white object-contain object-top duration-500 fade-in-0 zoom-in-95"
          />
          {/* The shutter: a white flash that fades as the picture lands. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 animate-out bg-white duration-700 fade-out-0 fill-mode-forwards"
          />
          <span className="absolute end-2 top-2 flex size-5 animate-in items-center justify-center rounded-full bg-green-500 text-white shadow duration-300 zoom-in-50">
            <CheckIcon className="size-3" />
          </span>
        </>
      ) : (
        <>
          {working && (
            // A light that runs round the card the browser is on.
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-[70%] animate-spin bg-[conic-gradient(from_0deg,transparent_0deg,#465fff_60deg,#8ea2ff_90deg,transparent_150deg)] [animation-duration:2.2s]"
            />
          )}
          {slot.state === "waiting" && (
            // A wave of light that goes over the cards that wait, one after the other.
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 animate-shimmer bg-[linear-gradient(100deg,transparent,rgba(255,255,255,0.07),transparent)] bg-[length:45%_100%] bg-no-repeat"
              style={{ animationDelay: `${(index % 6) * 260}ms` }}
            />
          )}
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col gap-1.5 p-3",
              working && "relative m-0.5 rounded-[10px] bg-[#171717]",
            )}
          >
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-gray-200 px-1.5 py-0.5 font-medium text-gray-600 dark:bg-white/10 dark:text-gray-300">
                {t(`kind.${slot.kind}`)}
              </span>
              <span className="truncate font-medium text-gray-700 dark:text-gray-200">
                @{slot.username}
              </span>
            </div>
            <p
              className={cn(
                "line-clamp-4 text-xs break-words text-gray-500 dark:text-gray-400",
                slot.state === "waiting" && "opacity-60",
              )}
            >
              {slot.snippet || "…"}
            </p>
            {working && (
              <>
                {/* The viewfinder: four corners, and a line that sweeps down while the browser looks. */}
                {[
                  "start-2 top-2 border-s-2 border-t-2",
                  "end-2 top-2 border-e-2 border-t-2",
                  "start-2 bottom-2 border-s-2 border-b-2",
                  "end-2 bottom-2 border-e-2 border-b-2",
                ].map((c) => (
                  <span
                    key={c}
                    aria-hidden
                    className={cn("absolute size-4 border-brand-500", c)}
                  />
                ))}
                <span
                  aria-hidden
                  className="absolute inset-x-3 h-0.5 animate-scan-y rounded-full bg-brand-500/70 shadow-[0_0_10px_rgba(70,95,255,0.8)]"
                />
              </>
            )}
            <span className="mt-auto text-[11px] text-gray-400 dark:text-gray-500">
              {slot.state === "working"
                ? t("live.slot.working")
                : slot.state === "missing"
                  ? t("live.slot.missing")
                  : t("live.slot.waiting")}
            </span>
          </div>
        </>
      )}
    </li>
  );
}

/**
 * The agents of the run, as a row of pills: who is on it now (a light that pulses in its colour), what each has done, and
 * what it has to show for it. What they say is what the server reports — the comments read, the cards taken.
 */
function AgentStrip({
  phase,
  ended,
  commentsRead,
  done,
  total,
}: {
  phase: string;
  ended: boolean;
  commentsRead?: number;
  done: number;
  total: number;
}) {
  const t = useTranslations("threadsVideo.make.cards.live.agent");
  const order = ["comments", "capture", "saving"];
  const at = ended || phase === "done" ? 3 : Math.max(0, order.indexOf(phase));
  const agents = [
    {
      key: "reader",
      member: 0,
      detail:
        commentsRead !== undefined
          ? t("readerDetail", { n: commentsRead })
          : t("readerWait"),
    },
    {
      key: "camera",
      member: 1,
      detail: total > 0 ? t("cameraDetail", { done, total }) : t("cameraWait"),
    },
    {
      key: "saver",
      member: 4,
      detail: done > 0 ? t("saverDetail", { n: done }) : t("saverWait"),
    },
  ];
  return (
    <div className="flex flex-wrap gap-2 border-b border-[#2E2E2E] bg-[#161616] px-3 py-2">
      {agents.map((agent, i) => {
        const color = SWARM_COLORS[agent.member % SWARM_COLORS.length]!;
        const state = i < at ? "done" : i === at ? "active" : "wait";
        return (
          <div
            key={agent.key}
            className={cn(
              "flex min-w-0 items-center gap-2.5 rounded-full px-3 py-1.5 text-xs transition-colors duration-500",
              state === "active" ? "bg-white/[0.07]" : "bg-white/[0.03]",
            )}
            style={
              state === "active"
                ? {
                    boxShadow: `inset 0 0 0 1px ${color}88, 0 0 18px ${color}33`,
                  }
                : undefined
            }
          >
            <span className="relative flex size-2.5 shrink-0">
              {state === "active" && (
                <span
                  className="absolute inline-flex size-full animate-ping rounded-full opacity-70"
                  style={{ background: color }}
                />
              )}
              <span
                className="relative inline-flex size-2.5 rounded-full"
                style={{ background: state === "wait" ? "#444" : color }}
              />
            </span>
            <span
              className={cn(
                "font-semibold",
                state === "wait" ? "text-[#777]" : "text-[#F2F2F2]",
              )}
            >
              {t(agent.key)}
            </span>
            <span
              className={cn(
                "truncate",
                state === "active" ? "text-[#C9C9C9]" : "text-[#777]",
              )}
            >
              {state === "wait" ? t("waiting") : agent.detail}
              {state === "active" && (
                <span className="ms-0.5 inline-flex w-4 justify-start overflow-hidden align-bottom">
                  <span className="animate-pulse">…</span>
                </span>
              )}
            </span>
            {state === "done" && (
              <CheckIcon className="size-3.5 shrink-0" style={{ color }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * While the comments are read there are no cards yet: ghosts of them take their place — each with a line of light that
 * runs through it and words that appear one after the other — so the screen is busy the way the reading is.
 */
function GhostCards({ caption }: { caption: string }) {
  const widths = [
    ["82%", "64%", "38%"],
    ["70%", "90%", "52%"],
    ["58%", "76%", "30%"],
    ["88%", "46%", "68%"],
    ["64%", "84%", "40%"],
    ["76%", "58%", "72%"],
  ];
  return (
    <div className="flex flex-1 flex-col gap-3">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {widths.map((lines, i) => (
          <li
            key={i}
            data-live="ghost"
            className="relative flex aspect-[4/3] flex-col gap-2.5 overflow-hidden rounded-xl border border-[#2E2E2E] bg-[#171717] p-3.5"
            style={{ animation: `ghost-in 0.6s ease-out ${i * 140}ms both` }}
          >
            <div className="flex items-center gap-2">
              <span
                className="size-7 animate-pulse rounded-full bg-white/10"
                style={{ animationDelay: `${i * 160}ms` }}
              />
              <span
                className="h-2.5 w-24 animate-pulse rounded-full bg-white/10"
                style={{ animationDelay: `${i * 160 + 80}ms` }}
              />
            </div>
            {lines.map((w, k) => (
              <span
                key={k}
                className="h-2 animate-pulse rounded-full bg-white/[0.07]"
                style={{ width: w, animationDelay: `${i * 160 + k * 120}ms` }}
              />
            ))}
            <span className="mt-auto flex gap-3">
              {[0, 1, 2].map((k) => (
                <span
                  key={k}
                  className="h-2 w-8 animate-pulse rounded-full bg-white/[0.05]"
                  style={{ animationDelay: `${k * 200}ms` }}
                />
              ))}
            </span>
            <span
              aria-hidden
              className="absolute inset-x-0 h-12 animate-scan-y bg-gradient-to-b from-transparent via-brand-500/15 to-transparent"
              style={{ animationDelay: `${i * 300}ms` }}
            />
          </li>
        ))}
      </ul>
      <p className="flex items-center justify-center gap-2 text-sm text-gray-400">
        <span className="size-4 animate-spin rounded-full border-2 border-gray-700 border-t-brand-500" />
        {caption}
      </p>
    </div>
  );
}
