import { useTranslations } from "@/i18n";
import { CheckIcon, type IconProps } from "@/icons";
import { cn } from "@/utils";
import type { ComponentType } from "react";

interface StepperStep {
  key: string;
  label: string;
  hint: string;
  icon: ComponentType<IconProps>;
}

interface StepperProps {
  steps: StepperStep[];
  activeIndex: number;
  furthestIndex: number;
  /** Steps actually finished (see `onComplete`) — what earns the checkmark; merely having been visited does not. */
  completedKeys: ReadonlySet<string>;
  onStepClick: (index: number) => void;
  /** Blocks every step button (e.g. a long-running AI call on the active step). */
  disabled?: boolean;
  className?: string;
}

/**
 * The pipeline's steps as a row of pills, like the sound library's filters: the open one solid and
 * saying what the step is for, finished ones ticked, and how far along the video is.
 */
export default function Stepper({ steps, activeIndex, furthestIndex, completedKeys, onStepClick, disabled = false, className }: StepperProps) {
  const t = useTranslations("videoStudio");
  const done = steps.filter((step) => completedKeys.has(step.key)).length;

  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <ol className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {steps.map((step, index) => {
          const isCompleted = completedKeys.has(step.key);
          const isCurrent = index === activeIndex;
          const reached = index <= furthestIndex;
          const Icon = step.icon;
          return (
            <li key={step.key} className="shrink-0">
              {/* Any step can be opened; a step without what it needs says so itself. */}
              <button
                type="button"
                disabled={disabled}
                onClick={() => onStepClick(index)}
                aria-current={isCurrent ? "step" : undefined}
                title={step.hint}
                className={cn(
                  "flex h-10 cursor-pointer items-center gap-2 rounded-full ps-1.5 pe-4 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/30 disabled:cursor-not-allowed",
                  isCurrent
                    ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                    : "bg-gray-100 text-gray-700 enabled:hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:enabled:hover:bg-white/[0.1]",
                  !isCurrent && !reached && !isCompleted && "text-gray-400 dark:text-gray-500",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full",
                    isCompleted
                      ? "bg-linear-to-br from-brand-400 to-brand-600 text-white"
                      : isCurrent
                        ? "bg-white/15 dark:bg-gray-900/10"
                        : "bg-white text-gray-500 dark:bg-white/[0.08] dark:text-gray-400",
                  )}
                >
                  {isCompleted ? <CheckIcon className="size-3.5" /> : <Icon className="size-3.5" />}
                </span>
                {step.label}
                {/* The open step says what it is for, right in the bar. */}
                {isCurrent && (
                  <>
                    <span aria-hidden className="h-4 w-px bg-white/25 dark:bg-gray-900/20" />
                    <span className="font-normal text-white/65 dark:text-gray-900/60">{step.hint}</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <span className="shrink-0 px-1 text-xs text-gray-400 dark:text-gray-500">
        {t("navigation.progress", { current: activeIndex + 1, total: steps.length, done })}
      </span>
    </div>
  );
}
