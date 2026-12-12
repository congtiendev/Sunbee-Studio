import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CopyIcon, LinkIcon, PlayIcon, SparkIcon, TrashBinIcon } from "@/icons";
import {
  BarButton,
  EdInput,
  IconButton,
} from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import { type CapcutTemplate, templateLinkIn } from "@shared/capcut-templates";
import { useState } from "react";
import { CoverThumb } from "./cover-panel";
import { savedWork } from "./work";

/**
 * The templates as a grid of cards (as Threads → Video's "Video đã dựng"): the link box on top, each template's cover,
 * length, state and actions. A card opens the template's workspace.
 */
export function TemplateGrid({
  templates,
  link,
  onLink,
  adding,
  error,
  onAdd,
  onOpen,
  onDelete,
  onDuplicate,
  onMake,
}: {
  templates: CapcutTemplate[] | null;
  link: string;
  onLink: (value: string) => void;
  adding: boolean;
  error: string | null;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
  /** "Nhân bản": a new template from this one's saved work (its own CapCut project when this one has one). */
  onDuplicate: (template: CapcutTemplate) => void;
  /** Opens "Tạo template" (2 photos + a song → projects in learned styles). */
  onMake: () => void;
}) {
  const t = useTranslations("capcutTemplates");
  const [deleting, setDeleting] = useState<CapcutTemplate | null>(null);

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2E2E2E] px-4 py-3">
        <h2 className="flex items-baseline gap-2 text-base font-semibold text-[#F2F2F2]">
          {t("listTitle")}
          {templates && (
            <span className="text-sm font-normal text-[#8A8A8A] tabular-nums">
              {templates.length}
            </span>
          )}
        </h2>
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-end gap-2">
          <BarButton
            className="h-9 bg-gradient-to-r from-cyan-400 to-violet-500 px-4 font-semibold text-black shadow-[0_0_20px_rgba(34,211,238,0.25)] hover:from-cyan-300 hover:to-violet-400"
            onClick={onMake}
          >
            <SparkIcon className="size-3.5" />
            {t("auto.open")}
          </BarButton>
          <form
            className="flex min-w-[18rem] flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onAdd();
            }}
          >
            <div className="relative min-w-0 flex-1">
              <img
                src="/images/brands/capcut.png"
                alt=""
                className="pointer-events-none absolute start-2 top-1/2 size-5 -translate-y-1/2 rounded"
              />
              <EdInput
                value={link}
                onChange={(e) => onLink(e.target.value)}
                // CapCut's share text ("Tôi tìm thấy mẫu…  https://www.capcut.com/tv2/… Hồ trên núi"): keep only the link.
                onPaste={(e) => {
                  e.preventDefault();
                  onLink(templateLinkIn(e.clipboardData.getData("text")));
                }}
                placeholder={t("linkPlaceholder")}
                aria-label={t("linkPlaceholder")}
                disabled={adding}
                className="h-9 ps-9"
              />
            </div>
            <BarButton
              type="submit"
              primary
              className="h-9"
              disabled={adding || !link.trim()}
            >
              {adding ? <Spinner className="size-3.5" /> : null}
              {adding ? t("adding") : t("add")}
            </BarButton>
          </form>
        </div>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
        {error && (
          <p className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
            {error}
          </p>
        )}
        {templates === null ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-[9/16] rounded-xl" />
            ))}
          </div>
        ) : templates.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-20 text-center">
            <img
              src="/images/brands/capcut.png"
              alt=""
              className="size-12 rounded-xl"
            />
            <p className="text-sm font-medium text-[#E5E5E5]">{t("empty")}</p>
            <p className="max-w-sm text-xs text-[#8A8A8A]">{t("howStep1")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
            {templates.map((tpl) => (
              <article
                key={tpl.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#2E2E2E] bg-[#1B1B1B]"
              >
                <button
                  type="button"
                  onClick={() => onOpen(tpl.id)}
                  title={t("openTemplate")}
                  className="relative block aspect-[9/16] cursor-pointer overflow-hidden bg-black outline-none"
                >
                  {/* The cover as made (saved), else CapCut's own picture. */}
                  <CoverThumb
                    template={tpl}
                    work={savedWork(tpl)}
                    className="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="absolute inset-0 grid place-items-center bg-black/10 transition-colors group-hover:bg-black/30">
                    <span className="grid size-12 place-items-center rounded-full bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <PlayIcon className="size-6" />
                    </span>
                  </span>
                  <span className="absolute end-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 font-jetbrains-mono text-[11px] text-white tabular-nums">
                    {formatClock(Math.round(tpl.durationMs / 1000))}
                  </span>
                  <span className="absolute start-2 top-2 flex items-center gap-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] text-white">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        tpl.check
                          ? "bg-[#3FB950]"
                          : tpl.project
                            ? "bg-[#2D8CEB]"
                            : "bg-[#8A8A8A]",
                      )}
                    />
                    {tpl.check
                      ? t("stateChecked")
                      : tpl.project
                        ? t("stateProject")
                        : t("stateNew")}
                  </span>
                </button>
                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <p className="line-clamp-2 text-[13px] font-semibold text-[#F2F2F2]">
                    {tpl.title}
                  </p>
                  {tpl.made ? (
                    <p className="w-fit rounded bg-cyan-400/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                      {t("made.badge", { style: tpl.made.styleLabel })}
                    </p>
                  ) : null}
                  <p className="text-[11px] text-[#8A8A8A]">
                    {t("chipSlots", { count: tpl.slots })}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-1 border-t border-[#2E2E2E] pt-2">
                    <BarButton onClick={() => onOpen(tpl.id)}>
                      {t("openTemplate")}
                    </BarButton>
                    <span className="flex items-center gap-0.5">
                      {tpl.link ? (
                        <a
                          href={tpl.link}
                          target="_blank"
                          rel="noreferrer"
                          title={t("openLink")}
                          aria-label={t("openLink")}
                          className="inline-flex size-8 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <LinkIcon className="size-4" />
                        </a>
                      ) : null}
                      <IconButton
                        title={t("duplicate")}
                        onClick={() => onDuplicate(tpl)}
                      >
                        <CopyIcon className="size-4" />
                      </IconButton>
                      <IconButton
                        title={t("delete")}
                        onClick={() => setDeleting(tpl)}
                      >
                        <TrashBinIcon className="size-4" />
                      </IconButton>
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("delete")}
        destructive
        onConfirm={async () => {
          if (deleting) await onDelete(deleting.id);
        }}
      />
    </section>
  );
}
