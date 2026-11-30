import { useTranslations } from "@/i18n";
import {
  SPOKEN_CHARS_PER_SECOND,
  spokenCharsFor,
  spokenCharsOf,
} from "@shared/script-cost-estimate";
import type {
  ScriptLive,
  ScriptLiveCheck,
  ScriptLiveSource,
} from "@shared/types";
import { useEffect, useMemo, useRef } from "react";

import { Card, LiveFrame, StepRow, type StepState } from "./script-live-parts";
import { formatClock } from "./format-clock";
import { LiveCursors, crewSize, type LiveAgent } from "./live-cursors";
import { useScriptLive } from "./use-script-live";

export type Translate = ReturnType<typeof useTranslations>;

const SOURCE_KINDS: ScriptLiveSource["kind"][] = [
  "idea",
  "brief",
  "template",
  "skill",
  "documents",
  "length",
  "genre",
];

/**
 * Step 1 while a script is being MADE. Writing by the AI shows what it was given, the text exactly as it writes it,
 * where the work stands and the figures of the text so far — all of it reported by the server, none of it staged.
 * A link or a file being read has no text to show until it is read, so those only say what is being done.
 */
export function ScriptWritingView({
  kind,
  videoId,
  elapsedSec,
}: {
  kind: "fetching" | "transcribing" | "writing";
  videoId: string;
  elapsedSec: number;
}) {
  const t = useTranslations("videoStudio.script");
  const live = useScriptLive(videoId, kind === "writing");

  // The agents at work: each stands for a job the server reports right now, on the thing that job works on.
  const phase = live?.phase;
  const ROAM = ["[data-live=source]", "[data-live=prev-par]", "[data-live=stats]", "[data-live=goal]"];
  const agents: LiveAgent[] = [];
  if (kind === "writing" && live) {
    const rewriting = !live.text && live.previous !== "";
    if (!live.text && phase !== "measuring")
      agents.push(
        rewriting
          ? {
              id: "review",
              name: "Reviewer",
              member: 7,
              targets: ["[data-live=prev-par]"],
              walk: true,
              roam: ROAM,
            }
          : {
              id: "read",
              name: "Reader",
              member: 0,
              targets: ["[data-live=source]"],
              walk: true,
              roam: ROAM,
            },
      );
    if (phase === "measuring")
      agents.push({
        id: "check",
        name: "Checker",
        member: 3,
        targets: ["[data-live=goal]", "[data-live=stats]"],
        roam: ROAM,
      });
    else {
      agents.push({
        id: "write",
        name: "Writer",
        member: 5,
        targets: ["[data-live=caret]", "[data-live=doc-start]"],
        shape: "ibeam",
      });
      // While the text comes in, a second pair of eyes goes over the goal and the sources (for looks: nothing is
      // measured until the text is whole).
      if (live.text)
        agents.push({
          id: "watch",
          name: "Checker",
          member: 3,
          targets: ["[data-live=goal]", "[data-live=stats]"],
          roam: ROAM,
        });
    }
  }

  const hint =
    kind === "fetching"
      ? t("fetchingHint")
      : kind === "transcribing"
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

  return (
    <LiveFrame
      hint={hint}
      clock={formatClock(elapsedSec)}
      warning={t("doNotLeaveHint")}
      overlay={<LiveCursors agents={agents} crew={crewSize(live ? live.sources.length * 3 + live.text.length / 700 : 0, 3)} />}
    >
      {kind === "writing" ? (
        <LiveScreen live={live} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-sm text-gray-600 dark:text-gray-300">
          <span className="size-6 animate-spin rounded-full border-2 border-gray-200 border-t-brand-500 dark:border-white/20" />
          <span>{hint}</span>
        </div>
      )}
    </LiveFrame>
  );
}

function LiveScreen({ live }: { live: ScriptLive | null }) {
  const t = useTranslations("videoStudio.script.writingView");
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,16rem)] lg:overflow-hidden">
      <SourcesPanel sources={live?.sources ?? []} t={t} />
      <DocumentPanel
        text={live?.text ?? ""}
        previous={live?.previous ?? ""}
        attempt={live?.attempt ?? 1}
        ask={
          live?.sources.find(
            (source) => source.kind === "idea" || source.kind === "brief",
          )?.detail ?? ""
        }
        phase={live?.phase ?? "reading"}
        t={t}
      />
      <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
        <ProgressPanel live={live} t={t} />
        <StatsPanel live={live} t={t} />
      </div>
    </div>
  );
}

