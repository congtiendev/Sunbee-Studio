import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import { useSearchParams } from "react-router";
import { cn } from "@/utils";
import type { EditReviewPictureNote, EditReviewState } from "@shared/edit-plan";
import { useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The AI's look at a build, for the user to answer (switch "AI tự sửa" off): the fixes it proposes in the build, each
 * picked or not, and the problems only a new picture can fix, each sent to step 2 or not. "Sửa" fixes the picked ones
 * and builds again (the next round may bring new proposals: the dialog stays open with them).
 */
export default function ReviewDialog({
  open,
  onOpenChange,
  videoId,
  review,
  applying,
  onAnswer,
  onPicturesSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  review: EditReviewState;
  /** The picked fixes are being applied and the video built again. */
  applying: boolean;
  /** The ids of the fixes to apply (empty: none). */
  onAnswer: (accept: string[]) => void;
  onPicturesSaved: (pictures: EditReviewPictureNote[]) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.review");
  /** Unpicked fixes (everything starts picked); and the picture notes' marks as changed here. */
  const [unpicked, setUnpicked] = useState<ReadonlySet<string>>(() => new Set());
  const [marks, setMarks] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setSearchParams] = useSearchParams();

  // A new round's proposals: start them all picked again (during render, not in an effect). Keyed by the round and
  // its proposals, not the object (saving picture marks replaces it mid-answer).
  const roundKey = `${review.round}|${review.proposals.map((p) => p.id).join(",")}`;
  const [shownFor, setShownFor] = useState(roundKey);
  if (shownFor !== roundKey) {
    setShownFor(roundKey);
    setUnpicked(new Set());
    setMarks(new Map());
    setError(null);
  }

  const proposals = review.proposals;
  const picked = proposals.filter((p) => !unpicked.has(p.id));
  /** Sent to step 2: as marked here, else as the user chose before, else the serious ones naming their picture. */
  const redoOf = (n: EditReviewPictureNote) => Boolean(n.assetId) && (marks.get(n.id) ?? (n.answered ? n.redo : n.redo || n.severity === "high"));
  const busy = applying || saving;

  /** The picture marks as shown, saved before the answer (where they differ from what's saved). */
  const savePictures = async () => {
    const changed = review.pictures.filter((n) => redoOf(n) !== n.redo);
    if (changed.length === 0) return;
    const on = changed.filter((n) => redoOf(n)).map((n) => n.id);
    const off = changed.filter((n) => !redoOf(n)).map((n) => n.id);
    let latest: EditReviewPictureNote[] | null = null;
    if (on.length) latest = await apiClient.editPlan.setReviewPictures(videoId, on, true);
    if (off.length) latest = await apiClient.editPlan.setReviewPictures(videoId, off, false);
    if (latest) onPicturesSaved(latest);
  };

  /**
   * "Viết lại & tải prompt": the ticked pictures go to step 2, which opens its prompt dialog, writes their prompts
   * again with what was wrong and downloads a pack of just them. The proposals stay for later.
   */
  const toAssets = async () => {
    setSaving(true);
    setError(null);
    try {
      await savePictures();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
      return;
    }
    setSaving(false);
    onOpenChange(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(pathParams.step, "assets");
        next.set(pathParams.redoPrompts, "1");
        return next;
      },
      { replace: true },
    );
  };
  const toRedo = review.pictures.filter(redoOf).length;

  const answer = async (accept: string[]) => {
    setSaving(true);
    setError(null);
    try {
      await savePictures();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
      return;
    }
    setSaving(false);
    if (proposals.length > 0) onAnswer(accept);
    else onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("title", { round: review.round, max: review.maxRounds })}</DialogTitle>
          <DialogDescription>
            {proposals.length > 0 ? t("description", { count: proposals.length }) : t("picturesOnly")}
          </DialogDescription>
        </DialogHeader>

        <div className="custom-scrollbar max-h-[60vh] space-y-5 overflow-y-auto pe-1">
          {proposals.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-3">
                <h3 className="me-auto text-sm font-semibold text-gray-800 dark:text-white/90">{t("fixes")}</h3>
                <button
                  type="button"
                  className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400"
                  disabled={busy}
                  onClick={() => setUnpicked(picked.length === proposals.length ? new Set(proposals.map((p) => p.id)) : new Set())}
                >
                  {picked.length === proposals.length ? t("selectNone") : t("selectAll")}
                </button>
              </div>
              <ul className="space-y-1.5">
                {proposals.map((p) => {
                  const on = !unpicked.has(p.id);
                  return (
                    <li key={p.id}>
                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
                          on
                            ? "border-brand-200 bg-brand-50/50 dark:border-brand-500/30 dark:bg-brand-500/10"
                            : "border-gray-200 dark:border-gray-800",
                        )}
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={on}
                          disabled={busy}
                          onCheckedChange={(checked) =>
                            setUnpicked((prev) => {
                              const next = new Set(prev);
                              if (checked) next.delete(p.id);
                              else next.add(p.id);
                              return next;
                            })
                          }
                        />
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                              {p.sceneIndex !== undefined ? t("shot", { scene: p.sceneIndex, shot: p.shotOrder ?? 1 }) : p.shot}
                            </span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-medium",
                                p.severity === "high"
                                  ? "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400"
                                  : "bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400",
                              )}
                            >
                              {t(p.severity)}
                            </span>
                          </span>
                          <span className="block text-sm text-gray-800 dark:text-white/90">{p.problem}</span>
                          <span className="block text-xs text-gray-500 dark:text-gray-400">→ {p.fix}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {review.pictures.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                {t("pictures", { count: review.pictures.length })}
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 basis-64 text-xs text-gray-500 dark:text-gray-400">{t("picturesHint")}</p>
                <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy || toRedo === 0} onClick={() => void toAssets()}>
                  {t("rewriteDownload", { count: toRedo })}
                </Button>
              </div>
              <ul className="space-y-1.5">
                {review.pictures.map((n) => (
                  <li
                    key={n.id}
                    className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10"
                  >
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-full bg-white px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                          {t("shot", { scene: n.sceneIndex, shot: n.shotOrder })}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 font-medium",
                            n.severity === "high"
                              ? "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400"
                              : "bg-white text-gray-500 dark:bg-white/5 dark:text-gray-400",
                          )}
                        >
                          {t(n.severity)}
                        </span>
                      </span>
                      <span className="block text-sm text-gray-800 dark:text-white/90">{n.problem}</span>
                      <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                        {n.asset ?? t("noAsset")}
                      </span>
                    </span>
                    <label className={cn("flex shrink-0 items-center gap-2 text-xs font-medium text-gray-700 dark:text-gray-300", !n.assetId && "opacity-50")}>
                      <Checkbox
                        checked={redoOf(n)}
                        disabled={busy || !n.assetId}
                        onCheckedChange={(checked) => setMarks((prev) => new Map(prev).set(n.id, checked))}
                      />
                      {t("sendToAssets")}
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {error && <p className="text-sm text-red-500 dark:text-red-400">{error}</p>}
        </div>

        <DialogFooter>
          {proposals.length > 0 ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void answer([])}>
                {t("skipAll")}
              </Button>
              <Button disabled={busy || picked.length === 0} onClick={() => void answer(picked.map((p) => p.id))}>
                {busy && <Spinner className="size-4" />}
                {applying ? t("applying") : t("apply", { count: picked.length })}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                {t("close")}
              </Button>
              <Button disabled={busy} onClick={() => void answer([])}>
                {busy && <Spinner className="size-4" />}
                {t("save")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
