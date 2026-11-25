import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiClient } from "@/lib/api-client";
import { pathParams, studioUrl } from "@/lib/paths";
import { cn } from "@/utils";
import type { EditPictureToRedo, EditReviewIssue } from "@shared/edit-plan";
import type { ImageToolsTarget } from "@shared/image-tools";
import { ImageEditorDialog } from "@/components/shared/image-editor-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useEffect, useRef, useState } from "react";
import { batchFixGroups, runBatchFix, type BatchFixOutcome } from "./batch-fix";
import { DuplicatesPanel } from "./duplicates-panel";
import { mediaUrl } from "./editor-audio";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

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
  onChanged: (issues: EditReviewIssue[], markdown: string) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues");
  const [showDone, setShowDone] = useState(false);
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
  /** Pictures with the same fault, fixed in one go (the group asked about, the run, its outcome). */
  const fixGroups = batchFixGroups(toMake);
  const [fixAsk, setFixAsk] = useState<(typeof fixGroups)[number] | null>(null);
  const [fixing, setFixing] = useState<{
    done: number;
    total: number;
    where: string;
    stopping: boolean;
  } | null>(null);
  const [fixReport, setFixReport] = useState<BatchFixOutcome[] | null>(null);
  const stopFix = useRef(false);
  const fixGroup = async (group: (typeof fixGroups)[number]) => {
    stopFix.current = false;
    setFixReport(null);
    setError(null);
    setFixing({ done: 0, total: group.items.length, where: "", stopping: false });
    try {
      const outcomes = await runBatchFix(videoId, group.items, {
        shouldStop: () => stopFix.current,
        onProgress: (done, item) =>
          setFixing((prev) =>
            prev
              ? {
                  ...prev,
                  done,
                  where: t("where", { scene: item.sceneIndex, shot: item.shotOrder }),
                }
              : prev,
          ),
      });
      setFixReport(outcomes);
      onToMake((await apiClient.editPlan.picturesToRedo(videoId)).items);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setFixing(null);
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
      .picturesToRedo(videoId)
      .then((res) => active && onToMake(res.items))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, videoId]);
  const scenesOf = (reason: EditPictureToRedo["reason"]) =>
    [
      ...new Set(
        toMake.filter((i) => i.reason === reason).map((i) => i.sceneIndex),
      ),
    ].sort((a, b) => a - b);
  const missingScenes = scenesOf("missing");
  // Planned again at step 2: the seated hints and the hands drawn apart from their person (scene 28).
  const seatedScenes = [...new Set([...scenesOf("seated"), ...scenesOf("hands")])].sort((a, b) => a - b);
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
  const staleIssues = tab === "picture" ? pictureIssues.filter(isStale) : [];
  const listed = (tab === "picture" ? pictureIssues : ruleIssues).filter(
    (i) => !isStale(i),
  );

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
  const resolve = (ids: string[], resolved: boolean) =>
    run(() =>
      apiClient.editPlan.resolveReviewIssues(videoId, ids, resolved, showDone),
    );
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
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          <div
            role="tablist"
            className="flex flex-wrap gap-2"
            aria-label={t("tabsLabel")}
          >
            {(
              [
                ["picture", pictureTotal],
                ["rules", ruleOpenCount],
              ] as const
            ).map(([key, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTabPick(key)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                  tab === key
                    ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/[0.04]",
                )}
              >
                {t(`tabs.${key}`, { count })}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t(`tabsHint.${tab}`)}
          </p>

          <div className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
            {tab === "picture" && (
              <DuplicatesPanel
                videoId={videoId}
                onFixed={() => {
                  void apiClient.editPlan
                    .picturesToRedo(videoId)
                    .then((res) => onToMake(res.items))
                    .catch(() => undefined);
                }}
              />
            )}
            {tab === "picture" && toMake.length > 0 && (
              <section className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/50 p-3 dark:border-sky-500/30 dark:bg-sky-500/10">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                  {t("toMake.title", { count: toMake.length })}
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  {t("toMake.hint")}
                </p>
                {/* The same fault in many pictures: fixed in one go with the image tools. */}
                {(fixGroups.length > 0 || fixing || fixReport) && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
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
                            setFixing((prev) => (prev ? { ...prev, stopping: true } : prev));
                          }}
                        >
                          {fixing.stopping ? t("batchFix.stopping") : t("batchFix.stop")}
                        </Button>
                      </div>
                    ) : (
                      fixGroups.map((group) => (
                        <div key={group.key} className="flex flex-wrap items-center gap-2">
                          <span className="me-auto text-emerald-900 dark:text-emerald-200">
                            {t("batchFix.group", { things: group.key, count: group.items.length })}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            className="rounded-full"
                            disabled={busy}
                            onClick={() => setFixAsk(group)}
                          >
                            {t("batchFix.run", { count: group.items.length })}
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
                            <p key={o.item.fileId} className="text-amber-800 dark:text-amber-300">
                              {t("where", { scene: o.item.sceneIndex, shot: o.item.shotOrder })}:{" "}
                              {t(`batchFix.skipped.${o.reason ?? "error"}`, { detail: o.detail ?? "" })}
                            </p>
                          ))}
                      </div>
                    ) : null}
                  </div>
                )}
                <ul className="space-y-1">
                  {toMake.map((item, i) => (
                    <li
                      key={`${item.sceneIndex}-${item.shotOrder ?? 0}-${i}`}
                      className="flex items-start gap-2 border-b border-sky-100 pb-2 text-xs last:border-b-0 last:pb-0 dark:border-sky-500/20"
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
                              item.reason === "seated" || item.reason === "hands"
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
                            ? t("toMake.why.hands", { name: item.things?.[0] ?? "" })
                            : item.things?.length
                            ? t("toMake.why.seatedTwice", {
                                things: item.things.join(", "),
                              })
                            : t(`toMake.why.${item.reason}`)}
                        </p>
                        {item.dropAdvised && item.assetId ? (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-2 py-1.5 dark:bg-amber-500/10">
                            <span className="text-amber-800 dark:text-amber-300">
                              {t("toMake.dropAdvice", { tries: item.tries ?? 0 })}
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
                        {item.assetId && item.imageUrl && item.reason !== "missing" && item.reason !== "hands" && fileIdOf(item.imageUrl) ? (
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
                                  ? t("toMake.eraseThings", { things: item.things.join(", ") })
                                  : "",
                              })
                            }
                          >
                            {t("toMake.erase")}
                          </Button>
                        ) : null}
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
                                  (await apiClient.editPlan.picturesToRedo(videoId))
                                    .items,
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
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-start gap-x-4 gap-y-3 pt-1">
                  {missingScenes.length > 0 && (
                    <div className="max-w-64 space-y-1">
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        onClick={() =>
                          openStep2({
                            [pathParams.redoScenes]: missingScenes.join(","),
                            [pathParams.redoReplan]: "0",
                          })
                        }
                      >
                        {t("toMake.pack", { list: missingScenes.join(", ") })}
                      </Button>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {t("toMake.packHint")}
                      </p>
                    </div>
                  )}
                  {reviewCount > 0 && (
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
                  {seatedScenes.length > 0 && (
                    <div className="max-w-64 space-y-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy}
                        onClick={() => setRedo(seatedScenes)}
                      >
                        {t("toMake.replan", { list: seatedScenes.join(", ") })}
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
              !(tab === "picture" && toMake.length > 0) && (
                <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500 dark:bg-white/[0.04] dark:text-gray-400">
                  {t(`empty.${tab}`)}
                </p>
              )}
            {staleIssues.length > 0 && (
              <section className="space-y-2 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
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
            {listed.map((issue) => (
              <article
                key={issue.id}
                className={cn(
                  "flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row",
                  issue.status === "open"
                    ? "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/10"
                    : "border-gray-200 opacity-70 dark:border-gray-800",
                )}
              >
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
                            time: new Date(issue.updatedAt).toLocaleString(),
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
                </div>
              </article>
            ))}
            {error && (
              <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
            )}
          </div>

          <DialogFooter>
            <button
              type="button"
              className="me-auto cursor-pointer self-center text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
              disabled={busy}
              onClick={() => toggleDone(!showDone)}
            >
              {showDone ? t("hideDone") : t("showDone")}
            </button>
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
          </DialogFooter>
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
            .picturesToRedo(videoId)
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
          onToMake((await apiClient.editPlan.picturesToRedo(videoId)).items);
        }}
      />
    </>
  );
}
