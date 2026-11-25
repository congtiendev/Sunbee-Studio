import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useLocale, useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  EditReviewExport,
  EditReviewExportResponse,
  EditReviewIssuesResponse,
} from "@shared/edit-plan";
import { useEffect, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * "AI xem video đã xuất": the videos exported from CapCut for this video (the app copies them into its videos/ folder),
 * one picked, and the AI reads frames of it and measures its sound. It changes nothing in the video: what it finds goes
 * to the box of problems (`onDone` hands that box over to the page).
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
  const locale = useLocale();
  const [exports, setExports] = useState<EditReviewExport[] | null>(null);
  const [planBuiltAt, setPlanBuiltAt] = useState<string | undefined>();
  const [picked, setPicked] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<EditReviewExportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Each opening reads the exports again (a new one may have come since).
  useEffect(() => {
    if (!open) return;
    let active = true;
    setResult(null);
    setError(null);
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
    setError(null);
    setResult(null);
    try {
      const done = await apiClient.editPlan.reviewExport(videoId, picked);
      setResult(done);
      onDone(done.box);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });

  return (
    <Dialog open={open} onOpenChange={(next) => !working && onOpenChange(next)}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto pe-1">
          {exports === null && !error && (
            <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <Spinner className="size-4" />
              {t("loading")}
            </p>
          )}
          {exports?.length === 0 && (
            <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500 dark:bg-white/[0.04] dark:text-gray-400">
              {t("empty")}
            </p>
          )}
          {exports && exports.length > 0 && (
            <ul
              className="space-y-1.5"
              role="radiogroup"
              aria-label={t("pick")}
            >
              {exports.map((file) => {
                const on = file.name === picked;
                return (
                  <li key={file.name}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={working}
                      onClick={() => setPicked(file.name)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30",
                        on
                          ? "border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/15"
                          : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-white/[0.03] dark:hover:border-gray-700",
                      )}
                    >
                      <span
                        className={cn(
                          "size-4 shrink-0 rounded-full border",
                          on
                            ? "border-4 border-brand-500 dark:border-brand-400"
                            : "border-gray-300 dark:border-gray-600",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                          {file.name}
                        </span>
                        <span className="block text-xs text-gray-500 tabular-nums dark:text-gray-400">
                          {t("version", { version: file.version })} ·{" "}
                          {t("size", {
                            size: (file.size / 1_000_000).toFixed(1),
                          })}{" "}
                          · {when(file.modifiedAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {older && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              {t("older")}
            </p>
          )}

          {working && (
            <p className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-700 dark:bg-white/[0.04] dark:text-gray-200">
              <Spinner className="size-4" />
              {t("working")}
            </p>
          )}

          {result && (
            <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <p className="font-medium text-gray-800 dark:text-white/90">
                {t("result", {
                  frames: result.framesRead,
                  name: result.name,
                  duration: Math.round(result.durationSec),
                  found: result.found,
                })}
              </p>
              <p className="text-xs text-gray-600 dark:text-gray-300">
                {result.loudnessLufs !== undefined
                  ? t("loudness", { lufs: result.loudnessLufs.toFixed(1) })
                  : t("loudnessUnknown")}{" "}
                {result.silences.length > 0
                  ? t("silences", {
                      list: result.silences
                        .map(
                          (s) =>
                            `${s.fromSec.toFixed(1)}–${s.toSec.toFixed(1)} s`,
                        )
                        .join(", "),
                    })
                  : t("noSilence")}
              </p>
              {result.planNewer && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  {t("older")}
                </p>
              )}
            </div>
          )}
          {error && (
            <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            disabled={working}
            onClick={() => onOpenChange(false)}
          >
            {t("close")}
          </Button>
          <Button disabled={working || !picked} onClick={() => void start()}>
            {working && <Spinner className="size-4" />}
            {result ? t("again") : t("start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
