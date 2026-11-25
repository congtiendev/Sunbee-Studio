import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import type { ThreadsTopic, ThreadsTopicInput } from "@shared/threads-video";
import { useState } from "react";

interface TopicDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The topic being edited; omitted when adding. */
  topic?: ThreadsTopic;
  /** The dialog stays open (and shows the error) when this throws. */
  onSubmit: (input: ThreadsTopicInput) => Promise<void>;
}

/** Hashtags and keywords split on commas and new lines, trimmed (the server cleans them again). */
const splitWords = (raw: string, byComma: boolean): string[] =>
  raw
    .split(byComma ? /[,\n]/ : /\n/)
    .map((w) => w.trim())
    .filter(Boolean);

/** Adds or edits a topic: a name, its hashtags and the phrases to search. */
export function TopicDialog({
  open,
  onOpenChange,
  ...props
}: TopicDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {/* Mounted only while open, so every opening starts from the topic's own values. */}
        {open && <TopicForm onClose={() => onOpenChange(false)} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function TopicForm({
  topic,
  onSubmit,
  onClose,
}: Omit<TopicDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("threadsVideo.topics");
  const tCommon = useTranslations("common");
  const [name, setName] = useState(topic?.name ?? "");
  const [tags, setTags] = useState(topic?.tags.join(", ") ?? "");
  const [keywords, setKeywords] = useState(topic?.keywords.join("\n") ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const input: ThreadsTopicInput = {
    name: name.trim(),
    tags: splitWords(tags, true),
    keywords: splitWords(keywords, false),
  };
  const canSubmit =
    input.name.length > 0 &&
    input.tags.length + input.keywords.length > 0 &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(input);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{topic ? t("dialogEdit") : t("dialogAdd")}</DialogTitle>
      </DialogHeader>
      <label className="grid gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
        {t("name")}
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("namePlaceholder")}
        />
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
        {t("tags")}
        <Input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder={t("tagsPlaceholder")}
        />
        <span className="text-xs font-normal text-gray-500 dark:text-gray-400">
          {t("tagsHint")}
        </span>
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
        {t("keywords")}
        <Textarea
          rows={4}
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          placeholder={t("keywordsPlaceholder")}
        />
        <span className="text-xs font-normal text-gray-500 dark:text-gray-400">
          {t("keywordsHint")}
        </span>
      </label>
      {error && (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={onClose}
        >
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {submitting && <Spinner />}
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
