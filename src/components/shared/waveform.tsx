import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { useEffect, useRef, useState, type MouseEvent } from "react";

/** Bars a row's waveform is drawn with. */
const BARS = 72;
/** The shortest bar (share of the height), so silence still shows a line. */
const FLOOR = 0.08;

/** Waveforms asked once per file while the page is open. */
const known = new Map<string, Promise<number[]>>();
const waveformOf = (fileId: string) => {
  let job = known.get(fileId);
  if (!job) {
    job = apiClient.documents
      .waveform(fileId, BARS)
      .catch(() => [] as number[]);
    known.set(fileId, job);
  }
  return job;
};

/**
 * A sound's waveform as bars (8/12/2026, the user: "the music items should show their sound waves"): asked from the
 * server (`GET /api/files/:id/waveform`, measured once with ffmpeg) only when the row comes into view. While the sound
 * plays, the part already heard is coloured — `progress` is read every frame, nothing re-renders — and a click on the
 * bars jumps there (`onSeek`, a share 0–1).
 */
export function Waveform({
  fileId,
  progress,
  onSeek,
  className,
}: {
  fileId: string;
  /** How far the sound has played (0–1), when it is the one playing. */
  progress?: () => number;
  onSeek?: (fraction: number) => void;
  className?: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const played = useRef<HTMLSpanElement>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let active = true;
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        void waveformOf(fileId).then((list) => active && setPeaks(list));
      },
      { rootMargin: "200px" },
    );
    watch.observe(el);
    return () => {
      active = false;
      watch.disconnect();
    };
  }, [fileId]);

  useEffect(() => {
    if (!progress) return;
    let frame = 0;
    const tick = () => {
      if (played.current)
        played.current.style.clipPath = `inset(0 ${(1 - progress()) * 100}% 0 0)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  const seek = (e: MouseEvent<HTMLSpanElement>) => {
    if (!onSeek) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const share = (e.clientX - rect.left) / rect.width;
    onSeek(Math.min(1, Math.max(0, share)));
  };

  const bars = (tone: string) =>
    (peaks?.length ? peaks : Array.from({ length: BARS }, () => 0)).map(
      (p, i) => (
        <span
          key={i}
          className={cn("min-w-px flex-1 rounded-full", tone)}
          style={{ height: `${Math.max(FLOOR, p) * 100}%` }}
        />
      ),
    );

  return (
    <span
      ref={box}
      aria-hidden
      onClick={onSeek ? seek : undefined}
      className={cn(
        "relative block h-5 w-full",
        onSeek && "cursor-pointer",
        peaks === null && "animate-pulse",
        className,
      )}
    >
      <span className="absolute inset-0 flex items-center gap-[2px]">
        {bars("bg-gray-300 dark:bg-white/15")}
      </span>
      {progress ? (
        <span
          ref={played}
          className="absolute inset-0 flex items-center gap-[2px]"
          style={{ clipPath: "inset(0 100% 0 0)" }}
        >
          {bars("bg-brand-500 dark:bg-brand-400")}
        </span>
      ) : null}
    </span>
  );
}
