import { useTranslations } from "@/i18n";
import { MusicIcon, PencilIcon } from "@/icons";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import type { LibraryAsset } from "@shared/types";
import {
  THREADS_MAX_BACKDROP_BLUR,
  THREADS_MAX_MUSIC_VOLUME,
  THREADS_MAX_VOICE_VOLUME,
  type ThreadsVideoSettings,
} from "@shared/threads-video";
import { claimSound } from "@/lib/sound-focus";
import { useCallback, useEffect, useRef, useState } from "react";
import { GLASS, GLASS_BUTTON } from "../glass-video-player";
import { GlassPauseIcon, GlassPlayIcon } from "../player-icons";
import { LibraryPicker, type PickerKind } from "./library-picker";

/** The preview's sounds (voice, music, pops, memes, the backdrop) play as one (`lib/sound-focus.ts`). */
export const PHONE_SOUND_GROUP = "threads-phone";

/**
 * The clock of the preview: the video played in the phone. `time` is null while the cards are being edited; Play starts
 * it from the beginning (or from where it was paused), the bar scrubs it, and it stops by itself at the end.
 */
export function usePreviewPlayer(total: number) {
  const [time, setTime] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const clock = useRef({ time: 0, at: 0 });

  // While it plays the preview owns the sound: another sound starting anywhere pauses it (`lib/sound-focus.ts`).
  useEffect(() => {
    if (!playing) return;
    return claimSound(PHONE_SOUND_GROUP, () => setPlaying(false));
  }, [playing]);
  useEffect(() => {
    if (!playing) return;
    clock.current.at = performance.now();
    let frame = 0;
    const loop = (now: number) => {
      const dt = (now - clock.current.at) / 1000;
      clock.current.at = now;
      const next = clock.current.time + dt;
      if (next >= total) {
        clock.current.time = 0;
        setTime(total - 0.01);
        setPlaying(false);
        return;
      }
      clock.current.time = next;
      setTime(next);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, total]);

  const play = useCallback(() => {
    // From the start when it has not begun or has just ended.
    const from = time === null || time >= total - 0.05 ? 0 : time;
    clock.current.time = from;
    setTime(from);
    setPlaying(true);
  }, [time, total]);
  const pause = useCallback(() => setPlaying(false), []);
  const stop = useCallback(() => {
    setPlaying(false);
    setTime(null);
  }, []);
  const seek = useCallback((to: number) => {
    clock.current.time = to;
    clock.current.at = performance.now();
    setTime(to);
  }, []);
  return { time, playing, play, pause, stop, seek };
}

/** The bar leaves this long after it was shown while the video plays. */
const HIDE_AFTER_MS = 3000;

/**
 * The player's bar on the phone's own screen, in the same Liquid Glass as the built video's player: play/pause, the time,
 * the bar to scrub, the length, and a way back to editing the cards. It sits at the bottom of the screen, under the
 * picture. While the cards are edited it stays (Play is there); while the video plays it leaves after a moment and a
 * click on the screen brings it back.
 */
export function PlayerOverlay({
  total,
  player,
}: {
  /** Length of the video in seconds. */
  total: number;
  player: ReturnType<typeof usePreviewPlayer>;
}) {
  const t = useTranslations("threadsVideo.make.cards.player");
  const { time, playing } = player;
  const shownTime = time ?? 0;
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const hideTimer = useRef(0);
  const show = useCallback(() => {
    setShown(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShown(false), HIDE_AFTER_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);
  // Playing starts the countdown; a pause keeps the bar.
  useEffect(() => {
    if (playing) show();
    else {
      window.clearTimeout(hideTimer.current);
      setShown(true);
    }
  }, [playing, show]);

  const seekAt = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    const share = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    if (time === null) player.play();
    player.seek(share * total);
  };
  const visible = shown || !playing || scrubbing;
  const progress = total ? (shownTime / total) * 100 : 0;
  return (
    <>
      {/* While it plays, a click anywhere on the screen shows or hides the bar */}
      {time !== null && (
        <button
          type="button"
          aria-label={t("controls")}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => (visible && playing ? setShown(false) : show())}
          className="absolute inset-0 z-10 cursor-pointer outline-none"
        />
      )}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={cn(
          GLASS,
          "absolute inset-x-2.5 bottom-3.5 z-20 flex items-center gap-1.5 rounded-full py-1.5 ps-1.5 pe-1.5 transition-[opacity,transform] duration-300",
          visible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0",
        )}
      >
        <button
          type="button"
          title={playing ? t("pause") : t("play")}
          aria-label={playing ? t("pause") : t("play")}
          onClick={() => {
            if (playing) player.pause();
            else player.play();
            show();
          }}
          className={cn(GLASS_BUTTON, "size-8 bg-white/15")}
        >
          {playing ? (
            <GlassPauseIcon className="size-4" />
          ) : (
            <GlassPlayIcon className="ms-px size-4" />
          )}
        </button>
        <span className="w-8 shrink-0 text-center text-[10.5px] font-semibold text-white/90 tabular-nums">
          {formatClock(Math.floor(shownTime))}
        </span>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label={t("seek")}
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(shownTime)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setScrubbing(true);
            seekAt(e.clientX);
          }}
          onPointerMove={(e) => scrubbing && seekAt(e.clientX)}
          onPointerUp={() => {
            setScrubbing(false);
            if (playing) show();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") player.seek(Math.max(0, shownTime - 5));
            else if (e.key === "ArrowRight")
              player.seek(Math.min(total - 0.05, shownTime + 5));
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
        <span className="w-8 shrink-0 text-center text-[10.5px] font-semibold text-white/90 tabular-nums">
          {formatClock(Math.round(total))}
        </span>
        {time !== null && (
          <button
            type="button"
            title={t("edit")}
            aria-label={t("edit")}
            onClick={player.stop}
            className={cn(GLASS_BUTTON, "size-7")}
          >
            <PencilIcon className="size-3.5" />
          </button>
        )}
      </div>
    </>
  );
}

/**
 * The backdrop (a clip of the "Video nền" folder, blurred) and the music under the voice (the "Nhạc nền" folder), picked
 * in the sidebar of the cards step: each shows what is picked (the clip's frame, the track's name) and opens its picker.
 */
export function BackdropSettings({
  settings,
  clips,
  tracks,
  onSettings,
  onLibraryAdded,
  onLibraryRemoved,
}: {
  settings: ThreadsVideoSettings;
  clips: LibraryAsset[] | null;
  tracks: LibraryAsset[] | null;
  onSettings: (patch: Partial<ThreadsVideoSettings>) => void;
  /** A file was put into a folder from a picker. */
  onLibraryAdded: (asset: LibraryAsset) => void;
  /** An item was deleted from the library from a picker. */
  onLibraryRemoved: (asset: LibraryAsset) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.player");
  const [picking, setPicking] = useState<PickerKind | null>(null);
  const clip = clips?.find((c) => c.fileId === settings.backgroundFileId);
  const track = tracks?.find((a) => a.fileId === settings.musicFileId);
  const row =
    "group flex w-full cursor-pointer items-center gap-3 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-2 text-start outline-none transition-colors hover:border-[#4A4A4A] hover:bg-[#202020] focus-visible:ring-2 focus-visible:ring-[#4BA3FF]";
  const caption =
    "text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase";
  return (
    <div className="flex flex-col gap-2">
      {/* The backdrop */}
      <button
        type="button"
        className={row}
        onClick={() => setPicking("background")}
      >
        <span className="relative h-14 w-8 shrink-0 overflow-hidden rounded-md bg-[radial-gradient(120%_60%_at_20%_80%,#1f6f5c_0%,transparent_60%),radial-gradient(90%_55%_at_85%_20%,#3b3f9c_0%,transparent_60%),linear-gradient(180deg,#141c2e,#0c1a1d)]">
          {clip && (
            <video
              src={`/api/files/${clip.fileId}#t=0.5`}
              muted
              playsInline
              preload="metadata"
              className="absolute inset-0 size-full object-cover"
            />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={caption}>{t("background")}</span>
          <span className="truncate text-[13px] text-[#E5E5E5]">
            {clip?.name ?? t("none")}
          </span>
        </span>
        <span className="shrink-0 rounded-md bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-[#B5B5B5] group-hover:text-white">
          {t("change")}
        </span>
      </button>
      {settings.backgroundFileId && (
        <label className="flex items-center gap-2 px-1">
          <span className={cn(caption, "w-14 shrink-0")}>{t("blur")}</span>
          <input
            type="range"
            min={0}
            max={THREADS_MAX_BACKDROP_BLUR}
            value={settings.backdropBlur}
            aria-label={t("blur")}
            onChange={(e) =>
              onSettings({ backdropBlur: Number(e.target.value) })
            }
            className="h-1 min-w-0 flex-1 cursor-pointer accent-[#4BA3FF]"
          />
          <span className="w-7 text-end text-[11px] text-[#4BA3FF] tabular-nums">
            {settings.backdropBlur > 0 ? settings.backdropBlur : t("blurOff")}
          </span>
        </label>
      )}

      {/* The music */}
      <button type="button" className={row} onClick={() => setPicking("music")}>
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-full",
            track
              ? "bg-[#4BA3FF]/15 text-[#4BA3FF]"
              : "bg-white/5 text-[#8A8A8A]",
          )}
        >
          <MusicIcon className="size-3.5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={caption}>{t("music")}</span>
          <span className="truncate text-[13px] text-[#E5E5E5]">
            {track?.name ?? t("none")}
          </span>
        </span>
        <span className="shrink-0 rounded-md bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-[#B5B5B5] group-hover:text-white">
          {t("change")}
        </span>
      </button>
      {settings.musicFileId && (
        <VolumeSlider
          label={t("musicVolume")}
          value={settings.musicVolume}
          max={THREADS_MAX_MUSIC_VOLUME}
          onChange={(musicVolume) => onSettings({ musicVolume })}
        />
      )}
      <VolumeSlider
        label={t("voiceVolume")}
        value={settings.voiceVolume}
        max={THREADS_MAX_VOICE_VOLUME}
        onChange={(voiceVolume) => onSettings({ voiceVolume })}
      />

      {picking && (
        <LibraryPicker
          kind={picking}
          open
          onOpenChange={(open) => !open && setPicking(null)}
          items={picking === "background" ? clips : tracks}
          value={
            picking === "background"
              ? settings.backgroundFileId
              : settings.musicFileId
          }
          onPick={(fileId) =>
            onSettings(
              picking === "background"
                ? { backgroundFileId: fileId }
                : { musicFileId: fileId },
            )
          }
          onUploaded={onLibraryAdded}
          onRemoved={onLibraryRemoved}
        />
      )}
    </div>
  );
}

/** How loud the music or the voice is, in percent of its usual level (100 = the usual mix). */
function VolumeSlider({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 px-1">
      <span className="w-14 shrink-0 text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={max}
        step={5}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(100)}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[#4BA3FF]"
      />
      <span className="w-9 text-end text-[11px] text-[#4BA3FF] tabular-nums">
        {value}%
      </span>
    </label>
  );
}
