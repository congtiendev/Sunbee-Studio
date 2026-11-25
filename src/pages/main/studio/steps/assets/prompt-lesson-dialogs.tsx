import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type {
  PromptLessonLearnRequest,
  PromptLessonLearnResponse,
  PromptLessonSource,
} from "@shared/types";
import { useState } from "react";

type AiChoice = Pick<PromptLessonLearnRequest, "provider" | "model" | "effort">;

/** The prompt being taught from: what it was written for, and the prompt itself. */
export interface LessonCase {
  description: string;
  sceneContext?: string;
  prompt: string;
  /** Preview URL of the image it produced, if one is picked. */
  imageUrl?: string;
}

/** `/api/files/<id>` → `<id>`; other URLs (stock, web) aren't ours to read. */
function storedFileIdOf(url: string | undefined): string | undefined {
  return url ? /^\/api\/files\/([\w-]+)/.exec(url)?.[1] : undefined;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function LearnedList({ result }: { result: PromptLessonLearnResponse }) {
  const t = useTranslations("videoStudio.assets.batchPrompt.lessons");
  return (
    <div className="space-y-3">
      {result.summary && (
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {result.summary}
        </p>
      )}
      {result.newLessons.length > 0 && (
        <div className="rounded-2xl bg-brand-50/70 p-4 dark:bg-brand-500/[0.08]">
          <p className="mb-2 text-sm font-semibold text-brand-600 dark:text-brand-400">
            {t("newLessons")}
          </p>
          <ul className="list-disc space-y-1 ps-4 text-sm text-gray-700 dark:text-gray-300">
            {result.newLessons.map((lesson) => (
              <li key={lesson}>{lesson}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {t("total", { count: result.lessons.length })}
      </p>
    </div>
  );
}

/**
 * "This prompt / its image is wrong": the user says why, the AI turns it into
 * a general lesson saved for every future prompt, then offers to rewrite this one.
 */
export function ReportPromptDialog({
  open,
  onOpenChange,
  lessonCase,
  ai,
  onRewrite,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lessonCase: LessonCase | null;
  ai: AiChoice;
  /** Rewrites this prompt with the lessons just learned. */
  onRewrite: () => void;
}) {
  const t = useTranslations("videoStudio.assets.batchPrompt.lessons");
  const [reason, setReason] = useState("");
  const [withImage, setWithImage] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PromptLessonLearnResponse | null>(null);
  const imageFileId = storedFileIdOf(lessonCase?.imageUrl);

  const close = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setReason("");
      setWithImage(true);
      setError(null);
      setResult(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!lessonCase || !reason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await apiClient.training.learnPromptLesson({
          ...ai,
          description: lessonCase.description,
          sceneContext: lessonCase.sceneContext,
          prompt: lessonCase.prompt,
          reason: reason.trim(),
          imageFileId: withImage ? imageFileId : undefined,
          apply: true,
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("reportTitle")}</DialogTitle>
          <DialogDescription>{t("reportDescription")}</DialogDescription>
        </DialogHeader>

        {result ? (
          result.changed ? (
            <LearnedList result={result} />
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {result.summary || t("nothingLearned")}
            </p>
          )
        ) : (
          <div className="space-y-3">
            {lessonCase && (
              <p className="font-mono line-clamp-3 rounded-2xl bg-gray-50 px-4 py-3 text-xs text-gray-600 dark:bg-white/[0.04] dark:text-gray-400">
                {lessonCase.prompt}
              </p>
            )}
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              className="rounded-2xl border-transparent bg-gray-50 shadow-none dark:border-transparent dark:bg-white/[0.04]"
              placeholder={t("reasonPlaceholder")}
              disabled={busy}
              autoFocus
            />
            {imageFileId && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="lesson-with-image"
                  checked={withImage}
                  disabled={busy}
                  onCheckedChange={(value) => setWithImage(Boolean(value))}
                />
                <Label
                  htmlFor="lesson-with-image"
                  className="text-sm font-normal"
                >
                  {t("withImage")}
                </Label>
              </div>
            )}
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {result ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => close(false)}
              >
                {t("close")}
              </Button>
              <Button
                type="button"
                className="rounded-full"
                onClick={() => {
                  close(false);
                  onRewrite();
                }}
              >
                {t("rewriteThis")}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => close(false)}
              >
                {t("cancel")}
              </Button>
              <Button
                type="button"
                className="gap-1.5 rounded-full"
                disabled={busy || !reason.trim()}
                onClick={() => void submit()}
              >
                {busy && <Spinner />}
                {busy ? t("learning") : t("learn")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the AI proposes to learn from a prompt the user fixed by hand — saved only if they agree. */
export interface LessonProposal {
  result: PromptLessonLearnResponse;
  source: Extract<PromptLessonSource, { kind: "edit" }>;
}

export function LessonProposalDialog({
  proposal,
  onClose,
}: {
  proposal: LessonProposal | null;
  onClose: () => void;
}) {
  const t = useTranslations("videoStudio.assets.batchPrompt.lessons");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = () => {
    setError(null);
    onClose();
  };

  const accept = async () => {
    if (!proposal) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.training.savePromptLessons({
        lessons: proposal.result.lessons,
        summary: proposal.result.summary,
        source: proposal.source,
      });
      done();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={proposal !== null}
      onOpenChange={(next) => !next && !busy && done()}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("proposalTitle")}</DialogTitle>
          <DialogDescription>{t("proposalDescription")}</DialogDescription>
        </DialogHeader>
        {proposal && <LearnedList result={proposal.result} />}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            disabled={busy}
            onClick={done}
          >
            {t("skip")}
          </Button>
          <Button
            type="button"
            className="gap-1.5 rounded-full"
            disabled={busy}
            onClick={() => void accept()}
          >
            {busy && <Spinner />}
            {t("saveLesson")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
