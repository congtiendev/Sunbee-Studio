import { useCapcutSupport } from "@/hooks/use-capcut-support";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale, useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  EditReviewExport,
  EditReviewExportLive,
  EditReviewExportResponse,
  EditReviewIssuesResponse,
} from "@shared/edit-plan";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fly, isVisible, reducedMotion } from "../script/fly-chip";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import { useLivePoll } from "../script/use-live-poll";
import { FilmStandardChips } from "./film-standard";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const DARK_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40";
const PRIMARY_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40";
const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";
const STEPS = ["frames", "sound", "looking", "saving"] as const;
const TEAM = [
  { name: "Cutter", member: 0 },
  { name: "Listener", member: 3 },
  { name: "Reviewer", member: 1 },
  { name: "Recorder", member: 4 },
];
/** The loudness the mix aims at, and how far off is still fine (as the server judges it). */
const LUFS_TARGET = -16;
const LUFS_OFF = 4;

/**
 * "AI xem video đã xuất": the videos exported from CapCut for this video (the app copies them into its videos/ folder),
 * one picked, and the AI reads frames of it and measures its sound. It changes nothing in the video: what it finds goes
 * to the box of problems (`onDone` hands that box over to the page). An export no longer wanted can be deleted here.
 *
 * While it looks, what the server does shows as it goes (`GET /api/edit-plan/review/exports/live`): the frame sheets
 * cut one by one, the sound measured, the Reviewers on the sheets each AI call reads, what they found flown to the
 * count. Then the team's finale, then the result.
 */
