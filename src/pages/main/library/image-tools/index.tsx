import { ImageEditor } from "@/components/shared/image-editor";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { UploadIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import type { LibraryAsset } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Image tools ("Công cụ ảnh"): pick a library picture (or upload one), then erase parts of it by their own lines or
 * take its background off. The picture is in the URL (`?file=`), so a reload stays on it.
 */
export default function ImageToolsPage() {
  const t = useTranslations("imageTools");
  const [params, setParams] = useSearchParams();
  const fileId = params.get(pathParams.fileId);
  const open = (id: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set(pathParams.fileId, id);
      else next.delete(pathParams.fileId);
      return next;
    });

  return (
    <>
      <PageMeta title={t("title")} description={t("intro")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]">
        <p className="text-sm text-gray-600 dark:text-gray-300">{t("intro")}</p>
        {fileId ? (
          <>
            <button
              type="button"
              className="cursor-pointer text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
              onClick={() => open(null)}
            >
              {t("back")}
            </button>
            <ImageEditor key={fileId} target={{ fileId }} />
          </>
        ) : (
          <LibraryPicker onPick={open} />
        )}
      </div>
    </>
  );
}

/** The library's pictures to pick from, newest first, and an upload button. */
function LibraryPicker({ onPick }: { onPick: (fileId: string) => void }) {
  const t = useTranslations("imageTools");
  const [items, setItems] = useState<LibraryAsset[] | null>(null);
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      apiClient.assets.library
        .list({ type: "image", ...(query.trim() ? { q: query.trim() } : {}) })
        .then((list) => active && setItems(list))
        .catch((err) => active && setError(errorMessage(err)));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const upload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const saved = await apiClient.assets.library.upload(file, { tags: "cong-cu-anh" });
      onPick(saved.fileId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-base font-semibold text-gray-800 dark:text-white/90">{t("pickTitle")}</h2>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-9 w-full sm:w-64"
        />
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <Button type="button" size="sm" className="rounded-full" disabled={uploading} onClick={() => input.current?.click()}>
          {uploading ? <Spinner className="size-4" /> : <UploadIcon className="size-4" />}
          {uploading ? t("uploading") : t("upload")}
        </Button>
      </div>
      {error ? <p className="text-sm text-red-500 dark:text-red-400">{error}</p> : null}
      {items === null ? (
        <Spinner className="size-5" />
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("empty")}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
          {items.slice(0, 120).map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onPick(item.fileId)}
                className="group w-full cursor-pointer overflow-hidden rounded-xl border border-gray-200 text-start transition-colors hover:border-brand-400 dark:border-gray-800 dark:hover:border-brand-500"
              >
                <span className="block aspect-square bg-[repeating-conic-gradient(#e5e7eb_0_25%,#f9fafb_0_50%)] bg-[length:14px_14px] dark:bg-[repeating-conic-gradient(#1f2937_0_25%,#111827_0_50%)]">
                  <img
                    src={`/api/files/${item.fileId}`}
                    alt={item.name}
                    loading="lazy"
                    className="size-full object-contain"
                  />
                </span>
                <span className="block truncate px-2 py-1.5 text-xs text-gray-700 dark:text-gray-300">{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
