import { useEffect, useRef } from "react";

/** The CapCut export's own video element, put in the monitor (it is made once by the player and only moved here). */
export function ExportScreen({ video }: { video: HTMLVideoElement }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.appendChild(video);
    return () => {
      if (video.parentElement === el) el.removeChild(video);
    };
  }, [video]);
  return <div ref={host} className="absolute inset-0 bg-black" />;
}

/** Which source the monitor plays — a small tag in its corner that switches it. */
export function SourceTag({
  label,
  title,
  stale,
  disabled,
  onClick,
}: {
  label: string;
  title: string;
  /** The export is older than the build. */
  stale: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="absolute end-1.5 top-1.5 flex cursor-pointer items-center gap-1 rounded-[3px] bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold text-[#E5E5E5] hover:bg-black/85 disabled:cursor-default disabled:opacity-60"
    >
      {stale && <span className="size-1.5 rounded-full bg-[#F5B83D]" />}
      {label}
    </button>
  );
}