export function SourcesPanel({
  sources,
  t,
}: {
  sources: ScriptLiveSource[];
  t: Translate;
}) {
  const ordered = [...sources].sort(
    (a, b) => SOURCE_KINDS.indexOf(a.kind) - SOURCE_KINDS.indexOf(b.kind),
  );
  return (
    <Card title={t("sourcesTitle")} className="lg:overflow-y-auto">
      <ul className="flex flex-col gap-2 p-2.5">
        {ordered.length === 0 && (
          <li className="px-1 py-2 text-xs text-gray-500 dark:text-gray-400">
            {t("sourcesWaiting")}
          </li>
        )}
        {ordered.map((source) => (
          <li
            key={source.kind}
            data-live="source"
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-white/[0.04]"
          >
            <p className="text-xs font-semibold">
              {t(`source.${source.kind}`)}
            </p>
            <p className="mt-0.5 line-clamp-4 text-xs break-words text-gray-500 dark:text-gray-400">
              {source.kind === "length"
                ? t("lengthValue", { minutes: source.detail })
                : source.kind === "template"
                  ? t("templateValue", { count: source.detail })
                  : source.detail}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The text with its [notes in brackets] set apart, so they read as notes. */
function Passage({ text }: { text: string }) {
  const parts = useMemo(() => text.split(/(\[[^\]\n]*\])/g), [text]);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("[") && part.endsWith("]") ? (
          <span key={i} className="text-amber-700 dark:text-amber-400">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function DocumentPanel({
  text,
  previous,
  attempt,
  ask,
  phase,
  t,
}: {
  text: string;
  /** The draft the last length check turned down: shown while the next try has not written a word. */
  previous: string;
  attempt: number;
  /** What the user asked for (their idea or brief). */
  ask: string;
  phase: ScriptLive["phase"];
  t: Translate;
}) {
  const box = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  // Follows the writing down the page, unless the user scrolled up to read.
  useEffect(() => {
    const el = box.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [text]);

  return (
    <section className="flex min-h-80 min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-700 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-300">
      <header className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-2 text-[13px] font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">
        <span>{t("docName")}</span>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-brand-600 dark:text-brand-400">
          <span className="size-1.5 animate-pulse rounded-full bg-brand-500" />
          {t(
            phase === "writing"
              ? "statusWriting"
              : phase === "measuring"
                ? "statusMeasuring"
                : "statusThinking",
          )}
        </span>
      </header>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[14px] leading-relaxed break-words whitespace-pre-wrap"
      >
        {text ? (
          <>
            <span data-live="doc-start" className="inline-block size-0" />
            <Passage text={text} />
            {phase === "writing" && (
              <span
                className="ms-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-brand-500"
                data-live="caret"
              />
            )}
          </>
        ) : previous ? (
          <WaitingPage previous={previous} attempt={attempt} t={t} />
        ) : (
          <WaitingPage ask={ask} t={t} />
        )}
      </div>
    </section>
  );
}

/**
 * The page before the new draft has a word: the draft that was turned down (the AI is about to write it again), or on
 * the first try what was asked for, with the lines about to be written shown as a placeholder. Never an empty page.
 */
function WaitingPage({
  previous,
  attempt,
  ask,
  t,
}: {
  previous?: string;
  attempt?: number;
  ask?: string;
  t: Translate;
}) {
  if (previous) {
    return (
      <div>
        <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs whitespace-normal text-amber-700 dark:text-amber-400">
          {t("rewriting", { n: (attempt ?? 2) - 1, next: attempt ?? 2 })}
        </p>
        <span data-live="doc-start" className="block h-0" />
        <div className="opacity-50">
          {previous
            .split(/\n+/)
            .filter((line) => line.trim())
            .map((line, i) => (
              <p key={i} data-live="prev-par" className="mb-2">
                <Passage text={line} />
              </p>
            ))}
        </div>
      </div>
    );
  }
  return (
    <div className="whitespace-normal">
      {ask && (
        <>
          <p className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase dark:text-gray-500">
            {t("askTitle")}
          </p>
          <p className="mt-1 mb-4 text-base font-semibold text-gray-800 dark:text-white/90">
            {ask}
          </p>
        </>
      )}
      <span data-live="doc-start" className="block h-0" />
      <div className="space-y-2.5" aria-hidden>
        {[92, 100, 84, 96, 60].map((width, i) => (
          <div
            key={i}
            className="h-3 animate-pulse rounded bg-gray-200 dark:bg-white/10"
            style={{ width: `${width}%`, animationDelay: `${i * 140}ms` }}
          />
        ))}
      </div>
      <p className="mt-4 text-xs text-gray-400 dark:text-gray-500">
        {t("emptyText")}
      </p>
    </div>
  );
}

/** What a length check found, in words. A check that ends the run says which draft is kept. */
function checkNote(t: Translate, check: ScriptLiveCheck, n: number): string {
  const fmt = (v: number) => v.toLocaleString("vi-VN");
  const kept = check.keep !== undefined;
  const args = {
    n,
    have: fmt(check.have),
    min: fmt(check.min),
    max: fmt(check.max),
    keep: check.keep ?? n,
  };
  // The rewrite was no nearer the target than the draft before it: that one is kept, no more is written.
  if (kept && check.keep !== n) return t("checkNotBetter", args);
  if (check.have < check.min)
    return t(kept ? "checkShortFinal" : "checkShort", {
      ...args,
      gap: fmt(check.min - check.have),
    });
  if (check.have > check.limit)
    return t(kept ? "checkLongFinal" : "checkLong", {
      ...args,
      gap: fmt(check.have - check.max),
    });
  if (check.have > check.max)
    return t("checkLongTolerated", {
      ...args,
      gap: fmt(check.have - check.max),
    });
  return t("checkOk", args);
}

/** Where the work stands, from what the server reports: sources read, each try written, each length check. */
export function ProgressPanel({
  live,
  t,
  after = [],
}: {
  live: ScriptLive | null;
  t: Translate;
  /** Steps after the writing (the script being put together on the page): the writing is over, its steps are done. */
  after?: { key: string; state: StepState; label: string; note?: string }[];
}) {
  const over = after.length > 0;
  const phase = live?.phase ?? "reading";
  const checks = live?.checks ?? [];
  const attempt = live?.attempt ?? 1;
  const rows: {
    key: string;
    state: StepState;
    label: string;
    note?: string;
  }[] = [
    {
      key: "read",
      state: phase === "reading" && !live?.sources.length ? "active" : "done",
      label: t("stage.read"),
    },
  ];
  for (let n = 1; n <= attempt; n++) {
    const written = n < attempt || checks.length >= n || phase === "measuring";
    rows.push({
      key: `write${n}`,
      state: written ? "done" : phase === "reading" ? "waiting" : "active",
      label: t(n > 1 ? "stage.rewrite" : "stage.write", { n }),
      note: !written
        ? t(phase === "writing" ? "noteWriting" : "noteThinking")
        : undefined,
    });
    const check = checks[n - 1];
    if (check) {
      rows.push({
        key: `check${n}`,
        state: "done",
        label: t("stage.measure"),
        note: checkNote(t, check, n),
      });
    } else if (n === attempt && phase === "measuring") {
      rows.push({
        key: `check${n}`,
        state: "active",
        label: t("stage.measure"),
      });
    }
  }
  return (
    <Card title={t("progressTitle")}>
      <ul className="px-3.5 py-2">
        {[...(over ? rows.map((row) => (row.state === "done" ? row : { ...row, state: "done" as const, note: undefined })) : rows), ...after].map(({ key, ...row }) => (
          <StepRow key={key} {...row} />
        ))}
      </ul>
    </Card>
  );
}

/** The figures of the text as it stands, and how far it is toward the length asked for. */
export function StatsPanel({
  live,
  t,
  text: given,
}: {
  live: ScriptLive | null;
  t: Translate;
  /** The finished text, when the run is over (the live answer is gone by then). */
  text?: string;
}) {
  const text = given ?? live?.text ?? "";
  const spoken = spokenCharsOf(text);
  const paragraphs = text.split(/\n+/).filter((line) => line.trim()).length;
  const minutes = Number(
    live?.sources.find((source) => source.kind === "length")?.detail,
  );
  const goal = minutes > 0 ? spokenCharsFor(minutes * 60) : 0;
  const rows: [string, string][] = [
    [t("chars"), text.length.toLocaleString("vi-VN")],
    [t("paragraphs"), String(paragraphs)],
    [t("duration"), formatClock(Math.round(spoken / SPOKEN_CHARS_PER_SECOND))],
  ];
  return (
    <Card title={t("statsTitle")} mark="stats">
      <dl className="px-3.5 py-2">
        {rows.map(([name, value]) => (
          <div
            key={name}
            className="flex items-baseline justify-between border-b border-gray-200 py-1.5 dark:border-gray-800"
          >
            <dt className="text-xs text-gray-500 dark:text-gray-400">{name}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {goal > 0 && (
        <div data-live="goal" className="px-3.5 pt-1 pb-3">
          <div className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400">
            <span>{t("goalTitle")}</span>
            <span className="tabular-nums">
              {spoken.toLocaleString("vi-VN")} / {goal.toLocaleString("vi-VN")}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${spoken >= goal ? "bg-green-500" : "bg-brand-500"}`}
              style={{ width: `${Math.min(100, (spoken / goal) * 100)}%` }}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
