import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { ImageToolsSurfaceEdit } from "@shared/image-tools";
import { useEffect, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The pictures an automatic fix took a desk strip or edge out of (user 26/11/2026: "ảnh này AI xoá lỗi rồi" — the strip
 * lay in front of the narrator, and erasing it tore the hoodie): each with the picture it was made from, to put back
 * one by one or all at once. Nothing shows when there are none.
 */
export function SurfaceEditsPanel({
  videoId,
  version,
  onReverted,
  onPreview,
}: {
  videoId: string;
  /** Changes when a picture was put back elsewhere (a line's own button): the list is read again. */
  version?: number;
  /** After a picture was put back (the lists of pictures read again). */
  onReverted: () => void;
  onPreview: (preview: { url: string; title: string }) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues.surfaceEdits");
  const tw = useTranslations("videoStudio.editPlan.issues");
  const [items, setItems] = useState<ImageToolsSurfaceEdit[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    apiClient.imageTools
      .surfaceEdits(videoId)
      .then((res) => active && setItems(res.items))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [videoId, reloadKey, version]);

  if (items.length === 0) return null;

  const revert = async (list: ImageToolsSurfaceEdit[]) => {
    setBusy(list.length > 1 ? "all" : list[0]!.assetId);
    setError(null);
    try {
      // One by one: a shared picture put back for one slot is put back everywhere, the next is then not an edit.
      for (const item of list)
        await apiClient.imageTools
          .revert({ videoId, assetId: item.assetId })
          .catch((err: unknown) => {
            if (list.length === 1) throw err;
          });
      setReloadKey((k) => k + 1);
      onReverted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const where = (item: ImageToolsSurfaceEdit) =>
    tw("where", { scene: item.sceneIndex, shot: item.shotOrder ?? 1 });

  return (
    <section className="relative space-y-3 overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-4 ps-5 before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-[#E5484D]">
      <div className="flex flex-wrap items-start gap-2">
        <div className="me-auto min-w-0 space-y-1">
          <h3 className="text-[13px] font-semibold text-[#F2F2F2]">
            {t("title", { count: items.length })}
          </h3>
          <p className="text-xs text-[#8A8A8A]">{t("hint")}</p>
        </div>
        <Button
          type="button"
          size="sm"
          className="rounded-full"
          disabled={busy !== null}
          onClick={() => void revert(items)}
        >
          {busy === "all" && <Spinner className="size-3.5" />}
          {t("revertAll", { count: items.length })}
        </Button>
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.assetId}
            className="flex flex-col gap-3 rounded-lg border border-[#2A2A2A] bg-[#151515] p-2.5 sm:flex-row sm:items-center"
          >
            <div className="flex shrink-0 gap-2">
              {[
                { url: item.sourceUrl, label: t("before") },
                { url: item.url, label: t("after") },
              ].map((pic) => (
                <button
                  key={pic.label}
                  type="button"
                  className="space-y-1 text-start"
                  onClick={() =>
                    onPreview({ url: pic.url, title: `${where(item)} — ${pic.label}` })
                  }
                >
                  <img
                    src={pic.url}
                    alt={pic.label}
                    loading="lazy"
                    className="h-16 w-28 cursor-zoom-in rounded-md border border-[#2E2E2E] bg-[#0E0E0E] object-contain"
                  />
                  <span className="block text-[10px] text-[#8A8A8A]">
                    {pic.label}
                  </span>
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-[#D4D4D4] tabular-nums">
                {where(item)}
              </span>
              <p className="text-xs text-[#D4D4D4]">{item.note}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 rounded-full"
              disabled={busy !== null}
              onClick={() => void revert([item])}
            >
              {busy === item.assetId && <Spinner className="size-3.5" />}
              {t("revert")}
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="text-xs text-red-500 dark:text-red-400">{error}</p>
      )}
    </section>
  );
}
