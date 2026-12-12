import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon, LinkIcon, UploadIcon, type IconProps } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { InstagramPictures } from "@/pages/main/capcut-templates/pick-picture-dialog";
import type { LibraryAsset } from "@shared/types";
import { cn } from "@/utils";
import { useRef, useState, type ComponentType } from "react";

/**
 * A filter under the folder tabs (a group, a media type): small outlined chips after a quiet label, the picked one
 * tinted — a level below the tabs, never looking like them.
 */
export function FilterChips({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: {
    value: string;
    label: string;
    count?: number;
    Icon?: ComponentType<IconProps>;
  }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="shrink-0 text-xs font-medium tracking-wide text-gray-400 uppercase dark:text-gray-500">
        {label}
      </span>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {items.map((item) => {
          const on = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(item.value)}
              className={cn(
                "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                on
                  ? "border-brand-500/60 bg-brand-500/10 text-brand-700 dark:border-brand-400/50 dark:bg-brand-400/10 dark:text-brand-300"
                  : "border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700/80 dark:text-gray-400 dark:hover:border-gray-600 dark:hover:bg-white/[0.04] dark:hover:text-gray-200",
              )}
            >
              {item.Icon ? <item.Icon className="size-3.5" /> : null}
              {item.label}
              {item.count !== undefined ? (
                <span
                  className={cn(
                    "tabular-nums",
                    on ? "opacity-70" : "text-gray-400 dark:text-gray-500",
                  )}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * The "Nhạc nền" folder's own bar (8/12/2026, the user: "the background-music folder takes music from an uploaded video,
 * a YouTube link, a TikTok link"): a link (anything yt-dlp reads — YouTube, TikTok…) or a video from this computer
 * becomes an MP3 in the folder; the video is never kept (`music-extract.ts`).
 */
export function MusicExtractBar({
  onAdded,
}: {
  onAdded: (asset: LibraryAsset) => void;
}) {
  const t = useTranslations("videoStudio.library.extract");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"link" | "video" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const videoInput = useRef<HTMLInputElement>(null);

  const add = async (
    kind: "link" | "video",
    job: () => Promise<LibraryAsset>,
  ) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    setAdded(null);
    try {
      const asset = await job();
      if (kind === "link") setLink("");
      setAdded(t("done", { name: asset.name }));
      onAdded(asset);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-5 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-white/[0.02]">
      <p className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">
        {t("title")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-64 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim())
              void add("link", () =>
                apiClient.assets.music.fromLink(link.trim()),
              );
          }}
        >
          <div className="relative min-w-0 flex-1">
            <LinkIcon className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
            <Input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={t("placeholder")}
              aria-label={t("placeholder")}
              disabled={busy !== null}
              className="h-10 rounded-full ps-10"
            />
          </div>
          <Button
            type="submit"
            className="h-10 gap-1.5 rounded-full"
            disabled={!link.trim() || busy !== null}
          >
            {busy === "link" ? <Spinner className="size-4" /> : null}
            {t("run")}
          </Button>
        </form>
        <input
          ref={videoInput}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!file.type.startsWith("video/")) {
              setError(t("videoOnly"));
              return;
            }
            void add("video", () => apiClient.assets.music.fromVideo(file));
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="h-10 gap-1.5 rounded-full"
          disabled={busy !== null}
          onClick={() => videoInput.current?.click()}
        >
          {busy === "video" ? (
            <Spinner className="size-4" />
          ) : (
            <UploadIcon className="size-4" />
          )}
          {t("upload")}
        </Button>
      </div>
      <p
        className={
          error
            ? "mt-2 text-xs text-red-500 dark:text-red-400"
            : added && !busy
              ? "mt-2 flex items-center gap-1 text-xs text-green-600 dark:text-green-400"
              : "mt-2 text-xs text-gray-500 dark:text-gray-400"
        }
      >
        {error ??
          (busy ? (
            t("working")
          ) : added ? (
            <>
              <CheckIcon className="size-3.5" />
              {added}
            </>
          ) : (
            t("note")
          ))}
      </p>
    </div>
  );
}

/**
 * The "Ảnh nền" folder's Instagram download (8/12/2026, the user): a post's link → its pictures as previews → the ticked
 * ones downloaded (tagged `instagram`, so they show in "Ảnh nền"). The picker is the CapCut templates' own.
 */
export function InstagramDialog({
  open,
  onOpenChange,
  onDownloaded,
  onOpen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownloaded: () => void;
  /** A downloaded picture was clicked. */
  onOpen: (asset: LibraryAsset) => void;
}) {
  const t = useTranslations("videoStudio.library.instagram");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {open ? (
            <InstagramPictures
              onPick={onOpen}
              onDownloaded={() => onDownloaded()}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
