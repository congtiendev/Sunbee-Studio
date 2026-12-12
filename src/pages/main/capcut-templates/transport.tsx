import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import {
  useRef,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  FPS,
  seekVideo,
  timecode,
  TIMECODE,
  useTransportKeys,
  useVideoClock,
} from "./clock";

export function TransportButton({
  label,
  onClick,
  strong,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  strong?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-white/[0.08]",
        strong ? "size-8 text-white" : "size-7 text-[#B5B5B5] hover:text-white",
        active && "text-[#4BA3FF] hover:text-[#4BA3FF]",
      )}
    >
      <svg
        viewBox="0 0 20 20"
        fill="currentColor"
        className={strong ? "size-[18px]" : "size-3.5"}
        aria-hidden
      >
        {children}
      </svg>
    </button>
  );
}

/**
 * The monitor's transport (under the frame, as in an editor): the current timecode, a scrub bar with the segment
 * edges marked, the playback buttons, loop, and the length.
 */
export function ViewerTransport({
  video,
  total,
  marks,
  loop,
  onLoop,
}: {
  video: RefObject<HTMLVideoElement | null>;
  total: number;
  /** Times (ms) marked on the scrub bar (segment edges). */
  marks: number[];
  /** Whether the video loops (the viewer owns it; the video element takes it as its `loop`). */
  loop: boolean;
  onLoop: (loop: boolean) => void;
}) {
  const t = useTranslations("capcutTemplates.timeline");
  const { now, playing } = useVideoClock(video);
  const bar = useRef<HTMLDivElement>(null);
  useTransportKeys(video);

  const seek = (ms: number) => seekVideo(video, ms, total);
  const msAt = (clientX: number) => {
    const el = bar.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * total;
  };
  const scrub = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      seek(msAt(e.clientX));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(msAt(e.clientX));
    },
  };
  const share = Math.min(1, now / Math.max(1, total));
  const step = (frames: number) => {
    video.current?.pause();
    seek(now + (frames * 1000) / FPS);
  };

  return (
    <div className="shrink-0 border-t border-[#262626] bg-[#161616] px-3 pt-2 pb-1.5">
      <div
        ref={bar}
        {...scrub}
        className="relative h-3 cursor-pointer"
        aria-label={t("scrub")}
      >
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#2E2E2E]" />
        <div
          className="absolute start-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#2D8CEB]"
          style={{ width: `${share * 100}%` }}
        />
        {marks.map((ms) => (
          <span
            key={ms}
            className="absolute top-0 h-3 w-px bg-[#5A5A5A]"
            style={{ insetInlineStart: `${(ms / Math.max(1, total)) * 100}%` }}
          />
        ))}
        <span
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#121212] bg-[#F5C518] rtl:translate-x-1/2"
          style={{ insetInlineStart: `${share * 100}%` }}
        />
      </div>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <span
          className={cn(
            "font-mono text-sm font-semibold tracking-wider tabular-nums",
            TIMECODE,
          )}
        >
          {timecode(now)}
        </span>
        <div className="flex items-center gap-0.5">
          <TransportButton label={t("toStart")} onClick={() => seek(0)}>
            <path d="M5 4h2v12H5zM16 4 8 10l8 6z" />
          </TransportButton>
          <TransportButton label={t("frameBack")} onClick={() => step(-1)}>
            <path d="M13 4 5 10l8 6zM15 4h2v12h-2z" />
          </TransportButton>
          <TransportButton
            label={playing ? t("pause") : t("play")}
            strong
            onClick={() => {
              const v = video.current;
              if (!v) return;
              if (v.paused) void v.play();
              else v.pause();
            }}
          >
            {playing ? (
              <path d="M6 4h3v12H6zM11 4h3v12h-3z" />
            ) : (
              <path d="M6 4l10 6-10 6z" />
            )}
          </TransportButton>
          <TransportButton label={t("frameForward")} onClick={() => step(1)}>
            <path d="M7 4l8 6-8 6zM3 4h2v12H3z" />
          </TransportButton>
          <TransportButton label={t("toEnd")} onClick={() => seek(total)}>
            <path d="M4 4l8 6-8 6zM13 4h2v12h-2z" />
          </TransportButton>
          <TransportButton
            label={t("loop")}
            active={loop}
            onClick={() => onLoop(!loop)}
          >
            <path d="M5 7h8V4.5L17 8l-4 3.5V9H6v2.5H4V8a1 1 0 0 1 1-1zm10 6H7v2.5L3 12l4-3.5V11h7V8.5h2V12a1 1 0 0 1-1 1z" />
          </TransportButton>
        </div>
        <span className="font-mono justify-self-end text-[11px] text-[#7A7A7A] tabular-nums">
          {timecode(total)}
        </span>
      </div>
    </div>
  );
}
