import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { PlusIcon, SparkIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  PUBLISH_DESCRIPTION_MAX,
  PUBLISH_NAME_MAX,
  publishLength,
  publishProblems,
  type CapcutTemplate,
  type CapcutTemplateWork,
} from "@shared/capcut-templates";
import { useState } from "react";

/**
 * Publishing the template from CapCut (5/12/2026, the user: "AI suggests, then it types them itself"): the name and
 * description within CapCut's limits (marks counted apart, as CapCut's form counts), written by the AI or by hand,
 * then CapCut's "Đăng làm mẫu" opened on the project with both typed in — the person presses CapCut's "Đăng".
 */
export function PublishDialog({
  template,
  work,
  open,
  onOpenChange,
  onNewTemplate,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved version published as a template of its own: a copy of this one, opened (the dialog closes first). */
  onNewTemplate?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open ? (
          <PublishForm
            template={template}
            work={work}
            onClose={() => onOpenChange(false)}
            onNewTemplate={
              onNewTemplate
                ? () => {
                    onOpenChange(false);
                    onNewTemplate();
                  }
                : undefined
            }
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span
      className={cn(
        "text-xs tabular-nums",
        length > max
          ? "text-red-500 dark:text-red-400"
          : "text-gray-500 dark:text-gray-400",
      )}
    >
      {length}/{max}
    </span>
  );
}

function PublishForm({
  template,
  work,
  onClose,
  onNewTemplate,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork | null;
  onClose: () => void;
  onNewTemplate?: () => void;
}) {
  const t = useTranslations("capcutTemplates.publish");
  const tCommon = useTranslations("common");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const problems = publishProblems({ name, description });

  const suggest = async () => {
    setAsking(true);
    setError(null);
    try {
      const info = await apiClient.capcutTemplates.publishInfo(
        template.id,
        work ?? { photoFileIds: [], voice: null },
      );
      setName(info.name);
      setDescription(info.description);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  };

  const send = async () => {
    setSending(true);
    setError(null);
    setNote(null);
    try {
      const result = await apiClient.capcutTemplates.publish(template.id, {
        name: name.trim(),
        description: description.trim(),
      });
      if (result.filled) setNote(result.note);
      else setError(result.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problems.length) void send();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("hint")}</DialogDescription>
      </DialogHeader>
      {onNewTemplate ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {t("asNewHint")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={sending || asking}
            onClick={onNewTemplate}
          >
            <PlusIcon className="size-3.5" />
            {t("asNew")}
          </Button>
        </div>
      ) : null}
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="publish-name"
            className="text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {t("name")}
          </label>
          <Counter length={publishLength(name)} max={PUBLISH_NAME_MAX} />
        </div>
        <Input
          id="publish-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("namePlaceholder")}
        />
      </div>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="publish-description"
            className="text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {t("description")}
          </label>
          <Counter
            length={publishLength(description)}
            max={PUBLISH_DESCRIPTION_MAX}
          />
        </div>
        <Textarea
          id="publish-description"
          rows={2}
          value={description}
          onChange={(e) =>
            setDescription(e.target.value.replace(/[\r\n]+/g, " "))
          }
          placeholder={t("descriptionPlaceholder")}
        />
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {t("countHint")}
      </p>
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : name || description ? (
        problems.length ? (
          <p className="text-sm text-red-500 dark:text-red-400">
            {problems.join(" ")}
          </p>
        ) : null
      ) : null}
      {note ? (
        <p className="text-sm text-green-600 dark:text-green-400">{note}</p>
      ) : null}
      <DialogFooter className="gap-2 sm:justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={asking || sending}
          onClick={() => void suggest()}
        >
          {asking ? (
            <Spinner className="size-4" />
          ) : (
            <SparkIcon className="size-4" />
          )}
          {asking ? t("suggesting") : t("suggest")}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {tCommon("close")}
          </Button>
          <Button
            type="submit"
            disabled={sending || asking || problems.length > 0}
          >
            {sending ? <Spinner className="size-4" /> : null}
            {sending ? t("sending") : t("send")}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
