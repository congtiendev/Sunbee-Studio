import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon, FlagIcon } from "@/icons";
import { cn } from "@/utils/cn";
import { BACKDROP_CLASS, type Backdrop } from "./backdrop";

export interface ViewerItem {
  id: string;
  src: string;
  title: string;
  words: string;
  /** A film still is only looked at; a drawing can be marked. */
  markable: boolean;
}

/** One drawing large, stepping through the list it was opened from (← →). */
export default function ArtViewer({
  items,
  index,
  onIndex,
  backdrop,
  note,
  onNote,
}: {
  items: ViewerItem[];
  index: number | null;
  onIndex: (index: number | null) => void;
  backdrop: Backdrop;
  /** Undefined = not marked. */
  note: string | undefined;
  onNote: (id: string, note: string | undefined) => void;
}) {
  const t = useTranslations("videoStudio.artViewer");
  const item = index === null ? undefined : items[index];
  const count = items.length;

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") onIndex((index - 1 + count) % count);
      if (e.key === "ArrowRight") onIndex((index + 1) % count);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count, onIndex]);

  return (
    <Dialog open={!!item} onOpenChange={(open) => !open && onIndex(null)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
        {item && index !== null && (
          <>
            <div className="pe-10">
              <DialogTitle className="text-base">{item.title}</DialogTitle>
              <DialogDescription className="mt-1 line-clamp-2">
                {item.words}
              </DialogDescription>
            </div>
            <div
              className={cn(
                "flex h-[55vh] items-center justify-center rounded-lg p-2",
                BACKDROP_CLASS[backdrop],
              )}
            >
              <img
                src={item.src}
                alt={item.title}
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => onIndex((index - 1 + count) % count)}
              >
                <ChevronLeftIcon className="size-4 rtl:rotate-180" />
                <span className="sr-only">{t("previous")}</span>
              </Button>
              <span className="min-w-14 text-center text-xs text-gray-500 tabular-nums dark:text-gray-400">
                {index + 1}/{count}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => onIndex((index + 1) % count)}
              >
                <ChevronRightIcon className="size-4 rtl:rotate-180" />
                <span className="sr-only">{t("next")}</span>
              </Button>
              {item.markable && (
                <Button
                  variant={note === undefined ? "outline" : "destructive"}
                  size="sm"
                  className="ms-auto"
                  onClick={() =>
                    onNote(item.id, note === undefined ? "" : undefined)
                  }
                >
                  <FlagIcon className="size-4" />
                  {t(note === undefined ? "mark" : "unmark")}
                </Button>
              )}
            </div>
            {item.markable && note !== undefined && (
              <Textarea
                value={note}
                onChange={(e) => onNote(item.id, e.target.value)}
                placeholder={t("notePlaceholder")}
                aria-label={t("notePlaceholder")}
                className="min-h-16"
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
