import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { PictureCheckResponse } from "@shared/types";
import { useEffect, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The AI's check of the picked pictures against their words (user 24/11/2026: "cảnh 1-5 rất phi logic mà bạn vẫn cho qua
 * sau 17 lần test" — the father changed shirt and glasses between shots and nothing looked): each picture beside its
 * description, the character roster and the scene's story, and every picture of one character side by side. Opening
 * shows what earlier checks found; "Kiểm" looks at the pictures picked or changed since. What is wrong can be sent to
 * the prompt dialog, which writes those prompts again with the problem in them.
 */
export default function PictureCheckDialog({
  open,
  onOpenChange,
  videoId,
  picksVersion,
  onRewrite,
  onRosterChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** Changes when the picks change: what is shown is read again. */
  picksVersion: unknown;
  /** Write the prompts of the pictures found wrong again (with the problems) and download the pack. */
  onRewrite: () => void;
  /** The roster changed here (a look put in, a reference picture locked): reload the version. */
  onRosterChanged?: () => void;
}) {
  const t = useTranslations("videoStudio.assets.pictureCheck");
  const [result, setResult] = useState<PictureCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiClient.assets
      .pictureCheck(videoId)
      .then((res) => active && setResult(res))
      .catch((err: unknown) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [open, videoId, picksVersion]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await apiClient.assets.runPictureCheck({ videoId }));
      // A check may lock reference pictures into the roster.
      onRosterChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** The roster takes the look the pictures draw (prompts from now on carry it). */
  const applyLook = async (name: string) => {
    setBusy(true);
    setError(null);
    try {
      setResult(await apiClient.assets.pictureCheckRoster({ videoId, name }));
      onRosterChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const items = result?.items ?? [];
  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              className="gap-1.5 rounded-full"
              disabled={busy}
              onClick={() => void run()}
            >
              {busy ? <Spinner /> : null}
              {busy ? t("running") : t("run")}
            </Button>
            {result && (
              <p className="text-sm text-gray-600 dark:text-gray-300">
                {t("counts", {
                  wrong: items.length,
                  ok: result.okCount,
                  unchecked: result.unchecked,
                })}
                {result.calls !== undefined
                  ? ` ${t("calls", { count: result.calls })}`
                  : ""}
              </p>
            )}
          </div>
          {result && result.unchecked > 0 && !busy && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {t("uncheckedHint", { count: result.unchecked })}
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto pe-1">
            {(result?.looks ?? []).some((l) => l.rosterNote) && (
              <section className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
                <h3 className="font-semibold text-gray-800 dark:text-white/90">
                  {t("rosterTitle")}
                </h3>
                <p className="text-gray-600 dark:text-gray-300">
                  {t("rosterHint")}
                </p>
                <ul className="space-y-2">
                  {result!.looks
                    .filter((l) => l.rosterNote)
                    .map((l) => (
                      <li
                        key={l.name}
                        className="flex flex-wrap items-start gap-2 text-amber-800 dark:text-amber-200"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{l.name}:</span>{" "}
                          {l.rosterNote}{" "}
                          <span className="text-gray-500 dark:text-gray-400">
                            ({t("mostDraw")} {l.reference})
                          </span>
                        </div>
                        {l.character && l.rosterLook && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-full"
                            disabled={busy}
                            title={l.rosterLook}
                            onClick={() => void applyLook(l.name)}
                          >
                            {t("applyLook")}
                          </Button>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            )}
            {(result?.looks ?? []).some((l) => l.referenceUrl) && (
              <section className="space-y-1 rounded-xl border border-gray-200 p-3 text-xs dark:border-gray-800">
                <h3 className="font-semibold text-gray-800 dark:text-white/90">
                  {t("referencesTitle")}
                </h3>
                <p className="text-gray-600 dark:text-gray-300">
                  {t("referencesHint")}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {result!.looks
                    .filter((l) => l.referenceUrl)
                    .map((l) => (
                      <button
                        key={l.name}
                        type="button"
                        onClick={() => setPreview(l.referenceUrl!)}
                        className="flex cursor-zoom-in flex-col items-center gap-1"
                      >
                        <img
                          src={l.referenceUrl}
                          alt={l.name}
                          loading="lazy"
                          className="h-20 w-20 rounded-md border border-gray-200 bg-gray-100 object-contain dark:border-gray-700 dark:bg-white/10"
                        />
                        <span className="text-gray-700 dark:text-gray-300">
                          {l.name}
                        </span>
                      </button>
                    ))}
                </div>
              </section>
            )}
            {result === null && !error ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : items.length === 0 ? (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500 dark:bg-white/[0.04] dark:text-gray-400">
                {result && result.okCount > 0 ? t("allOk") : t("empty")}
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => (
                  <li
                    key={item.assetId}
                    className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/40 p-3 dark:border-red-500/30 dark:bg-red-500/10"
                  >
                    <button
                      type="button"
                      onClick={() => setPreview(item.imageUrl)}
                      className="block h-16 w-28 shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-white/10"
                    >
                      <img
                        src={item.imageUrl}
                        alt={t("imageAlt")}
                        loading="lazy"
                        className="h-full w-full object-contain"
                      />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <span className="inline-block rounded-full bg-white px-2 py-0.5 font-medium text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                        {t("where", {
                          scene: item.sceneIndex,
                          shot: item.shotOrder ?? 1,
                        })}
                      </span>
                      <ul className="list-disc space-y-0.5 ps-4 text-red-700 dark:text-red-300">
                        {item.problems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                      {item.seen && (
                        <p className="text-gray-600 dark:text-gray-300">
                          <span className="font-medium">{t("seen")}</span>{" "}
                          {item.seen}
                        </p>
                      )}
                      <p className="text-gray-500 dark:text-gray-400">
                        <span className="font-medium">{t("wanted")}</span>{" "}
                        {item.description}
                      </p>
                      {item.minor && item.minor.length > 0 && (
                        <p className="text-gray-400 dark:text-gray-500">
                          <span className="font-medium">{t("minor")}</span>{" "}
                          {item.minor.join(" · ")}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {items.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 pt-3 dark:border-gray-800">
              <p className="me-auto max-w-md text-xs text-gray-500 dark:text-gray-400">
                {t("rewriteHint")}
              </p>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={onRewrite}
              >
                {t("rewrite", { count: items.length })}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={preview !== null}
        onOpenChange={(next) => !next && setPreview(null)}
      >
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{t("imageAlt")}</DialogTitle>
          </DialogHeader>
          {preview && (
            <img
              src={preview}
              alt={t("imageAlt")}
              className="max-h-[80vh] w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
