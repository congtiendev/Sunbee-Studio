import { useTranslations } from "@/i18n";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import {
  timingFor,
  type ThreadsEditStyle,
  partsOfCard,
  type CardTime,
  type ThreadsVideoCard,
  tailOf,
} from "@shared/threads-video";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { PreviewCue, PreviewMeme } from "./phone-preview";

/** The studio editor's track colours (`agent-editor/editor-stage.tsx`), so both editors read the same. */
const COLOR = {
  meme: "#8E7CDB",
  card: "#58A9D6",
  voice: "#3FA866",
  sfx: "#2F9C8E",
  music: "#4C9A55",
} as const;
type TrackKey = keyof typeof COLOR;
const TRACKS: { key: TrackKey; code: string; height: number }[] = [
  { key: "meme", code: "V2", height: 30 },
  { key: "card", code: "V1", height: 46 },
  { key: "voice", code: "A1", height: 30 },
  { key: "sfx", code: "A2", height: 22 },
  { key: "music", code: "A3", height: 22 },
];
const HEADER_W = 112;
const RULER_H = 22;
/** Pixels per second at each zoom step; the first fits the whole video in view. */
const ZOOM_STEPS = [0, 12, 20, 32, 50, 80];

/** A deterministic waveform for a clip (it only has to look like sound, not be it). */
const wave = (seed: string, n: number) => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    h = (h * 1103515245 + 12345 + i) >>> 0;
    return 0.25 + ((h >>> 16) % 1000) / 1400;
  });
};

/**
 * The timeline of a Threads video, drawn like the studio's editor: a ruler, a playhead, and one track per kind — the
 * memes (V2), the cards (V1, each with its picture), the voice of every part (A1), the pops and meme sounds (A2) and the
 * music (A3). A click on the ruler or a track's empty space moves the playhead; a click on a card opens it; the zoom
 * buttons and the wheel (with Ctrl) zoom, and the view follows the playhead while it plays.
 */
