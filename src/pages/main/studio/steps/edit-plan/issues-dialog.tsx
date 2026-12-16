import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiClient } from "@/lib/api-client";
import { pathParams, studioUrl } from "@/lib/paths";
import { cn } from "@/utils";
import type {
  EditExportFixOutcome,
  EditPictureToRedo,
  EditReviewIssue,
} from "@shared/edit-plan";
import type { ImageToolsTarget } from "@shared/image-tools";
import { ImageEditorDialog } from "@/components/shared/image-editor-dialog";
import { Spinner } from "@/components/ui/spinner";
import { UndoIcon } from "@/icons";
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../script/fly-chip";
import {
  autoFixable,
  autoFixItems,
  batchFixGroups,
  runBatchFix,
  type BatchFixOutcome,
} from "./batch-fix";
import { BatchFixBoard, type BatchFixRun } from "./batch-fix-board";
import { DuplicatesPanel } from "./duplicates-panel";
import { SurfaceEditsPanel } from "./surface-edits-panel";
import { mediaUrl } from "./editor-audio";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The kinds listed on the left of the pictures tab; the last one is the AI's problems with the build. */
type PictureKind = "missing" | "check" | "seated" | "issues";
/** Which kind of the list a picture to make belongs to. */
const PICTURE_KIND_OF: Record<EditPictureToRedo["reason"], PictureKind> = {
  missing: "missing",
  review: "check",
  check: "check",
  seated: "seated",
  hands: "seated",
};

