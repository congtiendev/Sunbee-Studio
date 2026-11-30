import type { AiEffort } from "@/components/shared/effort-field";
import { CheckIcon, ClaudeIcon, GptIcon } from "@/icons";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import {
  ANALYZE_MODELS,
  type AnalyzeProvider,
} from "@shared/script-cost-estimate";
import type { ReactNode } from "react";

const EFFORTS: AiEffort[] = ["low", "medium", "high"];

/**
 * Provider, model and effort for an AI action, drawn for the dark workspace's popovers (the shared `AiSettingsFields`
 * is a full-page form: its selects open over the page and its sizes don't sit in a small panel). The provider is a
 * two-way switch (one without a key can't be picked), the models a list to pick from, the effort three steps.
 */
export function DarkAiSettings({
  title,
  provider,
  onProviderChange,
  model,
  onModelChange,
  availableProviders,
  effort,
  onEffortChange,
}: {
  title: string;
  provider: AnalyzeProvider;
  onProviderChange: (provider: AnalyzeProvider) => void;
  model: string;
  onModelChange: (model: string) => void;
  availableProviders: Record<AnalyzeProvider, boolean>;
  effort: AiEffort;
  onEffortChange: (effort: AiEffort) => void;
}) {
  const t = useTranslations("videoStudio.script");
  const effortLabel = (e: AiEffort) =>
    t(
      e === "low"
        ? "effortLow"
        : e === "medium"
          ? "effortMedium"
          : "effortHigh",
    );
  const label = (text: ReactNode) => (
    <p className="mb-1.5 px-0.5 text-[10.5px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
      {text}
    </p>
  );

  return (
    <div className="space-y-3.5 p-2">
      <div>
        {label(title)}
        <div
          role="radiogroup"
          aria-label={title}
          className="grid grid-cols-2 gap-1 rounded-lg bg-[#171717] p-1"
        >
          {(["claude", "openai"] as const).map((p) => {
            const on = provider === p;
            const Icon = p === "claude" ? ClaudeIcon : GptIcon;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!availableProviders[p]}
                onClick={() => onProviderChange(p)}
                className={cn(
                  "flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                  on
                    ? "bg-[#2F2F2F] text-[#F2F2F2] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset,0_2px_6px_rgba(0,0,0,0.4)]"
                    : "text-[#9A9A9A] hover:text-[#E5E5E5]",
                )}
              >
                <Icon className="size-3.5" />
                {t(p === "claude" ? "providerClaude" : "providerOpenai")}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        {label(t("modelLabel"))}
        <div
          role="radiogroup"
          aria-label={t("modelLabel")}
          className="overflow-hidden rounded-lg border border-[#2E2E2E]"
        >
          {ANALYZE_MODELS[provider].map((m) => {
            const on = model === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onModelChange(m.id)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 border-b border-[#2A2A2A] px-3 py-2 text-start text-xs transition-colors last:border-b-0",
                  on
                    ? "bg-[#2D8CEB]/12 text-[#F2F2F2]"
                    : "text-[#C8C8C8] hover:bg-[#262626]",
                )}
              >
                <span
                  className={cn(
                    "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                    on ? "border-[#4BA3FF] bg-[#2D8CEB]" : "border-[#4A4A4A]",
                  )}
                >
                  {on && <CheckIcon className="size-2.5 text-white" />}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {m.label}
                </span>
                <span className="text-[10.5px] text-[#6E6E6E] tabular-nums">
                  ${m.outputPricePer1M}/1M
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        {label(t("effortLabel"))}
        <div
          role="radiogroup"
          aria-label={t("effortLabel")}
          className="grid grid-cols-3 gap-1 rounded-lg bg-[#171717] p-1"
        >
          {EFFORTS.map((e) => {
            const on = effort === e;
            return (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onEffortChange(e)}
                className={cn(
                  "flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors",
                  on
                    ? "bg-[#2F2F2F] text-[#F2F2F2] shadow-[0_2px_6px_rgba(0,0,0,0.4)]"
                    : "text-[#9A9A9A] hover:text-[#E5E5E5]",
                )}
              >
                <span className="flex gap-0.5" aria-hidden>
                  {EFFORTS.map((bar, i) => (
                    <span
                      key={bar}
                      className={cn(
                        "h-2.5 w-[3px] rounded-full",
                        i <= EFFORTS.indexOf(e)
                          ? on
                            ? "bg-[#4BA3FF]"
                            : "bg-[#6E6E6E]"
                          : "bg-[#3A3A3A]",
                      )}
                    />
                  ))}
                </span>
                {effortLabel(e)}
              </button>
            );
          })}
        </div>
        <p className="mt-2 px-0.5 text-[11px] leading-relaxed text-[#8A8A8A]">
          {t("effortHint")}
        </p>
      </div>
    </div>
  );
}
