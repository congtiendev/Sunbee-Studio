import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { captionToPaste, type ThreadsPostCaption } from "@shared/threads-video";
import { useEffect, useRef, useState } from "react";

/**
 * The caption to post the video with (2/12/2026, the user: "the AI thinks up the caption with hashtags for me to copy"):
 * the AI writes it the first time the dialog opens (kept on the video after), the words can be changed here before
 * copying, and "Viết lại" asks for another one.
 */
export function CaptionDialog({
  videoId,
  saved,
  onSaved,
  onClose,
}: {
  videoId: string;
  /** The caption the AI wrote last, if any. */
  saved: ThreadsPostCaption | undefined;
  /** A new caption was written (kept on the video). */
  onSaved: (caption: ThreadsPostCaption) => void;
  onClose: () => void;
}) {
  const t = useTranslations("threadsVideo.make.caption");
  const [text, setText] = useState(saved ? captionToPaste(saved) : "");
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const asked = useRef(false);

  const write = async () => {
    setWriting(true);
    setError(null);
    try {
      const caption = await apiClient.threadsVideo.videos.writeCaption(videoId);
      setText(captionToPaste(caption));
      onSaved(caption);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWriting(false);
    }
  };

  // None written yet: the AI writes one as the dialog opens.
  useEffect(() => {
    if (saved || asked.current) return;
    asked.current = true;
    void write();
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t("copyFailed"));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex w-full flex-col gap-3 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-lg dark:bg-[#161616]">
        <div className="pe-8">
          <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[#8A8A8A]">
            {t("hint")}
          </DialogDescription>
        </div>
        {error && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="relative">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={7}
            disabled={writing}
            placeholder={writing ? "" : t("empty")}
            className="w-full resize-y rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-3 py-2.5 text-sm leading-relaxed text-[#E5E5E5] outline-none placeholder:text-[#6E6E6E] focus:border-[#4BA3FF] disabled:opacity-60"
          />
          {writing && (
            <span className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-[#4BA3FF]">
              <Spinner className="size-4" />
              {t("writing")}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={writing}
            onClick={() => void write()}
            className="h-9 cursor-pointer rounded-lg bg-white/[0.06] px-3 text-xs font-medium text-[#C8C8C8] transition-colors hover:bg-white/[0.12] hover:text-white disabled:cursor-wait disabled:opacity-60"
          >
            ✨ {saved || text ? t("again") : t("write")}
          </button>
          <button
            type="button"
            disabled={writing || !text.trim()}
            onClick={() => void copy()}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#2D8CEB] px-4 text-xs font-medium text-white transition-colors hover:bg-[#4BA3FF] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied && <CheckIcon className="size-3.5" />}
            {copied ? t("copied") : t("copy")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
