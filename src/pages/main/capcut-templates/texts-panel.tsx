import { useTranslations } from "@/i18n";
import { TrashBinIcon, UndoIcon } from "@/icons";
import { cn } from "@/utils";
import type { TemplateText } from "@shared/capcut-templates";

const clock = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

/**
 * "Chữ": the template's own words (8/12/2026, the user: "the template's text: edit it in that mould, delete it when the
 * user deletes it"). Each text layer of the edit with when it shows: its words typed over (the template's font, colour,
 * outline, place and animations stay — the server lays them, `texts.ts`), deleted, or taken back to the template's.
 */
export function TextsPanel({
  texts,
  edits,
  onEdits,
}: {
  texts: TemplateText[];
  /** By text material id: the words typed, or null = deleted. */
  edits: Record<string, string | null> | undefined;
  onEdits: (edits: Record<string, string | null> | undefined) => void;
}) {
  const t = useTranslations("capcutTemplates.texts");
  /** One entry's edit, under every layer stacked with it (an outline or glow drawn as a second layer). */
  const set = (text: TemplateText, value: string | null | undefined) => {
    const next = { ...(edits ?? {}) };
    for (const id of text.ids) {
      if (value === undefined) delete next[id];
      else next[id] = value;
    }
    onEdits(Object.keys(next).length ? next : undefined);
  };

  if (!texts.length)
    return <p className="text-xs text-[#9A9A9A]">{t("none")}</p>;
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-[#7A7A7A]">{t("hint")}</p>
      <ul className="space-y-2.5">
        {texts.map((text, i) => {
          const edit = edits?.[text.id];
          const deleted = edit === null;
          const changed = typeof edit === "string" && edit !== text.words;
          return (
            <li
              key={text.id}
              className={cn(
                "rounded-xl border p-3 transition-colors",
                deleted
                  ? "border-red-500/20 bg-red-500/[0.04]"
                  : changed
                    ? "border-[#2D8CEB]/40 bg-[#2D8CEB]/[0.05]"
                    : "border-[#2E2E2E] bg-[#171717]",
              )}
            >
              <div className="mb-2 flex items-center gap-2 text-[11px]">
                <span className="rounded bg-white/[0.06] px-1.5 font-semibold text-[#D4D4D4] tabular-nums">
                  {t("layer", { n: i + 1 })}
                </span>
                <span className="font-mono text-[#7A7A7A] tabular-nums">
                  {clock(text.startMs)} →{" "}
                  {clock(text.startMs + text.durationMs)}
                </span>
                {deleted ? (
                  <span className="text-red-400">{t("deleted")}</span>
                ) : changed ? (
                  <span className="text-[#7DBBFF]">{t("changed")}</span>
                ) : null}
                <span className="ms-auto flex items-center gap-1">
                  {deleted || changed ? (
                    <button
                      type="button"
                      title={t("restore")}
                      aria-label={t("restore")}
                      onClick={() => set(text, undefined)}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-md text-[#9A9A9A] hover:bg-white/[0.06] hover:text-white"
                    >
                      <UndoIcon className="size-3.5" />
                    </button>
                  ) : null}
                  {!deleted ? (
                    <button
                      type="button"
                      title={t("delete")}
                      aria-label={t("delete")}
                      onClick={() => set(text, null)}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-md text-[#9A9A9A] hover:bg-red-500/10 hover:text-red-400"
                    >
                      <TrashBinIcon className="size-3.5" />
                    </button>
                  ) : null}
                </span>
              </div>
              {deleted ? (
                <p className="text-xs whitespace-pre-wrap text-[#6A6A6A] line-through">
                  {text.words}
                </p>
              ) : (
                <textarea
                  value={typeof edit === "string" ? edit : text.words}
                  onChange={(e) =>
                    set(
                      text,
                      e.target.value === text.words
                        ? undefined
                        : e.target.value,
                    )
                  }
                  rows={Math.min(6, Math.max(2, text.words.split("\n").length))}
                  aria-label={t("layer", { n: i + 1 })}
                  className="w-full resize-y rounded-lg border border-[#2E2E2E] bg-[#0F0F0F] px-2.5 py-2 text-xs leading-relaxed text-[#EDEDED] outline-none focus:border-[#2D8CEB]"
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