export default function ExportReviewDialog({
  open,
  onOpenChange,
  videoId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** The box of problems after the look (open ones). */
  onDone: (box: EditReviewIssuesResponse) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.exportReview");
  const capcut = useCapcutSupport() === true;
  const locale = useLocale();
  const [exports, setExports] = useState<EditReviewExport[] | null>(null);
  const [planBuiltAt, setPlanBuiltAt] = useState<string | undefined>();
  const [picked, setPicked] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<EditReviewExportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The export asked to be deleted (confirmed in its own row), and the one being deleted. */
  const [deleteAsk, setDeleteAsk] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [finale, setFinale] = useState(false);
  /** Each look's number: the sheets of one look are not taken from the browser's copy of the last one's. */
  const [run, setRun] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const read = useCallback(
    () => apiClient.editPlan.reviewExportLive(videoId),
    [videoId],
  );
  const polled = useLivePoll(read, working);
  const [lastLive, setLastLive] = useState<EditReviewExportLive | null>(null);
  if (polled && polled !== lastLive) setLastLive(polled);
  const live = polled ?? lastLive;

  // Each opening reads the exports again (a new one may have come since).
  useEffect(() => {
    if (!open) return;
    let active = true;
    setResult(null);
    setError(null);
    setLastLive(null);
    setDeleteAsk(null);
    apiClient.editPlan
      .reviewExports(videoId)
      .then((res) => {
        if (!active) return;
        setExports(res.exports);
        setPlanBuiltAt(res.planBuiltAt);
        setPicked(res.exports[0]?.name ?? null);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [open, videoId]);

  const chosen = exports?.find((e) => e.name === picked);
  /** The saved build was made after this export: it may be older than the build the shots are matched against. */
  const older = Boolean(
    chosen &&
    planBuiltAt &&
    new Date(planBuiltAt).getTime() > new Date(chosen.modifiedAt).getTime(),
  );

  const start = async () => {
    if (!picked) return;
    setWorking(true);
    setRun((n) => n + 1);
    setLastLive(null);
    setError(null);
    setResult(null);
    setFinale(false);
    try {
      const done = await apiClient.editPlan.reviewExport(videoId, picked);
      setResult(done);
      onDone(done.box);
      if (!reducedMotion()) setFinale(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const remove = async (name: string) => {
    setDeleting(name);
    setError(null);
    try {
      const res = await apiClient.editPlan.deleteExport(videoId, name);
      setExports(res.exports);
      setPlanBuiltAt(res.planBuiltAt);
      if (picked === name) setPicked(res.exports[0]?.name ?? null);
      if (result?.name === name) setResult(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
      setDeleteAsk(null);
    }
  };

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });

  // ---- the look as it goes
  const sheets = useMemo(() => live?.sheets ?? [], [live]);
  const calls = useMemo(() => live?.calls ?? [], [live]);
  const workingCall = calls.findIndex((c) => c.state === "working");
  const sheetState = (index: number) => {
    const call = calls.find((c) => c.sheets.includes(index));
    return call?.state ?? "waiting";
  };
  // What each AI call found flies from its sheets to the count.
  const seenCalls = useRef(new Set<number>());
  useEffect(() => {
    if (working && calls.every((c) => c.state === "waiting"))
      seenCalls.current = new Set();
    const el = root.current;
    if (!el) return;
    calls.forEach((call, i) => {
      if (call.state !== "done" || seenCalls.current.has(i)) return;
      seenCalls.current.add(i);
      const sheet = el.querySelector(`[data-export-sheet="${call.sheets[0]}"]`);
      if (call.found > 0 && sheet && isVisible(sheet, el))
        fly(
          el,
          sheet,
          el.querySelector("[data-live=export-found]"),
          t("live.foundChip", { count: call.found }),
          "#C23B40",
        );
    });
  }, [calls, working, t]);
  // The sheet being cut, or read, stays in view.
  const focusSheet =
    workingCall >= 0
      ? calls[workingCall]!.sheets[0]
      : live?.phase === "frames"
        ? sheets.at(-1)?.index
        : undefined;
  useEffect(() => {
    if (focusSheet === undefined) return;
    const grid = root.current?.querySelector("[data-export-grid]");
    const sheet = grid?.querySelector(`[data-export-sheet="${focusSheet}"]`);
    if (!grid || !sheet) return;
    const delta =
      sheet.getBoundingClientRect().top -
      grid.getBoundingClientRect().top -
      grid.clientHeight * 0.3;
    if (Math.abs(delta) > 8) grid.scrollBy({ top: delta, behavior: "smooth" });
  }, [focusSheet]);

  // What they glance at while they wait: the sheets on screen, the sound meter, the list of what was found.
  const ROAM = ["[data-export-sheet]", "[data-live=export-meter]", "[data-live=export-found]"];
  const agents: LiveAgent[] = [];
  if (working && live) {
    if (live.phase === "frames" && sheets.length > 0)
      agents.push({
        id: "cut",
        name: "Cutter",
        member: 0,
        targets: [`[data-export-sheet="${sheets.at(-1)!.index}"]`],
        roam: ROAM,
      });
    if (live.phase === "sound")
      agents.push({
        id: "listen",
        name: "Listener",
        member: 3,
        targets: ["[data-live=export-meter]"],
        roam: ROAM,
      });
    if (workingCall >= 0)
      calls[workingCall]!.sheets.slice(0, 3).forEach((index, k) =>
        agents.push({
          id: `review${k}`,
          name: `Reviewer ${k + 1}`,
          member: 1 + k * 4,
          targets: [
            `[data-export-sheet="${index}"] [data-live=export-scan]`,
            `[data-export-sheet="${index}"]`,
          ],
          holds: `[data-export-sheet="${index}"] [data-live=export-scan]`,
          roam: ROAM,
        }),
      );
    if (live.phase === "saving")
      agents.push({
        id: "record",
        name: "Recorder",
        member: 4,
        targets: ["[data-live=export-found]"],
        roam: ROAM,
      });
  }
  const showBoard = working || finale || (result !== null && sheets.length > 0);
  const stepAt = live
    ? STEPS.indexOf(live.phase as (typeof STEPS)[number])
    : -1;
  const lufs = live?.sound?.loudnessLufs ?? result?.loudnessLufs;
  const lufsShare =
    lufs === undefined ? 0 : Math.min(1, Math.max(0, (lufs + 30) / 24));

  return (
    <Dialog open={open} onOpenChange={(next) => !working && onOpenChange(next)}>
      {/* The workspace's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside). */}
      <DialogContent className="dark flex h-[88vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(1240px,95vw)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#2A2A2A] py-3 ps-4 pe-14">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-[#2D8CEB] to-[#1D63B0] text-white shadow-[0_4px_14px_rgba(45,140,235,0.35)]"
            aria-hidden
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              <rect x="1.8" y="3" width="12.4" height="10" rx="1.6" />
              <path d="M6.5 6v4l3.5-2z" fill="currentColor" />
            </svg>
          </span>
          <DialogHeader className="min-w-0 flex-1 gap-0.5 text-start">
            <DialogTitle className="text-[15px] font-semibold text-[#F2F2F2]">
              {t("title")}
            </DialogTitle>
            <DialogDescription
              className="line-clamp-1 text-xs text-[#8A8A8A]"
              title={t(capcut ? "description" : "descriptionCodeOnly")}
            >
              {t(capcut ? "description" : "descriptionCodeOnly")}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div
          ref={root}
          className="relative grid min-h-0 flex-1 grid-cols-[minmax(300px,360px)_minmax(0,1fr)] gap-2 p-2"
        >
          {/* Left: the exports */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
            <p className="flex h-10 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
              {t("ws.list")}
              {exports && (
                <span className="rounded-full bg-[#2E2E2E] px-1.5 text-[10px] text-[#B5B5B5] tabular-nums">
                  {exports.length}
                </span>
              )}
            </p>
            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2">
              {exports === null && !error && (
                <p className="flex items-center gap-2 p-2 text-xs text-[#8A8A8A]">
                  <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#4BA3FF] border-t-transparent" />
                  {t("loading")}
                </p>
              )}
              {exports?.length === 0 && (
                <p className="rounded-md border border-dashed border-[#2E2E2E] px-3 py-8 text-center text-xs text-[#8A8A8A]">
                  {t(capcut ? "empty" : "emptyCodeOnly")}
                </p>
              )}
              {exports && exports.length > 0 && (
                <ul
                  className="space-y-1.5"
                  role="radiogroup"
                  aria-label={t("pick")}
                >
                  {exports.map((file, i) => {
                    const on = file.name === picked;
                    const asking = deleteAsk === file.name;
                    return (
                      <li
                        key={file.name}
                        style={{
                          animationDelay: `${Math.min(i, 10) * 35}ms`,
                          animationFillMode: "both",
                        }}
                        className={cn(
                          "group relative animate-in overflow-hidden rounded-md border transition-colors duration-300 fade-in-0 slide-in-from-left-2",
                          asking
                            ? "border-[#E5484D]/60 bg-[#E5484D]/[0.07]"
                            : on
                              ? "border-[#2D8CEB]/70 bg-[#2D8CEB]/10"
                              : "border-[#2A2A2A] bg-[#202020] hover:border-[#3A3A3A]",
                          deleting === file.name && "animate-pulse",
                        )}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={working || deleting !== null}
                          onClick={() => setPicked(file.name)}
                          className="flex w-full cursor-pointer items-center gap-2.5 p-2.5 pe-10 text-start outline-none disabled:cursor-default"
                        >
                          <span
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                              on
                                ? "border-[#4BA3FF] bg-[#2D8CEB]"
                                : "border-[#4A4A4A]",
                            )}
                          >
                            {on && (
                              <span className="size-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="rounded bg-[#2E2E2E] px-1.5 py-0.5 text-[10px] font-bold text-[#E5E5E5] tabular-nums">
                                V{file.version}
                              </span>
                              {file.fromScene !== undefined && (
                                <span className="text-[10.5px] text-[#8A8A8A] tabular-nums">
                                  {t("ws.scenes", {
                                    from: file.fromScene,
                                    to: file.toScene ?? file.fromScene,
                                  })}
                                </span>
                              )}
                            </span>
                            <span
                              className="mt-0.5 block truncate text-xs font-medium text-[#D4D4D4]"
                              title={file.name}
                            >
                              {file.name}
                            </span>
                            <span className="block text-[11px] text-[#8A8A8A] tabular-nums">
                              {t("size", {
                                size: (file.size / 1_000_000).toFixed(1),
                              })}{" "}
                              · {when(file.modifiedAt)}
                            </span>
                          </span>
                        </button>
                        {/* Delete: asked in the row, done on the second press */}
                        {asking ? (
                          <div className="flex animate-in items-center gap-2 border-t border-[#E5484D]/30 px-2.5 py-2 text-[11px] duration-200 fade-in-0 slide-in-from-top-1">
                            <span className="me-auto text-[#FFB3B5]">
                              {t("ws.deleteAsk")}
                            </span>
                            <button
                              type="button"
                              className="cursor-pointer rounded px-2 py-1 font-semibold text-[#D4D4D4] hover:bg-[#2A2A2A]"
                              onClick={() => setDeleteAsk(null)}
                            >
                              {t("ws.cancel")}
                            </button>
                            <button
                              type="button"
                              disabled={deleting !== null}
                              onClick={() => void remove(file.name)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#E5484D] px-2 py-1 font-semibold text-white hover:bg-[#F0585D] disabled:opacity-50"
                            >
                              {deleting === file.name && (
                                <span className="size-2.5 animate-spin rounded-full border-[1.5px] border-white border-t-transparent" />
                              )}
                              {t("ws.delete")}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              working || deleting !== null || (working && on)
                            }
                            onClick={() => setDeleteAsk(file.name)}
                            title={t("ws.delete")}
                            aria-label={`${t("ws.delete")} ${file.name}`}
                            className="absolute end-2 top-2.5 flex size-7 cursor-pointer items-center justify-center rounded-md text-[#8A8A8A] opacity-0 transition-all group-hover:opacity-100 hover:bg-[#E5484D]/15 hover:text-[#FF8A8E] focus-visible:opacity-100 disabled:hidden"
                          >
                            <svg
                              viewBox="0 0 16 16"
                              className="size-4"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                            >
                              <path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.7 8.5h6.6l.7-8.5M6.8 7v4M9.2 7v4" />
                            </svg>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Right: the picked export — or the look at it as it goes, then what it found */}
          <section className="relative flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#161616]">
            {showBoard ? (
              <>
                {/* The steps */}
                <div className="flex shrink-0 items-center gap-2 border-b border-[#2A2A2A] px-3 py-2.5">
                  {STEPS.map((step, i) => {
                    const state =
                      !working || stepAt > i
                        ? "done"
                        : stepAt === i
                          ? "active"
                          : "waiting";
                    return (
                      <div
                        key={step}
                        className="flex min-w-0 flex-1 items-center gap-1.5"
                      >
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold transition-colors duration-300",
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
                            "truncate text-[11.5px]",
                            state === "waiting"
                              ? "text-[#6E6E6E]"
                              : "text-[#D4D4D4]",
                          )}
                        >
                          {t(`live.steps.${step}`)}
                        </span>
                        {i < STEPS.length - 1 && (
                          <span
                            className={cn(
                              "h-px min-w-2 flex-1",
                              state === "done"
                                ? "bg-[#3FB950]/60"
                                : "bg-[#2E2E2E]",
                            )}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                {working ? (
                  <div className={RUNNING_BAR} />
                ) : (
                  <div className="h-0.5 shrink-0" />
                )}

                <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_230px] gap-3 p-3">
                  {/* The frame sheets */}
                  <div className="flex min-h-0 flex-col">
                    <p className="mb-2 flex items-center gap-2 text-[11px] text-[#8A8A8A]">
                      <span className="font-semibold tracking-wide uppercase">
                        {t("live.sheets", {
                          done: sheets.length,
                          total: live?.totalSheets || sheets.length,
                        })}
                      </span>
                      <span className="ms-auto truncate">
                        {live?.name ?? result?.name}
                      </span>
                    </p>
                    <div
                      data-export-grid=""
                      className="grid custom-scrollbar min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto pe-1 xl:grid-cols-3"
                    >
                      {sheets.map((sheet) => {
                        const state = sheetState(sheet.index);
                        return (
                          <figure
                            key={sheet.index}
                            data-export-sheet={sheet.index}
                            className={cn(
                              "relative animate-in overflow-hidden rounded-md border bg-[#1E1E1E] duration-500 fade-in-0 zoom-in-90",
                              state === "working"
                                ? "border-[#2D8CEB]/70 shadow-[0_0_20px_rgba(45,140,235,0.25)]"
                                : state === "done"
                                  ? "border-[#3A4A3E]"
                                  : "border-[#2A2A2A]",
                            )}
                          >
                            <div className="relative aspect-video">
                              <img
                                src={apiClient.editPlan.reviewExportSheetUrl(
                                  videoId,
                                  sheet.index,
                                  run,
                                )}
                                alt=""
                                className={cn(
                                  "absolute inset-0 size-full object-cover transition-opacity duration-500",
                                  state === "done" && "opacity-70",
                                )}
                              />
                              {state === "working" && (
                                <>
                                  <span className="absolute inset-0 bg-[#2D8CEB]/10" />
                                  <span
                                    data-live="export-scan"
                                    className="absolute inset-x-1 h-0.5 animate-scan-y bg-[#4BA3FF] shadow-[0_0_12px_3px_rgba(75,163,255,0.55)]"
                                  />
                                </>
                              )}
                              {state === "done" && (
                                // Read by the AI (what it found is counted for its whole call, on the right).
                                <span className="absolute end-1 top-1 flex size-4 animate-in items-center justify-center rounded-full bg-[#2F8F45] text-[9px] font-bold text-white duration-300 zoom-in-50">
                                  ✓
                                </span>
                              )}
                            </div>
                            <figcaption className="truncate px-1.5 py-1 font-jetbrains-mono text-[10px] text-[#8A8A8A]">
                              {sheet.labels[0]}
                            </figcaption>
                          </figure>
                        );
                      })}
                      {working &&
                        live?.phase === "frames" &&
                        Array.from(
                          {
                            length: Math.max(
                              0,
                              Math.min(
                                3,
                                (live.totalSheets || 0) - sheets.length,
                              ),
                            ),
                          },
                          (_, i) => (
                            <div
                              key={`ph${i}`}
                              className="aspect-video animate-pulse rounded-md border border-dashed border-[#2E2E2E] bg-[#1B1B1B]"
                            />
                          ),
                        )}
                    </div>
                  </div>

                  {/* The sound, measured; what was found */}
                  <div className="flex min-h-0 flex-col gap-2">
                    <div
                      data-live="export-meter"
                      className={cn(
                        "rounded-md border bg-[#1B1B1B] p-3 transition-colors duration-300",
                        live?.phase === "sound" && working
                          ? "border-[#F5B83D]/60"
                          : "border-[#2A2A2A]",
                      )}
                    >
                      <p className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                        {t("live.sound")}
                        {live?.phase === "sound" && working && (
                          <span
                            className="ms-auto flex h-3 items-end gap-0.5"
                            aria-hidden
                          >
                            {[0, 1, 2, 3].map((i) => (
                              <span
                                key={i}
                                className="w-0.5 origin-bottom animate-equalizer rounded-full bg-[#F5B83D]"
                                style={{
                                  height: "100%",
                                  animationDelay: `${i * 120}ms`,
                                }}
                              />
                            ))}
                          </span>
                        )}
                      </p>
                      <p className="text-lg font-bold text-[#F2F2F2] tabular-nums">
                        {lufs !== undefined ? `${lufs.toFixed(1)} LUFS` : "—"}
                      </p>
                      {/* The gauge: −30 … −6, the target band lit */}
                      <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-[#2A2A2A]">
                        <span
                          className="absolute inset-y-0 bg-[#3FB950]/25"
                          style={{
                            left: `${((LUFS_TARGET - LUFS_OFF + 30) / 24) * 100}%`,
                            width: `${((LUFS_OFF * 2) / 24) * 100}%`,
                          }}
                        />
                        <span
                          className={cn(
                            "absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out",
                            lufs !== undefined &&
                              Math.abs(lufs - LUFS_TARGET) > LUFS_OFF
                              ? "bg-[#E5484D]"
                              : "bg-[#3FB950]",
                          )}
                          style={{ width: `${lufsShare * 100}%` }}
                        />
                        <span
                          className="absolute inset-y-0 w-px bg-white/70"
                          style={{
                            left: `${((LUFS_TARGET + 30) / 24) * 100}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#8A8A8A]">
                        {t("live.target", { lufs: LUFS_TARGET })} ·{" "}
                        {t("live.silences", {
                          count:
                            live?.sound?.silences ??
                            result?.silences.length ??
                            0,
                        })}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#2A2A2A] bg-[#1B1B1B] p-3">
                      <p className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                        {t("live.found")}
                      </p>
                      <p
                        data-live="export-found"
                        key={live?.found ?? result?.found}
                        className="mt-1 inline-block animate-in text-2xl font-bold text-[#FF8A8E] tabular-nums duration-300 zoom-in-125"
                      >
                        {result?.found ?? live?.found ?? 0}
                      </p>
                      <p className="text-[11px] text-[#8A8A8A]">
                        {t("live.calls", {
                          done: calls.filter((c) => c.state === "done").length,
                          total: calls.length,
                        })}
                      </p>
                    </div>
                    {result && !working && (
                      <div className="animate-in space-y-1 rounded-md border border-[#3FB950]/30 bg-[#3FB950]/[0.06] p-3 text-[11.5px] duration-500 fade-in-0 slide-in-from-bottom-2">
                        <p className="font-semibold text-[#6FD37E]">
                          {t("live.result", {
                            frames: result.framesRead,
                            duration: Math.round(result.durationSec),
                            found: result.found,
                          })}
                        </p>
                        {result.silences.length > 0 && (
                          <p className="text-[#B5B5B5]">
                            {t("silences", {
                              list: result.silences
                                .map(
                                  (s) =>
                                    `${s.fromSec.toFixed(1)}–${s.toSec.toFixed(1)} s`,
                                )
                                .join(", "),
                            })}
                          </p>
                        )}
                        {result.standard && (
                          <div className="pt-1">
                            <FilmStandardChips table={result.standard} />
                          </div>
                        )}
                        {result.planNewer && (
                          <p className="text-[#F5C76A]">{t("older")}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : chosen ? (
              <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
                <div className="relative min-h-0 flex-1 overflow-hidden rounded-md bg-black">
                  <video
                    key={chosen.name}
                    src={apiClient.editPlan.exportVideoUrl(
                      videoId,
                      chosen.name,
                      chosen.modifiedAt,
                    )}
                    controls
                    preload="metadata"
                    className="absolute inset-0 size-full object-contain"
                  />
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-[#2E2E2E] px-1.5 py-0.5 text-[11px] font-bold text-[#E5E5E5]">
                    V{chosen.version}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[#D4D4D4]">
                    {chosen.name}
                  </span>
                  <span className="text-[#8A8A8A] tabular-nums">
                    {t("size", { size: (chosen.size / 1_000_000).toFixed(1) })}{" "}
                    · {when(chosen.modifiedAt)}
                  </span>
                </div>
                {older && (
                  <p className="shrink-0 rounded-md bg-[#F5B83D]/10 px-3 py-2 text-xs text-[#F5C76A]">
                    {t("older")}
                  </p>
                )}
                <p className="shrink-0 text-[11px] leading-relaxed text-[#8A8A8A]">
                  {t("ws.howItWorks")}
                </p>
              </div>
            ) : (
              <p className="m-auto px-6 text-center text-sm text-[#8A8A8A]">
                {exports?.length === 0 ? t(capcut ? "empty" : "emptyCodeOnly") : t("ws.pickOne")}
              </p>
            )}
            <LiveCursors
              agents={agents}
              crew={crewSize(sheets.length, 3)}
              finale={
                finale
                  ? {
                      text: t("live.finale"),
                      team: TEAM,
                      onDone: () => setFinale(false),
                    }
                  : null
              }
            />
          </section>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#2A2A2A] px-4 py-2.5">
          <p
            className={cn(
              "me-auto min-w-0 flex-1 truncate text-xs",
              error ? "text-[#FF8A8E]" : "text-[#8A8A8A]",
            )}
          >
            {error ??
              (working
                ? t(
                    `live.hint.${live?.phase === "done" || !live ? "frames" : live.phase}`,
                  )
                : "")}
          </p>
          <button
            type="button"
            className={DARK_BUTTON}
            disabled={working}
            onClick={() => onOpenChange(false)}
          >
            {t("close")}
          </button>
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={working || !picked || finale}
            onClick={() => void start()}
          >
            {working && (
              <span className="size-3 animate-spin rounded-full border-[1.5px] border-white border-t-transparent" />
            )}
            {result ? t("again") : t("start")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
