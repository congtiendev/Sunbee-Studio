import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { PlayIcon, TrashBinIcon, UploadIcon } from "@/icons";
import { useTranslations } from "@/i18n";
import AiSettingsFields from "@/components/shared/ai-settings-fields";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { cn } from "@/utils";
import { useDropzone } from "react-dropzone";
import type { ScriptLanguage } from "../use-script-step";
import type { ScriptSourcePanelProps } from "./registry";

/** Matches the server's cap — a safety net against an accidental huge
 * upload, not a feature limit; the video's audio is compressed server-side
 * before transcription, so video length doesn't matter. */
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadPanel({ step }: ScriptSourcePanelProps) {
  const t = useTranslations("videoStudio.script");

  const {
    getRootProps,
    getInputProps,
    isDragActive,
    isDragAccept,
    isDragReject,
  } = useDropzone({
    onDrop: (accepted) => step.setUploadFile(accepted[0] ?? null),
    accept: {
      "video/mp4": [".mp4"],
      "video/webm": [".webm"],
      "video/quicktime": [".mov"],
    },
    maxSize: MAX_UPLOAD_BYTES,
    maxFiles: 1,
  });

  return (
    <Field>
      <FieldLabel>{t("uploadVideo")}</FieldLabel>
      <div
        {...getRootProps()}
        className={cn(
          "group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-8 text-center outline-hidden transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/30",
          isDragReject
            ? "border-red-500 bg-red-50/60 dark:border-red-500/60 dark:bg-red-500/10"
            : isDragAccept
              ? "border-brand-500 bg-brand-50/60 dark:border-brand-500/60 dark:bg-brand-500/10"
              : "border-gray-300 hover:border-brand-400 dark:border-gray-700 dark:hover:border-brand-500/60",
        )}
      >
        <input {...getInputProps()} />
        <UploadIcon className="mb-3 size-7 text-gray-400 transition-colors group-hover:text-brand-500 dark:text-gray-500 dark:group-hover:text-brand-400" />
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {isDragActive ? t("uploadDropActive") : t("uploadDropHint")}
        </p>
      </div>

      {step.uploadFile && (
        <div className="group mt-3 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-theme-xs">
            <PlayIcon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <span
              className="block truncate text-sm font-medium text-gray-800 dark:text-white/90"
              title={step.uploadFile.name}
            >
              {step.uploadFile.name}
            </span>
            <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
              {formatFileSize(step.uploadFile.size)}
            </span>
          </div>
          <RowActionButton
            label={t("uploadRemove")}
            onClick={() => step.setUploadFile(null)}
          >
            <TrashBinIcon className="size-5" />
          </RowActionButton>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <AiSettingsFields
          providerLabel={t("describeProviderLabel")}
          provider={step.describeProvider}
          onProviderChange={step.changeDescribeProvider}
          model={step.describeModel}
          onModelChange={step.setDescribeModel}
          availableProviders={step.availableProviders}
          effort={step.effort}
          onEffortChange={step.setEffort}
        />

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
      <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
        {t("describeProviderHint")}
      </p>

      <Button
        type="button"
        className="mt-3 rounded-full"
        onClick={() => void step.transcribeUpload()}
        disabled={!step.uploadFile || step.transcribing}
      >
        {step.transcribing && <Spinner />}
        {t("uploadButton")}
      </Button>
      {step.transcribing && (
        <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
          {t("transcribingHint")}
        </p>
      )}
    </Field>
  );
}
