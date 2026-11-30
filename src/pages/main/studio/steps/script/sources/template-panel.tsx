import { SkeletonCard } from "@/components/shared/skeleton-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { CheckIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { coverGradient } from "@/pages/main/projects/cover-style";
import { cn } from "@/utils";
import DocumentPicker from "@/pages/main/library/documents/document-picker";
import type { DocumentSummary, ScriptAnalysisSummary } from "@shared/types";
import { useEffect, useState } from "react";
import AiSettingsFields from "@/components/shared/ai-settings-fields";
import type { ScriptLanguage } from "../use-script-step";
import type { ScriptSourcePanelProps } from "./registry";

/** Matches the server cap in `sources/template.ts`. */
const MAX_TEMPLATE_DOCUMENTS = 3;

/** Source "template": reuse an analyzed video's structure, pacing and voice for a new topic. */
export default function TemplatePanel({ step }: ScriptSourcePanelProps) {
  const t = useTranslations("videoStudio.script");
  const [templates, setTemplates] = useState<ScriptAnalysisSummary[]>([]);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([apiClient.script.analyzed(), apiClient.documents.list()])
      .then(([analyzed, docs]) => {
        if (!active) return;
        // A version of the current video can't be its own template.
        setTemplates(
          analyzed.filter((version) => version.videoId !== step.videoId),
        );
        setDocuments(docs);
      })
      .catch(() => {
        // Non-critical: the pickers show their empty states.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [step.videoId]);

  return (
    <div className="space-y-4">
      <Field>
        <FieldLabel>{t("fromTemplate.templateLabel")}</FieldLabel>
        <FieldDescription>{t("fromTemplate.templateHint")}</FieldDescription>
        {loading ? (
          <div className="grid gap-2 md:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : templates.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
            {t("fromTemplate.noTemplates")}
          </p>
        ) : (
          <div
            role="radiogroup"
            className="flex custom-scrollbar max-h-96 flex-col gap-1 overflow-y-auto pe-1"
          >
            {templates.map((template) => {
              const selected = template.id === step.templateVersionId;
              const name =
                template.videoName ?? t("fromTemplate.importedExample");
              return (
                <button
                  key={template.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => step.setTemplateVersionId(template.id)}
                  className={cn(
                    "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-start outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-3 focus-visible:ring-brand-500/30 dark:hover:bg-white/[0.04]",
                    selected && "bg-gray-50 dark:bg-white/[0.05]",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white shadow-theme-xs",
                      coverGradient(template.videoId ?? template.id),
                      selected &&
                        "ring-3 ring-brand-500/40 dark:ring-brand-400/50",
                    )}
                  >
                    {selected ? (
                      <CheckIcon className="size-5" />
                    ) : (
                      <span className="text-base font-semibold uppercase">
                        {Array.from(name.trim())[0] ?? "?"}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "truncate text-sm font-medium text-gray-800 dark:text-white/90",
                          selected && "text-brand-600 dark:text-brand-400",
                        )}
                        title={name}
                      >
                        {name}
                      </span>
                      {template.approved && (
                        <Badge
                          variant="light"
                          color="success"
                          size="sm"
                          className="shrink-0"
                        >
                          {t("approve.approvedBadge")}
                        </Badge>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                      {t("history.sceneCount", { count: template.sceneCount })}
                      {template.genre ? ` · ${template.genre}` : ""}
                      {` · ${new Date(template.createdAt).toLocaleDateString()}`}
                    </span>
                    <span className="mt-0.5 line-clamp-1 text-xs text-gray-400 dark:text-gray-500">
                      {template.scriptExcerpt}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Field>

      <Field>
        <FieldLabel>{t("fromTemplate.topicLabel")}</FieldLabel>
        <Textarea
          rows={3}
          className="rounded-2xl border-transparent bg-gray-50 shadow-none dark:border-transparent dark:bg-white/[0.04]"
          value={step.topic}
          onChange={(e) => step.setTopic(e.target.value)}
          placeholder={t("fromTemplate.topicPlaceholder")}
        />
      </Field>

      <Field>
        <FieldLabel>
          {t("fromTemplate.documentsLabel", { max: MAX_TEMPLATE_DOCUMENTS })}
        </FieldLabel>
        <DocumentPicker
          documents={documents}
          loading={loading}
          selected={step.templateDocumentIds}
          onChange={step.setTemplateDocumentIds}
          max={MAX_TEMPLATE_DOCUMENTS}
        />
      </Field>

      <div className="flex flex-wrap items-end gap-3">
        <AiSettingsFields
          providerLabel={t("fromDocument.providerLabel")}
          provider={step.writeProvider}
          onProviderChange={step.changeWriteProvider}
          model={step.writeModel}
          onModelChange={step.setWriteModel}
          availableProviders={step.availableProviders}
          effort={step.effort}
          onEffortChange={step.setEffort}
        />
        <Field className="w-36">
          <FieldLabel>{t("fromDocument.durationLabel")}</FieldLabel>
          <Input
            type="number"
            min={5}
            step={5}
            placeholder={t("fromTemplate.durationSame")}
            value={step.templateDurationSec ?? ""}
            onChange={(e) =>
              step.setTemplateDurationSec(
                e.target.value ? Math.max(5, Number(e.target.value)) : null,
              )
            }
          />
        </Field>
        <Field className="w-40">
          <FieldLabel>{t("scriptLanguageLabel")}</FieldLabel>
          <Select
            value={step.scriptLanguage}
            onValueChange={(value) =>
              step.setScriptLanguage(value as ScriptLanguage)
            }
          >
            <SelectTrigger>
              <SelectValue>
                {() =>
                  step.scriptLanguage === "vi"
                    ? t("scriptLanguageVi")
                    : t("scriptLanguageEn")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="vi">{t("scriptLanguageVi")}</SelectItem>
              <SelectItem value="en">{t("scriptLanguageEn")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">
        {t("fromTemplate.resultHint")}
      </p>

      <div>
        <Button
          type="button"
          className="rounded-full"
          onClick={() => void step.writeFromTemplate()}
          disabled={
            !step.templateVersionId || !step.topic.trim() || step.writing
          }
        >
          {step.writing && <Spinner />}
          {t("fromTemplate.writeButton")}
        </Button>
        {step.writing && (
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
            {t("fromTemplate.writingHint")}
          </p>
        )}
      </div>
    </div>
  );
}
