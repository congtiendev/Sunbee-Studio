import { useTranslations } from "@/i18n";
import { CheckIcon, PlusIcon } from "@/icons";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import type { ReactNode } from "react";
import { cardSeconds, type ThreadsVideoCard } from "@shared/threads-video";
import { ACCENT, HEAD, KIND_HEX, PANEL } from "./cards-shared";

/**
 * The bin of the editor: the cards as pictures with their reading time, the ones in the video first (numbered, in play
 * order) and then the others, the most liked first. The picked one is outlined in blue; a round button on the corner of
 * each puts it in the video or takes it out.
 */
export function CardBin({
  included,
  others,
  selectedId,
  onOpen,
  onToggle,
}: {
  included: ThreadsVideoCard[];
  others: ThreadsVideoCard[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggle: (id: string, included: boolean) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards");
  return (
    <section className={cn(PANEL, "lg:absolute lg:inset-0")}>
      <div className={HEAD}>
        <span>{t("binTitle")}</span>
        <span className="font-medium tracking-normal normal-case tabular-nums">
          {included.length} / {included.length + others.length}
        </span>
      </div>
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        <Group
          title={t("includedTitle")}
          meta={formatClock(
            Math.round(included.reduce((a, c) => a + cardSeconds(c), 0)),
          )}
        >
          {included.length === 0 ? (
            <p className="col-span-2 px-2 py-6 text-center text-[11px] text-[#8A8A8A]">
              {t("includedEmpty")}
            </p>
          ) : (
            included.map((card, i) => (
              <Tile
                key={card.id}
                card={card}
                number={i + 1}
                selected={card.id === selectedId}
                onOpen={() => onOpen(card.id)}
                onToggle={() => onToggle(card.id, false)}
              />
            ))
          )}
        </Group>
        {others.length > 0 && (
          <Group title={t("othersTitle")} meta={String(others.length)}>
            {others.map((card) => (
              <Tile
                key={card.id}
                card={card}
                number={null}
                selected={card.id === selectedId}
                onOpen={() => onOpen(card.id)}
                onToggle={() => onToggle(card.id, true)}
              />
            ))}
          </Group>
        )}
      </div>
    </section>
  );
}

function Group({
  title,
  meta,
  children,
}: {
  title: string;
  meta: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="sticky top-0 z-10 flex items-baseline justify-between bg-[#1B1B1B]/95 px-3 py-1.5 text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase backdrop-blur">
        <span>{title}</span>
        <span className="font-jetbrains-mono tracking-normal normal-case">
          {meta}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 px-3 pt-1 pb-3">
        {children}
      </div>
    </div>
  );
}

function Tile({
  card,
  number,
  selected,
  onOpen,
  onToggle,
}: {
  card: ThreadsVideoCard;
  /** Its place among the cards in the video, or null when it is left out. */
  number: number | null;
  selected: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards");
  const inVideo = number !== null;
  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={onOpen}
        title={`@${card.username}`}
        className="block w-full cursor-pointer text-start outline-none"
      >
        <span
          className="relative block aspect-[4/3] overflow-hidden rounded-[3px] bg-white transition-opacity"
          style={{
            boxShadow: selected ? `0 0 0 1.5px ${ACCENT}` : "0 0 0 1px #333",
            opacity: inVideo || selected ? 1 : 0.6,
          }}
        >
          <img
            data-live="bin-card"
            data-card-id={card.id}
            src={`/api/files/${card.fileId}`}
            alt=""
            draggable={false}
            loading="lazy"
            className="size-full object-contain object-top transition-[filter] group-hover:brightness-95"
          />
          {number !== null && (
            <span className="absolute start-1 top-1 rounded-[2px] bg-black/70 px-1 text-[9px] font-semibold text-[#F2F2F2] tabular-nums">
              {number}
            </span>
          )}
          <span className="absolute end-1 bottom-1 rounded-[2px] bg-black/70 px-1 font-jetbrains-mono text-[9px] text-[#F2F2F2] tabular-nums">
            {formatClock(Math.max(1, Math.round(cardSeconds(card))))}
          </span>
        </span>
        <span className="mt-1 flex items-center gap-1 text-[10px]">
          <span
            className="size-1.5 shrink-0 rounded-full"
            style={{ background: KIND_HEX[card.kind] }}
          />
          <span
            className={cn(
              "truncate",
              selected ? "text-[#F2F2F2]" : "text-[#8A8A8A]",
            )}
          >
            @{card.username}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onToggle}
        title={inVideo ? t("remove") : t("add")}
        aria-label={inVideo ? t("remove") : t("add")}
        className={cn(
          "absolute end-1 top-1 grid size-5 cursor-pointer place-items-center rounded-full transition-colors outline-none",
          inVideo
            ? "bg-[#2D8CEB] text-white hover:bg-[#3D9BF5]"
            : "bg-black/65 text-white ring-1 ring-white/40 hover:bg-[#2D8CEB] hover:ring-0",
        )}
      >
        {inVideo ? (
          <CheckIcon className="size-3" />
        ) : (
          <PlusIcon className="size-3" />
        )}
      </button>
    </div>
  );
}
