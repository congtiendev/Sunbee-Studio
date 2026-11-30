import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon } from "@/icons";
import { cn } from "@/utils";
import type { ThreadsMedia } from "@shared/threads-video";
import { useEffect, useState } from "react";

/** A play mark laid over the still frame of a video. */
export function PlayBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute inset-0 grid place-items-center bg-black/20",
        className,
      )}
    >
      <span className="grid size-11 place-items-center rounded-full bg-black/65 text-white">
        <PlayIcon className="size-5" />
      </span>
    </span>
  );
}

/**
 * Pictures and videos of a post or a comment, one at a time on the whole window: a picture to look at closely, a video
 * playing with its controls. The arrows (and the arrow keys) go to the next one.
 */
export function MediaLightbox({
  items,
  start,
  title,
  onClose,
}: {
  items: ThreadsMedia[];
  /** The one that opens first. */
  start: number;
  /** Who it belongs to, for screen readers. */
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations("threadsVideo.posts");
  const [at, setAt] = useState(Math.min(Math.max(0, start), items.length - 1));
  const total = items.length;
  const item = items[at];

  useEffect(() => {
    if (total < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setAt((n) => (n - 1 + total) % total);
      else if (e.key === "ArrowRight") setAt((n) => (n + 1) % total);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  if (!item) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        fullScreen
        className="items-center justify-center gap-0 bg-[#000]/95! p-0 sm:p-0 dark:bg-[#000]/95!"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {item.kind === "video" && item.src ? (
          <video
            key={item.src}
            src={item.src}
            poster={item.url || undefined}
            controls
            autoPlay
            playsInline
            className="max-h-[92dvh] max-w-[94vw] rounded-lg bg-black object-contain"
          />
        ) : (
          <img
            key={item.url}
            src={item.url}
            alt={title}
            referrerPolicy="no-referrer"
            className="max-h-[92dvh] max-w-[94vw] rounded-lg object-contain"
          />
        )}
        {total > 1 && (
          <>
            {(["prev", "next"] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() =>
                  setAt((n) => (n + (side === "prev" ? -1 : 1) + total) % total)
                }
                aria-label={
                  side === "prev" ? t("previousImage") : t("nextImage")
                }
                title={side === "prev" ? t("previousImage") : t("nextImage")}
                className={cn(
                  "absolute top-1/2 grid size-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25",
                  side === "prev" ? "start-4" : "end-4",
                )}
              >
                {side === "prev" ? (
                  <ChevronLeftIcon className="size-6 rtl:rotate-180" />
                ) : (
                  <ChevronRightIcon className="size-6 rtl:rotate-180" />
                )}
              </button>
            ))}
            <span className="absolute start-1/2 bottom-5 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white tabular-nums">
              {at + 1} / {total}
            </span>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
