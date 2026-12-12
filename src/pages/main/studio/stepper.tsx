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
 * The pipeline's steps as an editor's tab strip (like VS Code): flat tabs, the open one lit with a line on top and
 * joined to the page, finished ones ticked; what the open step is for and how far along the video is at the end.
 */
export default function Stepper({ steps, activeIndex, furthestIndex, completedKeys, onStepClick, disabled = false, className }: StepperProps) {
  const t = useTranslations("videoStudio");
  const done = steps.filter((step) => completedKeys.has(step.key)).length;
  const current = steps[activeIndex];

  return (
    <div className={cn("flex min-w-0 items-stretch", className)}>
      <ol className="no-scrollbar flex min-w-0 overflow-x-auto">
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
                  "relative flex h-9 cursor-pointer items-center gap-1.5 border-e border-gray-200 px-3.5 text-[13px] whitespace-nowrap transition-colors outline-hidden focus-visible:bg-brand-50 disabled:cursor-not-allowed dark:border-gray-800 dark:focus-visible:bg-brand-500/10",
                  isCurrent
                    ? "bg-white font-medium text-gray-900 dark:bg-gray-900 dark:text-white"
                    : "text-gray-500 enabled:hover:bg-white/70 enabled:hover:text-gray-800 dark:text-gray-400 dark:enabled:hover:bg-white/[0.04] dark:enabled:hover:text-gray-200",
                  !isCurrent && !reached && !isCompleted && "text-gray-400 dark:text-gray-600",
                )}
              >
                {isCurrent && <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-brand-500" />}
                {isCompleted ? (
                  <CheckIcon className="size-3.5 text-brand-500 dark:text-brand-400" />
                ) : (
                  <Icon className={cn("size-3.5", isCurrent ? "text-brand-500 dark:text-brand-400" : "opacity-70")} />
                )}
                <span className="text-gray-400 tabular-nums dark:text-gray-500">{index + 1}</span>
                {step.label}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="ms-auto hidden min-w-0 items-center gap-2 truncate px-3 text-xs text-gray-400 sm:flex dark:text-gray-500">
        {current && <span className="truncate">{current.hint}</span>}
        <span aria-hidden>·</span>
        <span className="shrink-0">{t("navigation.progress", { current: activeIndex + 1, total: steps.length, done })}</span>
      </p>
    </div>
  );
}