/** The stored file behind a picture's URL (`/api/files/:id`), if it is one. */
const fileIdOf = (url: string) => /^\/api\/files\/([^/?#]+)/.exec(url)?.[1];

/**
 * The box of problems the AI's look at the builds could not put right: what it saw, what it tried, the builder's rules
 * that touched the shot and the shot's frame. "Sao chép báo cáo" copies it all as text to hand to whoever fixes the
 * builder (a Claude Code session) — no need to describe the error again.
 */
export default function IssuesDialog({
  open,
  onOpenChange,
  videoId,
  issues,
  markdown,
  toMake,
  onToMake,
  onChanged,
  onRebuild,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** The open ones (and the resolved ones once "show done" is on). */
  issues: EditReviewIssue[];
  /** The report of the open ones. */
  markdown: string;
  /** The pictures that need making (again), read from the video's pictures. */
  toMake: EditPictureToRedo[];
  /** Read again when the box opens. */
  onToMake: (items: EditPictureToRedo[]) => void;
  /** The box after a change (and whether it includes the resolved ones). */
  onChanged: (
    issues: EditReviewIssue[],
    markdown: string,
    /** A report is shown: the box stays open even with nothing open any more. */
    keepOpen?: boolean,
  ) => void;
  /** Close the box and build again (after the AI saved fixes as edits of the video). */
  onRebuild?: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues");
  const capcut = useCapcutSupport() === true;
  const [showDone, setShowDone] = useState(false);
  const showDoneRef = useRef(showDone);
  useEffect(() => {
    showDoneRef.current = showDone;
  }, [showDone]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The scenes whose pictures are to be made again (asked, not yet confirmed). */
  const [redo, setRedo] = useState<number[] | null>(null);
  /** A picture made again and again and still wrong, to leave out of the video (asked, not yet confirmed). */
  const [dropping, setDropping] = useState<EditPictureToRedo | null>(null);
  /** The picture open in the image tools ("Sửa ảnh"), with words to start the AI pick with. */
  const [editing, setEditing] = useState<{
    target: ImageToolsTarget;
    suggestion: string;
  } | null>(null);
  /** The kind of problem picked in the list on the left: the right side shows only that kind (none: everything). */
  const [kind, setKind] = useState<PictureKind | null>(null);
  const toMakeShown = toMake.filter(
    (i) => kind === null || PICTURE_KIND_OF[i.reason] === kind,
  );
  /** Pictures with the same fault, fixed in one go (the group asked about, the run, its outcome). */
  const fixGroups = batchFixGroups(toMakeShown);
  const [fixAsk, setFixAsk] = useState<(typeof fixGroups)[number] | null>(null);
  const [fixing, setFixing] = useState<{
    done: number;
    total: number;
    where: string;
    stopping: boolean;
  } | null>(null);
  const [fixReport, setFixReport] = useState<BatchFixOutcome[] | null>(null);
  const stopFix = useRef(false);
  /** The run as it goes, picture by picture and step by step, for the live board; and its finale. */
  const [fixRun, setFixRun] = useState<BatchFixRun | null>(null);
  const [fixFinale, setFixFinale] = useState(false);
  const fixGroup = async (group: (typeof fixGroups)[number]) => {
    stopFix.current = false;
    setFixReport(null);
    setError(null);
    setFixFinale(false);
    setFixing({
      done: 0,
      total: group.items.length,
      where: "",
      stopping: false,
    });
    setFixRun({
      things: group.key,
      items: group.items,
      records: group.items.map(() => ({})),
      current: 0,
    });
    let fixedAny = false;
    try {
      const outcomes = await runBatchFix(videoId, group.items, {
        shouldStop: () => stopFix.current,
        onStage: (index, stage) =>
          setFixRun((prev) => {
            if (!prev) return prev;
            const records = [...prev.records];
            const was = records[index] ?? {};
            records[index] = {
              ...was,
              stage: stage.kind,
              ...(stage.kind === "found" ? { parts: stage.parts } : {}),
              ...(stage.kind === "erased"
                ? { erased: { url: stage.url, share: stage.share } }
                : {}),
              ...(stage.kind === "done" ? { outcome: stage.outcome } : {}),
            };
            return { ...prev, records, current: index };
          }),
        onProgress: (done, item) =>
          setFixing((prev) =>
            prev
              ? {
                  ...prev,
                  done,
                  where: t("where", {
                    scene: item.sceneIndex,
                    shot: item.shotOrder,
                  }),
                }
              : prev,
          ),
      });
      setFixReport(outcomes);
      fixedAny = outcomes.some((o) => o.ok);
      onToMake(
        (await apiClient.editPlan.picturesToRedo(videoId, showDoneRef.current))
          .items,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setFixing(null);
      // The team's finale over the board when something was fixed; else the board goes at once.
      if (fixedAny && !reducedMotion()) setFixFinale(true);
      else setFixRun(null);
    }
  };
  /** "AI tự sửa" of problems seen in an exported video: the ones being looked at, then what became of each. */
  const [exportFixing, setExportFixing] = useState<string[] | null>(null);
  const [exportReport, setExportReport] = useState<{
    outcomes: EditExportFixOutcome[];
    rebuild: boolean;
  } | null>(null);
  const fixExport = async (ids: string[]) => {
    if (ids.length === 0) return;
    setExportFixing(ids);
    setExportReport(null);
    setError(null);
    try {
      const res = await apiClient.editPlan.fixExportIssues(
        videoId,
        ids,
        showDoneRef.current,
      );
      setExportReport({ outcomes: res.outcomes, rebuild: res.rebuild });
      onChanged(res.issues, res.markdown, true);
      // A picture sent to step 2 shows in the list of pictures to make.
      if (res.outcomes.some((o) => o.result === "picture"))
        onToMake(
          (
            await apiClient.editPlan.picturesToRedo(
              videoId,
              showDoneRef.current,
            )
          ).items,
        );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExportFixing(null);
    }
  };
  /** A line's picture put back to the one before its edit (the asset being put back), and a count that tells the panel
   *  of AI desk erasures to read itself again. */
  const [reverting, setReverting] = useState<string | null>(null);
  const [editsVersion, setEditsVersion] = useState(0);
  const revertPicture = async (item: EditPictureToRedo) => {
    if (!item.assetId) return;
    setReverting(item.assetId);
    setError(null);
    try {
      await apiClient.imageTools.revert({
        videoId,
        assetId: item.assetId,
      });
      setEditsVersion((v) => v + 1);
      onToMake(
        (await apiClient.editPlan.picturesToRedo(videoId, showDoneRef.current))
          .items,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setReverting(null);
    }
  };
  /** A picture shown large in its own modal (not a new tab). */
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(
    null,
  );

  const openScenes = [
    ...new Set(
      issues
        .filter(
          (i) =>
            i.status === "open" &&
            i.picture &&
            i.kind !== "export" &&
            i.sceneIndex !== undefined,
        )
        .map((i) => i.sceneIndex!),
    ),
  ].sort((a, b) => a - b);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiClient.editPlan
      .picturesToRedo(videoId, showDone)
      .then((res) => active && onToMake(res.items))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, videoId, showDone]);
  const scenesOf = (reason: EditPictureToRedo["reason"]) =>
    [
      ...new Set(
        toMake.filter((i) => i.reason === reason).map((i) => i.sceneIndex),
      ),
    ].sort((a, b) => a - b);
  const missingScenes = scenesOf("missing");
  // Planned again at step 2: the seated hints and the hands drawn apart from their person (scene 28).
  const seatedScenes = [
    ...new Set([...scenesOf("seated"), ...scenesOf("hands")]),
  ].sort((a, b) => a - b);
  const reviewCount = toMake.filter(
    (i) => i.reason === "review" || i.reason === "check",
  ).length;

  /** Step 2 in a NEW tab (this one keeps the build and its box of problems), with what it should do on its own. */
  const openStep2 = (params: Record<string, string>) => {
    const url = new URL(studioUrl(videoId, "assets"), window.location.origin);
    for (const [key, value] of Object.entries(params))
      url.searchParams.set(key, value);
    window.open(url.toString(), "_blank");
  };
  /** Plan these scenes again, write the prompts of their new pictures and save the pack. */
  const toAssets = (scenes: number[]) =>
    openStep2({ [pathParams.redoScenes]: scenes.join(",") });
  const shown = issues.filter((i) => showDone || i.status === "open");
  // Two kinds, told apart: what a new PICTURE puts right, and what only a change to the builder's RULES does.
  const pictureIssues = shown.filter((i) => i.picture);
  const ruleIssues = shown.filter((i) => !i.picture);
  const pictureTotal =
    toMake.length + pictureIssues.filter((i) => i.status === "open").length;
  const ruleOpenCount = ruleIssues.filter((i) => i.status === "open").length;
  const [tabPick, setTabPick] = useState<"picture" | "rules" | null>(null);
  const tab = tabPick ?? (pictureTotal > 0 ? "picture" : "rules");
  // A picture problem of a scene whose pictures are waiting to be made again describes the OLD picture (and the old
  // shot plan): shown as a compact line to close, not as a card that repeats what the list above says.
  const missingShots = new Set(
    toMake
      .filter((m) => m.reason === "missing")
      .map((m) => `${m.sceneIndex}/${m.shotOrder ?? 1}`),
  );
  const waitsForPicture = (i: EditReviewIssue) =>
    i.sceneIndex !== undefined &&
    missingShots.has(`${i.sceneIndex}/${i.shotOrder ?? 1}`);
  const isStale = (i: EditReviewIssue) =>
    i.picture && i.status === "open" && waitsForPicture(i);
  // A kind picked on the left narrows the pictures tab: the AI's problems with the build show only for their own kind
  // (or for none picked), the pictures to make only for theirs.
  const onlyKind = tab === "picture" ? kind : null;
  const showIssues = onlyKind === null || onlyKind === "issues";
  const staleIssues =
    tab === "picture" && showIssues ? pictureIssues.filter(isStale) : [];
  const listed = (
    tab === "picture" ? (showIssues ? pictureIssues : []) : ruleIssues
  ).filter((i) => !isStale(i));
  const makeShown =
    tab === "picture" && onlyKind !== "issues" ? toMakeShown : [];
  /** The problems seen in an exported video, open, in the list shown: what "AI tự sửa" looks at again. */
  const exportOpen = listed.filter(
    (i) => i.kind === "export" && i.status === "open",
  );
  /** The lines whose picture the AI may fix on its own by erasing (not marked done or skipped). */
  const autoAll = autoFixItems(makeShown.filter((item) => !item.mark));

  const run = async (
    task: () => Promise<{ issues: EditReviewIssue[]; markdown: string }>,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const next = await task();
      onChanged(next.issues, next.markdown);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const resolve = (ids: string[], resolved: boolean, skipped = false) =>
    run(() =>
      apiClient.editPlan.resolveReviewIssues(videoId, ids, resolved, showDone, skipped),
    );
  /** Lines marked done or skipped by the user ("đã xử lý", "bỏ qua"), or unmarked: the list read again. */
  const markLines = async (
    keys: string[],
    status: "done" | "skipped" | null,
  ) => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.editPlan.markPicturesToRedo(videoId, keys, status);
      onToMake(
        (await apiClient.editPlan.picturesToRedo(videoId, showDoneRef.current))
          .items,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const toggleDone = (next: boolean) => {
    setShowDone(next);
    void run(() => apiClient.editPlan.reviewIssues(videoId, next));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        {/* The workspace's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside). */}
        <DialogContent className="dark flex h-[90vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(1180px,94vw)]">
          {/* Top bar */}
          <div className="flex shrink-0 items-center gap-3 border-b border-[#2A2A2A] py-3 ps-4 pe-14">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-[#F5B83D] to-[#C9861A] text-[#1B1B1B] shadow-[0_4px_14px_rgba(245,184,61,0.3)]"
              aria-hidden
            >
              <svg
                viewBox="0 0 16 16"
                className="size-4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M8 2.5 14 13H2z" strokeLinejoin="round" />
                <path d="M8 6.5v3M8 11.3v.2" />
              </svg>
            </span>
            <DialogHeader className="min-w-0 flex-1 gap-0.5 text-start">
              <DialogTitle className="text-[15px] font-semibold text-[#F2F2F2]">
                {t("title")}
              </DialogTitle>
              <DialogDescription
                className="line-clamp-1 text-xs text-[#8A8A8A]"
                title={t("description")}
              >
                {t("description")}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-[250px_minmax(0,1fr)] gap-2 p-2">
            {/* Left: the two kinds of problems, and what each holds */}
            <aside className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
              <p className="flex h-10 shrink-0 items-center border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                {t("tabsLabel")}
              </p>
              <div
                role="tablist"
                aria-label={t("tabsLabel")}
                aria-orientation="vertical"
                className="space-y-1 p-2"
              >
                {(
                  [
                    ["picture", pictureTotal, "#2D8CEB"],
                    ["rules", ruleOpenCount, "#F5B83D"],
                  ] as const
                ).map(([key, count, color]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTabPick(key)}
                    className={cn(
                      "relative w-full cursor-pointer overflow-hidden rounded-md px-3 py-2.5 text-start transition-colors",
                      tab === key ? "bg-[#262626]" : "hover:bg-[#222]",
                    )}
                  >
                    {tab === key && (
                      <span
                        className="absolute inset-y-1.5 start-0 w-[3px] rounded-full"
                        style={{ background: color }}
                      />
                    )}
                    <span className="flex items-center gap-2">
                      <span
                        className={cn(
                          "text-[13px] font-semibold",
                          tab === key ? "text-[#F2F2F2]" : "text-[#B5B5B5]",
                        )}
                      >
                        {t(`tabs.${key}`, { count }).replace(/\s*\(\d+\)$/, "")}
                      </span>
                      <span
                        className="ms-auto rounded-full px-1.5 text-[11px] font-semibold tabular-nums"
                        style={{
                          background: count ? `${color}26` : "#2A2A2A",
                          color: count ? color : "#8A8A8A",
                        }}
                      >
                        {count}
                      </span>
                    </span>
                    {tab === key && (
                      <span className="mt-1 block text-[11px] leading-relaxed text-[#8A8A8A]">
                        {t(`tabsHint.${key}`)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {tab === "picture" && (
                <div
                  role="group"
                  aria-label={t("tabs.picture", { count: 0 })}
                  className="mx-2 space-y-1 rounded-md border border-[#2A2A2A] bg-[#181818] p-2.5 text-[11.5px]"
                >
                  {(
                    [
                      [
                        "missing",
                        toMake.filter((i) => i.reason === "missing").length,
                      ],
                      [
                        "check",
                        toMake.filter(
                          (i) => i.reason === "check" || i.reason === "review",
                        ).length,
                      ],
                      [
                        "seated",
                        toMake.filter(
                          (i) => i.reason === "seated" || i.reason === "hands",
                        ).length,
                      ],
                      [
                        "issues",
                        pictureIssues.filter((i) => i.status === "open").length,
                      ],
                    ] as const
                  ).map(([key, n]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={kind === key}
                      disabled={n === 0 && kind !== key}
                      onClick={() => setKind(kind === key ? null : key)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-start transition-colors disabled:cursor-default",
                        kind === key
                          ? "bg-[#2D8CEB]/20 ring-1 ring-[#2D8CEB]/50"
                          : n
                            ? "hover:bg-[#232323]"
                            : "",
                      )}
                    >
                      <span
                        className={cn(
                          "truncate",
                          kind === key ? "text-[#F2F2F2]" : "text-[#9A9A9A]",
                        )}
                      >
                        {key === "issues"
                          ? t("kinds.issues")
                          : t(`toMake.reason.${key}`)}
                      </span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          n ? "text-[#E5E5E5]" : "text-[#5A5A5A]",
                        )}
                      >
                        {n}
                      </span>
                    </button>
                  ))}
                  <p className="px-1.5 pt-1 text-[10.5px] leading-snug text-[#6E6E6E]">
                    {kind ? (
                      <button
                        type="button"
                        onClick={() => setKind(null)}
                        className="cursor-pointer text-[#2D8CEB] hover:underline"
                      >
                        {t("kinds.showAll")}
                      </button>
                    ) : (
                      t("kinds.filterHint")
                    )}
                  </p>
                </div>
              )}
              <div className="mt-auto border-t border-[#2A2A2A] p-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleDone(!showDone)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[#B5B5B5] hover:bg-[#222] disabled:opacity-50"
                >
                  <span
                    className={cn(
                      "relative h-4 w-7 shrink-0 rounded-full transition-colors",
                      showDone ? "bg-[#2D8CEB]" : "bg-[#3A3A3A]",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 size-3 rounded-full bg-white transition-all",
                        showDone ? "start-3.5" : "start-0.5",
                      )}
                    />
                  </span>
                  {t("showDone")}
                </button>
              </div>
            </aside>

            {/* Right: the problems of the kind picked */}
            <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#161616]">
              {fixRun && (
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  <BatchFixBoard
                    run={fixRun}
                    stopping={fixing?.stopping ?? false}
                    onStop={() => {
                      stopFix.current = true;
                      setFixing((prev) =>
                        prev ? { ...prev, stopping: true } : prev,
                      );
                    }}
                    ended={fixFinale}
                    onFinished={() => {
                      setFixFinale(false);
                      setFixRun(null);
                    }}
                  />
                </div>
              )}
              <div
                className={cn(
                  "custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-3 [&_[data-slot=button]]:rounded-md",
                  fixRun && "hidden",
                )}
              >
                {tab === "picture" && kind === null && (
                  <SurfaceEditsPanel
                    videoId={videoId}
                    version={editsVersion}
                    onPreview={setPreview}
                    onReverted={() => {
                      void apiClient.editPlan
                        .picturesToRedo(videoId, showDoneRef.current)
                        .then((res) => onToMake(res.items))
                        .catch(() => undefined);
                    }}
                  />
                )}
                {tab === "picture" && kind === null && (
                  <DuplicatesPanel
                    videoId={videoId}
                    onFixed={() => {
                      void apiClient.editPlan
                        .picturesToRedo(videoId, showDoneRef.current)
                        .then((res) => onToMake(res.items))
                        .catch(() => undefined);
                    }}
                  />
                )}
                {makeShown.length > 0 && (
                  <section className="relative space-y-3 overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-4 ps-5 before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-[#2D8CEB]">
                    <h3 className="text-[13px] font-semibold text-[#F2F2F2]">
                      {t("toMake.title", { count: makeShown.length })}
                    </h3>
                    <p className="text-xs text-gray-600 dark:text-gray-300">
                      {t("toMake.hint")}
                    </p>
                    {/* The same fault in many pictures: fixed in one go with the image tools. */}
                    {(fixGroups.length > 0 ||
                      autoAll.length > 0 ||
                      fixing ||
                      fixReport) && (
                      <div className="space-y-2 rounded-md border border-[#3FB950]/30 bg-[#3FB950]/[0.06] p-3 text-xs">
                        {fixing ? (
                          <div className="flex flex-wrap items-center gap-2 text-emerald-900 dark:text-emerald-200">
                            <Spinner className="size-4" />
                            <span className="me-auto">
                              {t("batchFix.running", {
                                done: fixing.done,
                                total: fixing.total,
                                where: fixing.where,
                              })}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="rounded-full"
                              disabled={fixing.stopping}
                              onClick={() => {
                                stopFix.current = true;
                                setFixing((prev) =>
                                  prev ? { ...prev, stopping: true } : prev,
                                );
                              }}
                            >
                              {fixing.stopping
                                ? t("batchFix.stopping")
                                : t("batchFix.stop")}
                            </Button>
                          </div>
                        ) : (
                          [
                            ...(autoAll.length > 0
                              ? [
                                  {
                                    key: t("batchFix.autoThings"),
                                    things: [],
                                    items: autoAll,
                                    auto: true,
                                  },
                                ]
                              : []),
                            ...fixGroups.map((g) => ({ ...g, auto: false })),
                          ].map((group) => (
                            <div
                              key={group.key}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <span className="me-auto text-emerald-900 dark:text-emerald-200">
                                {group.auto
                                  ? t("batchFix.autoGroup", {
                                      count: group.items.length,
                                      lines: makeShown.filter(
                                        (item) =>
                                          !item.mark && autoFixable(item),
                                      ).length,
                                    })
                                  : t("batchFix.group", {
                                      things: group.key,
                                      count: group.items.length,
                                    })}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                className="rounded-full"
                                disabled={busy}
                                onClick={() => setFixAsk(group)}
                              >
                                {t(
                                  group.auto
                                    ? "batchFix.autoRun"
                                    : "batchFix.run",
                                  {
                                    count: group.items.length,
                                  },
                                )}
                              </Button>
                            </div>
                          ))
                        )}
                        {fixReport && !fixing ? (
                          <div className="space-y-1 border-t border-emerald-200 pt-2 dark:border-emerald-500/30">
                            <p className="font-medium text-emerald-900 dark:text-emerald-200">
                              {t("batchFix.done", {
                                fixed: fixReport.filter((o) => o.ok).length,
                                total: fixReport.length,
                              })}
                            </p>
                            {fixReport
                              .filter((o) => !o.ok)
                              .map((o) => (
                                <p
                                  key={o.item.fileId}
                                  className="text-amber-800 dark:text-amber-300"
                                >
                                  {t("where", {
                                    scene: o.item.sceneIndex,
                                    shot: o.item.shotOrder,
                                  })}
                                  :{" "}
                                  {t(
                                    `batchFix.skipped.${o.reason ?? "error"}`,
                                    { detail: o.detail ?? "" },
                                  )}
                                </p>
                              ))}
                          </div>
                        ) : null}
                      </div>
                    )}
                    <ul className="space-y-1.5">
                      {makeShown.map((item, i) => (
                        <li
                          key={`${item.sceneIndex}-${item.shotOrder ?? 0}-${i}`}
                          className={cn(
                            "flex items-start gap-3 rounded-md border border-[#2A2A2A] bg-[#202020] p-2.5 text-xs transition-opacity",
                            item.mark && "opacity-55",
                          )}
                        >
                          {item.imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreview({
                                  url: item.imageUrl!,
                                  title: `${t("where", { scene: item.sceneIndex, shot: item.shotOrder ?? 1 })} — ${t("toMake.imageAlt")}`,
                                })
                              }
                              className="block h-12 w-20 shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-white/10"
                            >
                              <img
                                src={item.imageUrl}
                                alt={t("toMake.imageAlt")}
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                            </button>
                          ) : null}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-white px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                                {t("where", {
                                  scene: item.sceneIndex,
                                  shot: item.shotOrder ?? 1,
                                })}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 font-medium",
                                  item.reason === "seated" ||
                                    item.reason === "hands"
                                    ? "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300"
                                    : "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300",
                                )}
                              >
                                {t(`toMake.reason.${item.reason}`)}
                              </span>
                            </div>
                            <p className="text-gray-700 dark:text-gray-200">
                              {item.description}
                            </p>
                            <p className="text-gray-500 dark:text-gray-400">
                              {item.reason === "hands"
                                ? t("toMake.why.hands", {
                                    name: item.things?.[0] ?? "",
                                  })
                                : item.things?.length
                                  ? t("toMake.why.seatedTwice", {
                                      things: item.things.join(", "),
                                    })
                                  : t(`toMake.why.${item.reason}`)}
                            </p>
                            {item.dropAdvised && item.assetId ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-2 py-1.5 dark:bg-amber-500/10">
                                <span className="text-amber-800 dark:text-amber-300">
                                  {t("toMake.dropAdvice", {
                                    tries: item.tries ?? 0,
                                  })}
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full"
                                  onClick={() => setDropping(item)}
                                >
                                  {t("toMake.drop")}
                                </Button>
                              </div>
                            ) : item.tries ? (
                              <p className="text-gray-500 dark:text-gray-400">
                                {t("toMake.tries", { tries: item.tries })}
                              </p>
                            ) : null}
                            {/* "Sửa ảnh": take a part out in the image tools instead of making the picture again. */}
                            {item.assetId &&
                            item.imageUrl &&
                            item.reason !== "missing" &&
                            item.reason !== "hands" &&
                            fileIdOf(item.imageUrl) ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="rounded-full"
                                disabled={busy}
                                onClick={() =>
                                  setEditing({
                                    target: {
                                      fileId: fileIdOf(item.imageUrl!)!,
                                      videoId,
                                      assetId: item.assetId!,
                                    },
                                    suggestion: item.things?.length
                                      ? t("toMake.eraseThings", {
                                          things: item.things.join(", "),
                                        })
                                      : "",
                                  })
                                }
                              >
                                {t("toMake.erase")}
                              </Button>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {/* Only on a picture that was edited (an AI fix or the image tools): put back the one before. */}
                              {item.edit && item.assetId ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className={cn(
                                    "size-8 rounded-full p-0",
                                    item.edit.surface &&
                                      "border-[#E5484D]/60! text-[#FF8A8E]!",
                                  )}
                                  disabled={busy || reverting !== null}
                                  aria-label={t("surfaceEdits.revert")}
                                  title={`${t("surfaceEdits.revert")} — ${
                                    item.edit.surface
                                      ? t("toMake.editedSurface", {
                                          note: item.edit.note,
                                        })
                                      : t("toMake.edited", {
                                          note: item.edit.note,
                                        })
                                  }`}
                                  onClick={() => void revertPicture(item)}
                                >
                                  {reverting === item.assetId ? (
                                    <Spinner className="size-3.5" />
                                  ) : (
                                    <UndoIcon className="size-4" />
                                  )}
                                </Button>
                              ) : null}
                              {/* Hands drawn apart from their person: erasing can't fix it — the AI plans the scene again. */}
                              {item.reason === "hands" && !item.mark ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="rounded-full"
                                  disabled={busy}
                                  title={t("toMake.replanOneHint")}
                                  onClick={() => setRedo([item.sceneIndex])}
                                >
                                  {t("toMake.replanOne", {
                                    scene: item.sceneIndex,
                                  })}
                                </Button>
                              ) : null}
                              {autoFixable(item) && !item.mark ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="rounded-full"
                                  disabled={busy || fixing !== null}
                                  title={t("toMake.autoFixHint")}
                                  onClick={() =>
                                    void fixGroup({
                                      key: t("batchFix.autoThings"),
                                      things: [],
                                      items: autoFixItems([item]),
                                    })
                                  }
                                >
                                  {t("toMake.autoFix")}
                                </Button>
                              ) : null}
                              {item.mark ? (
                                <>
                                  <span
                                    className={cn(
                                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                      item.mark === "done"
                                        ? "bg-[#3FB950]/15 text-[#6FD37E]"
                                        : "bg-[#2E2E2E] text-[#B5B5B5]",
                                    )}
                                  >
                                    {t(`toMake.marked.${item.mark}`)}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="rounded-full"
                                    disabled={busy}
                                    onClick={() =>
                                      void markLines([item.key], null)
                                    }
                                  >
                                    {t("toMake.unmark")}
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="rounded-full"
                                    disabled={busy}
                                    onClick={() =>
                                      void markLines([item.key], "done")
                                    }
                                  >
                                    {t("toMake.markDone")}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="rounded-full"
                                    disabled={busy}
                                    onClick={() =>
                                      void markLines([item.key], "skipped")
                                    }
                                  >
                                    {t("toMake.markSkip")}
                                  </Button>
                                </>
                              )}
                              {item.noteId ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setError(null);
                                    try {
                                      await apiClient.editPlan.dismissReviewPictures(
                                        videoId,
                                        [item.noteId!],
                                      );
                                      onToMake(
                                        (
                                          await apiClient.editPlan.picturesToRedo(
                                            videoId,
                                            showDoneRef.current,
                                          )
                                        ).items,
                                      );
                                    } catch (err) {
                                      setError(errorMessage(err));
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  {t("toMake.dismissNote")}
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-3 pt-1">
                      {missingScenes.length > 0 &&
                        (kind === null || kind === "missing") && (
                          <div className="max-w-64 space-y-1">
                            <Button
                              type="button"
                              size="sm"
                              className="rounded-full"
                              onClick={() =>
                                openStep2({
                                  [pathParams.redoScenes]:
                                    missingScenes.join(","),
                                  [pathParams.redoReplan]: "0",
                                })
                              }
                            >
                              {t("toMake.pack", {
                                list: missingScenes.join(", "),
                              })}
                            </Button>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t("toMake.packHint")}
                            </p>
                          </div>
                        )}
                      {reviewCount > 0 &&
                        (kind === null || kind === "check") && (
                          <div className="max-w-64 space-y-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="rounded-full"
                              onClick={() =>
                                openStep2({ [pathParams.redoPrompts]: "1" })
                              }
                            >
                              {t("toMake.review", { count: reviewCount })}
                            </Button>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t("toMake.reviewHint")}
                            </p>
                          </div>
                        )}
                      {seatedScenes.length > 0 &&
                        (kind === null || kind === "seated") && (
                          <div className="max-w-64 space-y-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="rounded-full"
                              disabled={busy}
                              onClick={() => setRedo(seatedScenes)}
                            >
                              {t("toMake.replan", {
                                list: seatedScenes.join(", "),
                              })}
                            </Button>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t("toMake.replanHint")}
                            </p>
                          </div>
                        )}
                    </div>
                  </section>
                )}
                {listed.length === 0 &&
                  staleIssues.length === 0 &&
                  makeShown.length === 0 && (
                    <p className="rounded-lg border border-dashed border-[#2E2E2E] px-4 py-10 text-center text-sm text-[#8A8A8A]">
                      {t(`empty.${tab}`)}
                    </p>
                  )}
                {staleIssues.length > 0 && (
                  <section className="space-y-2 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                        {t("stale.title", { count: staleIssues.length })}
                      </h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy}
                        onClick={() =>
                          void resolve(
                            staleIssues.map((i) => i.id),
                            true,
                          )
                        }
                      >
                        {t("stale.closeAll")}
                      </Button>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300">
                      {t("stale.hint")}
                    </p>
                    <ul className="space-y-1.5">
                      {staleIssues.map((issue) => (
                        <li key={issue.id} className="space-y-0.5 text-xs">
                          <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                            {t("where", {
                              scene: issue.sceneIndex ?? 0,
                              shot: issue.shotOrder ?? 1,
                            })}
                          </span>
                          <p className="line-clamp-2 text-gray-600 dark:text-gray-300">
                            {issue.problem}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {(exportOpen.length > 0 || exportReport) && (
                  <section className="space-y-3 rounded-lg border border-[#7C5CD6]/40 bg-[#7C5CD6]/10 p-3">
                    {exportOpen.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="me-auto min-w-0 text-xs text-[#D4D4D4]">
                          {t("exportFix.bar", { count: exportOpen.length })}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-full"
                          disabled={busy || exportFixing !== null}
                          onClick={() =>
                            void fixExport(exportOpen.map((i) => i.id))
                          }
                        >
                          {exportFixing && <Spinner className="size-3.5" />}
                          {exportFixing
                            ? t("exportFix.running", {
                                count: exportFixing.length,
                              })
                            : t("exportFix.all", { count: exportOpen.length })}
                        </Button>
                      </div>
                    )}
                    {exportReport && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="me-auto text-xs font-semibold text-[#F2F2F2]">
                            {t("exportFix.report", {
                              fixed: exportReport.outcomes.filter(
                                (o) => o.result === "fixed",
                              ).length,
                              total: exportReport.outcomes.length,
                            })}
                          </p>
                          {exportReport.rebuild && onRebuild && (
                            <Button
                              type="button"
                              size="sm"
                              className="rounded-full"
                              onClick={() => {
                                setExportReport(null);
                                onRebuild();
                              }}
                            >
                              {t("exportFix.rebuild")}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-full"
                            onClick={() => setExportReport(null)}
                          >
                            {t("exportFix.close")}
                          </Button>
                        </div>
                        <ul className="space-y-1">
                          {exportReport.outcomes.map((o) => (
                            <li key={o.id} className="text-xs leading-relaxed">
                              <span
                                className={cn(
                                  "me-1.5 rounded-full px-2 py-0.5 font-medium",
                                  o.result === "fixed"
                                    ? "bg-[#3FB950]/15 text-[#3FB950]"
                                    : o.result === "picture"
                                      ? "bg-[#2D8CEB]/15 text-[#4BA3FF]"
                                      : o.result === "notThere"
                                        ? "bg-white/10 text-[#D4D4D4]"
                                        : "bg-[#F5B83D]/15 text-[#F5B83D]",
                                )}
                              >
                                {t(`exportFix.result.${o.result}`)}
                              </span>
                              {o.sceneIndex !== undefined && (
                                <span className="me-1.5 text-[#8A8A8A]">
                                  {t("where", {
                                    scene: o.sceneIndex,
                                    shot: o.shotOrder ?? 1,
                                  })}
                                </span>
                              )}
                              <span className="text-[#D4D4D4]">{o.note}</span>
                            </li>
                          ))}
                        </ul>
                        {exportReport.rebuild && (
                          <p className="text-[11px] text-[#8A8A8A]">
                            {t(capcut ? "exportFix.rebuildHint" : "exportFix.rebuildHintCodeOnly")}
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                )}
                {listed.map((issue) => (
                  <article
                    key={issue.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-lg border border-s-[3px] p-3 sm:flex-row",
                      issue.status === "open"
                        ? "border-[#2E2E2E] border-s-[#F5B83D] bg-[#1B1B1B]"
                        : "border-[#2A2A2A] border-s-[#3FB950] bg-[#181818] opacity-70",
                      exportFixing?.includes(issue.id) &&
                        "relative overflow-hidden border-s-[#7C5CD6]",
                    )}
                  >
                    {/* Looked at by the AI right now: a light sweeping over the card. */}
                    {exportFixing?.includes(issue.id) && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-linear-to-b from-transparent via-[#7C5CD6]/20 to-transparent motion-safe:animate-[scan-y_1.8s_ease-in-out_infinite]"
                      />
                    )}
                    {issue.framePath ? (
                      <div className="shrink-0 space-y-1 sm:w-56">
                        <button
                          type="button"
                          onClick={() =>
                            setPreview({
                              url: mediaUrl(videoId, issue.framePath!),
                              title: `${t("where", { scene: issue.sceneIndex ?? 0, shot: issue.shotOrder ?? 1 })} — ${t("frameAlt")}`,
                            })
                          }
                          className="block w-full cursor-zoom-in"
                        >
                          <img
                            src={mediaUrl(videoId, issue.framePath)}
                            alt={t("frameAlt")}
                            loading="lazy"
                            className="aspect-video w-full rounded-lg border border-gray-200 object-cover dark:border-gray-800"
                          />
                        </button>
                        {/* A snapshot from when the AI saw the error — not the picture as it is now. */}
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {issue.picture && waitsForPicture(issue)
                            ? t("frameStale")
                            : t("frameCaption", {
                                time: new Date(
                                  issue.updatedAt,
                                ).toLocaleString(),
                              })}
                        </p>
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-full bg-white px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                          {issue.sceneIndex !== undefined
                            ? t("where", {
                                scene: issue.sceneIndex,
                                shot: issue.shotOrder ?? 1,
                              })
                            : t("whole")}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          {t(`kind.${issue.kind}`)}
                        </span>
                        {issue.occurrences > 1 && (
                          <span className="text-gray-500 dark:text-gray-400">
                            {t("occurrences", { count: issue.occurrences })}
                          </span>
                        )}
                        {issue.status === "resolved" && (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            {t("resolved")}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-800 dark:text-white/90">
                        {issue.problem}
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-300">
                        <span className="font-medium">{t("tried")}</span>{" "}
                        {issue.tried}
                      </p>
                      {issue.rules.length > 0 && (
                        <p className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                          <span className="font-medium">{t("rules")}</span>
                          {issue.rules.map((rule) => (
                            <code
                              key={rule}
                              className="font-mono rounded bg-white px-1.5 py-0.5 text-[11px] text-gray-700 dark:bg-white/10 dark:text-gray-200"
                            >
                              {rule}
                            </code>
                          ))}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:self-start">
                      {issue.status === "open" &&
                        issue.picture &&
                        issue.kind !== "export" &&
                        issue.sceneIndex !== undefined && (
                          <Button
                            type="button"
                            size="sm"
                            className="rounded-full"
                            disabled={busy}
                            onClick={() => setRedo([issue.sceneIndex!])}
                          >
                            {t("redoScene", { scene: issue.sceneIndex })}
                          </Button>
                        )}
                      {issue.status === "open" && issue.kind === "export" && (
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-full"
                          disabled={busy || exportFixing !== null}
                          onClick={() => void fixExport([issue.id])}
                        >
                          {exportFixing?.includes(issue.id) && (
                            <Spinner className="size-3.5" />
                          )}
                          {t("exportFix.one")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy}
                        onClick={() =>
                          void resolve([issue.id], issue.status === "open")
                        }
                      >
                        {issue.status === "open" ? t("resolve") : t("reopen")}
                      </Button>
                      {/* "Bỏ qua": closed the same way, and the AI is told not to raise it again. */}
                      {issue.status === "open" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-full"
                          disabled={busy}
                          onClick={() => void resolve([issue.id], true, true)}
                        >
                          {t("skip")}
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
                {error && (
                  <p className="text-sm text-red-500 dark:text-red-400">
                    {error}
                  </p>
                )}
              </div>
            </section>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[#2A2A2A] px-4 py-2.5 [&_[data-slot=button]]:h-8 [&_[data-slot=button]]:rounded-md [&_[data-slot=button]]:text-xs">
            {error ? (
              <p className="me-auto min-w-0 truncate text-xs text-[#FF8A8E]">
                {error}
              </p>
            ) : (
              <span className="me-auto" />
            )}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              {t("close")}
            </Button>
            {tab === "picture" && openScenes.length > 1 && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setRedo(openScenes)}
              >
                {t("redoAll", { list: openScenes.join(", ") })}
              </Button>
            )}
            {tab === "rules" && (
              <Button
                disabled={busy || ruleOpenCount === 0}
                onClick={() => void copy()}
              >
                {copied ? t("copied") : t("copy", { count: ruleOpenCount })}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={preview !== null}
        onOpenChange={(next) => !next && setPreview(null)}
      >
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{preview?.title}</DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="flex max-h-[75vh] items-center justify-center overflow-auto rounded-lg bg-gray-100 dark:bg-white/10">
              <img
                src={preview.url}
                alt={preview.title}
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ImageEditorDialog
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        target={editing?.target ?? null}
        suggestion={editing?.suggestion}
        onSaved={() => {
          // The fixed picture is picked now: its line leaves the list.
          void apiClient.editPlan
            .picturesToRedo(videoId, showDoneRef.current)
            .then((res) => onToMake(res.items))
            .catch(() => undefined);
        }}
      />
      <ConfirmDialog
        open={fixAsk !== null}
        onOpenChange={(next) => !next && setFixAsk(null)}
        title={t("batchFix.title", { count: fixAsk?.items.length ?? 0 })}
        description={t("batchFix.description", {
          things: fixAsk?.key ?? "",
          count: fixAsk?.items.length ?? 0,
        })}
        confirmLabel={t("batchFix.confirm")}
        destructive={false}
        onConfirm={async () => {
          const group = fixAsk;
          setFixAsk(null);
          if (group) void fixGroup(group);
        }}
      />
      <ConfirmDialog
        open={redo !== null}
        onOpenChange={(next) => !next && setRedo(null)}
        title={t("redoTitle")}
        description={t("redoDescription", { list: (redo ?? []).join(", ") })}
        confirmLabel={t("redoConfirm")}
        destructive={false}
        onConfirm={async () => {
          if (redo) toAssets(redo);
        }}
      />
      <ConfirmDialog
        open={dropping !== null}
        onOpenChange={(next) => !next && setDropping(null)}
        title={t("toMake.dropTitle")}
        description={t("toMake.dropDescription", {
          scene: dropping?.sceneIndex ?? 0,
          shot: dropping?.shotOrder ?? 1,
          tries: dropping?.tries ?? 0,
        })}
        confirmLabel={t("toMake.dropConfirm")}
        onConfirm={async () => {
          if (!dropping?.assetId) return;
          await apiClient.editPlan.addOverrides(videoId, [
            {
              kind: "layer.drop",
              sceneIndex: dropping.sceneIndex,
              assetId: dropping.assetId,
            },
          ]);
          onToMake(
            (
              await apiClient.editPlan.picturesToRedo(
                videoId,
                showDoneRef.current,
              )
            ).items,
          );
        }}
      />
    </>
  );
}
