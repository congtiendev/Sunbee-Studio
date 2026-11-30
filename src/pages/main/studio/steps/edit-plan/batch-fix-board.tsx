import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { useEffect, useRef } from "react";
import { carry } from "../script/fly-chip";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import {
  MAX_ERASED_SHARE,
  type BatchFixItem,
  type BatchFixOutcome,
  type BatchFixStage,
} from "./batch-fix";

/** Where one picture of the run stands. */
export interface BatchFixRecord {
  stage?: BatchFixStage["kind"];
  parts?: string[];
  erased?: { url: string; share: number };
  outcome?: BatchFixOutcome;
}

export interface BatchFixRun {
  /** The fault the pictures share ("bàn, ghế"). */
  things: string;
  items: BatchFixItem[];
  records: BatchFixRecord[];
  /** The picture worked on now. */
  current: number;
}

const STEPS = ["read", "look", "erase", "check", "save"] as const;
/** How far a stage is along the steps. */
const STEP_OF: Record<BatchFixStage["kind"], number> = {
  read: 0,
  look: 1,
  found: 1,
  erase: 2,
  erased: 3,
  save: 4,
  done: 5,
};
const TEAM = [
  { name: "Reader", member: 0 },
  { name: "Finder", member: 1 },
  { name: "Eraser", member: 2 },
  { name: "Saver", member: 4 },
];
const fileUrl = (fileId: string) => `/api/files/${fileId}`;
const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";

/**
 * Step 3's batch fix as it runs, in the workspace's dark look: the picture being fixed on the bench, each step done to
 * it as the app really does it — read, the AI looking for the part (a line sweeping the picture), the eraser going over
 * it, the new version uncovered over the old one with the share a frame lost, saved — and the pictures of the run down
 * the side, each fixed one carried there by the Saver. When the run is over, `ended` plays the finale.
 */
