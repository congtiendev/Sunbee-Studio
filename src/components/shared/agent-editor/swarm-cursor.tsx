import type { CursorShape } from "@shared/swarm-build";
import {
  SWARM_ARROW,
  swarmCursorLayout,
  swarmTextColor,
} from "@shared/swarm-motion";

/**
 * One cursor of the swarm, placed by its hot spot at (`x`, `y`) in canvas pixels: the arrow (turned about its tip),
 * a crosshair while drawing a box, an I-beam while typing — each in its colour with a white edge. The name tag (as
 * the builder's PNG draws it, `swarmCursorLayout`) only when `showName`.
 */
export function SwarmCursor({
  name,
  color,
  arrowPx,
  x,
  y,
  opacity = 1,
  rotation = 0,
  shape = "arrow",
  press = 0,
  showName = false,
  label,
}: {
  name: string;
  color: string;
  arrowPx: number;
  x: number;
  y: number;
  opacity?: number;
  rotation?: number;
  shape?: CursorShape;
  press?: number;
  showName?: boolean;
  /** A tag beside it with who it is and what it is doing ("Lan · Bố cục"); replaces the plain name tag. */
  label?: string;
}) {
  const l = swarmCursorLayout(name, arrowPx);
  const shadow = `drop-shadow(0 ${0.4 * l.unit}px ${1.3 * l.unit}px rgba(0,0,0,0.32))`;
  const squeeze = 1 - press * 0.1;

  // The working tag: a pill in its colour just below-right of the hot spot.
  const tag = label ? (
    <div
      className="pointer-events-none absolute whitespace-nowrap"
      style={{
        left: x + arrowPx * (shape === "arrow" ? 0.62 : 0.55),
        top: y + arrowPx * (shape === "arrow" ? 0.72 : 0.55),
        opacity,
        background: color,
        color: swarmTextColor(color),
        font: `600 ${Math.round(arrowPx * 0.43)}px "Segoe UI", system-ui, sans-serif`,
        lineHeight: 1.3,
        padding: `${arrowPx * 0.06}px ${arrowPx * 0.24}px`,
        borderRadius: arrowPx * 0.2,
        boxShadow: `0 ${arrowPx * 0.04}px ${arrowPx * 0.14}px rgba(0,0,0,0.22)`,
      }}
    >
      {label}
    </div>
  ) : null;

  if (shape !== "arrow") {
    // Crosshair / I-beam: centred on the point, never turned.
    const s = arrowPx * 1.05;
    const w = Math.max(1.5, l.unit * 1.6);
    const edge = l.stroke;
    const lines =
      shape === "cross"
        ? [
            [s / 2, 0, s / 2, s],
            [0, s / 2, s, s / 2],
          ]
        : [
            [s / 2, s * 0.08, s / 2, s * 0.92],
            [s * 0.32, s * 0.08, s * 0.68, s * 0.08],
            [s * 0.32, s * 0.92, s * 0.68, s * 0.92],
          ];
    return (
      <>
      {tag}
      <svg
        width={s}
        height={s}
        aria-hidden
        className="pointer-events-none absolute overflow-visible"
        style={{
          left: x - s / 2,
          top: y - s / 2,
          opacity,
          filter: shadow,
          transform: `scale(${squeeze})`,
        }}
      >
        {lines.map(([x1, y1, x2, y2], i) => (
          <line
            key={`e${i}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#ffffff"
            strokeWidth={w + edge * 2}
            strokeLinecap="round"
          />
        ))}
        {lines.map(([x1, y1, x2, y2], i) => (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={color}
            strokeWidth={w}
            strokeLinecap="round"
          />
        ))}
      </svg>
      </>
    );
  }

  const points = SWARM_ARROW.map(
    ([px, py]) => `${l.pad + px * l.unit},${l.pad + py * l.unit}`,
  ).join(" ");
  return (
    <>
    {tag}
    <div
      className="pointer-events-none absolute select-none"
      style={{
        left: x - l.hotX,
        top: y - l.hotY,
        width: l.width,
        height: l.height,
        opacity,
        filter: shadow,
      }}
    >
      <svg
        width={l.width}
        height={l.height}
        className="absolute inset-0 overflow-visible"
        style={{
          transform: `rotate(${rotation}deg) scale(${squeeze})`,
          transformOrigin: `${l.hotX}px ${l.hotY}px`,
        }}
        aria-hidden
      >
        <polygon
          points={points}
          fill={color}
          stroke="#ffffff"
          strokeWidth={l.stroke * 2}
          strokeLinejoin="round"
          paintOrder="stroke"
        />
      </svg>
      {showName && !label && (
        <div
          className="absolute flex items-center justify-center whitespace-nowrap"
          style={{
            left: l.tag.left,
            top: l.tag.top,
            width: l.tag.width,
            height: l.tag.height,
            borderRadius: l.tag.radius,
            background: color,
            color: swarmTextColor(color),
            font: `700 ${l.fontPx}px "Segoe UI", system-ui, sans-serif`,
          }}
        >
          {name}
        </div>
      )}
    </div>
    </>
  );
}
