import { useTranslations } from "@/i18n";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  GlassExpandIcon,
  GlassPauseIcon,
  GlassPlayIcon,
  GlassSpeakerIcon,
} from "./player-icons";

/**
 * Liquid Glass, the way iOS 26 draws its controls: a clear pane that blurs and deepens what is behind it, a thin bright
 * rim, a light catching its top edge and a soft shadow under it — so the bar floats over the picture without hiding it.
 */
export const GLASS =
  "relative isolate overflow-hidden border border-white/25 bg-white/[0.13] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-1px_1px_rgba(255,255,255,0.12),0_8px_22px_rgba(0,0,0,0.35)] backdrop-blur-[14px] backdrop-saturate-[1.8] before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-[linear-gradient(135deg,rgba(255,255,255,0.32)_0%,rgba(255,255,255,0.06)_38%,rgba(255,255,255,0)_55%,rgba(255,255,255,0.1)_100%)]";
/** A round button inside the bar. */
export const GLASS_BUTTON =
  "grid shrink-0 cursor-pointer place-items-center rounded-full text-white outline-none transition-[transform,background-color] duration-150 hover:bg-white/15 active:scale-90 focus-visible:ring-2 focus-visible:ring-white/70";

/** The bar goes away this long after it was opened while the video plays. */
const HIDE_AFTER_MS = 3000;

/**
 * A video player in iOS's Liquid Glass: one glass bar at the bottom — play/pause, the time, the bar to scrub, the time
 * left, sound and full screen. Nothing covers the picture until it is clicked: a click shows the bar (and starts a video
 * that never played), another click hides it, and while it plays the bar leaves by itself after a moment. It fills its box
 * (put it on a phone's screen).
 */
export function GlassVideoPlayer({
  src,
  autoPlay = true,
  className,
}: {
  src: string;
  autoPlay?: boolean;
  className?: string;
}) {
  const t = useTranslations("threadsVideo.player");
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [waiting, setWaiting] = useState(autoPlay);
  const [shown, setShown] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const hideTimer = useRef(0);

  /** Opens the bar; while the video plays it closes again by itself. */
  const show = useCallback(() => {
    setShown(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!video.current?.paused) setShown(false);
    }, HIDE_AFTER_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
    show();
  };
  const seekAt = (clientX: number) => {
    const el = video.current;
    const box = track.current?.getBoundingClientRect();
    if (!el || !box || !duration) return;
    const share = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    el.currentTime = share * duration;
    setTime(el.currentTime);
  };
  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    seekAt(e.clientX);
    show();
  };

  const progress = duration ? (time / duration) * 100 : 0;
  const visible = shown || scrubbing;
  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-black", className)}>
      <video
        ref={video}
        src={src}
        autoPlay={autoPlay}
        playsInline
        disablePictureInPicture
        onClick={() => {
          // A video that never played starts on the first click; otherwise a click opens or closes the bar.
          if (!started) {
            void video.current?.play().catch(() => undefined);
            show();
          } else if (visible) setShown(false);
          else show();
        }}
        onPlay={() => {
          setPlaying(true);
          setStarted(true);
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => !scrubbing && setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onWaiting={() => setWaiting(true)}
        onCanPlay={() => setWaiting(false)}
        onPlaying={() => setWaiting(false)}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        className="absolute inset-0 size-full cursor-pointer object-contain"
      />

      {waiting && (
        <span
          aria-hidden
          className="pointer-events-none absolute start-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-[3px] border-white/25 border-t-white"
        />
      )}

      {/* A soft shade under the bar so it reads on a white card */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-black/45 to-transparent transition-opacity duration-300",
          visible ? "opacity-100" : "opacity-0",
        )}
      />

      {/* The bar */}
      <div
        className={cn(
          GLASS,
          "absolute inset-x-2.5 bottom-4 flex items-center gap-1.5 rounded-full py-1.5 ps-1.5 pe-2 transition-[opacity,transform] duration-300",
          visible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0",
        )}
      >
        <button
          type="button"
          onClick={toggle}
          title={playing ? t("pause") : t("play")}
          aria-label={playing ? t("pause") : t("play")}
          className={cn(GLASS_BUTTON, "size-8 bg-white/15")}
        >
          {playing ? (
            <GlassPauseIcon className="size-4" />
          ) : (
            <GlassPlayIcon className="ms-px size-4" />
          )}
        </button>
        <span className="w-8 shrink-0 text-center text-[10.5px] font-semibold text-white/90 tabular-nums">
          {formatClock(Math.floor(time))}
        </span>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label={t("seek")}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onPointerDown={onTrackDown}
          onPointerMove={(e) => scrubbing && seekAt(e.clientX)}
          onPointerUp={() => setScrubbing(false)}
          onKeyDown={(e) => {
            const el = video.current;
            if (!el) return;
            if (e.key === "ArrowLeft")
              el.currentTime = Math.max(0, el.currentTime - 5);
            else if (e.key === "ArrowRight")
              el.currentTime = Math.min(el.duration || 0, el.currentTime + 5);
            show();
          }}
          className="relative flex h-6 min-w-0 flex-1 cursor-pointer items-center outline-none"
        >
          <span
            className={cn(
              "relative h-[4px] w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-150",
              scrubbing && "h-[8px]",
            )}
          >
            <span
              className="absolute inset-y-0 start-0 rounded-full bg-white"
              style={{ width: `${progress}%` }}
            />
          </span>
        </div>
        <span className="w-9 shrink-0 text-center text-[10.5px] font-semibold text-white/90 tabular-nums">
          -{formatClock(Math.max(0, Math.ceil(duration - time)))}
        </span>
        <button
          type="button"
          onClick={() => {
            if (video.current) video.current.muted = !video.current.muted;
            show();
          }}
          title={muted ? t("unmute") : t("mute")}
          aria-label={muted ? t("unmute") : t("mute")}
          className={cn(GLASS_BUTTON, "size-7")}
        >
          <GlassSpeakerIcon muted={muted} className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void video.current?.requestFullscreen?.()}
          title={t("fullscreen")}
          aria-label={t("fullscreen")}
          className={cn(GLASS_BUTTON, "size-7")}
        >
          <GlassExpandIcon className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
