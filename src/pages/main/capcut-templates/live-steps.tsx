import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import type {
  CapcutTemplateJob,
  CapcutTemplateLiveStep,
} from "@shared/capcut-templates";

const RUNNING_BAR =
  "h-0.5 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";

/** The job's steps as the server reports them, for the right-hand panel. */
export function LiveSteps({
  job,
  steps,
  share,
  error,
  onClose,
}: {
  job: CapcutTemplateJob;
  steps: CapcutTemplateLiveStep[];
  share: number;
  error: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("capcutTemplates.live");
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#4BA3FF] uppercase">
            {t(`job.${job}`)}
          </p>
          <span className="text-xs font-semibold text-[#B5B5B5] tabular-nums">
            {Math.round(share * 100)}%
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500",
              error
                ? "bg-[#E5484D]"
                : "bg-gradient-to-r from-[#2D8CEB] to-[#8B5CF6]",
            )}
            style={{ width: `${share * 100}%` }}
          />
        </div>
      </div>
      <ol className="space-y-1.5">
        {steps.map((step) => (
          <li
            key={step.key}
            data-step={step.key}
            className={cn(
              "relative flex items-center gap-2.5 overflow-hidden rounded-lg border px-3 py-2 transition-[border-color,background-color,opacity] duration-500",
              step.state === "working"
                ? "border-[#2D8CEB]/60 bg-[#2D8CEB]/[0.07] shadow-[0_0_20px_rgba(45,140,235,0.12)]"
                : step.state === "done"
                  ? "border-[#3FB950]/25 bg-white/[0.02]"
                  : step.state === "failed"
                    ? "border-[#E5484D]/40 bg-[#E5484D]/[0.06]"
                    : "border-[#2E2E2E] opacity-55",
            )}
          >
            {step.state === "working" && (
              <div className={cn(RUNNING_BAR, "absolute inset-x-0 top-0")} />
            )}
            <StepIcon state={step.state} />
            <span
              data-step-label
              className="min-w-0 flex-1 truncate text-[13px]"
            >
              {t(`steps.${job}.${step.key}`)}
            </span>
            {step.detail ? (
              <span
                key={step.detail}
                className="max-w-[45%] shrink-0 animate-in truncate rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-[#B5B5B5] tabular-nums fade-in-0"
              >
                {step.detail}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {error ? (
        <div className="space-y-2 rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/[0.08] p-3 text-sm text-[#FF9A9D]">
          <p>{error}</p>
          <button
            type="button"
            className="cursor-pointer text-xs font-semibold text-white hover:underline"
            onClick={onClose}
          >
            {t("close")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function StepIcon({ state }: { state: CapcutTemplateLiveStep["state"] }) {
  if (state === "working")
    return (
      <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-[#4BA3FF]" />
    );
  if (state === "done")
    return (
      <span className="flex size-4 shrink-0 animate-in items-center justify-center rounded-full bg-[#3FB950] text-[10px] font-bold text-black zoom-in-50">
        ✓
      </span>
    );
  if (state === "failed")
    return (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[#E5484D] text-[10px] font-bold text-white">
        !
      </span>
    );
  if (state === "skipped")
    return (
      <span className="flex size-4 shrink-0 items-center justify-center text-[#6E6E6E]">
        –
      </span>
    );
  return (
    <span className="size-4 shrink-0 rounded-full border-2 border-[#3A3A3A]" />
  );
}
