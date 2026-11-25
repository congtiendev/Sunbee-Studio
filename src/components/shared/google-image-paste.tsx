import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { SearchIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { plainImageQuery } from "@shared/image-query";
import type { LibraryAsset } from "@shared/types";
import { useEffect, useEffectEvent, useState, type DragEvent } from "react";

/** AI search keywords per picture description + scene context, kept for the session (one AI call each). */
const queryCache = new Map<string, string[]>();

function googleImagesUrl(query: string): string {
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
}

/** A `data:` image (what dragging some Google Images thumbnails gives) as a file to upload. */
async function dataUrlToFile(dataUrl: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  return new File([blob], `image.${ext}`, { type: blob.type });
}

const IMAGE_LINK = /^(https?:\/\/|data:image\/)/i;

/** The image a drop carries: an image file, else a link (http(s) or `data:image`). */
function imageFromTransfer(data: DataTransfer): File | string | null {
  const file = [...data.files].find((f) => f.type.startsWith("image/"));
  if (file) return file;
  const uri =
    data
      .getData("text/uri-list")
      .split(/\r?\n/)
      .find((line) => line.trim() && !line.startsWith("#")) || data.getData("text/plain");
  const link = uri.trim();
  return IMAGE_LINK.test(link) ? link : null;
}

/**
 * Finding a real picture on Google Images and bringing it in, without an
 * API: short search keywords (AI-shortened from the long description, as
 * chips), a button that opens Google Images in a new tab, then the picture
 * comes back by Ctrl+V (a copied image or image link — anywhere on the page
 * while `active`), a pasted link, or a drag-and-drop. Every picture is saved
 * to the image library and handed to `onSaved`.
 */
export function GoogleImagePaste({
  description,
  sceneContext,
  active,
  tags,
  onSaved,
  className,
}: {
  /** What picture is needed (often a long AI-written description). */
  description: string;
  /** The scene around it — context for the keywords. */
  sceneContext?: string;
  /** Listen for Ctrl+V on the whole page (only while this is the visible picker). */
  active: boolean;
  /** Library tags for pictures saved from a link. */
  tags?: string[];
  onSaved: (asset: LibraryAsset) => void | Promise<void>;
  className?: string;
}) {
  const t = useTranslations("googleImagePaste");
  const cacheKey = `${description}\n${sceneContext ?? ""}`;
  // Read straight from the cache, so a changed description never shows the old keywords.
  const aiQueries = queryCache.get(cacheKey);
  const [, rerender] = useState(0);
  const [suggesting, setSuggesting] = useState(false);
  /** What the user typed into the keyword box; null = the best suggestion. */
  const [keyword, setKeyword] = useState<string | null>(null);
  const suggestions = aiQueries?.length ? aiQueries : description.trim() ? [plainImageQuery(description)] : [];
  const query = keyword ?? suggestions[0] ?? "";
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Short Google keywords from the long description (once per description, cached).
  useEffect(() => {
    if (!active || !description.trim() || queryCache.has(cacheKey)) return;
    let alive = true;
    const id = setTimeout(() => {
      setSuggesting(true);
      apiClient.assets
        .suggestQueries({ description, sceneContext: sceneContext || undefined, mediaType: "image" })
        .then(({ queries, aiUsed }) => {
          if (!aiUsed) return;
          queryCache.set(cacheKey, queries);
          if (alive) rerender((n) => n + 1);
        })
        // Keywords are a convenience: without them the shortened description is used.
        .catch(() => undefined)
        .finally(() => alive && setSuggesting(false));
    }, 0);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [active, description, sceneContext, cacheKey]);

  /** Saves the picture into the library, then hands it over. */
  const save = async (image: File | string) => {
    setBusy(true);
    setError(null);
    // Pasted/dropped pictures come as "image.png": name them after what was searched instead.
    const meta = { description, name: query.trim() || undefined };
    try {
      const asset =
        typeof image !== "string"
          ? await apiClient.assets.library.upload(image, /^(image|clipboard)\.\w+$/.test(image.name) ? meta : { description })
          : image.startsWith("data:")
            ? await apiClient.assets.library.upload(await dataUrlToFile(image), meta)
            : await apiClient.assets.library.fromUrl(image, { description, tags });
      setLink("");
      await onSaved(asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Ctrl+V anywhere while active (focus is often outside after visiting Google Images). */
  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    if (busy || !e.clipboardData) return;
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      void save(file);
      return;
    }
    // A pasted image link, unless it's going into a text field (the link box handles its own).
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable='true']")) return;
    const text = e.clipboardData.getData("text/plain").trim();
    if (IMAGE_LINK.test(text)) {
      e.preventDefault();
      void save(text);
    }
  });

  useEffect(() => {
    if (!active) return;
    const listener = (e: ClipboardEvent) => onPaste(e);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, [active]);

  /** The paste zone's click: reads an image (or an image link) from the clipboard. */
  const pasteFromClipboard = async () => {
    setError(null);
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((ty) => ty.startsWith("image/"));
        if (type) {
          const blob = await item.getType(type);
          await save(new File([blob], `clipboard.${type.split("/")[1] ?? "png"}`, { type }));
          return;
        }
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (IMAGE_LINK.test(text)) await save(text);
      else setError(t("clipboardEmpty"));
    } catch {
      // Permission refused or no clipboard API: the keyboard shortcut still works.
      setError(t("clipboardBlocked"));
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const image = imageFromTransfer(e.dataTransfer);
    if (image) void save(image);
    else setError(t("dropNotImage"));
  };

  return (
    <div
      className={cn(
        "relative flex flex-col gap-2 rounded-xl border border-gray-200 p-3 dark:border-gray-800",
        className,
      )}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-1 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-brand-400 bg-brand-50/90 text-sm font-medium text-brand-600 dark:border-brand-500/60 dark:bg-gray-900/90 dark:text-brand-400">
          {t("dropHere")}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1"
          aria-label={t("queryLabel")}
          placeholder={t("queryLabel")}
          value={query}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Button
          variant="outline"
          nativeButton={false}
          render={<a href={googleImagesUrl(query.trim() || description)} target="_blank" rel="noreferrer" />}
        >
          <SearchIcon className="size-4" />
          {t("openGoogle")}
        </Button>
      </div>
      {(suggestions.length > 1 || suggesting) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-500 dark:text-gray-400">{t("suggestions")}</span>
          {suggestions.map((suggestion) => (
            <a
              key={suggestion}
              href={googleImagesUrl(suggestion)}
              target="_blank"
              rel="noreferrer"
              title={t("openSuggestion")}
              onClick={() => setKeyword(suggestion)}
              className="rounded-full border border-gray-200 px-2.5 py-1 text-gray-700 transition-colors hover:border-brand-300 hover:text-brand-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-brand-500/50 dark:hover:text-brand-400"
            >
              {suggestion}
            </a>
          ))}
          {suggesting && <Spinner className="size-3.5" />}
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void pasteFromClipboard()}
        className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-brand-300 bg-brand-50/60 px-4 py-4 text-center transition-colors hover:border-brand-400 hover:bg-brand-50 disabled:cursor-wait disabled:opacity-70 dark:border-brand-500/40 dark:bg-brand-500/[0.06] dark:hover:border-brand-500/60 dark:hover:bg-brand-500/10"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-brand-600 dark:text-brand-400">
          {busy && <Spinner className="size-4" />}
          {busy ? t("saving") : t("pasteZone")}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">{t("pasteZoneHint")}</span>
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1"
          placeholder={t("linkPlaceholder")}
          value={link}
          disabled={busy}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && link.trim()) {
              e.preventDefault();
              void save(link.trim());
            }
          }}
        />
        <Button onClick={() => void save(link.trim())} disabled={busy || !link.trim()}>
          {busy && <Spinner />}
          {t("addLink")}
        </Button>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">{t("help")}</p>
      {error && <p className="text-sm text-red-500 dark:text-red-400">{error}</p>}
    </div>
  );
}
