import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import {
  ENABLED_VIDEO_FORMATS,
  VIDEO_FORMATS,
  VIDEO_GENRES,
  type VideoFormat,
  type VideoGenre,
} from "@shared/video-format";

/**
 * A video's format (what it's built from) and genre: picked when it's made (New video dialog), the genre
 * changeable later (studio header). Labels live under `videoKind` in the message files.
 */

/** "Built from": image or clip, one card each; formats without a pipeline yet show as coming soon. */
export function VideoFormatField({
  value,
  onChange,
}: {
  value: VideoFormat;
  onChange: (format: VideoFormat) => void;
}) {
  const t = useTranslations("videoKind");
  return (
    <Field>
      <FieldLabel>{t("format")}</FieldLabel>
      <RadioGroup
        value={value}
        onValueChange={(next) => onChange(next as VideoFormat)}
        className="grid-cols-1 sm:grid-cols-2"
      >
        {VIDEO_FORMATS.map((format) => {
          const enabled = ENABLED_VIDEO_FORMATS.includes(format);
          return (
            <label
              key={format}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 transition-colors hover:border-brand-300 dark:border-gray-800 dark:hover:border-brand-500/50",
                value === format && "border-brand-500 bg-brand-50/60 dark:border-brand-500 dark:bg-brand-500/10",
                !enabled && "cursor-not-allowed opacity-60 hover:border-gray-200 dark:hover:border-gray-800",
              )}
            >
              <RadioGroupItem value={format} disabled={!enabled} className="mt-0.5" />
              <span className="min-w-0 space-y-0.5">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-800 dark:text-white/90">
                  {t(`formats.${format}`)}
                  {!enabled && (
                    <Badge variant="light" color="gray" size="sm">
                      {t("comingSoon")}
                    </Badge>
                  )}
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{t(`formatHints.${format}`)}</span>
              </span>
            </label>
          );
        })}
      </RadioGroup>
    </Field>
  );
}

/** The genre picker; `null` = none chosen yet (shows the placeholder). */
export function VideoGenreSelect({
  value,
  onChange,
  className,
  disabled,
  size,
}: {
  value: VideoGenre | null;
  onChange: (genre: VideoGenre) => void;
  className?: string;
  disabled?: boolean;
  size?: "sm" | "default";
}) {
  const t = useTranslations("videoKind");
  return (
    <Select value={value ?? undefined} onValueChange={(next) => onChange(next as VideoGenre)} disabled={disabled}>
      <SelectTrigger size={size} className={cn("w-full", className)}>
        <SelectValue>
          {() => (value ? t(`genres.${value}`) : <span className="text-gray-400 dark:text-gray-500">{t("pickGenre")}</span>)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {VIDEO_GENRES.map((genre) => (
          <SelectItem key={genre} value={genre}>
            {t(`genres.${genre}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
