import type { OverlayLook } from "@shared/film-overlays";
import type { Timeline } from "@shared/timeline";
import { useRef } from "react";

/**
 * The box of the overlay picked, drawn over the monitor (CapCut's preview handles): drag it to move the picture, drag
 * its corner to resize it. Laid in a frame of the film's own shape, as the monitor lays the picture.
 */
export function OverlayBox({
  timeline,
  image,
  look,
  onChange,
  title,
}: {
  timeline: Timeline;
  image: { width: number; height: number };
  look: OverlayLook;
  onChange: (patch: Partial<OverlayLook>) => void;
  title: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const { width: cw, height: ch } = timeline.canvas;
  if (!image.width || !image.height) return null;
  const fit = Math.min(cw / image.width, ch / image.height);
  const w = ((image.width * fit * look.scale) / cw) * 100;
  const h = ((image.height * fit * look.scale) / ch) * 100;
  const left = ((look.x + 1) / 2) * 100 - w / 2;
  const top = ((look.y + 1) / 2) * 100 - h / 2;

  /** Follows the pointer from a press until it is let go: `move` gets the distance in shares of the frame. */
  const follow = (e: React.PointerEvent, move: (dx: number, dy: number) => void) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const onMove = (ev: PointerEvent) => move((ev.clientX - x0) / rect.width, (ev.clientY - y0) / rect.height);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const startMove = (e: React.PointerEvent) => {
    const { x, y } = look;
    follow(e, (dx, dy) => onChange({ x: Math.round((x + dx * 2) * 1000) / 1000, y: Math.round((y + dy * 2) * 1000) / 1000 }));
  };
  // The corner away from the centre: the picture grows about its centre as the corner is pulled out.
  const startResize = (e: React.PointerEvent) => {
    const { scale } = look;
    const half = w / 200;
    follow(e, (dx) => onChange({ scale: Math.round(Math.max(0.05, scale * ((half + dx) / half)) * 1000) / 1000 }));
  };

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div ref={frame} className="relative h-full max-w-full" style={{ aspectRatio: `${cw} / ${ch}` }}>
        <div
          title={title}
          onPointerDown={startMove}
          className="pointer-events-auto absolute cursor-move border border-[#4BA3FF] shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
          style={{ left: `${left}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }}
        >
          <span onPointerDown={startResize} className="absolute -end-1.5 -bottom-1.5 size-3 cursor-nwse-resize rounded-full border border-white bg-[#4BA3FF]" />
        </div>
      </div>
    </div>
  );
}
