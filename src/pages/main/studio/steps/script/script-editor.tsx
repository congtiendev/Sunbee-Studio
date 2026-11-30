import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { CheckIcon, CopyIcon, PencilIcon } from "@/icons";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { useLayoutEffect, useRef, useState } from "react";
import type { TextRange } from "./frame-passage";
import type { ScriptSourceState } from "./source-state";

/** A passage to highlight (from a clicked frame); `nonce` re-scrolls on a repeat click. */
export interface ScriptHighlight extends TextRange {
  nonce: number;
}

/**
 * The editable script. While the AI makes or analyses it, the step shows its own stage instead (see the step's index).
 */
export default function ScriptEditor({
  step,
  showResultHint,
  highlight = null,
  className,
}: {
  step: ScriptSourceState;
  showResultHint: boolean;
  highlight?: ScriptHighlight | null;
  className?: string;
}) {
  const t = useTranslations("videoStudio.script");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(step.scriptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  };

  // A clicked frame highlights a passage in the read view — leave edit mode
  // so it's actually visible instead of hidden behind the plain textarea.
  // Adjusted directly during render (not an effect) per React's guidance on
  // resetting state in response to a prop change.
  const [lastNonce, setLastNonce] = useState(highlight?.nonce ?? null);
  if ((highlight?.nonce ?? null) !== lastNonce) {
    setLastNonce(highlight?.nonce ?? null);
    if (highlight) setEditing(false);
  }

  // Scroll the highlighted passage into view whenever a new frame is picked.
  // Only the script box scrolls: scrollIntoView would also drag the page.
  useLayoutEffect(() => {
    const view = viewRef.current;
    const mark = view?.querySelector("mark");
    if (!highlight || !view || !mark) return;
    // <mark> is inline (clientHeight is 0), so measure it with its rect.
    const markRect = mark.getBoundingClientRect();
    const offset = markRect.top - view.getBoundingClientRect().top;
    view.scrollTo({
      top: view.scrollTop + offset - (view.clientHeight - markRect.height) / 2,
      behavior: "smooth",
    });
  }, [highlight]);

  return (
    <Field className={cn("h-full min-w-0 gap-0", className)}>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <div className="min-w-0">
          <FieldLabel className="text-sm font-semibold text-gray-800 dark:text-white/90">
            {t("scriptLabel")}
          </FieldLabel>
          {showResultHint && (
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {t("scriptResultHint")}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* Icons only; the words show on hover. */}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={!step.scriptText}
            onClick={() => void handleCopy()}
            title={copied ? t("copied") : t("copyScript")}
            aria-label={copied ? t("copied") : t("copyScript")}
          >
            {copied ? <CheckIcon className="size-4 text-green-500" /> : <CopyIcon className="size-4" />}
          </Button>
          <Button
            type="button"
            variant={editing ? "default" : "outline"}
            size="icon-sm"
            onClick={() => setEditing((prev) => !prev)}
            title={editing ? t("doneEditing") : t("editScript")}
            aria-label={editing ? t("doneEditing") : t("editScript")}
          >
            {editing ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
          </Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {editing ? (
          <Textarea
            ref={textareaRef}
            autoFocus
            value={step.scriptText}
            onChange={(e) => step.setScriptText(e.target.value)}
            placeholder={t("scriptPlaceholder")}
            className="h-full resize-none rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-relaxed shadow-none focus:ring-0 focus-visible:ring-0 dark:bg-transparent"
          />
        ) : (
          <div
            ref={viewRef}
            className="h-full overflow-y-auto px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-gray-700 dark:text-gray-300"
          >
            {step.scriptText ? (
              highlight ? (
                <>
                  {step.scriptText.slice(0, highlight.start)}
                  <mark className="rounded-sm bg-brand-500/25 box-decoration-clone ring-1 ring-brand-500/40 dark:bg-brand-400/30 dark:text-white dark:ring-brand-400/50">
                    {step.scriptText.slice(highlight.start, highlight.end)}
                  </mark>
                  {step.scriptText.slice(highlight.end)}
                </>
              ) : (
                step.scriptText
              )
            ) : (
              <span className="text-gray-400 dark:text-gray-500">
                {t("scriptPlaceholder")}
              </span>
            )}
          </div>
        )}
      </div>
      {step.scriptText && (
        <p className="px-4 pt-1 pb-2.5 text-end text-xs text-gray-400 dark:text-gray-500">
          {t("scriptCharCount", { count: String(step.scriptText.length) })}
        </p>
      )}
    </Field>
  );
}
