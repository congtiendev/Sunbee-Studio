import type { ElementFrame, ElementTiming } from "@shared/swarm-build";
import { swarmTextColor } from "@shared/swarm-motion";

const GUIDE = "#F24822";
const DRAFT = "#D9D9D9";
const CHECK = "#16A34A";
const FONT = `"Segoe UI", "Inter", system-ui, sans-serif`;

/** A hex colour with an alpha (0..1). */
const fade = (hex: string, alpha: number) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;

/**
 * One element at one moment, in canvas pixels (the stage is scaled as a whole). `unit` is one pixel of a 1280-wide
 * page: outlines 1, handles 6, badge text 10.5 — as thin as a design tool draws them. Everything about whoever builds
 * it (`agent`) is in their colour, like people working together in one design file: the dashed claim (with their
 * name, while their cursor is still on its way), the selection, the size badge.
 */
export function BuildElementView({
  timing,
  frame,
  unit,
  canvas,
  agent,
}: {
  timing: ElementTiming;
  frame: ElementFrame;
  unit: number;
  canvas: { width: number; height: number };
  agent: { name: string; color: string };
}) {
  const el = timing.element;
  const line = Math.max(1, unit);
  const ink = swarmTextColor(agent.color);
  const nameTag = (x: number, y: number) => (
    <div
      className="pointer-events-none absolute whitespace-nowrap"
      style={{
        left: x,
        top: y - unit * 15,
        background: agent.color,
        color: ink,
        font: `600 ${unit * 9}px ${FONT}`,
        lineHeight: 1.3,
        padding: `${unit * 1}px ${unit * 4}px`,
        borderRadius: `${unit * 3}px ${unit * 3}px ${unit * 3}px 0`,
      }}
    >
      {agent.name}
    </div>
  );

  if (!frame.visible) {
    // Taken, not started: a dashed outline of where it will go, and who took it.
    if (!frame.claimed) return null;
    return (
      <>
        <div
          className="pointer-events-none absolute"
          style={{
            left: el.x,
            top: el.y,
            width: el.w,
            height: el.h,
            border: `${line}px dashed ${fade(agent.color, 0.85)}`,
            background: fade(agent.color, 0.06),
            borderRadius: el.radius,
          }}
        />
        {nameTag(el.x, el.y)}
      </>
    );
  }

  const { box } = frame;
  const handle = unit * 6;
  const typedText = (el.text ?? "").slice(0, frame.typed);
  const dotted = `${line}px dotted ${fade(agent.color, 0.5)}`;
  return (
    <>
      {el.kind === "rect" && (
        <div
          className="absolute"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h, background: DRAFT, borderRadius: el.radius }}
        >
          <div
            className="absolute inset-0"
            style={{ background: el.fill, opacity: frame.filled, borderRadius: el.radius }}
          />
        </div>
      )}
      {el.kind === "image" && (
        <div
          className="absolute flex items-center justify-center overflow-hidden"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h, background: DRAFT }}
        >
          <PictureMark size={unit * 16} />
          {el.src && (
            <img
              src={el.src}
              alt=""
              className="absolute inset-0 size-full object-cover"
              style={{ opacity: frame.filled }}
            />
          )}
        </div>
      )}
      {el.kind === "text" && (
        <div
          className="absolute flex items-center whitespace-nowrap"
          style={{
            left: el.x,
            top: el.y,
            height: el.h,
            color: el.textColor,
            font: `${el.fontWeight ?? 600} ${el.fontPx}px ${FONT}`,
          }}
        >
          {typedText}
          {frame.caret && (
            <span
              className="inline-block"
              style={{ width: line * 1.5, height: (el.fontPx ?? 32) * 1.05, background: agent.color, marginInlineStart: line }}
            />
          )}
        </div>
      )}
      {frame.selected && frame.drawing && (
        <>
          {/* While it is dragged open: dotted lines from its edges out to the rulers. */}
          <div className="pointer-events-none absolute" style={{ left: box.x, top: 0, height: canvas.height, borderInlineStart: dotted }} />
          <div className="pointer-events-none absolute" style={{ left: 0, top: box.y, width: canvas.width, borderTop: dotted }} />
        </>
      )}
      {frame.selected && (
        <>
          <div
            className="pointer-events-none absolute"
            style={{ left: box.x, top: box.y, width: box.w, height: box.h, border: `${line}px solid ${agent.color}` }}
          />
          {[
            [box.x, box.y],
            [box.x + box.w, box.y],
            [box.x, box.y + box.h],
            [box.x + box.w, box.y + box.h],
          ].map(([hx, hy], i) => (
            <div
              key={i}
              className="pointer-events-none absolute"
              style={{
                left: hx! - handle / 2,
                top: hy! - handle / 2,
                width: handle,
                height: handle,
                background: "#ffffff",
                border: `${line}px solid ${agent.color}`,
              }}
            />
          ))}
          <div
            className="pointer-events-none absolute whitespace-nowrap"
            style={{
              left: box.x + box.w / 2,
              top: box.y + box.h + unit * 6,
              transform: "translateX(-50%)",
              background: agent.color,
              color: ink,
              font: `700 ${unit * 10}px ${FONT}`,
              lineHeight: 1.25,
              padding: `${unit * 1.5}px ${unit * 4}px`,
              borderRadius: unit * 2.5,
            }}
          >
            {Math.round(box.w / unit)} × {Math.round(box.h / unit)}
          </div>
        </>
      )}
      {frame.guides.map((g, i) => (
        <div
          key={`g${i}`}
          className="pointer-events-none absolute"
          style={{
            left: Math.min(g.x1, g.x2),
            top: Math.min(g.y1, g.y2),
            width: Math.max(line, Math.abs(g.x2 - g.x1)),
            height: Math.max(line, Math.abs(g.y2 - g.y1)),
            background: GUIDE,
          }}
        />
      ))}
      {frame.checked > 0 && (
        // The reviewer's tick, popping in on the top-right corner.
        <div
          className="pointer-events-none absolute flex items-center justify-center"
          style={{
            left: el.x + el.w - unit * 7,
            top: el.y - unit * 7,
            width: unit * 14,
            height: unit * 14,
            borderRadius: unit * 7,
            background: CHECK,
            boxShadow: `0 0 0 ${unit * 1.5}px #ffffff`,
            transform: `scale(${0.6 + 0.4 * frame.checked + 0.15 * Math.sin(Math.PI * frame.checked)})`,
            opacity: frame.checked,
          }}
        >
          <svg width={unit * 9} height={unit * 9} viewBox="0 0 12 12" fill="none" aria-hidden>
            <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </>
  );
}

/** The grey "picture goes here" mark of an empty picture box. */
function PictureMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="2" stroke="#8A8A8A" strokeWidth="1.5" />
      <circle cx="9" cy="10" r="1.8" stroke="#8A8A8A" strokeWidth="1.5" />
      <path d="M4 18l5-5 4 4 3-3 4 4" stroke="#8A8A8A" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