export function BatchFixBoard({
  run,
  stopping,
  onStop,
  ended,
  onFinished,
}: {
  run: BatchFixRun;
  stopping: boolean;
  onStop: () => void;
  ended: boolean;
  onFinished: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues.batchFix.live");
  const tIssues = useTranslations("videoStudio.editPlan.issues");
  const root = useRef<HTMLDivElement>(null);
  const item = run.items[run.current];
  const record = run.records[run.current] ?? {};
  const stage = record.stage;
  const fixed = run.records.filter((r) => r.outcome?.ok).length;
  const skipped = run.records.filter((r) => r.outcome && !r.outcome.ok).length;
  const settled = fixed + skipped;
  const working = !ended && stage !== undefined && stage !== "done";

  // A fixed picture is carried from the bench to its place in the list.
  const seen = useRef(new Set<number>());
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    run.records.forEach((r, i) => {
      if (!r.outcome?.ok || !r.erased || seen.current.has(i)) return;
      seen.current.add(i);
      const it = run.items[i]!;
      void carry(
        el,
        el.querySelector("[data-fix-bench]"),
        el.querySelector(`[data-fix-queue="${i}"]`),
        r.erased.url,
        `${it.sceneIndex}/${it.shotOrder}`,
      );
    });
  }, [run]);
  // The list keeps the picture worked on in view.
  const currentIndex = run.current;
  useEffect(() => {
    const list = root.current?.querySelector("[data-fix-list]");
    const row = list?.querySelector(`[data-fix-queue="${currentIndex}"]`);
    if (!list || !row) return;
    const delta =
      row.getBoundingClientRect().top -
      list.getBoundingClientRect().top -
      list.clientHeight * 0.3;
    if (Math.abs(delta) > 8) list.scrollBy({ top: delta, behavior: "smooth" });
  }, [currentIndex]);

  // The one at work, on what its step works on.
  // What they glance at between steps: the bench and the share of the frame erased.
  const ROAM = ["[data-fix-bench]", "[data-live=share]", "[data-live=scan]"];
  const agents: LiveAgent[] = [];
  if (working) {
    if (stage === "read")
      agents.push({
        id: "read",
        name: "Reader",
        member: 0,
        targets: ["[data-fix-bench]"],
        roam: ROAM,
      });
    if (stage === "look" || stage === "found")
      agents.push({
        id: "look",
        name: "Finder",
        member: 1,
        targets: ["[data-live=scan]", "[data-fix-bench]"],
        holds: "[data-live=scan]",
        roam: ROAM,
      });
    if (stage === "erase")
      agents.push({
        id: "erase",
        name: "Eraser",
        member: 2,
        targets: ["[data-live=wipe]"],
        holds: "[data-live=wipe]",
        roam: ROAM,
      });
    if (stage === "erased" || stage === "save")
      agents.push({
        id: "save",
        name: "Saver",
        member: 4,
        targets: ["[data-live=carry]", "[data-live=share]", "[data-fix-bench]"],
        holds: "[data-live=carry]",
        roam: ROAM,
      });
  } else if (!ended) {
    agents.push({
      id: "save",
      name: "Saver",
      member: 4,
      targets: ["[data-live=carry]"],
      holds: "[data-live=carry]",
    });
  }

  const share = record.erased?.share ?? 0;
  const stageText = !stage
    ? t("starting")
    : stage === "read"
      ? t("reading")
      : stage === "look"
        ? t("looking", { things: run.things })
        : stage === "found"
          ? t("found", { parts: record.parts?.join(", ") || run.things })
          : stage === "erase"
            ? t("erasing")
            : stage === "erased"
              ? t("share", { share: Math.round(share * 100) })
              : stage === "save"
                ? t("saving")
                : record.outcome?.ok
                  ? t("fixed")
                  : tIssues(
                      `batchFix.skipped.${record.outcome?.reason ?? "error"}`,
                      { detail: record.outcome?.detail ?? "" },
                    );

  return (
    <div
      ref={root}
      role="status"
      aria-live="polite"
      className="dark relative flex h-[min(620px,64vh)] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2E2E2E] bg-[#151515] text-[#D4D4D4]"
    >
      {/* Top: the fault, the counts, stop */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#2A2A2A] px-4 py-2.5">
        <span className="text-sm font-semibold text-[#F2F2F2]">
          {t("title", { things: run.things })}
        </span>
        <span className="min-w-0 flex-1" />
        <span className="rounded-full bg-[#3FB950]/15 px-2.5 py-0.5 text-xs font-semibold text-[#6FD37E] tabular-nums">
          ✓ {fixed} {t("fixedCount")}
        </span>
        <span className="rounded-full bg-[#F5B83D]/15 px-2.5 py-0.5 text-xs font-semibold text-[#F5C76A] tabular-nums">
          ! {skipped} {t("skippedCount")}
        </span>
        {!ended && (
          <button
            type="button"
            disabled={stopping}
            onClick={onStop}
            className="h-7 cursor-pointer rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] hover:bg-[#353535] disabled:cursor-default disabled:opacity-50"
          >
            {stopping ? tIssues("batchFix.stopping") : tIssues("batchFix.stop")}
          </button>
        )}
      </div>
      <div className="h-1 shrink-0 bg-[#222]">
        <div
          className={cn(
            "h-full transition-[width] duration-700 ease-out",
            ended ? "bg-[#3FB950]" : "bg-[#2D8CEB]",
          )}
          style={{
            width: `${Math.round((settled / Math.max(1, run.items.length)) * 100)}%`,
          }}
        />
      </div>
      {working ? (
        <div className={RUNNING_BAR} />
      ) : (
        <div className="h-0.5 shrink-0" />
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_220px] gap-3 p-3">
        {/* The bench: the picture worked on now */}
        <section className="flex min-h-0 flex-col gap-2">
          {item && (
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-[#2A2A2A] px-2 py-0.5 font-semibold text-[#E5E5E5] tabular-nums">
                {tIssues("where", {
                  scene: item.sceneIndex,
                  shot: item.shotOrder,
                })}
              </span>
              <span
                key={`${run.current}-${stage}`}
                className={cn(
                  "min-w-0 flex-1 animate-in truncate duration-300 fade-in-0",
                  stage === "done" && !record.outcome?.ok
                    ? "text-[#F5C76A]"
                    : "text-[#B5B5B5]",
                )}
              >
                {stageText}
              </span>
              <span className="text-[11px] text-[#6E6E6E] tabular-nums">
                {Math.min(run.current + 1, run.items.length)}/{run.items.length}
              </span>
            </div>
          )}
          <div
            data-fix-bench=""
            className={cn(
              "relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#232323_0_25%,#1B1B1B_0_50%)] bg-[length:16px_16px] transition-[border-color,box-shadow] duration-500",
              stage === "look" || stage === "found"
                ? "border-[#2D8CEB]/60 shadow-[0_0_24px_rgba(45,140,235,0.18)]"
                : stage === "erase"
                  ? "border-[#E5484D]/50"
                  : record.outcome?.ok
                    ? "border-[#3FB950]/60"
                    : "border-[#2E2E2E]",
            )}
          >
            {item && (
              <div
                key={run.current}
                className="absolute inset-0 animate-in duration-300 fade-in-0 zoom-in-95"
              >
                <img
                  src={fileUrl(item.fileId)}
                  alt=""
                  className="absolute inset-0 size-full object-contain p-2"
                />
                {/* The new version, uncovered over the old one */}
                {record.erased && (
                  <img
                    src={record.erased.url}
                    alt=""
                    className="absolute inset-0 size-full animate-reveal-x object-contain p-2"
                  />
                )}
                {record.erased && (stage === "erased" || stage === "save") && (
                  <span className="absolute inset-y-0 w-0.5 animate-reveal-edge bg-[#6FD37E] shadow-[0_0_12px_#3FB950]" />
                )}
                {/* The AI looking over it */}
                {(stage === "look" || stage === "found") && (
                  <>
                    <span className="absolute inset-0 bg-[#2D8CEB]/[0.06]" />
                    <span
                      data-live="scan"
                      className="absolute inset-x-2 h-0.5 animate-scan-y bg-[#4BA3FF] shadow-[0_0_14px_3px_rgba(75,163,255,0.55)]"
                    />
                  </>
                )}
                {/* The eraser going over it */}
                {stage === "erase" && (
                  <>
                    <span className="absolute inset-0 animate-pulse bg-[#E5484D]/[0.05]" />
                    <span
                      data-live="wipe"
                      className="absolute size-5 -translate-x-1/2 -translate-y-1/2 animate-wipe rounded-full bg-white/25 shadow-[0_0_16px_rgba(255,255,255,0.35)] ring-2 ring-white/60"
                    />
                  </>
                )}
                {/* What the AI found */}
                {record.parts &&
                  record.parts.length > 0 &&
                  stage !== "done" && (
                    <div className="absolute start-2 top-2 flex flex-wrap gap-1">
                      {record.parts.map((part, i) => (
                        <span
                          key={part}
                          style={{
                            animationDelay: `${i * 90}ms`,
                            animationFillMode: "both",
                          }}
                          className="animate-in rounded-full bg-[#E5484D]/85 px-2 py-0.5 text-[11px] font-semibold text-white shadow duration-300 zoom-in-50"
                        >
                          − {part}
                        </span>
                      ))}
                    </div>
                  )}
                {/* The share a frame lost: the check before saving */}
                {record.erased && stage !== "done" && (
                  <div
                    data-live="share"
                    className="absolute inset-x-3 bottom-3 animate-in rounded-md bg-black/70 px-3 py-2 duration-300 fade-in-0 slide-in-from-bottom-2"
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-[#D4D4D4]">
                        {t("share", { share: Math.round(share * 100) })}
                      </span>
                      <span className="text-[#8A8A8A]">
                        {t("limit", {
                          limit: Math.round(MAX_ERASED_SHARE * 100),
                        })}
                      </span>
                    </div>
                    <div className="relative h-1.5 overflow-hidden rounded-full bg-[#333]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-700 ease-out",
                          share > MAX_ERASED_SHARE
                            ? "bg-[#E5484D]"
                            : "bg-[#3FB950]",
                        )}
                        style={{
                          width: `${Math.min(100, Math.round((share / (MAX_ERASED_SHARE * 2)) * 100))}%`,
                        }}
                      />
                      <span className="absolute inset-y-0 left-1/2 w-px bg-white/50" />
                    </div>
                  </div>
                )}
                {/* The verdict */}
                {stage === "done" && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                    <span
                      className={cn(
                        "flex size-14 animate-in items-center justify-center rounded-full text-2xl font-bold text-white shadow-lg duration-300 zoom-in-50",
                        record.outcome?.ok ? "bg-[#2F8F45]" : "bg-[#B7791F]",
                      )}
                    >
                      {record.outcome?.ok ? "✓" : "!"}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
          {/* The steps of this picture */}
          <ol className="flex shrink-0 items-center gap-1">
            {STEPS.map((step, i) => {
              const at = stage ? STEP_OF[stage] : -1;
              const state =
                at > i || (stage === "done" && record.outcome?.ok)
                  ? "done"
                  : at === i
                    ? "active"
                    : "waiting";
              return (
                <li
                  key={step}
                  className="flex min-w-0 flex-1 items-center gap-1.5"
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold transition-colors duration-300",
                      state === "done"
                        ? "bg-[#3FB950] text-white"
                        : state === "active"
                          ? "bg-[#2D8CEB] text-white ring-4 ring-[#2D8CEB]/20"
                          : "bg-[#2A2A2A] text-[#8A8A8A]",
                    )}
                  >
                    {state === "done" ? "✓" : i + 1}
                  </span>
                  <span
                    className={cn(
                      "truncate text-[11px]",
                      state === "waiting" ? "text-[#6E6E6E]" : "text-[#D4D4D4]",
                    )}
                  >
                    {t(`steps.${step}`)}
                  </span>
                  {i < STEPS.length - 1 && (
                    <span
                      className={cn(
                        "h-px min-w-2 flex-1",
                        state === "done" ? "bg-[#3FB950]/60" : "bg-[#2E2E2E]",
                      )}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        {/* The pictures of the run */}
        <section className="flex min-h-0 flex-col rounded-lg border border-[#2A2A2A] bg-[#1B1B1B]">
          <p className="shrink-0 border-b border-[#2A2A2A] px-3 py-2 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
            {t("queue", { done: settled, total: run.items.length })}
          </p>
          <ul
            data-fix-list=""
            className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5"
          >
            {run.items.map((it, i) => {
              const r = run.records[i] ?? {};
              const now = i === run.current && !r.outcome;
              return (
                <li
                  key={it.fileId}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors duration-300",
                    now
                      ? "bg-[#2D8CEB]/12 ring-1 ring-[#2D8CEB]/50"
                      : r.outcome
                        ? "opacity-80"
                        : "opacity-55",
                  )}
                >
                  <span
                    data-fix-queue={i}
                    className="relative block h-9 w-12 shrink-0 overflow-hidden rounded bg-[#222] ring-1 ring-[#333]"
                  >
                    <img
                      src={
                        r.outcome?.ok && r.erased
                          ? r.erased.url
                          : fileUrl(it.fileId)
                      }
                      alt=""
                      loading="lazy"
                      className="size-full object-contain"
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-[#D4D4D4] tabular-nums">
                    {tIssues("where", {
                      scene: it.sceneIndex,
                      shot: it.shotOrder,
                    })}
                  </span>
                  <span className="flex size-4 shrink-0 items-center justify-center text-[11px] font-bold">
                    {r.outcome ? (
                      <span
                        key="v"
                        className={cn(
                          "animate-in duration-300 zoom-in-50",
                          r.outcome.ok ? "text-[#6FD37E]" : "text-[#F5C76A]",
                        )}
                      >
                        {r.outcome.ok ? "✓" : "!"}
                      </span>
                    ) : now ? (
                      <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#4BA3FF] border-t-transparent" />
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <LiveCursors
        agents={agents}
        crew={crewSize(run.items.length, 2)}
        finale={
          ended
            ? {
                text: t("finale", { count: fixed }),
                team: TEAM,
                onDone: onFinished,
              }
            : null
        }
      />
    </div>
  );
}
