import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";

/** A step still reading what it shows: a clear sign in the middle of the step, not an empty page. */
export function StepLoading({ label }: { label?: string }) {
  const t = useTranslations("videoStudio");
  return (
    <div role="status" className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-200 text-gray-500 dark:border-gray-800 dark:text-gray-400">
      <Spinner className="size-8 text-brand-500 dark:text-brand-400" />
      <p className="text-sm">{label ?? t("stepLoading")}</p>
    </div>
  );
}
