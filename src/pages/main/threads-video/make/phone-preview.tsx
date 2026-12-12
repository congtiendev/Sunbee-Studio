import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon } from "@/icons";
import { IconButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import {
  THREADS_FAST,
  type ThreadsEditStyle,
  type CardTime,
  THREADS_CARD_WIDTH_MAX,
  THREADS_CARD_WIDTH_MIN,
  type MemeArea,
  cardHeightShare,
  cardShownHeight,
  cardPosition,
  type ThreadsVideoCard,
  TIKTOK_SAFE,
} from "@shared/threads-video";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { soundGroup } from "@/lib/sound-focus";
import { ACCENT } from "./cards-shared";
import { PHONE_SOUND_GROUP } from "./preview-controls";
import { IPhoneFrame } from "@/components/shared/iphone-frame";

/** A background clip the preview plays behind the card: a file of the library. */
export interface PreviewBackground {
  url: string;
  name: string;
  /** The blur the video gives it (its radius in pixels of the 1080-wide picture). */
  blur: number;
  /** Shown as it is, not dimmed (the "fast" edit style). */
  plain?: boolean;
}

/** The video being played in the phone: where it is, and the cards laid out in time. */
export interface PreviewPlay {
  /** Seconds from the start. */
  time: number;
  playing: boolean;
  items: CardTime[];
  cards: ThreadsVideoCard[];
  /** The memes that pop up over the cards, laid out in time like the build does. */
  memes?: PreviewMeme[];
  /** Sound effects of the cards' moments, each at its time (seconds). */
  cues?: PreviewCue[];
  /** Every sound of the preview is off (the editor's sound button). */
  muted?: boolean;
  /** The voice: each part's take (an audio URL) from its time, for its length (seconds). */
  voices?: { at: number; seconds: number; url: string }[];
  /** How loud the voice plays (0–1; 1 when absent). */
  voiceVolume?: number;
  /** The pop a card makes as it comes on, and (softer) a thread's next answer as it shows. */
  pop?: { url: string; volume: number; partVolume: number } | null;
}

/** A sound effect of a card's moment in the preview, played at `at`. */
export interface PreviewCue {
  /** The card whose moment it is. */
  cardId: string;
  at: number;
  url: string;
  volume: number;
  name: string;
  /** Longest it plays: it stops (fading) as the next card comes, as the build cuts it. */
  seconds?: number;
}

/** A meme over a card in the preview: a picture or a clip of the library, from `start` for `seconds`. */
export interface PreviewMeme {
  /** The card it sits on. */
  cardId: string;
  url: string;
  name: string;
  video: boolean;
  /** Where it goes, off the card (shares of the picture, `memeArea`). */
  area: MemeArea;
  /** The sound effect of its feeling, for a meme with no sound of its own. */
  sound?: { url: string; volume: number };
  start: number;
  seconds: number;
}

/** Where a card sits in the 9:16 picture: its middle and its top edge, as shares of the picture. */
export interface CardPlace {
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
/** A card this close to the middle (a share of the picture's width) snaps onto it. */
const SNAP = 0.02;
/** Arrow-key steps, as shares of the picture. */
const NUDGE = 0.01;
const NUDGE_BIG = 0.05;

/**
 * How a card sits in the video, on an iPhone: the 9:16 picture in the middle of the screen with the card on it. The card
 * can be worked right here — a click picks it, dragging moves it (it snaps to the middle), dragging an edge changes the
 * width of every card at once (their height follows their words), and the arrow keys nudge it. Behind it plays a clip
 * from the library when there is one.
 */
export function PhonePreview({
  card,
  cardWidth,
  position,
  total,
  seconds,
  background,
  play = null,
  overlay,
  onStep,
  onMove,
  onResize,
  blur,
  radius = 0,
  centerVertical = false,
  hideCaption = false,
  author,
  editStyle,
  className,
}: {
  /** The video's edit style: "fast" places cards higher, stacks a thread's answers as boxes, cuts instead of fading. */
  editStyle?: ThreadsEditStyle;
  /** Leave out the line under the phone (the editor has its own transport). */
  hideCaption?: boolean;
  /** The post's author credited by a small "@name" badge in the bottom-right corner, as the video draws it. */
  author?: string;
  card: ThreadsVideoCard | null;
  /** Blur the posters' names on a card. */
  blur?: boolean;
  /** How round the corners of a card are, in pixels of the 1080-wide video. */
  radius?: number;
  /** Cards sit in the vertical middle (no dragging up or down). */
  centerVertical?: boolean;
  /** The width every card has, in per cent of the picture. */
  cardWidth: number;
  /** Place of the card among the ones in the video (from 1), or null when it is not in the video. */
  position: number | null;
  total: number;
  /** Seconds the card takes to read. */
  seconds: number;
  background: PreviewBackground | null;
  /** Set while the video is played (or paused part-way): the phone then shows the cards as the video does. */
  play?: PreviewPlay | null;
  /** Controls drawn over the bottom of the phone's screen (the player's). */
  overlay?: ReactNode;
  /** Steps to the previous (−1) or next (+1) card of the video. */
  onStep?: (by: -1 | 1) => void;
  /** The card was moved (saved when the move ends). */
  onMove: (id: string, place: CardPlace) => void;
  /** The width of every card was changed (saved when it ends). */
  onResize: (widthPercent: number) => void;
  className?: string;
}) {
  const t = useTranslations("threadsVideo.make.cards.preview");
  const frame = useRef<HTMLDivElement>(null);
  const out = card !== null && position === null;
  return (
    <figure className={cn("flex flex-col items-center gap-4", className)}>
      <PhoneScreen
        frameRef={frame}
        background={background}
        playing={play?.playing ?? false}
        overlay={overlay}
      >
        {play ? (
          <>
            <PlayCard
              play={play}
              cardWidth={cardWidth}
              blur={blur}
              radius={radius}
              centerVertical={centerVertical}
              editStyle={editStyle}
            />
            <PlayMeme play={play} cut={editStyle === "fast"} />
            <PlayPops play={play} />
            <PlayCues play={play} />
            <PlayVoice play={play} />
          </>
        ) : card ? (
          <LayoutCard
            key={card.id}
            card={card}
            widthPercent={cardWidth}
            dimmed={out}
            frame={frame}
            onMove={(place) => onMove(card.id, place)}
            onResize={onResize}
            blur={blur}
            radius={radius}
            centerVertical={centerVertical}
            editStyle={editStyle}
          />
        ) : (
          <p className="absolute inset-x-6 top-[20%] z-10 text-center text-xs text-white/70">
            {t("empty")}
          </p>
        )}
        {author && <AuthorBadge name={author} />}
      </PhoneScreen>

      <figcaption
        className={cn(
          "flex items-center justify-center gap-3",
          play && "invisible",
          hideCaption && "hidden",
        )}
      >
        <IconButton
          title={t("previous")}
          disabled={!onStep || position === null || position <= 1}
          onClick={() => onStep?.(-1)}
        >
          <ChevronLeftIcon className="size-4 rtl:rotate-180" />
        </IconButton>
        <span className="flex min-w-24 flex-col items-center text-center text-[11px] text-[#8A8A8A]">
          {card ? (
            <>
              <span className="font-medium text-[#E5E5E5] tabular-nums">
                {out
                  ? t("notInVideo")
                  : t("cardOf", { n: position ?? 0, total })}
              </span>
              <span className="font-jetbrains-mono tabular-nums">
                {formatClock(Math.max(1, Math.round(seconds)))}
              </span>
            </>
          ) : null}
        </span>
        <IconButton
          title={t("next")}
          disabled={!onStep || position === null || position >= total}
          onClick={() => onStep?.(1)}
        >
          <ChevronRightIcon className="size-4 rtl:rotate-180" />
        </IconButton>
      </figcaption>
    </figure>
  );
}

/**
 * The card on the picture. While it is dragged or resized its own state moves it (so nothing is saved on every
 * pixel); the end of the gesture hands the result up.
 */
function LayoutCard({
  card,
  widthPercent,
  dimmed,
  frame,
  onMove,
  onResize,
  blur,
  radius,
  centerVertical,
  editStyle,
}: {
  card: ThreadsVideoCard;
  centerVertical: boolean;
  editStyle?: ThreadsEditStyle;
  blur?: boolean;
  radius: number;
  widthPercent: number;
  dimmed: boolean;
  frame: RefObject<HTMLDivElement | null>;
  onMove: (place: CardPlace) => void;
  onResize: (widthPercent: number) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.preview");
  const [live, setLive] = useState<CardPlace | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const heightNow = cardHeightShare(card, liveWidth ?? widthPercent);
  const saved = centerVertical
    ? { ...cardPosition(card, editStyle), y: Math.max(0, (1 - heightNow) / 2) }
    : cardPosition(card, editStyle);
  const [snapped, setSnapped] = useState(false);
  const session = useRef<{
    px: number;
    py: number;
    from: CardPlace;
    w: number;
    h: number;
  } | null>(null);

  const width = liveWidth ?? widthPercent;
  const at = live ?? saved;
  const heightShare = cardHeightShare(card, width);
  const corner = `${((radius / ((width / 100) * 1080)) * 100).toFixed(3)}cqw`;
  /** The card kept inside the picture for a width. */
  const fit = (place: CardPlace, w: number): CardPlace => {
    const half = w / 200;
    return {
      x: clamp(place.x, half, 1 - half),
      y: clamp(place.y, 0, Math.max(0, 1 - cardHeightShare(card, w))),
    };
  };

  // ---- dragging the card
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    session.current = {
      px: e.clientX,
      py: e.clientY,
      from: at,
      w: rect.width,
      h: rect.height,
    };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = session.current;
    if (!s) return;
    const moved = fit(
      {
        x: s.from.x + (e.clientX - s.px) / s.w,
        y: centerVertical ? s.from.y : s.from.y + (e.clientY - s.py) / s.h,
      },
      width,
    );
    const snap = Math.abs(moved.x - 0.5) < SNAP;
    setSnapped(snap);
    setLive(snap ? { x: 0.5, y: moved.y } : moved);
  };
  const onPointerUp = () => {
    const place = live;
    session.current = null;
    setSnapped(false);
    if (place && (place.x !== saved.x || place.y !== saved.y)) onMove(place);
    setLive(null);
  };

  // ---- the arrow keys
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const delta: Record<string, CardPlace> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const d = delta[e.key];
    if (!d || (centerVertical && d.y !== 0)) return;
    e.preventDefault();
    onMove(fit({ x: saved.x + d.x, y: saved.y + d.y }, widthPercent));
  };

  // ---- dragging an edge: the width of every card
  const startResize = (e: PointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveResize = (e: PointerEvent<HTMLSpanElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const centre = rect.left + at.x * rect.width;
    setLiveWidth(
      clamp(
        Math.round((200 * Math.abs(e.clientX - centre)) / rect.width),
        THREADS_CARD_WIDTH_MIN,
        THREADS_CARD_WIDTH_MAX,
      ),
    );
  };
  const endResize = (e: PointerEvent<HTMLSpanElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    const percent = liveWidth;
    setLiveWidth(null);
    if (percent === null || percent === widthPercent) return;
    onResize(percent);
    // A wider card may no longer fit where it is: it is pushed back inside.
    const fitted = fit(saved, percent);
    if (fitted.x !== saved.x || fitted.y !== saved.y) onMove(fitted);
  };

  const active = live !== null || liveWidth !== null;
  return (
    <>
      {snapped && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-px border-s border-dashed border-[#F5B83D]"
        />
      )}
      <div
        role="button"
        tabIndex={0}
        aria-label={t("cardLabel", { user: card.username })}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        style={{
          left: `${at.x * 100}%`,
          top: `${at.y * 100}%`,
          width: `${width}%`,
          touchAction: "none",
          boxShadow: active ? `0 0 0 1.5px ${ACCENT}` : undefined,
          // The corners follow the card's own width (1cqw = 1% of it), as they do in the video.
          containerType: "inline-size",
          borderRadius: corner,
        }}
        className={cn(
          "group absolute z-10 -translate-x-1/2 cursor-grab outline-none hover:shadow-[0_0_0_1.5px_#2D8CEB] focus-visible:shadow-[0_0_0_1.5px_#2D8CEB] active:cursor-grabbing",
          dimmed && "opacity-40",
          !active && "transition-[left,top,width] duration-150",
        )}
      >
        {/* Only the post: the row of buttons under it is cut away */}
        <div
          style={{
            aspectRatio: `${card.width} / ${cardShownHeight(card)}`,
            borderRadius: corner,
          }}
          className="relative w-full overflow-hidden bg-white shadow-[0_8px_28px_rgba(0,0,0,0.5)]"
        >
          <img
            src={`/api/files/${card.fileId}`}
            alt=""
            draggable={false}
            className="absolute inset-x-0 top-0 block w-full max-w-none select-none"
          />
          {/* What the video blurs: the posters' names */}
          {blur &&
            (card.masks ?? [])
              .filter((m) => m.kind === "name")
              .map((m, i) => {
                const pad = m.height * 0.12;
                return (
                  <span
                    key={i}
                    aria-hidden
                    className="pointer-events-none absolute rounded-md backdrop-blur-[2px]"
                    style={{
                      left: `${((m.x - pad) / card.width) * 100}%`,
                      top: `${((m.y - pad) / cardShownHeight(card)) * 100}%`,
                      width: `${((m.width + 2 * pad) / card.width) * 100}%`,
                      height: `${((m.height + 2 * pad) / cardShownHeight(card)) * 100}%`,
                    }}
                  />
                );
              })}
        </div>
        {/* The width handles: every card is as wide as this one. */}
        {(["start", "end"] as const).map((side) => (
          <span
            key={side}
            role="separator"
            aria-orientation="vertical"
            aria-label={t("resize")}
            onPointerDown={startResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            style={{ touchAction: "none" }}
            className={cn(
              "absolute top-1/2 grid h-9 w-3 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-[#2D8CEB] opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
              side === "start" ? "-start-1.5" : "-end-1.5",
              active && "opacity-100",
            )}
          >
            <span className="h-4 w-px bg-white/80" />
          </span>
        ))}
        {liveWidth !== null && (
          <span className="absolute start-1/2 -top-6 -translate-x-1/2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
            {liveWidth}%
          </span>
        )}
        {/* A card that runs past the bottom of the picture */}
        {at.y + heightShare > 1.0001 && (
          <span className="pointer-events-none absolute inset-x-0 -bottom-5 text-center text-[9px] font-medium text-[#F5B83D]">
            {t("outside")}
          </span>
        )}
      </div>
    </>
  );
}

/**
 * The author's credit as the video draws it (`compose.ts`): "@name" at 34 px of the 1080-wide picture, on a dark
 * see-through box 14 px around it whose edges sit 6% from the right and 7% from the bottom.
 */
function AuthorBadge({ name }: { name: string }) {
  return (
    <div className="[container-type:size] pointer-events-none absolute inset-0 z-20">
      {/* As the build draws it (compose.ts BADGE_*): 32 px words, 52 px high, corners 14 px, in the bottom-right
          corner just inside what a tall phone's zoom keeps (`TIKTOK_SAFE.zoomRight`), 34 px off the bottom */}
      <span
        className="absolute flex items-center bg-black/[0.47] font-semibold whitespace-nowrap text-white"
        style={{
          right: `${((1 - TIKTOK_SAFE.zoomRight) * 100 + 1.48).toFixed(2)}cqw`,
          bottom: "1.77cqh",
          height: "4.8cqw",
          paddingInline: "1.48cqw",
          borderRadius: "1.3cqw",
          fontSize: "2.96cqw",
          lineHeight: 1,
        }}
      >
        cre: @{name.replace(/^@/, "")}
      </span>
    </div>
  );
}

/**
 * The phone's screen: the 9:16 picture (exactly what the video is, 1080×1920) across the whole width, black above and
 * below where the phone is taller (how TikTok shows a 9:16 video on a tall phone) — never a copy of the picture there,
 * which made the backdrop look cut. Behind the card plays the background clip, or a dark stand-in when the library has
 * none; `children` go on the 9:16 picture.
 */
function PhoneScreen({
  frameRef,
  background,
  playing,
  overlay,
  children,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  overlay?: ReactNode;
  background: PreviewBackground | null;
  playing: boolean;
  children: ReactNode;
}) {
  return (
    <IPhoneFrame>
      <div className="absolute inset-0 overflow-hidden bg-[#000]">
        <div
          ref={frameRef}
          className="absolute inset-x-0 top-1/2 aspect-[9/16] -translate-y-1/2 overflow-hidden bg-[#0b1220] shadow-[0_0_24px_rgba(0,0,0,0.35)]"
        >
          <Backdrop background={background} playing={playing} />
          {children}
        </div>
        {/* The player's bar sits at the bottom of the phone's screen, under the picture (TikTok leaves that strip free) */}
        {overlay}
      </div>
    </IPhoneFrame>
  );
}

/** The clip playing (muted, looping), or a dark stand-in. */
function Backdrop({
  background,
  playing,
}: {
  background: PreviewBackground | null;
  playing: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [playing, background?.url]);
  // The phone's picture is about a quarter of the video's width, so the blur is scaled the same.
  return background ? (
    <video
      key={background.url}
      ref={video}
      src={`${background.url}#t=0.5`}
      muted
      loop
      playsInline
      // Dimmed a little, as the build does (`BACKDROP_DIM`), so the white cards stand out on a bright clip ("fast": not).
      style={
        background.blur > 0
          ? {
              filter: `blur(${(background.blur * 0.25).toFixed(1)}px)${background.plain ? "" : " brightness(0.88)"}`,
              // Only as much bigger as the blur's soft edge, so the picture stays framed as the video frames it.
              transform: `scale(${(1 + background.blur * 0.004).toFixed(3)})`,
            }
          : background.plain
            ? undefined
            : { filter: "brightness(0.88)" }
      }
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  ) : (
    <div
      aria-hidden
      className="absolute inset-0 bg-[radial-gradient(120%_60%_at_20%_80%,#1f6f5c_0%,transparent_60%),radial-gradient(90%_55%_at_85%_20%,#3b3f9c_0%,transparent_60%),linear-gradient(180deg,#141c2e,#0c1a1d)]"
    />
  );
}

/**
 * The sound effects of the cards' moments: each plays once when the clock passes its time while the video plays (a
 * scrub past it stays quiet).
 */
/**
 * The voice reading the part on screen: its take plays from where the clock is within it (a scrub lands mid-sentence
 * and goes on from there), pauses with the video, and stops between parts.
 */
function PlayVoice({ play }: { play: PreviewPlay }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const take = play.voices?.find(
    (v) => play.time >= v.at && play.time < v.at + v.seconds,
  );
  useEffect(() => {
    if (!audio.current)
      audio.current = soundGroup(new Audio(), PHONE_SOUND_GROUP);
    const el = audio.current;
    el.muted = play.muted === true;
    el.volume = Math.min(1, Math.max(0, play.voiceVolume ?? 1));
    if (!take || !play.playing) {
      el.pause();
      return;
    }
    const into = play.time - take.at;
    if (!el.src.endsWith(take.url)) {
      el.src = take.url;
      el.currentTime = into;
    } else if (Math.abs(el.currentTime - into) > 0.35) el.currentTime = into;
    if (el.paused) void el.play().catch(() => undefined);
  }, [take, play.time, play.playing, play.muted, play.voiceVolume]);
  useEffect(() => () => audio.current?.pause(), []);
  return null;
}

function PlayCues({ play }: { play: PreviewPlay }) {
  const last = useRef(play.time);
  useEffect(() => {
    const from = last.current;
    last.current = play.time;
    if (
      play.muted ||
      !play.playing ||
      play.time < from ||
      play.time - from > 0.5
    )
      return;
    for (const cue of play.cues ?? []) {
      if (cue.at > from && cue.at <= play.time) {
        const sound = soundGroup(new Audio(cue.url), PHONE_SOUND_GROUP);
        sound.volume = cue.volume;
        void sound.play().catch(() => undefined);
        // Cut as the build cuts it: faded out over its last 0.35 s, then stopped.
        if (cue.seconds) {
          const fadeAt = Math.max(0, cue.seconds - 0.35) * 1000;
          window.setTimeout(() => {
            const step = window.setInterval(() => {
              sound.volume = Math.max(0, sound.volume - cue.volume / 7);
              if (sound.volume <= 0) {
                sound.pause();
                window.clearInterval(step);
              }
            }, 50);
          }, fadeAt);
        }
      }
    }
  }, [play.time, play.playing, play.cues]);
  return null;
}

/**
 * The pop of a card coming on and of a thread's next answer showing, as the build mixes them: played when the clock
 * reaches that moment while the video plays (a scrub that lands in the middle of a card stays quiet).
 */
function PlayPops({ play }: { play: PreviewPlay }) {
  const pop = play.pop;
  // The card on screen and the part being read: the moment each began.
  const item = play.items.find(
    (it) => play.time >= it.start && play.time < it.end,
  );
  let part = -1;
  if (item)
    item.partStarts.forEach((at, k) => {
      if (play.time >= at) part = k;
    });
  const key = item ? `${item.id}:${part}` : "";
  const since = item
    ? play.time - (part > 0 ? item.partStarts[part]! : item.start)
    : 0;
  const last = useRef("");
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    if (!pop || !key || !play.playing || play.muted || since > 0.25) return;
    const sound = soundGroup(new Audio(pop.url), PHONE_SOUND_GROUP);
    sound.volume = Math.min(1, part > 0 ? pop.partVolume : pop.volume);
    void sound.play().catch(() => undefined);
    // Only the moment the key changes matters; the rest is read from that render.
  }, [key]);
  return null;
}

/**
 * The meme on screen at this moment, where the build puts it (centred, `THREADS_MEME.widthShare` wide, its top at
 * `topShare`), fading in. A clip plays with its sound, kept in step with the preview's clock.
 */
function PlayMeme({ play, cut = false }: { play: PreviewPlay; cut?: boolean }) {
  const meme = play.memes?.find(
    (m) => play.time >= m.start && play.time < m.start + m.seconds,
  );
  const clip = useRef<HTMLVideoElement>(null);
  const into = meme ? play.time - meme.start : 0;
  useEffect(() => {
    const el = clip.current;
    if (!el || !meme?.video) return;
    el.muted = play.muted === true;
    if (Math.abs(el.currentTime - into) > 0.3) el.currentTime = into;
    if (play.playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [meme, into, play.playing]);
  // Its sound effect plays once from where the meme is (a scrub into the middle of it does not replay the start).
  const sfx = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = sfx.current;
    if (!el || !meme?.sound) return;
    el.volume = meme.sound.volume;
    el.muted = play.muted === true;
    if (Math.abs(el.currentTime - into) > 0.3) el.currentTime = into;
    if (play.playing && into < el.duration + 0.1)
      void el.play().catch(() => undefined);
    else el.pause();
  }, [meme, into, play.playing, play.muted]);
  if (!meme) return null;
  const style = {
    left: `${meme.area.left * 100}%`,
    top: `${meme.area.top * 100}%`,
    width: `${meme.area.width * 100}%`,
    height: `${meme.area.height * 100}%`,
    // "fast" cuts it in; the story style fades it in.
    opacity: cut ? 1 : Math.min(1, into / 0.3),
  };
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute z-[15] flex",
        meme.area.corner ? "justify-end" : "justify-center",
        meme.area.alignBottom ? "items-end" : "items-start",
      )}
      style={style}
    >
      {meme.sound && (
        <audio
          key={`${meme.start}-${meme.sound.url}`}
          ref={sfx}
          data-sound-group={PHONE_SOUND_GROUP}
          src={meme.sound.url}
          preload="auto"
        />
      )}
      {meme.video ? (
        <video
          key={meme.url}
          ref={clip}
          data-sound-group={PHONE_SOUND_GROUP}
          src={meme.url}
          playsInline
          loop
          className="max-h-full max-w-full object-contain"
        />
      ) : (
        <img
          src={meme.url}
          alt={meme.name}
          draggable={false}
          className="max-h-full max-w-full object-contain select-none"
        />
      )}
    </div>
  );
}

