import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  CODE_STYLE_FAMILIES,
  CODE_STYLES,
  codeStyleOf,
  type CodeStyle,
  type CodeStyleFamily,
} from "@shared/code-styles";
import { useState } from "react";

/**
 * A code video's drawing style (plan 2026-12-08-code-video-c): 8 family tabs, a card per style with its finished
 * picture, and the picture being drawn when the card is hovered or focused (one clip at a time, muted). Used in the New
 * video dialog (whole) and the studio header (`compact`: a button that opens the same grid). Styles not tried with a
 * Vietnamese scene yet show greyed out. `confirm`: a picked style is asked about first (a video whose places are painted:
 * they will have to be painted again).
 */
export function CodeStylePicker({
  value,
  onChange,
  compact,
  fill,
  disabled,
  confirm,
}: {
  value: string;
  onChange: (codeStyle: string) => void | Promise<void>;
  compact?: boolean;
  /** The grid fills its place (a dialog that scrolls as a whole): no scroll of its own. */
  fill?: boolean;
  disabled?: boolean;
  confirm?: { title: string; description: string; confirmLabel: string };
}) {
  const t = useTranslations("codeVideo");
  const current = codeStyleOf(value);
  const [open, setOpen] = useState(false);
  /** The style picked, waiting for the confirm. */
  const [pending, setPending] = useState<string | null>(null);
  if (!compact)
    return (
      <StyleGrid
        value={current}
        onPick={(id) => void onChange(id)}
        disabled={disabled}
        fill={fill}
      />
    );
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          title={t("changeStyle")}
          className="flex h-8 max-w-60 cursor-pointer items-center gap-2 rounded-lg border border-transparent ps-1 pe-2 text-xs text-gray-700 transition-colors hover:border-gray-200 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-white/[0.06]"
        >
          <img
            src={apiClient.codeVideo.previewUrl(`${current.preview}.webp`)}
            alt=""
            className="h-5 w-8 shrink-0 rounded object-cover"
          />
          <span className="truncate">
            {t("style")}: {t(`styles.${current.id}`)}
          </span>
          <span aria-hidden className="text-[10px] opacity-60">
            ▾
          </span>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(92vw,44rem)] p-3">
          <StyleGrid
            value={current}
            disabled={disabled}
            onPick={(id) => {
              setOpen(false);
              if (id === current.id) return;
              if (confirm) setPending(id);
              else void onChange(id);
            }}
          />
        </PopoverContent>
      </Popover>
      {confirm && (
        <ConfirmDialog
          open={pending !== null}
          onOpenChange={(o) => !o && setPending(null)}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          destructive={false}
          onConfirm={async () => {
            if (pending) await onChange(pending);
            setPending(null);
          }}
        />
      )}
    </>
  );
}

function StyleGrid({
  value,
  onPick,
  disabled,
  fill,
}: {
  value: CodeStyle;
  onPick: (codeStyle: string) => void;
  disabled?: boolean;
  fill?: boolean;
}) {
  const t = useTranslations("codeVideo");
  const [family, setFamily] = useState<CodeStyleFamily>(value.family);
  /** The card whose drawing clip plays (hover/focus): one at a time. */
  const [playing, setPlaying] = useState<string | null>(null);
  const styles = CODE_STYLES.filter((s) => s.family === family);
  /** A family's face: its first style that can be picked, else its first. */
  const faceOf = (f: CodeStyleFamily) => {
    const all = CODE_STYLES.filter((s) => s.family === f);
    return all.find((s) => s.enabled) ?? all[0]!;
  };
  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap gap-1.5"
        role="tablist"
        aria-label={t("style")}
      >
        {CODE_STYLE_FAMILIES.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={family === f}
            onClick={() => setFamily(f)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border border-gray-200 py-0.5 ps-0.5 pe-2.5 text-xs whitespace-nowrap text-gray-600 transition-colors hover:border-brand-300 dark:border-gray-800 dark:text-gray-400 dark:hover:border-brand-500/50",
              family === f &&
                "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/10 dark:text-brand-300",
            )}
          >
            <img
              src={apiClient.codeVideo.previewUrl(`${faceOf(f).preview}.webp`)}
              alt=""
              loading="lazy"
              className="size-5 rounded-full object-cover"
            />
            {t(`families.${f}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {t("styleHint")}
      </p>
      <div
        className={cn(
          "grid grid-cols-2 gap-2 sm:grid-cols-3",
          !fill && "custom-scrollbar max-h-80 overflow-y-auto pe-1",
        )}
      >
        {styles.map((style) => {
          const picked = style.id === value.id;
          const off = disabled || !style.enabled;
          return (
            <button
              key={style.id}
              type="button"
              aria-pressed={picked}
              aria-disabled={off}
              title={style.enabled ? undefined : t("untriedHint")}
              onClick={() => !off && onPick(style.id)}
              onMouseEnter={() => setPlaying(style.id)}
              onMouseLeave={() =>
                setPlaying((p) => (p === style.id ? null : p))
              }
              onFocus={() => setPlaying(style.id)}
              onBlur={() => setPlaying((p) => (p === style.id ? null : p))}
              className={cn(
                "group overflow-hidden rounded-lg border border-gray-200 bg-white text-start transition-colors dark:border-gray-800 dark:bg-white/[0.03]",
                !off &&
                  "cursor-pointer hover:border-brand-300 dark:hover:border-brand-500/50",
                picked &&
                  "border-brand-500 ring-1 ring-brand-500 dark:border-brand-500",
                off && "cursor-not-allowed",
              )}
            >
              <span className="relative block aspect-video bg-gray-100 dark:bg-white/[0.04]">
                {playing === style.id ? (
                  <video
                    src={apiClient.codeVideo.previewUrl(`${style.preview}.mp4`)}
                    poster={apiClient.codeVideo.previewUrl(
                      `${style.preview}.webp`,
                    )}
                    muted
                    autoPlay
                    loop
                    playsInline
                    className={cn(
                      "size-full object-cover",
                      !style.enabled && "opacity-60",
                    )}
                  />
                ) : (
                  <img
                    src={apiClient.codeVideo.previewUrl(
                      `${style.preview}.webp`,
                    )}
                    alt=""
                    loading="lazy"
                    className={cn(
                      "size-full object-cover",
                      !style.enabled && "opacity-60 grayscale-[40%]",
                    )}
                  />
                )}
                {!style.enabled && (
                  <Badge
                    variant="solid"
                    color="gray"
                    size="sm"
                    className="absolute end-1.5 top-1.5 opacity-90"
                  >
                    {t("untried")}
                  </Badge>
                )}
              </span>
              <span className="block truncate px-2 py-1.5 text-xs font-medium text-gray-800 dark:text-white/90">
                {t(`styles.${style.id}`)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
