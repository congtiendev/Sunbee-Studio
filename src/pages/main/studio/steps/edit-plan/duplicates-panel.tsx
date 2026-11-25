import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { ImageToolsDuplicate } from "@shared/image-tools";
import { useRef, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const keyOf = (d: ImageToolsDuplicate) => `${d.sceneIndex}/${d.shotOrder}/${d.fileId}/${d.what}`;

/**
 * "AI soát phần tử trùng": the AI looks at each shot's background and the pictures laid over it for a thing shown
 * twice (two mics) and proposes which copy to erase; the user unticks what they don't want, then all are fixed in one
 * go — one picture at a time, every proposal for it at once (a background shared by several shots), the result
 * picked for every slot that showed it. Nothing changes before "Xoá".
 */
export function DuplicatesPanel({
  videoId,
  onFixed,
}: {
  videoId: string;
  /** After a fix: the box of problems reads its lists again. */
  onFixed: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues.duplicates");
  const [found, setFound] = useState<{ duplicates: ImageToolsDuplicate[]; checked: number } | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<{ ok: number; failed: string[] } | null>(null);
  const stop = useRef(false);

  const look = async () => {
    setBusy(t("looking"));
    setError(null);
    setReport(null);
    try {
      setFound(await apiClient.imageTools.duplicates({ videoId }));
      setOff(new Set());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // One picture at a time, with every ticked proposal for it.
  const picked = (found?.duplicates ?? []).filter((d) => !off.has(keyOf(d)));
  const byFile = new Map<string, ImageToolsDuplicate[]>();
  for (const d of picked) byFile.set(d.fileId, [...(byFile.get(d.fileId) ?? []), d]);

  const apply = async () => {
    stop.current = false;
    setError(null);
    const failed: string[] = [];
    let ok = 0;
    const groups = [...byFile.values()];
    for (const [i, group] of groups.entries()) {
      if (stop.current) break;
      const first = group[0]!;
      setBusy(t("fixing", { done: i, total: groups.length, where: `${first.sceneIndex}/${first.shotOrder}` }));
      try {
        await apiClient.imageTools.apply({
          videoId,
          assetId: first.assetId,
          fileId: first.fileId,
          grid: first.grid,
          marks: group.map((d) => d.mark),
          note: `bỏ phần tử trùng: ${[...new Set(group.map((d) => d.what))].join(", ")}`,
        });
        ok++;
      } catch (err) {
        failed.push(`${first.sceneIndex}/${first.shotOrder}: ${errorMessage(err)}`);
      }
    }
    setBusy(null);
    setReport({ ok, failed });
    setFound(null);
    onFixed();
  };

  return (
    <section className="space-y-2 rounded-2xl border border-violet-200 bg-violet-50/50 p-3 text-xs dark:border-violet-500/30 dark:bg-violet-500/10">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="me-auto text-sm font-semibold text-gray-800 dark:text-white/90">{t("title")}</h3>
        {busy ? (
          <>
            <Spinner className="size-4" />
            <span className="text-gray-700 dark:text-gray-200">{busy}</span>
            {found === null ? null : (
              <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => (stop.current = true)}>
                {t("stop")}
              </Button>
            )}
          </>
        ) : (
          <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => void look()}>
            {found ? t("lookAgain") : t("look")}
          </Button>
        )}
      </div>
      <p className="text-gray-600 dark:text-gray-300">{t("hint")}</p>
      {error ? <p className="text-red-500 dark:text-red-400">{error}</p> : null}
      {report ? (
        <p className="text-emerald-800 dark:text-emerald-300">
          {t("done", { ok: report.ok })}
          {report.failed.map((f) => (
            <span key={f} className="block text-amber-800 dark:text-amber-300">
              {f}
            </span>
          ))}
        </p>
      ) : null}
      {found ? (
        found.duplicates.length === 0 ? (
          <p className="text-gray-700 dark:text-gray-200">{t("none", { checked: found.checked })}</p>
        ) : (
          <>
            <ul className="space-y-1.5">
              {found.duplicates.map((d) => {
                const key = keyOf(d);
                return (
                  <li key={key} className="flex items-start gap-2 rounded-lg bg-white/70 p-2 dark:bg-white/5">
                    <Checkbox
                      checked={!off.has(key)}
                      onCheckedChange={(next) =>
                        setOff((prev) => {
                          const s = new Set(prev);
                          if (next) s.delete(key);
                          else s.add(key);
                          return s;
                        })
                      }
                      aria-label={d.what}
                      disabled={busy !== null}
                    />
                    <img
                      src={d.imageUrl}
                      alt=""
                      loading="lazy"
                      className="h-12 w-20 shrink-0 rounded object-contain bg-[repeating-conic-gradient(#e5e7eb_0_25%,#f9fafb_0_50%)] bg-[length:10px_10px] dark:bg-[repeating-conic-gradient(#1f2937_0_25%,#111827_0_50%)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-gray-800 dark:text-white/90">
                        {t("where", { scene: d.sceneIndex, shot: d.shotOrder })} · {d.what} ·{" "}
                        {d.remove === "background" ? t("inBackground") : t("inSprite")}
                      </p>
                      <p className="text-gray-600 dark:text-gray-300">{d.why}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <span className="me-auto text-gray-600 dark:text-gray-300">
                {t("summary", { parts: picked.length, pictures: byFile.size, checked: found.checked })}
              </span>
              <Button
                type="button"
                size="sm"
                className="rounded-full"
                disabled={busy !== null || picked.length === 0}
                onClick={() => void apply()}
              >
                {t("apply", { parts: picked.length })}
              </Button>
            </div>
          </>
        )
      ) : null}
    </section>
  );
}
