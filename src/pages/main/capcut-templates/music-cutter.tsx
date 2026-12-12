import { useTranslations } from "@/i18n";
import { PlayIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";

/** Peaks asked for the whole song (the server's finest). */
const PEAKS = 1200;
/** The window's share of the strip's width (the waveform outside it shows what comes before and after). */
const WINDOW_SHARE = 0.6;
/** One bar every this many px of waveform. */
const BAR_PX = 3;

const tenth = (s: number) => Math.round(s * 10) / 10;
const clock = (s: number) => {
  const whole = Math.max(0, s);
  const m = Math.floor(whole / 60);
  const sec = whole - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
};

/** The loudest of the song's peaks in each of `bars` equal shares of it. */
function barsOf(peaks: number[], bars: number): number[] {
  if (!peaks.length) return Array.from({ length: bars }, () => 0.1);
  return Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * peaks.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars));
    let max = 0;
    for (let j = from; j < to && j < peaks.length; j++)
      max = Math.max(max, peaks[j]!);
    return max;
  });
}

/**
 * "Cắt nhạc" as CapCut and TikTok pick a song's part (8/12/2026, the user: "CapCut doesn't do it like that"): a window as
 * long as the clip stays still in the middle, and the song's waveform is dragged under it (or scrolled with the wheel)
 * until the part wanted sits inside — what is in the window plays; the length is the clip's own (the length field). The
 * part is heard from its start with a playhead and stops at its end. The server lays the video's start on the nearest
 * bar (`planSong`).
 */
export function MusicCutter({
  fileId,
  duration,
  start,
  seconds,
  disabled,
  onChange,
}: {
  fileId: string;
  /** The song's length (s). */
  duration: number;
  start: number;
  /** The clip's length (s): the window's. */
  seconds: number;
  disabled?: boolean;
  onChange: (start: number) => void;
}) {
  const t = useTranslations("capcutTemplates.auto.cut");
  const strip = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [width, setWidth] = useState(300);

  useEffect(() => {
    let active = true;
    apiClient.documents
      .waveform(fileId, PEAKS)
      .then((list) => active && setPeaks(list))
      .catch(() => active && setPeaks([]));
    return () => {
      active = false;
    };
  }, [fileId]);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const fit = () => setWidth(el.clientWidth || 300);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const stop = () => {
    audio.current?.pause();
    setPlaying(false);
  };
  useEffect(() => () => audio.current?.pause(), []);

  const length = Math.min(seconds, duration);
  const end = start + length;
  // The window: in the middle, a fixed share of the strip (the whole strip when the clip is the whole song).
  const whole = length >= duration - 0.05;
  const windowPx = whole ? width : width * WINDOW_SHARE;
  const windowLeft = (width - windowPx) / 2;
  const pxPerSecond = windowPx / length;
  const songPx = duration * pxPerSecond;
  const shift = windowLeft - start * pxPerSecond;
  const bars = barsOf(peaks ?? [], Math.max(10, Math.round(songPx / BAR_PX)));

  // The playhead walks through the window; the part ends where the window ends.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const a = audio.current;
      if (a) {
        if (a.currentTime >= end) {
          a.pause();
          setPlaying(false);
          return;
        }
        if (head.current)
          head.current.style.left = `${windowLeft + (a.currentTime - start) * pxPerSecond}px`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, start, end, windowLeft, pxPerSecond]);

  const play = () => {
    if (playing) return stop();
    let a = audio.current;
    if (!a) {
      a = new Audio(apiClient.documents.fileUrl(fileId));
      // Paused by another sound starting (`lib/sound-focus.ts`), or at the part's end.
      a.addEventListener("pause", () => setPlaying(false));
    }
    audio.current = a;
    a.currentTime = start;
    void a.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  };

  const moveTo = (next: number) =>
    onChange(
      tenth(Math.min(Math.max(0, next), Math.max(0, duration - length))),
    );

  // Dragging the waveform: left = later in the song.
  const grab = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || whole) return;
    e.preventDefault();
    stop();
    drag.current = { x: e.clientX, start };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    moveTo(d.start - (e.clientX - d.x) / pxPerSecond);
  };
  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const wheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (disabled || whole) return;
    const px = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!px) return;
    stop();
    moveTo(start + px / pxPerSecond);
  };

  return (
    <div className="mt-2.5 rounded-xl border border-white/10 bg-black/30 p-3">
      <div className="mb-3 flex items-center gap-2.5">
        <button
          type="button"
          onClick={play}
          disabled={disabled}
          aria-label={playing ? t("stop") : t("play")}
          className={cn(
            "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-40",
            playing
              ? "bg-cyan-400 text-black"
              : "bg-white/10 text-white hover:bg-white/20",
          )}
        >
          {playing ? (
            <span className="size-2.5 rounded-sm bg-current" />
          ) : (
            <PlayIcon className="size-3.5" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#EDEDED] tabular-nums">
            {t("startAt", { time: clock(start) })}
          </p>
          <p className="text-[10px] text-[#8A8A8A] tabular-nums">
            {t("clip", { length: Math.round(length) })} · {clock(start)} →{" "}
            {clock(end)}
          </p>
        </div>
      </div>

      {/* The song under a still window: dragged (or scrolled) until the part wanted is inside */}
      <div
        ref={strip}
        data-cut="strip"
        role="slider"
        aria-label={t("drag")}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration - length)}
        aria-valuenow={Math.round(start)}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") moveTo(start - 1);
          if (e.key === "ArrowRight") moveTo(start + 1);
        }}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={wheel}
        className={cn(
          "relative h-16 touch-none overflow-hidden rounded-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-cyan-400/50",
          disabled
            ? "cursor-not-allowed opacity-60"
            : whole
              ? "cursor-default"
              : "cursor-grab active:cursor-grabbing",
          peaks === null && "animate-pulse",
        )}
      >
        <div
          className="absolute inset-y-0 flex items-center gap-px"
          style={{
            left: 0,
            width: songPx,
            transform: `translateX(${shift}px)`,
          }}
        >
          {bars.map((p, i) => {
            const at = ((i + 0.5) / bars.length) * duration;
            const inside = at >= start && at <= end;
            return (
              <span
                key={i}
                className={cn(
                  "min-w-px flex-1 rounded-full",
                  inside
                    ? "bg-gradient-to-t from-cyan-400 to-violet-400"
                    : "bg-white/20",
                )}
                style={{ height: `${Math.max(0.1, p) * 100}%` }}
              />
            );
          })}
        </div>
        {/* The still window */}
        <span
          className="pointer-events-none absolute inset-y-0 rounded-lg border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
          style={{ left: windowLeft, width: windowPx }}
        />
        {playing ? (
          <span
            ref={head}
            className="pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-white shadow-[0_0_6px_white]"
            style={{ left: windowLeft }}
          />
        ) : null}
      </div>
      <p className="mt-2 text-center text-[10px] text-[#8A8A8A]">
        {whole ? t("wholeSong") : t("drag")}
      </p>
    </div>
  );
}