/**
 * The card on screen at this moment of the video, the way the build lays it out: a thread's card shows down to the end of
 * the part being read and grows as the next is reached; between two cards nothing shows but the backdrop.
 */
function PlayCard({
  play,
  cardWidth,
  blur,
  radius,
  centerVertical,
  editStyle,
}: {
  play: PreviewPlay;
  cardWidth: number;
  blur?: boolean;
  radius: number;
  centerVertical: boolean;
  editStyle?: ThreadsEditStyle;
}) {
  const item = play.items.find(
    (it) => play.time >= it.start && play.time < it.end,
  );
  const card = item ? play.cards.find((c) => c.id === item.id) : undefined;
  if (!item || !card) return null;
  const full = cardShownHeight(card);
  const parts = item.partStarts;
  const cuts = card.partTops ?? [];
  // Which part is being read: the last one that has started.
  let part = 0;
  for (let k = 0; k < parts.length; k++) if (play.time >= parts[k]!) part = k;
  const height =
    parts.length > 1 &&
    cuts.length >= parts.length - 1 &&
    part < parts.length - 1
      ? Math.min(full, cuts[part]!)
      : full;
  const place = cardPosition(card, editStyle);
  const heightShare = cardHeightShare(card, cardWidth);
  const top = centerVertical ? Math.max(0, (1 - heightShare) / 2) : place.y;
  const corner = `${((radius / ((cardWidth / 100) * 1080)) * 100).toFixed(3)}cqw`;
  // "fast": each part read so far is a box of its own, stacked with a little room, cut in (as the build draws it).
  if (
    editStyle === "fast" &&
    parts.length > 1 &&
    cuts.length >= parts.length - 1
  ) {
    const bounds = parts.slice(0, part + 1).map((_, k) => ({
      from: k === 0 ? 0 : cuts[k - 1]!,
      to: k < parts.length - 1 ? Math.min(full, cuts[k]!) : full,
    }));
    const gapShare = THREADS_FAST.stackGapPx / 1920;
    const shareOf = (h: number) =>
      (cardWidth / 100) * (9 / 16) * (h / card.width);
    // The whole stack (all parts) as the build lays it: moved up when it would reach past `stackBottom`.
    const allBounds = parts.map((_, k) => ({
      from: k === 0 ? 0 : cuts[k - 1]!,
      to: k < parts.length - 1 ? Math.min(full, cuts[k]!) : full,
    }));
    const stack =
      allBounds.reduce((t, b) => t + shareOf(b.to - b.from), 0) +
      gapShare * (allBounds.length - 1);
    const stackTop =
      top + stack > THREADS_FAST.stackBottom
        ? Math.max(0.03, THREADS_FAST.stackBottom - stack)
        : top;
    const gap = `${((THREADS_FAST.stackGapPx / ((cardWidth / 100) * 1080)) * 100).toFixed(3)}cqw`;
    return (
      <div
        aria-hidden
        className="pointer-events-none absolute z-10 flex -translate-x-1/2 flex-col"
        style={{
          left: `${place.x * 100}%`,
          top: `${stackTop * 100}%`,
          width: `${cardWidth}%`,
          containerType: "inline-size",
          gap,
        }}
      >
        {bounds.map((b, k) => (
          <div
            key={`${card.id}-${k}`}
            style={{
              aspectRatio: `${card.width} / ${b.to - b.from}`,
              borderRadius: corner,
            }}
            className="relative w-full overflow-hidden bg-white shadow-[0_8px_28px_rgba(0,0,0,0.5)]"
          >
            <img
              src={`/api/files/${card.fileId}`}
              alt=""
              draggable={false}
              className="absolute inset-x-0 block w-full max-w-none select-none"
              style={{ top: `${(-b.from / (b.to - b.from)) * 100}%` }}
            />
            {blur &&
              (card.masks ?? [])
                .filter(
                  (m) =>
                    m.kind === "name" && m.y >= b.from - 4 && m.y < b.to - 4,
                )
                .map((m, i) => {
                  const pad = m.height * 0.12;
                  const h = b.to - b.from;
                  return (
                    <span
                      key={i}
                      className="absolute rounded-md backdrop-blur-[2px]"
                      style={{
                        left: `${((m.x - pad) / card.width) * 100}%`,
                        top: `${((m.y - b.from - pad) / h) * 100}%`,
                        width: `${((m.width + 2 * pad) / card.width) * 100}%`,
                        height: `${((m.height + 2 * pad) / h) * 100}%`,
                      }}
                    />
                  );
                })}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 -translate-x-1/2"
      style={{
        left: `${place.x * 100}%`,
        top: `${top * 100}%`,
        width: `${cardWidth}%`,
        containerType: "inline-size",
        borderRadius: corner,
      }}
    >
      <div
        key={card.id}
        style={{
          aspectRatio: `${card.width} / ${height}`,
          borderRadius: corner,
        }}
        className={cn(
          "relative w-full overflow-hidden bg-white shadow-[0_8px_28px_rgba(0,0,0,0.5)]",
          // "fast" cuts a card in; the story style fades and lifts it in.
          editStyle !== "fast" && "animate-card-in",
        )}
      >
        <img
          src={`/api/files/${card.fileId}`}
          alt=""
          draggable={false}
          className="absolute inset-x-0 top-0 block w-full max-w-none select-none"
        />
        {blur &&
          (card.masks ?? [])
            .filter((m) => m.kind === "name" && m.y < height - 4)
            .map((m, i) => {
              const pad = m.height * 0.12;
              return (
                <span
                  key={i}
                  className="absolute rounded-md backdrop-blur-[2px]"
                  style={{
                    left: `${((m.x - pad) / card.width) * 100}%`,
                    top: `${((m.y - pad) / height) * 100}%`,
                    width: `${((m.width + 2 * pad) / card.width) * 100}%`,
                    height: `${((m.height + 2 * pad) / height) * 100}%`,
                  }}
                />
              );
            })}
      </div>
    </div>
  );
}
