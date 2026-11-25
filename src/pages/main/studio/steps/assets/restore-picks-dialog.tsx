import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
import { cn } from "@/utils";
import type {
  PickBackupInfo,
  PickBackupsResponse,
  PickRestoreItem,
} from "@shared/types";
import { useEffect, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const mb = (bytes: number) =>
  (bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1);

/**
 * Puts pictures back from a backup (user 23/11/2026, after a zip went onto the wrong scenes): the app keeps the newest
 * 3 backups of which picture is picked for each asset; this lists what a backup picked differently from now — with the
 * picture now and the picture then — and restores the ones ticked. A restore is a batch, so it can be rolled back.
 */
export default function RestorePicksDialog({
  open,
  onOpenChange,
  videoId,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** After pictures were put back: reload the picks. */
  onRestored: () => void;
}) {
  const t = useTranslations("videoStudio.assets.restorePicks");
  const [box, setBox] = useState<PickBackupsResponse | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [items, setItems] = useState<PickRestoreItem[] | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [confirmClean, setConfirmClean] = useState(false);
  /** "Chọn cảnh a–b": ticks every listed picture of those scenes in one go. */
  const [rangeFrom, setRangeFrom] = useState("1");
  const [rangeTo, setRangeTo] = useState("5");

  const load = async (keepName?: string | null) => {
    const res = await apiClient.assets.backups();
    setBox(res);
    const pick =
      keepName && res.backups.some((b) => b.name === keepName)
        ? keepName
        : (res.backups[0]?.name ?? null);
    setName(pick);
    return pick;
  };

  const showDiff = async (backup: string | null) => {
    setItems(null);
    setTicked(new Set());
    if (!backup) return;
    try {
      const res = await apiClient.assets.backupDiff(videoId, backup);
      setItems(res.items);
    } catch (err) {
      setError(errorMessage(err));
      setItems([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(null);
    setDone(null);
    void load()
      .then(async (pick) => {
        if (active) await showDiff(pick);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
    // Read when the dialog opens.
  }, [open, videoId]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const restore = () =>
    run(async () => {
      if (!name) return;
      const res = await apiClient.assets.restorePicks({
        videoId,
        name,
        assetIds: [...ticked],
      });
      setDone(res.restored);
      onRestored();
      const pick = await load(name);
      await showDiff(pick);
    });

  const labelOf = (b: PickBackupInfo) =>
    b.kind === "picks"
      ? t("backupPicks", {
          time: new Date(b.createdAt).toLocaleString(),
          label: ["manual", "replan", "restore"].includes(b.label)
            ? t(`label.${b.label}` as "label.manual")
            : b.label,
        })
      : t("backupFull", {
          time: new Date(b.createdAt).toLocaleString(),
          size: mb(b.sizeBytes),
        });

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const Thumb = ({ url, caption }: { url?: string; caption: string }) => (
    <div className="w-24 shrink-0 space-y-0.5 text-center">
      <div className="flex h-14 items-center justify-center overflow-hidden rounded-md border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-white/10">
        {url ? (
          <img
            src={url}
            alt={caption}
            loading="lazy"
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-[10px] text-gray-400">{t("none")}</span>
        )}
      </div>
      <p className="text-[10px] text-gray-500 dark:text-gray-400">{caption}</p>
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            {box?.backups.map((b) => (
              <button
                key={b.name}
                type="button"
                disabled={busy}
                onClick={() => {
                  setName(b.name);
                  void showDiff(b.name);
                }}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  name === b.name
                    ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/[0.04]",
                )}
              >
                {labelOf(b)}
              </button>
            ))}
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await apiClient.assets.createBackup();
                  const pick = await load(name);
                  await showDiff(pick);
                })
              }
            >
              {t("makeBackup")}
            </Button>
          </div>
          {box && box.backups.length === 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("noBackups")}
            </p>
          )}

          <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto pe-1">
            {items === null && name && (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            )}
            {items?.length === 0 && (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500 dark:bg-white/[0.04] dark:text-gray-400">
                {t("same")}
              </p>
            )}
            {items?.map((item) => (
              <label
                key={item.assetId}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-200 p-2.5 dark:border-gray-800"
              >
                <Checkbox
                  checked={ticked.has(item.assetId)}
                  onCheckedChange={() => toggle(item.assetId)}
                  aria-label={t("pick")}
                />
                <Thumb url={item.currentUrl} caption={t("nowCaption")} />
                <span aria-hidden className="text-gray-400">
                  →
                </span>
                <Thumb url={item.backupUrl} caption={t("backupCaption")} />
                <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                  <p className="font-medium text-gray-700 tabular-nums dark:text-gray-200">
                    {t("where", {
                      scene: item.sceneIndex,
                      shot: item.shotOrder ?? 1,
                    })}
                  </p>
                  <p className="line-clamp-2 text-gray-600 dark:text-gray-300">
                    {item.description}
                  </p>
                </div>
              </label>
            ))}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {done !== null && (
            <Alert>
              <AlertDescription>
                {t("restored", { count: done })}
              </AlertDescription>
            </Alert>
          )}

          {box && box.older.count > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              <span className="min-w-0 flex-1">
                {t("older", {
                  count: box.older.count,
                  size: (box.older.sizeBytes / 1024 / 1024 / 1024).toFixed(1),
                })}
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => setConfirmClean(true)}
              >
                {t("clean")}
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-gray-600 dark:text-gray-300">
                {t("rangeFrom")}
              </span>
              <Input
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
                inputMode="numeric"
                className="h-7 w-14 px-2 text-center text-xs"
                aria-label={t("rangeFrom")}
              />
              <span className="text-gray-600 dark:text-gray-300">
                {t("rangeTo")}
              </span>
              <Input
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
                inputMode="numeric"
                className="h-7 w-14 px-2 text-center text-xs"
                aria-label={t("rangeTo")}
              />
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="rounded-full"
                disabled={busy || !items?.length}
                onClick={() => {
                  const a = Number.parseInt(rangeFrom, 10);
                  const b = Number.parseInt(rangeTo, 10);
                  if (!Number.isFinite(a) || !Number.isFinite(b)) return;
                  const lo = Math.min(a, b);
                  const hi = Math.max(a, b);
                  setTicked(
                    new Set(
                      (items ?? [])
                        .filter((i) => i.sceneIndex >= lo && i.sceneIndex <= hi)
                        .map((i) => i.assetId),
                    ),
                  );
                }}
              >
                {t("tickRange")}
              </Button>
              <button
                type="button"
                className="cursor-pointer font-medium text-brand-600 hover:underline dark:text-brand-400"
                disabled={busy || !items?.length}
                onClick={() =>
                  setTicked(new Set(items?.map((i) => i.assetId) ?? []))
                }
              >
                {t("tickAll")}
              </button>
              <button
                type="button"
                className="cursor-pointer font-medium text-brand-600 hover:underline dark:text-brand-400"
                disabled={busy || ticked.size === 0}
                onClick={() => setTicked(new Set())}
              >
                {t("tickNone")}
              </button>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                {t("close")}
              </Button>
              <Button
                disabled={busy || ticked.size === 0}
                onClick={() => void restore()}
              >
                {busy ? <Spinner /> : null}
                {t("restore", { count: ticked.size })}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClean}
        onOpenChange={setConfirmClean}
        title={t("cleanTitle")}
        description={t("cleanDescription", { count: box?.older.count ?? 0 })}
        confirmLabel={t("clean")}
        onConfirm={async () => {
          const res = await apiClient.assets.cleanBackups();
          setBox({ backups: res.backups, older: res.older });
        }}
      />
    </>
  );
}
