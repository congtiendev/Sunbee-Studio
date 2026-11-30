import { useTranslations } from "@/i18n";
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  LinkIcon,
  PlusIcon,
  XIcon,
} from "@/icons";
import { BarButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/utils/cn";
import {
  THREADS_CARD_DEFAULT_X,
  THREADS_CARD_DEFAULT_Y,
  THREADS_CARD_WIDTH_MAX,
  THREADS_CARD_WIDTH_MIN,
  cardChars,
  cardHeightShare,
  cardPosition,
  cardSeconds,
  cardShownHeight,
  type ThreadsVideoCard,
} from "@shared/threads-video";
import type { ReactNode } from "react";
import { HEAD, KIND_HEX } from "./cards-shared";

/**
 * The right panel of the editor: who wrote the card that is open, the words that will be read aloud in full, what it
 * measures, and what can be done with it (in or out of the video, earlier or later).
 */
export function CardInspector({
  card,
  cardWidth,
  position,
  total,
  onToggle,
  onMove,
  onRecapture,
  recapturing = false,
  onWidth,
  onPlace,
  onPlaceAll,
  blurNames,
  onBlur,
  needsRecapture,
  memeSlot,
  spoken,
  cardRadius,
  centerVertical,
}: {
  card: ThreadsVideoCard | null;
  /** Blur the posters' names on every card, and how to change it. */
  blurNames: boolean;
  /** Every card sits in the vertical middle of the picture. */
  centerVertical: boolean;
  /** How round the corners of every card are (pixels of the 1080-wide video). */
  cardRadius: number;
  onBlur: (patch: {
    blurNames?: boolean;
    cardRadius?: number;
    centerVertical?: boolean;
  }) => void;
  /** The meme of this card (a funny video only), shown under its layout. */
  memeSlot?: ReactNode;
  /** What the voice reads for the card (its parts, abbreviations read by their meaning), when it differs from its words. */
  spoken?: string;
  /** Some card in the video was photographed before the places of the names were kept. */
  needsRecapture: boolean;
  /** The width every card has, in per cent of the picture. */
  cardWidth: number;
  /** Place among the cards in the video (from 1), or null when it is left out. */
  position: number | null;
  total: number;
  onToggle: () => void;
  onMove: (by: -1 | 1) => void;
  /** Takes this card's picture again (absent: not offered). */
  onRecapture?: () => void;
  /** This card's picture is being taken again. */
  recapturing?: boolean;
  /** Changes the width of every card. */
  onWidth: (widthPercent: number) => void;
  /** Puts this card at a place of the picture. */
  onPlace: (place: { x: number; y: number }) => void;
  /** Puts every card at this place. */
  onPlaceAll: (place: { x: number; y: number }) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.inspector");
  const tKind = useTranslations("threadsVideo.make.cards.kind");
  const inVideo = card !== null && position !== null;
  const heightShare = card ? cardHeightShare(card, cardWidth) : 0;
  // With every card centred up and down, its top is what is left over from its own height, halved.
  const place = card
    ? centerVertical
      ? { ...cardPosition(card), y: Math.max(0, (1 - heightShare) / 2) }
      : cardPosition(card)
    : { x: 0, y: 0 };
  const outside = card !== null && place.y + heightShare > 1.0001;
  const kindHex = card ? KIND_HEX[card.kind] : "#8A8A8A";
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className={cn(HEAD, "hidden")}>
        <span>{t("title")}</span>
        {card && (
          <span
            className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-normal normal-case"
            style={{ background: `${kindHex}22`, color: kindHex }}
          >
            <span
              className="size-1.5 rounded-full"
              style={{ background: kindHex }}
            />
            {tKind(card.kind)}
          </span>
        )}
      </div>
      {!card ? (
        <p className="p-6 text-center text-xs text-[#8A8A8A]">{t("empty")}</p>
      ) : (
        <>
          <div className="flex custom-scrollbar min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
            {/* Who wrote it */}
            <div className="flex items-center gap-2.5">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white uppercase"
                style={{
                  background: `${kindHex}55`,
                  boxShadow: `inset 0 0 0 1px ${kindHex}88`,
                }}
              >
                {card.username.charAt(0)}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold text-[#F2F2F2]">
                  @{card.username}
                </span>
                <span className="text-[11px] text-[#8A8A8A] tabular-nums">
                  ♥ {card.likes.toLocaleString()}
                </span>
              </div>
              <a
                href={card.url}
                target="_blank"
                rel="noreferrer"
                title={t("open")}
                aria-label={t("open")}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#B5B5B5] transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                <LinkIcon className="size-3.5" />
              </a>
            </div>

            {/* What is read aloud */}
            <Section label={t("words")}>
              <p
                className="custom-scrollbar max-h-56 overflow-y-auto rounded-md border-s-2 bg-[#222] py-2.5 ps-3 pe-2.5 text-[13px] leading-relaxed break-words whitespace-pre-line text-[#ECECEC]"
                style={{ borderColor: kindHex }}
              >
                {card.text}
              </p>
              {spoken && (
                <p className="rounded-md bg-[#1E2A33] px-3 py-2 text-[12px] leading-relaxed text-[#B9D7EE]">
                  <span className="me-1 text-[10px] font-semibold tracking-wide text-[#6FA8D6] uppercase">
                    {t("spoken")}
                  </span>
                  {spoken}
                </p>
              )}
            </Section>

            {/* What it measures */}
            <div className="grid grid-cols-2 gap-2">
              <Stat label={t("chars")}>{cardChars(card).toLocaleString()}</Stat>
              <Stat label={t("duration")} mono>
                {formatClock(Math.max(1, Math.round(cardSeconds(card))))}
              </Stat>
              <Stat label={t("size")}>
                {card.width} × {cardShownHeight(card)}
              </Stat>
              <Stat label={t("position")}>
                {inVideo ? `${position} / ${total}` : t("notInVideo")}
              </Stat>
            </div>

            {/* Layout: one width for every card, a place of its own */}
            <Section label={t("layout")}>
              <div className="flex flex-col gap-3 rounded-lg border border-[#2E2E2E] bg-[#171717] p-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#B5B5B5]">{t("width")}</span>
                    <span className="rounded bg-[#4BA3FF]/15 px-1.5 py-0.5 font-semibold text-[#4BA3FF] tabular-nums">
                      {Math.round(cardWidth)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={THREADS_CARD_WIDTH_MIN}
                    max={THREADS_CARD_WIDTH_MAX}
                    step={1}
                    value={Math.round(cardWidth)}
                    aria-label={t("width")}
                    onChange={(e) => onWidth(Number(e.target.value))}
                    className="h-1 w-full cursor-pointer accent-[#4BA3FF]"
                  />
                  <p className="text-[10.5px] leading-snug text-[#6E6E6E]">
                    {t("widthNote")}
                  </p>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 text-[11px] text-[#B5B5B5]">
                  <span>{t("centerVertical")}</span>
                  <Switch
                    size="sm"
                    checked={centerVertical}
                    onCheckedChange={(next) => onBlur({ centerVertical: next })}
                    aria-label={t("centerVertical")}
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#B5B5B5]">{t("radius")}</span>
                    <span className="rounded bg-[#4BA3FF]/15 px-1.5 py-0.5 font-semibold text-[#4BA3FF] tabular-nums">
                      {Math.round(cardRadius)} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={Math.round(cardRadius)}
                    aria-label={t("radius")}
                    onChange={(e) =>
                      onBlur({ cardRadius: Number(e.target.value) })
                    }
                    className="h-1 w-full cursor-pointer accent-[#4BA3FF]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Stat label="X">{Math.round(place.x * 100)}%</Stat>
                  <Stat label="Y">{Math.round(place.y * 100)}%</Stat>
                  <Stat label={t("heightLabel")}>
                    {Math.round(heightShare * 100)}%
                  </Stat>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <BarButton
                    onClick={() =>
                      onPlace({ x: THREADS_CARD_DEFAULT_X, y: place.y })
                    }
                  >
                    {t("centre")}
                  </BarButton>
                  <BarButton
                    onClick={() =>
                      onPlace({
                        x: THREADS_CARD_DEFAULT_X,
                        y: THREADS_CARD_DEFAULT_Y,
                      })
                    }
                  >
                    {t("resetPlace")}
                  </BarButton>
                </div>
                <button
                  type="button"
                  onClick={() => onPlaceAll(place)}
                  className="cursor-pointer text-center text-[11px] font-medium text-[#4BA3FF] transition-colors hover:text-[#7DBBFF]"
                >
                  {t("placeAll")}
                </button>

                <div className="flex flex-col gap-2 border-t border-[#2E2E2E] pt-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-[11px] text-[#B5B5B5]">
                    <span>{t("blurNames")}</span>
                    <Switch
                      size="sm"
                      checked={blurNames}
                      onCheckedChange={(blurNamesNext) =>
                        onBlur({ blurNames: blurNamesNext })
                      }
                      aria-label={t("blurNames")}
                    />
                  </label>
                  {blurNames && needsRecapture && (
                    <p className="text-[10.5px] leading-snug text-[#F5B83D]">
                      {t("blurRecapture")}
                    </p>
                  )}
                </div>

                {outside && (
                  <p className="flex items-start gap-1.5 rounded-md bg-[#3A2F14] px-2.5 py-2 text-[11px] text-[#F5B83D]">
                    <AlertIcon className="mt-px size-3.5 shrink-0" />
                    {t("outside")}
                  </p>
                )}
              </div>
            </Section>

            {/* The meme on this card */}
            {memeSlot && <Section label={t("memeTitle")}>{memeSlot}</Section>}
          </div>

          {/* The actions stay in view while the rest scrolls */}
          <div className="flex shrink-0 flex-col gap-2 border-t border-[#2E2E2E] bg-[#1B1B1B] p-3">
            {/* A picture taken wrong (a cover left on, a page drawn half): only this card is taken again */}
            {onRecapture && (
              <BarButton
                disabled={recapturing}
                onClick={onRecapture}
                title={t("recaptureHint")}
              >
                {recapturing ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <CameraIcon className="size-3.5" />
                )}
                {recapturing ? t("recapturing") : t("recapture")}
              </BarButton>
            )}
            {inVideo && (
              <div className="grid grid-cols-2 gap-2">
                <BarButton disabled={position <= 1} onClick={() => onMove(-1)}>
                  <ArrowUpIcon className="size-3.5" />
                  {t("earlier")}
                </BarButton>
                <BarButton
                  disabled={position >= total}
                  onClick={() => onMove(1)}
                >
                  <ArrowDownIcon className="size-3.5" />
                  {t("later")}
                </BarButton>
              </div>
            )}
            <BarButton
              primary={!inVideo}
              onClick={onToggle}
              className={cn(
                "h-9 w-full",
                inVideo &&
                  "bg-[#F26B6B]/10 text-[#F26B6B] hover:bg-[#F26B6B]/20",
              )}
            >
              {inVideo ? (
                <XIcon className="size-4" />
              ) : (
                <PlusIcon className="size-4" />
              )}
              {inVideo ? t("remove") : t("add")}
            </BarButton>
          </div>
        </>
      )}
    </section>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
        {label}
      </p>
      {children}
    </div>
  );
}

/** A small tile: what it is, and its value. */
function Stat({
  label,
  mono,
  children,
}: {
  label: string;
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-md bg-[#222] px-2.5 py-1.5">
      <span className="truncate text-[10px] text-[#8A8A8A]">{label}</span>
      <span
        className={cn(
          "truncate text-xs font-medium text-[#F2F2F2] tabular-nums",
          mono && "font-jetbrains-mono",
        )}
      >
        {children}
      </span>
    </div>
  );
}
