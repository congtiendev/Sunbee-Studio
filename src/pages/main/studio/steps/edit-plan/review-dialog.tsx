import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import { useSearchParams } from "react-router";
import { cn } from "@/utils";
import type { EditReviewPictureNote, EditReviewState } from "@shared/edit-plan";
import { useState } from "react";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";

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
  const [unpicked, setUnpicked] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [marks, setMarks] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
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
  const redoOf = (n: EditReviewPictureNote) =>
    Boolean(n.assetId) &&
    (marks.get(n.id) ??
      (n.answered ? n.redo : n.redo || n.severity === "high"));
  const busy = applying || saving;

  /** The picture marks as shown, saved before the answer (where they differ from what's saved). */
  const savePictures = async () => {
    const changed = review.pictures.filter((n) => redoOf(n) !== n.redo);
    if (changed.length === 0) return;
    const on = changed.filter((n) => redoOf(n)).map((n) => n.id);
    const off = changed.filter((n) => !redoOf(n)).map((n) => n.id);
    let latest: EditReviewPictureNote[] | null = null;
    if (on.length)
      latest = await apiClient.editPlan.setReviewPictures(videoId, on, true);
    if (off.length)
      latest = await apiClient.editPlan.setReviewPictures(videoId, off, false);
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

  // While the picked fixes are applied and the video built again, the Fixer goes over them.
  const agents: LiveAgent[] =
    applying && picked.length > 0
      ? [
          {
            id: "fix",
            name: "Fixer",
            member: 2,
            targets: ["[data-review-fix][data-picked]"],
            walk: true,
            roam: ["[data-review-fix]"],
          },
          // The build that follows the fixes: goes over the same list a step behind (for looks).
          {
            id: "build",
            name: "Builder",
            member: 5,
            targets: ["[data-review-fix][data-picked]"],
            roam: ["[data-review-fix]"],
          },
        ]
      : [];
  const severityChip = (severity: string) => (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
        severity === "high"
          ? "bg-[#E5484D]/15 text-[#FF8A8E]"
          : "bg-[#2E2E2E] text-[#9A9A9A]",
      )}
    >
      {t(severity)}
    </span>
  );
  const whereChip = (text: string) => (
    <span className="rounded-full bg-[#2A2A2A] px-2 py-0.5 text-[10.5px] font-semibold text-[#E5E5E5] tabular-nums">
      {text}
    </span>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      {/* The workspace's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside). */}
      <DialogContent className="dark flex max-h-[88vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(860px,94vw)]">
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
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" />
              <circle cx="8" cy="8" r="2" />
            </svg>
          </span>
          <DialogHeader className="min-w-0 flex-1 gap-0.5 text-start">
            <DialogTitle className="text-[15px] font-semibold text-[#F2F2F2]">
              {t("title", { round: review.round, max: review.maxRounds })}
            </DialogTitle>
            <DialogDescription className="line-clamp-2 text-xs text-[#8A8A8A]">
              {proposals.length > 0
                ? t("description", { count: proposals.length })
                : t("picturesOnly")}
            </DialogDescription>
          </DialogHeader>
          {/* The rounds: done, this one, still to come */}
          <div className="flex shrink-0 items-center gap-1" aria-hidden>
            {Array.from({ length: review.maxRounds }, (_, k) => (
              <span
                key={k}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-500",
                  k + 1 < review.round
                    ? "w-4 bg-[#3FB950]"
                    : k + 1 === review.round
                      ? "w-6 bg-[#2D8CEB]"
                      : "w-4 bg-[#2E2E2E]",
                )}
              />
            ))}
          </div>
        </div>
        {applying ? (
          <div className="h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat" />
        ) : (
          <div className="h-0.5 shrink-0" />
        )}

        <div className="relative min-h-0 flex-1">
          <div className="custom-scrollbar h-full max-h-[calc(88vh-140px)] space-y-4 overflow-y-auto p-3">
            {proposals.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-3 px-1">
                  <h3 className="me-auto text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                    {t("fixes")}{" "}
                    <span className="ms-1 rounded-full bg-[#2D8CEB]/20 px-1.5 text-[10px] text-[#7DB9F5] tabular-nums">
                      {picked.length}/{proposals.length}
                    </span>
                  </h3>
                  <button
                    type="button"
                    className="cursor-pointer text-xs font-medium text-[#4BA3FF] hover:underline disabled:opacity-50"
                    disabled={busy}
                    onClick={() =>
                      setUnpicked(
                        picked.length === proposals.length
                          ? new Set(proposals.map((p) => p.id))
                          : new Set(),
                      )
                    }
                  >
                    {picked.length === proposals.length
                      ? t("selectNone")
                      : t("selectAll")}
                  </button>
                </div>
                <ul className="space-y-1.5">
                  {proposals.map((p, i) => {
                    const on = !unpicked.has(p.id);
                    return (
                      <li
                        key={p.id}
                        data-review-fix=""
                        {...(on ? { "data-picked": "" } : {})}
                        style={{
                          animationDelay: `${Math.min(i, 12) * 40}ms`,
                          animationFillMode: "both",
                        }}
                        className="animate-in duration-300 fade-in-0 slide-in-from-bottom-1"
                      >
                        <label
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-md border border-s-[3px] p-3 transition-[border-color,background-color,box-shadow] duration-300",
                            on
                              ? "border-[#2D8CEB]/40 border-s-[#2D8CEB] bg-[#2D8CEB]/[0.07]"
                              : "border-[#2A2A2A] border-s-[#3A3A3A] bg-[#1B1B1B] opacity-70",
                            on &&
                              applying &&
                              "shadow-[0_0_18px_rgba(45,140,235,0.15)]",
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
                          <span className="min-w-0 flex-1 space-y-1.5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              {whereChip(
                                p.sceneIndex !== undefined
                                  ? t("shot", {
                                      scene: p.sceneIndex,
                                      shot: p.shotOrder ?? 1,
                                    })
                                  : p.shot,
                              )}
                              {severityChip(p.severity)}
                            </span>
                            <span className="block text-[13px] leading-relaxed text-[#E5E5E5]">
                              {p.problem}
                            </span>
                            <span className="flex gap-1.5 text-xs text-[#7DB9F5]">
                              <span aria-hidden>→</span>
                              <span>{p.fix}</span>
                            </span>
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
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-[#F5B83D]/25 bg-[#F5B83D]/[0.06] px-3 py-2.5">
                  <div className="min-w-0 flex-1 basis-64">
                    <h3 className="text-[11px] font-semibold tracking-wide text-[#F5C76A] uppercase">
                      {t("pictures", { count: review.pictures.length })}
                    </h3>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#B5B5B5]">
                      {t("picturesHint")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || toRedo === 0}
                    onClick={() => void toAssets()}
                    className="inline-flex h-8 cursor-pointer items-center rounded-md bg-[#F5B83D] px-3 text-xs font-semibold text-[#1B1B1B] transition-colors hover:bg-[#FFC857] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t("rewriteDownload", { count: toRedo })}
                  </button>
                </div>
                <ul className="space-y-1.5">
                  {review.pictures.map((n, i) => {
                    const on = redoOf(n);
                    return (
                      <li
                        key={n.id}
                        style={{
                          animationDelay: `${Math.min(i, 12) * 40}ms`,
                          animationFillMode: "both",
                        }}
                        className={cn(
                          "flex animate-in items-start gap-3 rounded-md border border-s-[3px] p-3 transition-colors duration-300 fade-in-0 slide-in-from-bottom-1",
                          on
                            ? "border-[#F5B83D]/35 border-s-[#F5B83D] bg-[#F5B83D]/[0.05]"
                            : "border-[#2A2A2A] border-s-[#3A3A3A] bg-[#1B1B1B]",
                        )}
                      >
                        <span className="min-w-0 flex-1 space-y-1.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            {whereChip(
                              t("shot", {
                                scene: n.sceneIndex,
                                shot: n.shotOrder,
                              }),
                            )}
                            {severityChip(n.severity)}
                          </span>
                          <span className="block text-[13px] leading-relaxed text-[#E5E5E5]">
                            {n.problem}
                          </span>
                          <span className="block truncate text-[11px] text-[#8A8A8A]">
                            {n.asset ?? t("noAsset")}
                          </span>
                        </span>
                        <label
                          className={cn(
                            "flex shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                            on
                              ? "bg-[#F5B83D]/15 text-[#F5C76A]"
                              : "text-[#9A9A9A] hover:bg-[#242424]",
                            !n.assetId && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <Checkbox
                            checked={on}
                            disabled={busy || !n.assetId}
                            onCheckedChange={(checked) =>
                              setMarks((prev) =>
                                new Map(prev).set(n.id, checked),
                              )
                            }
                          />
                          {t("sendToAssets")}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
          <LiveCursors agents={agents} crew={crewSize(picked.length, 2)} />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#2A2A2A] px-4 py-2.5">
          <p
            className={cn(
              "me-auto min-w-0 flex-1 truncate text-xs",
              error ? "text-[#FF8A8E]" : "text-[#8A8A8A]",
            )}
          >
            {error ?? (applying ? t("applying") : "")}
          </p>
          {proposals.length > 0 ? (
            <>
              <button
                type="button"
                className={DARK_BUTTON}
                disabled={busy}
                onClick={() => void answer([])}
              >
                {t("skipAll")}
              </button>
              <button
                type="button"
                className={PRIMARY_BUTTON}
                disabled={busy || picked.length === 0}
                onClick={() => void answer(picked.map((p) => p.id))}
              >
                {busy && (
                  <span className="size-3 animate-spin rounded-full border-[1.5px] border-white border-t-transparent" />
                )}
                {applying
                  ? t("applying")
                  : t("apply", { count: picked.length })}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={DARK_BUTTON}
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                {t("close")}
              </button>
              <button
                type="button"
                className={PRIMARY_BUTTON}
                disabled={busy}
                onClick={() => void answer([])}
              >
                {busy && (
                  <span className="size-3 animate-spin rounded-full border-[1.5px] border-white border-t-transparent" />
                )}
                {t("save")}
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const DARK_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40";
const PRIMARY_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40";
