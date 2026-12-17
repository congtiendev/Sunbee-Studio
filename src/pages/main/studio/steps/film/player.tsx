import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils/cn";
import {
  BackGlyph,
  CaptionsGlyph,
  ExitFullscreenGlyph,
  ForwardGlyph,
  FullscreenGlyph,
  MutedGlyph,
  PauseGlyph,
  PipGlyph,
  PlayGlyph,
  VolumeGlyph,
} from "./icons";

/** One scene on the progress bar. */
export interface Chapter {
  label: string;
  startMs: number;
}
export interface PreviewShot {
  startMs: number;
  still: string;
}

/** Words shown over the picture while their time lasts. */
export interface Caption {
  startMs: number;
  durationMs: number;
  text: string;
}

const STEP_S = 5;
const LONG_STEP_S = 10;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HIDE_AFTER_MS = 2500;

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
const lastAt = <T extends { startMs: number }>(list: T[], ms: number) =>
  [...list].reverse().find((x) => x.startMs <= ms) ?? list[0];

function ControlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full outline-hidden hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white"
    >
      {children}
    </button>
  );
}

/** Keys the player answers to when nothing that takes typing has the focus. */
function keysAreTaken(target: EventTarget | null) {
  if (document.querySelector('[role="dialog"]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.isContentEditable ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  )
    return true;
  return target instanceof HTMLInputElement && target.type !== "range";
}

/**
 * The film's own player, controlled like YouTube's: scenes as chapters on the bar, a picture of the moment under the
 * pointer, and the keyboard (space play/pause, ← → or < > to seek, J L ±10 s, M mute, F full screen,
 * C words on/off).
 */
export default function Player({
  videoRef,
  src,
  chapters,
  shots,
  captions,
  captionsOn,
  onToggleCaptions,
  onTime,
  portrait = false,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  src: string;
  chapters: Chapter[];
  shots: PreviewShot[];
  /** Empty when the film has none of its own (its words are drawn in the picture, or it has none). */
  captions: Caption[];
  captionsOn: boolean;
  onToggleCaptions: () => void;
  onTime: (ms: number) => void;
  /** A tall film shown on a phone's screen: the player fills its parent and keeps only the controls that fit. */
  portrait?: boolean;
}) {
  const t = useTranslations("videoStudio.filmViewer.player");
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number>(undefined);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [active, setActive] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [flash, setFlash] = useState<{
    key: number;
    content: ReactNode;
  } | null>(null);

  const wake = useCallback(() => {
    setActive(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(
      () => setActive(false),
      HIDE_AFTER_MS,
    );
  }, []);

  const show = useCallback(
    (content: ReactNode) =>
      setFlash((f) => ({ key: (f?.key ?? 0) + 1, content })),
    [],
  );

  const toggle = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
      show(<PlayGlyph className="size-8" />);
    } else {
      video.pause();
      show(<PauseGlyph className="size-8" />);
    }
  }, [videoRef, show]);

  const seek = useCallback(
    (to: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = clamp(to, video.duration);
      setTime(video.currentTime);
      onTime(video.currentTime * 1000);
    },
    [videoRef, onTime],
  );

  const skip = useCallback(
    (by: number) => {
      seek((videoRef.current?.currentTime ?? 0) + by);
      show(
        <span className="text-sm font-semibold tabular-nums">
          {by > 0 ? `+${by}` : by}s
        </span>,
      );
      wake();
    },
    [videoRef, seek, show, wake],
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (video) video.muted = !video.muted;
  }, [videoRef]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || keysAreTaken(e.target)) return;
      const inRange = e.target instanceof HTMLInputElement;
      const video = videoRef.current;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === " " || key === "k") {
        if (!e.repeat) toggle();
      } else if (
        !inRange &&
        (key === "ArrowLeft" || key === "<" || key === ",")
      )
        skip(-STEP_S);
      else if (!inRange && (key === "ArrowRight" || key === ">" || key === "."))
        skip(STEP_S);
      else if (key === "j") skip(-LONG_STEP_S);
      else if (key === "l") skip(LONG_STEP_S);
      else if (key === "m") toggleMute();
      else if (key === "f") toggleFullscreen();
      else if (key === "c") onToggleCaptions();
      // Up and down scroll the page, except when the player has the focus (or fills the screen).
      else if (
        video &&
        !inRange &&
        (key === "ArrowUp" || key === "ArrowDown") &&
        box.current?.contains(document.activeElement)
      ) {
        video.volume = clamp(
          video.volume + (key === "ArrowUp" ? 0.05 : -0.05),
          1,
        );
        video.muted = false;
      } else return;
      e.preventDefault();
      wake();
    };
    // A focused button is pressed when space is let go: that would undo the toggle.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " " && !keysAreTaken(e.target)) e.preventDefault();
    };
    const onFullscreen = () =>
      setFullscreen(document.fullscreenElement === box.current);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [
    videoRef,
    toggle,
    skip,
    toggleMute,
    toggleFullscreen,
    onToggleCaptions,
    wake,
  ]);

  // `timeupdate` comes four times a second: the bar would jump.
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() {
      setTime(videoRef.current?.currentTime ?? 0);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, videoRef]);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const timeAt = (clientX: number) => {
    const rect = bar.current!.getBoundingClientRect();
    return clamp((clientX - rect.left) / rect.width, 1) * duration;
  };

  const shownControls = !playing || active || scrubbing || speedOpen;
  const chapter = chapters.length
    ? lastAt(chapters, time * 1000 + 50)
    : undefined;
  const spans = chapters.map((c, i) => ({
    from: i === 0 ? 0 : c.startMs / 1000,
    to: i + 1 < chapters.length ? chapters[i + 1].startMs / 1000 : duration,
  }));
  if (spans.length === 0) spans.push({ from: 0, to: duration });
  const share = (at: number, span: { from: number; to: number }) =>
    `${clamp((at - span.from) / Math.max(span.to - span.from, 0.001), 1) * 100}%`;
  const caption = captionsOn
    ? captions.find(
        (c) =>
          time * 1000 >= c.startMs && time * 1000 < c.startMs + c.durationMs,
      )
    : undefined;
  const preview =
    hover !== null && shots.length ? lastAt(shots, hover * 1000) : undefined;

  return (
    <div
      ref={box}
      dir="ltr"
      tabIndex={-1}
      onPointerMove={wake}
      onPointerLeave={() => playing && setActive(false)}
      className={cn(
        "@container overflow-hidden bg-black outline-hidden select-none [&:fullscreen]:aspect-auto [&:fullscreen]:max-h-none [&:fullscreen]:rounded-none",
        portrait
          ? "absolute inset-0"
          : "relative aspect-video max-h-[calc(100dvh-14rem)] w-full rounded-xl",
        !shownControls && "cursor-none",
      )}
    >
      <video
        ref={videoRef as Ref<HTMLVideoElement>}
        className="size-full object-contain"
        src={src}
        preload="metadata"
        onClick={() => {
          toggle();
          box.current?.focus({ preventScroll: true });
        }}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true);
          wake();
        }}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime);
          onTime(e.currentTarget.currentTime * 1000);
        }}
        onProgress={(e) => {
          const { buffered: ranges, currentTime } = e.currentTarget;
          for (let i = 0; i < ranges.length; i++)
            if (ranges.start(i) <= currentTime && ranges.end(i) >= currentTime)
              setBuffered(ranges.end(i));
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
      />

      {caption && (
        <p
          className={cn(
            "pointer-events-none absolute inset-x-0 px-[4cqw] text-center text-[clamp(13px,2.4cqw,40px)] leading-snug font-medium text-white transition-[bottom] duration-200",
            shownControls
              ? portrait
                ? "bottom-28"
                : "bottom-20"
              : portrait
                ? "bottom-[12%]"
                : "bottom-[4%]",
          )}
        >
          <span className="rounded bg-black/70 box-decoration-clone px-2 py-0.5 whitespace-pre-line">
            {caption.text}
          </span>
        </p>
      )}

      {flash && (
        <div
          key={flash.key}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          onAnimationEnd={() => setFlash(null)}
        >
          <span className="flex size-18 animate-out items-center justify-center rounded-full bg-black/60 text-white delay-200 duration-500 fade-out-0 fill-mode-forwards zoom-out-125">
            {flash.content}
          </span>
        </div>
      )}

      <div
        className={cn(
          "absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/45 to-transparent text-white transition-opacity duration-200",
          portrait ? "px-2.5 pt-12 pb-5" : "px-3 pt-10 pb-1.5",
          !shownControls && "pointer-events-none opacity-0",
        )}
      >
        <div
          ref={bar}
          role="slider"
          tabIndex={0}
          aria-label={t("seek")}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={`${clock(time)} / ${clock(duration)}`}
          className="group/bar relative flex h-4 cursor-pointer touch-none items-center gap-0.5 outline-hidden"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setScrubbing(true);
            seek(timeAt(e.clientX));
          }}
          onPointerMove={(e) => {
            const at = timeAt(e.clientX);
            setHover(at);
            if (scrubbing) seek(at);
          }}
          onPointerUp={() => setScrubbing(false)}
          onPointerCancel={() => setScrubbing(false)}
          onPointerLeave={() => setHover(null)}
        >
          {spans.map((span) => (
            <span
              key={span.from}
              style={{ flexGrow: Math.max(span.to - span.from, 0.001) }}
              className={cn(
                "relative h-1 basis-0 overflow-hidden rounded-full bg-white/25 transition-[height] group-hover/bar:h-1.5 group-focus-visible/bar:h-1.5",
                hover !== null &&
                  hover >= span.from &&
                  hover < span.to &&
                  "group-hover/bar:h-2.5",
              )}
            >
              <span
                className="absolute inset-y-0 left-0 bg-white/30"
                style={{ width: share(buffered, span) }}
              />
              {hover !== null && (
                <span
                  className="absolute inset-y-0 left-0 bg-white/35"
                  style={{ width: share(hover, span) }}
                />
              )}
              <span
                className="absolute inset-y-0 left-0 bg-brand-500"
                style={{ width: share(time, span) }}
              />
            </span>
          ))}
          <span
            className={cn(
              "pointer-events-none absolute size-3.5 -translate-x-1/2 rounded-full bg-brand-500 opacity-0 transition-opacity group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100",
              scrubbing && "opacity-100",
            )}
            style={{ left: `${duration ? (time / duration) * 100 : 0}%` }}
          />
          {hover !== null && duration > 0 && (
            <span
              className={cn(
                "pointer-events-none absolute bottom-6 flex -translate-x-1/2 flex-col items-center gap-1",
                portrait ? "w-24" : "w-44",
              )}
              style={{
                left: portrait
                  ? `clamp(3rem, ${(hover / duration) * 100}%, calc(100% - 3rem))`
                  : `clamp(5.5rem, ${(hover / duration) * 100}%, calc(100% - 5.5rem))`,
              }}
            >
              {preview && (
                <img
                  src={preview.still}
                  alt=""
                  className={cn(
                    "w-full rounded-lg border-2 border-white object-cover",
                    portrait ? "aspect-[9/16]" : "aspect-video",
                  )}
                />
              )}
              <span className="rounded-md bg-black/80 px-2 py-0.5 text-xs whitespace-nowrap tabular-nums">
                {chapters.length > 0 &&
                  `${lastAt(chapters, hover * 1000).label} · `}
                {clock(hover)}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <ControlButton label={t(playing ? "pause" : "play")} onClick={toggle}>
            {playing ? (
              <PauseGlyph className="size-6" />
            ) : (
              <PlayGlyph className="size-6" />
            )}
          </ControlButton>
          {!portrait && (
            <>
              <ControlButton
                label={t("back", { n: STEP_S })}
                onClick={() => skip(-STEP_S)}
              >
                <BackGlyph className="size-5" />
              </ControlButton>
              <ControlButton
                label={t("forward", { n: STEP_S })}
                onClick={() => skip(STEP_S)}
              >
                <ForwardGlyph className="size-5" />
              </ControlButton>
            </>
          )}
          <div className="group/volume flex items-center">
            <ControlButton
              label={t(muted ? "unmute" : "mute")}
              onClick={toggleMute}
            >
              {muted || volume === 0 ? (
                <MutedGlyph className="size-5" />
              ) : (
                <VolumeGlyph className="size-5" />
              )}
            </ControlButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label={t("volume")}
              onChange={(e) => {
                const video = videoRef.current;
                if (!video) return;
                video.volume = Number(e.target.value);
                video.muted = false;
              }}
              className={cn(
                "h-1 w-0 cursor-pointer accent-white opacity-0 transition-all group-focus-within/volume:opacity-100 group-hover/volume:opacity-100",
                portrait
                  ? "group-focus-within/volume:w-14 group-hover/volume:w-14"
                  : "group-focus-within/volume:w-20 group-hover/volume:w-20",
              )}
            />
          </div>
          <span
            className={cn(
              "shrink-0 tabular-nums",
              portrait ? "ms-1 text-[11px]" : "ms-2 text-xs",
            )}
          >
            {clock(time)} / {clock(duration)}
          </span>
          <span className="ms-2 min-w-0 flex-1 truncate text-xs text-white/75">
            {!portrait && chapter && `• ${chapter.label}`}
          </span>

          {captions.length > 0 && (
            <button
              type="button"
              onClick={onToggleCaptions}
              title={t(captionsOn ? "captionsOff" : "captionsOn")}
              aria-label={t(captionsOn ? "captionsOff" : "captionsOn")}
              aria-pressed={captionsOn}
              className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full outline-hidden hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white"
            >
              <CaptionsGlyph className="size-5" />
              {captionsOn && (
                <span className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-brand-500" />
              )}
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSpeedOpen((open) => !open)}
              title={t("speed")}
              aria-label={t("speed")}
              aria-expanded={speedOpen}
              className="h-9 min-w-11 cursor-pointer rounded-full px-2 text-xs font-semibold tabular-nums outline-hidden hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white"
            >
              {speed}x
            </button>
            {speedOpen && (
              <div className="absolute right-0 bottom-11 w-20 rounded-lg bg-black/90 p-1">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      if (videoRef.current) videoRef.current.playbackRate = s;
                      setSpeedOpen(false);
                    }}
                    className={cn(
                      "block w-full cursor-pointer rounded-md px-2 py-1 text-start text-xs tabular-nums hover:bg-white/15",
                      s === speed && "text-brand-400",
                    )}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            )}
          </div>
          {!portrait && document.pictureInPictureEnabled && (
            <ControlButton
              label={t("pip")}
              onClick={() =>
                void (document.pictureInPictureElement
                  ? document.exitPictureInPicture()
                  : videoRef.current?.requestPictureInPicture())
              }
            >
              <PipGlyph className="size-5" />
            </ControlButton>
          )}
          <ControlButton
            label={t(fullscreen ? "exitFullscreen" : "fullscreen")}
            onClick={toggleFullscreen}
          >
            {fullscreen ? (
              <ExitFullscreenGlyph className="size-5" />
            ) : (
              <FullscreenGlyph className="size-5" />
            )}
          </ControlButton>
        </div>
      </div>
    </div>
  );
}