export function EditTimeline({
  items,
  cards,
  memes,
  cues,
  pops,
  music,
  total,
  time,
  playing,
  selectedId,
  onSeek,
  onSelect,
  onMeme,
  onMoveMeme,
  onReorder,
  onSound,
  onVoice,
  voiceName,
  editStyle,
  assembly,
}: {
  /**
   * The build is laying the video out (2/12/2026): only the first `cards` cards and `voices` voice parts are on their
   * tracks yet, the rest show as empty slots where they will land (the build's cursors drop them there).
   */
  assembly?: { cards: number; voices: number } | null;
  /** The video's edit style (its rhythm: "fast" has no breath between cards). */
  editStyle?: ThreadsEditStyle;
  items: readonly CardTime[];
  cards: readonly ThreadsVideoCard[];
  memes: readonly PreviewMeme[];
  /** The sound effects of the cards' moments. */
  cues: readonly PreviewCue[];
  /** A card pops on as it comes in. */
  pops: boolean;
  /** The music's name, when the video has some. */
  music: string | null;
  /** Seconds. */
  total: number;
  /** The playhead (null while the cards are edited: it rests at the open card). */
  time: number | null;
  playing: boolean;
  selectedId: string | null;
  onSeek: (seconds: number) => void;
  onSelect: (cardId: string) => void;
  /** A meme on the timeline was clicked: change or remove it. */
  onMeme?: (cardId: string) => void;
  /** A meme was dragged from one card to another. */
  onMoveMeme?: (fromCardId: string, toCardId: string) => void;
  /** A card was dragged before (or after) another one. */
  onReorder?: (cardId: string, targetId: string, after: boolean) => void;
  /** A sound effect on the timeline was clicked: change or remove it (a card's pop: give the card a sound). */
  onSound?: (cardId: string) => void;
  /** A part's voice clip was clicked: read it with another voice. */
  onVoice?: (cardId: string, part: number) => void;
  /** The name of the voice that reads a part (for the clip's tip). */
  voiceName?: (cardId: string, part: number) => string | undefined;
}) {
  const t = useTranslations("threadsVideo.make.cards.editor");
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    setWidth(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  const length = Math.max(1, total);
  const fit = Math.max(4, (width - HEADER_W - 24) / length);
  const pps = zoom === 0 ? fit : Math.max(fit, ZOOM_STEPS[zoom]!);
  const x = (sec: number) => HEADER_W + sec * pps;
  const inner = HEADER_W + length * pps + 24;

  // Where the playhead stands: the clock while playing, else the open card's start.
  const selected = items.find((it) => it.id === selectedId);
  const head = time ?? selected?.start ?? 0;

  // The view follows the playhead while it plays.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const px = x(head);
    if (
      px < el.scrollLeft + HEADER_W ||
      px > el.scrollLeft + el.clientWidth - 40
    )
      el.scrollLeft = px - HEADER_W - 40;
  }, [head, playing, pps]);

  const seekAt = (clientX: number) => {
    const el = scroller.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const px = clientX - box.left + el.scrollLeft - HEADER_W;
    onSeek(Math.max(0, Math.min(length - 0.05, px / pps)));
  };
  const scrubbing = useRef(false);
  /** The card under a point of the window (by the time there), or null. */
  const cardAt = (clientX: number): string | null => {
    const el = scroller.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const sec = (clientX - box.left + el.scrollLeft - HEADER_W) / pps;
    return items.find((it) => sec >= it.start && sec < it.end)?.id ?? null;
  };
  /** A card being dragged along V1: which, from where (px), how far it went. */
  const [cardDrag, setCardDrag] = useState<{
    id: string;
    /** Where it was taken, along the timeline's content (px, scroll included), and where the pointer is now. */
    fromContentX: number;
    /** The pointer on the screen, and where on the card it was taken (the card hangs from that spot). */
    clientX: number;
    clientY: number;
    grabX: number;
    grabY: number;
    /** How far it went along the timeline (px). */
    dx: number;
    moved: boolean;
  } | null>(null);
  /** The pointer's place along the timeline's content (scroll included). */
  const contentXOf = (clientX: number) => {
    const el = scroller.current;
    return el
      ? clientX - el.getBoundingClientRect().left + el.scrollLeft
      : clientX;
  };
  // Dragged near either end, the timeline scrolls on its own (faster the nearer the edge), and the card keeps its place
  // under the pointer.
  const dragRef = useRef(cardDrag);
  dragRef.current = cardDrag;
  useEffect(() => {
    if (!cardDrag?.moved) return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const el = scroller.current;
      const d = dragRef.current;
      if (!el || !d?.moved) return;
      const box = el.getBoundingClientRect();
      const edge = 70;
      const left = box.left + HEADER_W + edge - d.clientX;
      const right = d.clientX - (box.right - edge);
      const step =
        left > 0
          ? -Math.min(22, left / 3)
          : right > 0
            ? Math.min(22, right / 3)
            : 0;
      if (step === 0) return;
      const before = el.scrollLeft;
      el.scrollLeft = Math.max(
        0,
        Math.min(el.scrollWidth - el.clientWidth, before + step),
      );
      if (el.scrollLeft !== before)
        setCardDrag((now) =>
          now
            ? { ...now, dx: contentXOf(now.clientX) - now.fromContentX }
            : now,
        );
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [cardDrag?.moved]);
  // While a card is dragged, the timeline shows where it will land: its slot, worked out from where its middle is among
  // the other cards' middles (steady: the others moving aside does not change it), and the others slide over to make
  // room — the order they would have once it is dropped.
  const dragging = cardDrag?.moved
    ? items.find((it) => it.id === cardDrag.id)
    : undefined;
  const others = dragging ? items.filter((it) => it.id !== dragging.id) : [];
  const insertAt = dragging
    ? others.filter(
        (o) =>
          (o.start + o.end) / 2 <
          (dragging.start + dragging.end) / 2 + cardDrag!.dx / pps,
      ).length
    : -1;
  const predicted = new Map<string, number>();
  if (dragging) {
    const order = [...others];
    order.splice(insertAt, 0, dragging);
    let cursor = items[0]?.start ?? 0;
    for (const it of order) {
      predicted.set(it.id, cursor);
      cursor += it.end - it.start + timingFor(editStyle).gap;
    }
  }
  /** Everything of one card (its picture, meme, voice, sounds) moves together: with the pointer, or aside. */
  const follow = (cardId: string) => {
    if (!dragging) return {};
    // The card itself is lifted off the timeline (drawn floating under the pointer); what is left in place fades.
    if (cardId === dragging.id) return { opacity: 0.22 };
    const it = items.find((x) => x.id === cardId);
    const shift = it
      ? ((predicted.get(cardId) ?? it.start) - it.start) * pps
      : 0;
    return {
      transform: `translateX(${shift}px)`,
      transition: "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)",
    };
  };
  /** A meme being dragged: which, from where (px), how far it went. */
  const [drag, setDrag] = useState<{
    index: number;
    fromX: number;
    dx: number;
    moved: boolean;
  } | null>(null);
  const dragged = drag?.moved ? memes[drag.index] : undefined;
  const dropTarget = dragged
    ? (() => {
        const el = scroller.current;
        if (!el) return null;
        const sec = dragged.start + drag!.dx / pps + dragged.seconds / 2;
        const id = items.find((it) => sec >= it.start && sec < it.end)?.id;
        return id && id !== dragged.cardId ? id : null;
      })()
    : null;
  const onScrubDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-clip]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbing.current = true;
    seekAt(e.clientX);
  };

  // The ruler's marks: about one every 70 px, on round seconds.
  const step = [1, 2, 5, 10, 15, 30, 60].find((s) => s * pps >= 70) ?? 60;
  const ticks = Array.from(
    { length: Math.floor(length / step) + 1 },
    (_, i) => i * step,
  );

  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const trackTop = (key: TrackKey) => {
    let y = RULER_H + 4;
    for (const tr of TRACKS) {
      if (tr.key === key) return y;
      y += tr.height + 3;
    }
    return y;
  };
  const height = trackTop("music") + 22 + 6;

  const clipBox = (key: TrackKey, start: number, seconds: number) => ({
    left: x(start),
    top: trackTop(key),
    width: Math.max(3, seconds * pps - 1),
    height: TRACKS.find((tr) => tr.key === key)!.height,
  });

  return (
    <div className="flex min-h-0 flex-col">
      {/* The timeline's own bar: the time, zoom */}
      <div className="flex h-8 shrink-0 items-center gap-3 border-b border-[#333] bg-[#262626] px-3 text-[11px] text-[#D4D4D4]">
        <span className="font-jetbrains-mono text-[#4BA3FF] tabular-nums">
          {formatClock(Math.floor(head))}
          <span className="text-[#8A8A8A]">
            .{String(Math.floor((head % 1) * 10))}
          </span>
        </span>
        <span className="text-[#8A8A8A] tabular-nums">
          / {formatClock(Math.round(length))}
        </span>
        <span className="ms-auto flex items-center gap-1">
          <ZoomButton
            label={t("zoomOut")}
            disabled={zoom === 0}
            onClick={() => setZoom((z) => Math.max(0, z - 1))}
          >
            −
          </ZoomButton>
          <span className="relative mx-1 h-1 w-20 rounded-full bg-[#3A3A3A]">
            <span
              className="absolute inset-y-0 start-0 rounded-full bg-[#8A8A8A]"
              style={{ width: `${(zoom / (ZOOM_STEPS.length - 1)) * 100}%` }}
            />
          </span>
          <ZoomButton
            label={t("zoomIn")}
            disabled={zoom === ZOOM_STEPS.length - 1}
            onClick={() =>
              setZoom((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))
            }
          >
            +
          </ZoomButton>
          <ZoomButton label={t("zoomFit")} onClick={() => setZoom(0)}>
            ⤢
          </ZoomButton>
        </span>
      </div>

      <div
        ref={scroller}
        className="relative custom-scrollbar min-h-0 flex-1 overflow-x-auto overflow-y-hidden bg-[#1A1A1A]"
        onWheel={(e) => {
          if (!e.ctrlKey) return;
          e.preventDefault();
          setZoom((z) =>
            Math.max(
              0,
              Math.min(ZOOM_STEPS.length - 1, z + (e.deltaY < 0 ? 1 : -1)),
            ),
          );
        }}
      >
        <div
          className="relative cursor-text select-none"
          style={{ width: Math.max(inner, width), height }}
          onPointerDown={onScrubDown}
          onPointerMove={(e) => scrubbing.current && seekAt(e.clientX)}
          onPointerUp={() => (scrubbing.current = false)}
        >
          {/* Ruler */}
          <div
            className="absolute inset-x-0 top-0 border-b border-[#333] bg-[#1E1E1E]"
            style={{ height: RULER_H }}
          >
            {ticks.map((s) => (
              <span
                key={s}
                className="absolute top-0 flex h-full flex-col justify-end border-s border-[#444] ps-1 pb-0.5 font-jetbrains-mono text-[9.5px] text-[#8A8A8A] tabular-nums"
                style={{ left: x(s) }}
              >
                {formatClock(s)}
              </span>
            ))}
          </div>

          {/* Track lanes */}
          {TRACKS.map((tr) => (
            <div
              key={tr.key}
              data-lane={tr.key}
              className="absolute inset-x-0 border-b border-[#262626]"
              style={{ top: trackTop(tr.key) - 1, height: tr.height + 2 }}
            />
          ))}

          {/* V2: the memes */}
          {memes.map((m, i) => (
            <button
              type="button"
              key={`m${i}`}
              data-clip
              data-meme-clip
              title={`${m.name} — ${t("changeMeme")}`}
              // A click opens the meme's picker; a drag carries it to the card it is dropped on.
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ index: i, fromX: e.clientX, dx: 0, moved: false });
              }}
              onPointerMove={(e) => {
                if (!drag || drag.index !== i) return;
                const dx = e.clientX - drag.fromX;
                setDrag({ ...drag, dx, moved: drag.moved || Math.abs(dx) > 4 });
              }}
              onPointerUp={(e) => {
                const was = drag;
                setDrag(null);
                if (!was || was.index !== i) return;
                if (!was.moved) {
                  onMeme?.(m.cardId);
                  return;
                }
                const target = cardAt(e.clientX);
                if (target && target !== m.cardId)
                  onMoveMeme?.(m.cardId, target);
              }}
              onPointerCancel={() => setDrag(null)}
              className={cn(
                "absolute flex cursor-grab touch-none items-center gap-1 overflow-hidden rounded-[3px] px-1 text-[10px] text-white outline-none select-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white",
                drag?.index === i &&
                  drag.moved &&
                  "z-30 cursor-grabbing opacity-90 shadow-lg",
              )}
              style={{
                ...clipBox("meme", m.start, m.seconds),
                background: `${COLOR.meme}CC`,
                boxShadow: `inset 0 0 0 1px ${COLOR.meme}`,
                ...follow(m.cardId),
                ...(drag?.index === i && drag.moved
                  ? { transform: `translateX(${drag.dx}px)` }
                  : {}),
              }}
            >
              {m.video ? (
                // A still, not the clip: every <video> here held one of the browser's 6 connections to the server, and
                // with 8 memes the backdrop clip never loaded — the phone played black (2/12/2026).
                <img
                  src={`${m.url}/poster`}
                  alt=""
                  className="h-[22px] w-[22px] shrink-0 rounded-sm object-contain"
                />
              ) : (
                <img
                  src={m.url}
                  alt=""
                  className="h-[22px] w-[22px] shrink-0 rounded-sm object-contain"
                />
              )}
              <span className="truncate">{m.name}</span>
            </button>
          ))}

          {/* V1: the cards, each with its picture */}
          {items.map((it, i) => {
            const card = cardOf.get(it.id);
            if (!card) return null;
            const on = it.id === selectedId;
            // Not laid yet: the empty slot it will be dropped into.
            if (assembly && i >= assembly.cards)
              return (
                <span
                  key={it.id}
                  data-card-slot={i}
                  data-card-id={it.id}
                  data-src={`/api/files/${card.fileId}`}
                  className="absolute rounded-[3px] border border-dashed"
                  style={{
                    ...clipBox("card", it.start, it.end - it.start),
                    borderColor: `${COLOR.card}66`,
                  }}
                />
              );
            return (
              <button
                key={it.id}
                type="button"
                data-clip
                data-live="card-clip"
                data-card-slot={i}
                data-card-id={it.id}
                title={`${i + 1}. @${card.username} — ${t("moveCard")}`}
                // A click opens the card; a drag moves it before or after the card it is dropped on (its meme and
                // sound go with it: they belong to its words).
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const r = e.currentTarget.getBoundingClientRect();
                  setCardDrag({
                    id: it.id,
                    fromContentX: contentXOf(e.clientX),
                    clientX: e.clientX,
                    clientY: e.clientY,
                    grabX: e.clientX - r.left,
                    grabY: e.clientY - r.top,
                    dx: 0,
                    moved: false,
                  });
                }}
                onPointerMove={(e) => {
                  if (!cardDrag || cardDrag.id !== it.id) return;
                  const dx = contentXOf(e.clientX) - cardDrag.fromContentX;
                  const dy = e.clientY - cardDrag.clientY;
                  setCardDrag({
                    ...cardDrag,
                    clientX: e.clientX,
                    clientY: cardDrag.moved ? e.clientY : cardDrag.clientY,
                    dx,
                    moved:
                      cardDrag.moved || Math.abs(dx) > 4 || Math.abs(dy) > 4,
                  });
                }}
                onPointerUp={() => {
                  const was = cardDrag;
                  setCardDrag(null);
                  if (!was || was.id !== it.id) return;
                  if (!was.moved) {
                    onSelect(it.id);
                    return;
                  }
                  // Dropped where the slot was shown: before the card that follows it there, or after the last.
                  const rest = items.filter((x) => x.id !== it.id);
                  const center = (it.start + it.end) / 2 + was.dx / pps;
                  const at = rest.filter(
                    (o) => (o.start + o.end) / 2 < center,
                  ).length;
                  if (at === items.findIndex((x) => x.id === it.id)) return;
                  if (at < rest.length) onReorder?.(it.id, rest[at]!.id, false);
                  else if (rest.length)
                    onReorder?.(it.id, rest[rest.length - 1]!.id, true);
                }}
                onPointerCancel={() => setCardDrag(null)}
                className={cn(
                  "absolute flex cursor-grab touch-none flex-col overflow-hidden rounded-[3px] text-start outline-none select-none",
                  dragging?.id === it.id && "cursor-grabbing",
                )}
                style={{
                  ...clipBox("card", it.start, it.end - it.start),
                  ...follow(it.id),
                  ...(dropTarget === it.id
                    ? { outline: `2px dashed ${COLOR.meme}`, outlineOffset: 1 }
                    : {}),
                  background: "#22394A",
                  boxShadow: on
                    ? "0 0 0 2px #F2F2F2"
                    : `inset 0 0 0 1px ${COLOR.card}`,
                }}
              >
                <span
                  className="flex-1 bg-repeat-x"
                  style={{
                    backgroundImage: `url(/api/files/${card.fileId})`,
                    backgroundSize: "auto 100%",
                    opacity: 0.85,
                  }}
                />
                <span
                  className="truncate px-1 text-[9.5px] font-semibold text-white"
                  style={{ background: COLOR.card }}
                >
                  {i + 1}. @{card.username}
                </span>
              </button>
            );
          })}

          {/* A1: the voice, one clip per part read (numbered in play order, as the build reads them) */}
          {items.flatMap((it, i) => {
            const card = cardOf.get(it.id);
            if (!card) return [];
            const parts = partsOfCard(card);
            const before = items
              .slice(0, i)
              .reduce((n, o) => n + o.partStarts.length, 0);
            return it.partStarts.map((at, k) => {
              const end =
                k < it.partStarts.length - 1
                  ? it.partStarts[k + 1]! - timingFor(editStyle).partGap
                  : it.end - tailOf(card, editStyle);
              const box = clipBox("voice", at, Math.max(0.2, end - at));
              const bars = Math.max(3, Math.floor(box.width / 4));
              const who = voiceName?.(it.id, k);
              const slot = before + k;
              // Not read yet: the empty slot its voice will be dropped into.
              if (assembly && slot >= assembly.voices)
                return (
                  <span
                    key={`${it.id}-${k}`}
                    data-voice-slot={slot}
                    className="absolute rounded-[3px] border border-dashed"
                    style={{ ...box, borderColor: `${COLOR.voice}66` }}
                  />
                );
              return (
                <button
                  type="button"
                  key={`${it.id}-${k}`}
                  data-clip
                  data-voice-slot={slot}
                  title={`${who ? `${who} — ` : ""}${t("changeVoice")}
${parts[k] ?? ""}`}
                  onClick={() => onVoice?.(it.id, k)}
                  className="absolute flex cursor-pointer items-center gap-px overflow-hidden rounded-[3px] px-0.5 outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white"
                  style={{
                    ...box,
                    ...follow(it.id),
                    background: `${COLOR.voice}55`,
                    boxShadow: `inset 0 0 0 1px ${COLOR.voice}`,
                  }}
                >
                  {wave(`${it.id}${k}`, bars).map((v, j) => (
                    <span
                      key={j}
                      className="w-[2px] shrink-0 rounded-full"
                      style={{ height: `${v * 100}%`, background: COLOR.voice }}
                    />
                  ))}
                </button>
              );
            });
          })}

          {/* A2: the pops of the cards and the memes' sounds */}
          {pops &&
            items.flatMap((it) =>
              it.partStarts.map((at, k) => (
                <button
                  type="button"
                  key={`p${it.id}${k}`}
                  data-clip
                  title={`${t("pop")} — ${t("addSound")}`}
                  onClick={() => onSound?.(it.id)}
                  className="absolute cursor-pointer rounded-[2px] outline-none hover:brightness-150 focus-visible:ring-2 focus-visible:ring-white"
                  style={{
                    ...clipBox("sfx", at, 0.25),
                    ...follow(it.id),
                    // Wide enough to hit with the pointer, whatever the zoom.
                    minWidth: 6,
                    background: k === 0 ? COLOR.sfx : `${COLOR.sfx}99`,
                  }}
                />
              )),
            )}
          {memes
            .filter((m) => m.sound || m.video)
            .map((m, i) => (
              <button
                type="button"
                key={`ms${i}`}
                data-clip
                data-sound-clip
                title={`${m.name} — ${t("changeSound")}`}
                onClick={() => onSound?.(m.cardId)}
                className="absolute cursor-pointer truncate rounded-[2px] px-1 text-start text-[9px] leading-[22px] text-white outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white"
                style={{
                  ...clipBox("sfx", m.start, m.seconds),
                  ...follow(m.cardId),
                  background: `${COLOR.sfx}CC`,
                }}
              >
                ♪ {m.name}
              </button>
            ))}

          {cues.map((cue, i) => (
            <button
              type="button"
              key={`c${i}`}
              data-clip
              data-sound-clip
              title={`${cue.name} — ${t("changeSound")}`}
              onClick={() => onSound?.(cue.cardId)}
              className="absolute cursor-pointer truncate rounded-[2px] px-1 text-start text-[9px] leading-[22px] text-white outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white"
              style={{
                ...clipBox("sfx", cue.at, 1.2),
                ...follow(cue.cardId),
                background: `${COLOR.sfx}CC`,
              }}
            >
              ♪ {cue.name}
            </button>
          ))}

          {/* A3: the music under the whole video */}
          {music && (
            <span
              className="absolute truncate rounded-[3px] px-1.5 text-[9.5px] leading-[22px] text-white"
              style={{
                ...clipBox("music", 0, length),
                background: `${COLOR.music}AA`,
                boxShadow: `inset 0 0 0 1px ${COLOR.music}`,
              }}
            >
              ♫ {music}
            </span>
          )}

          {/* Track headers, pinned to the left */}
          <div
            className="sticky start-0 top-0 z-10 border-e border-[#333] bg-[#1E1E1E]"
            style={{ width: HEADER_W, height }}
          >
            <div style={{ height: RULER_H + 4 }} />
            {TRACKS.map((tr) => (
              <div
                key={tr.key}
                className="flex items-center gap-2 px-2 text-[10px]"
                style={{ height: tr.height, marginBottom: 3 }}
              >
                <span
                  className="rounded-[3px] px-1 font-semibold text-white"
                  style={{ background: COLOR[tr.key] }}
                >
                  {tr.code}
                </span>
                <span className="truncate text-[#D4D4D4]">
                  {t(`tracks.${tr.key}`)}
                </span>
              </div>
            ))}
          </div>

          {/* The lifted card, off the timeline under the pointer (drawn over the page) */}
          {dragging &&
            cardDrag &&
            (() => {
              const card = cardOf.get(dragging.id);
              if (!card) return null;
              const w = Math.min(
                280,
                Math.max(110, (dragging.end - dragging.start) * pps),
              );
              const h = TRACKS.find((tr) => tr.key === "card")!.height + 10;
              const hasMeme = memes.some((m) => m.cardId === dragging.id);
              const hasSound =
                cues.some((c) => c.cardId === dragging.id) ||
                memes.some(
                  (m) => m.cardId === dragging.id && (m.sound || m.video),
                );
              return createPortal(
                <div
                  aria-hidden
                  className="pointer-events-none fixed z-[9999] flex flex-col overflow-hidden rounded-md bg-[#22394A] shadow-[0_18px_40px_rgba(0,0,0,0.55)] ring-2 ring-[#F2F2F2]"
                  style={{
                    left: cardDrag.clientX - Math.min(cardDrag.grabX, w - 12),
                    top:
                      cardDrag.clientY - Math.min(cardDrag.grabY, h - 8) - 10,
                    width: w,
                    height: h,
                    transform: "rotate(-2deg) scale(1.06)",
                    transition: "transform 120ms ease-out",
                  }}
                >
                  <span
                    className="flex-1 bg-repeat-x"
                    style={{
                      backgroundImage: `url(/api/files/${card.fileId})`,
                      backgroundSize: "auto 100%",
                    }}
                  />
                  <span
                    className="flex items-center gap-1 truncate px-1.5 text-[10px] font-semibold text-white"
                    style={{ background: COLOR.card }}
                  >
                    <span className="truncate">@{card.username}</span>
                    {hasMeme && (
                      <span
                        className="ms-auto shrink-0 rounded-sm px-1 text-[9px]"
                        style={{ background: COLOR.meme }}
                      >
                        meme
                      </span>
                    )}
                    {hasSound && (
                      <span
                        className={cn(
                          "shrink-0 rounded-sm px-1 text-[9px]",
                          !hasMeme && "ms-auto",
                        )}
                        style={{ background: COLOR.sfx }}
                      >
                        ♪
                      </span>
                    )}
                  </span>
                </div>,
                document.body,
              );
            })()}

          {/* Where the dragged card will land: a dashed slot as long as the card, lit on every track */}
          {dragging && predicted.has(dragging.id) && (
            <>
              <span
                className="pointer-events-none absolute z-[5] rounded-[4px] bg-white/[0.04] transition-[left] duration-200 ease-out"
                style={{
                  left: x(predicted.get(dragging.id)!),
                  width: (dragging.end - dragging.start) * pps,
                  top: RULER_H,
                  height: height - RULER_H,
                }}
              />
              <span
                className="pointer-events-none absolute z-[6] rounded-[4px] border-2 border-dashed border-[#F2F2F2]/70 bg-[#58A9D6]/15 transition-[left] duration-200 ease-out"
                style={{
                  left: x(predicted.get(dragging.id)!),
                  width: (dragging.end - dragging.start) * pps - 1,
                  top: trackTop("card"),
                  height: TRACKS.find((tr) => tr.key === "card")!.height,
                }}
              />
            </>
          )}

          {/* Playhead */}
          <div
            className={cn(
              "pointer-events-none absolute top-0 z-20 w-px bg-[#4BA3FF]",
            )}
            style={{ left: x(head), height }}
          >
            <span
              className="absolute -top-px -left-[5px] h-2.5 w-[11px] bg-[#4BA3FF]"
              style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ZoomButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-6 cursor-pointer place-items-center rounded-[3px] text-[13px] text-[#D4D4D4] hover:bg-[#333] disabled:cursor-default disabled:opacity-40"
    >
      {children}
    </button>
  );
}
