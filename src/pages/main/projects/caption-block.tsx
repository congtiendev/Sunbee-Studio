import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon, CopyIcon } from "@/icons";
import type { VideoCaption } from "@shared/types";
import { useState } from "react";

/** An icon-only button that copies a text and shows a tick for a moment. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void copy()}
      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-500 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
    >
      {copied ? (
        <CheckIcon className="size-4 text-green-500" />
      ) : (
        <CopyIcon className="size-4" />
      )}
    </button>
  );
}

/** The caption and hashtags of a video under its row, already written; each has its own copy icon. */
export default function CaptionBlock({
  caption,
  pending,
}: {
  caption?: VideoCaption;
  pending?: boolean;
}) {
  const t = useTranslations("projects.caption");
  if (!caption) {
    if (!pending) return null;
    return (
      <p className="flex items-center gap-2 ps-16 pe-2 pb-2 text-xs text-gray-400 dark:text-gray-500">
        <Spinner />
        {t("writing")}
      </p>
    );
  }
  const hashtags = caption.hashtags.join(" ");
  return (
    <div className="flex items-start gap-1 ps-16 pe-2 pb-2">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs whitespace-pre-wrap text-gray-700 dark:text-gray-300">
          {caption.caption}
        </p>
        <p className="text-xs text-brand-600 dark:text-brand-400">{hashtags}</p>
      </div>
      <CopyButton
        text={`${caption.caption}\n\n${hashtags}`}
        label={t("copy")}
      />
    </div>
  );
}
