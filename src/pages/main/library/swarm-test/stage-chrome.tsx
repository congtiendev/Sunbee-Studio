import { partProgress, type BuildCursor, type PartStage, type SwarmBuildPlan } from "@shared/swarm-build";
import { swarmTextColor } from "@shared/swarm-motion";

const FONT = `"Segoe UI", "Inter", system-ui, sans-serif`;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** How far in (1) or out (0) the rulers are at `ms`. */
const rulersShown = (plan: SwarmBuildPlan, ms: number) =>
  Math.min(clamp01((ms - plan.rulersIn) / 320), 1 - clamp01((ms - plan.rulersOut) / 320));

/**
 * The design tool's rulers along the top and the left: dark, page pixels every 100 with ticks between, and the
 * extent of each selected box marked in blue (a band and its two edges' numbers). They slide in as the building
 * starts and out when it is done.
 */
export function Rulers({
  plan,
  ms,
  unit,
  canvas,
  selected,
}: {
  plan: SwarmBuildPlan;
  ms: number;
  unit: number;
  canvas: { width: number; height: number };
  selected: { x: number; y: number; w: number; h: number }[];
}) {
  const shown = rulersShown(plan, ms);
  if (shown <= 0) return null;
  const size = unit * 18;
  const pageW = canvas.width / unit;
  const pageH = canvas.height / unit;
  const ticks = (length: number) => Array.from({ length: Math.floor(length / 50) + 1 }, (_, i) => i * 50);
  const label = { font: `500 ${unit * 8.5}px ${FONT}`, color: "#8B93A1" } as const;
  const blue = { font: `600 ${unit * 8.5}px ${FONT}`, color: "#4DB2FF" } as const;
  return (
    <>
      <div
        className="absolute start-0 top-0 overflow-hidden"
        style={{ width: canvas.width, height: size, background: "#1F242C", transform: `translateY(${(shown - 1) * 100}%)` }}
      >
        {selected.map((b, i) => (
          <div key={i} className="absolute top-0" style={{ left: b.x, width: b.w, height: size, background: "rgba(13,153,255,0.28)" }} />
        ))}
        {ticks(pageW).map((p) => (
          <div key={p} className="absolute bottom-0" style={{ left: p * unit, width: Math.max(1, unit * 0.8), height: p % 100 === 0 ? size * 0.45 : size * 0.22, background: "#4A5160" }} />
        ))}
        {ticks(pageW)
          .filter((p) => p % 100 === 0 && p > 0)
          .map((p) => (
            <span key={`n${p}`} className="absolute" style={{ ...label, left: p * unit + unit * 2, top: unit * 1.5 }}>
              {p}
            </span>
          ))}
        {selected.flatMap((b, i) => [
          <span key={`a${i}`} className="absolute" style={{ ...blue, left: b.x + unit * 2, top: unit * 1.5 }}>
            {Math.round(b.x / unit)}
          </span>,
          <span key={`b${i}`} className="absolute" style={{ ...blue, left: b.x + b.w + unit * 2, top: unit * 1.5 }}>
            {Math.round((b.x + b.w) / unit)}
          </span>,
        ])}
      </div>
      <div
        className="absolute start-0 overflow-hidden"
        style={{ top: size, width: size, height: canvas.height - size, background: "#1F242C", transform: `translateX(${(shown - 1) * 100}%)` }}
      >
        {selected.map((b, i) => (
          <div key={i} className="absolute start-0" style={{ top: b.y - size, height: b.h, width: size, background: "rgba(13,153,255,0.28)" }} />
        ))}
        {ticks(pageH).map((p) => (
          <div key={p} className="absolute end-0" style={{ top: p * unit - size, height: Math.max(1, unit * 0.8), width: p % 100 === 0 ? size * 0.45 : size * 0.22, background: "#4A5160" }} />
        ))}
        {ticks(pageH)
          .filter((p) => p % 100 === 0 && p > 0)
          .map((p) => (
            <span
              key={`n${p}`}
              className="absolute origin-top-left"
              style={{ ...label, left: unit * 2, top: p * unit - size + unit * 22, transform: "rotate(-90deg)" }}
            >
              {p}
            </span>
          ))}
      </div>
      <div className="absolute start-0 top-0" style={{ width: size, height: size, background: "#1F242C", opacity: shown }} />
    </>
  );
}

/** The mark in the middle the flocks circle (gone as the building starts). */
export function CentreMark({ plan, ms }: { plan: SwarmBuildPlan; ms: number }) {
  const { mark } = plan;
  const opacity = Math.min(clamp01((ms - plan.fadeMs * 0.4) / 250), clamp01((plan.introMs + 250 - ms) / 300));
  if (opacity <= 0) return null;
  return (
    <div
      className="absolute flex items-center justify-center"
      style={{
        left: mark.x - mark.size / 2,
        top: mark.y - mark.size / 2,
        width: mark.size,
        height: mark.size,
        borderRadius: mark.size * 0.24,
        background: "#A3A3A3",
        opacity,
      }}
    >
      <img src="/images/logo/logo-icon.png" alt="" style={{ width: mark.size * 0.62, height: mark.size * 0.62, filter: "brightness(0) invert(1)" }} />
    </div>
  );
}

/**
 * The dark pill at the bottom: "Đang quét trang…" while they circle, then the cursors busy last (their initials in
 * their colours), how many cursors, how many layers built of how many, and a thin progress line.
 */
export function StatusBar({
  plan,
  ms,
  unit,
  canvas,
  built,
  recent,
  labels,
}: {
  plan: SwarmBuildPlan;
  ms: number;
  unit: number;
  canvas: { width: number; height: number };
  built: number;
  recent: number[];
  labels: { scanning: string; cursors: string; layers: string };
}) {
  const opacity = Math.min(clamp01(ms / 300), clamp01((plan.durationMs - ms) / 300));
  if (opacity <= 0) return null;
  const total = plan.elements.length;
  const dot = unit * 13;
  const text = { font: `600 ${unit * 9.5}px ${FONT}`, color: "#ffffff" } as const;
  const dim = { font: `500 ${unit * 9.5}px ${FONT}`, color: "rgba(255,255,255,0.6)" } as const;
  const scanning = ms < plan.introMs;
  return (
    <div
      className="absolute flex items-center whitespace-nowrap"
      style={{
        left: canvas.width / 2,
        bottom: unit * 14,
        transform: "translateX(-50%)",
        height: unit * 26,
        padding: `0 ${unit * 12}px`,
        gap: unit * 8,
        borderRadius: unit * 13,
        background: "rgba(28,28,30,0.94)",
        boxShadow: `0 ${unit * 4}px ${unit * 14}px rgba(0,0,0,0.25)`,
        opacity,
      }}
    >
      {scanning ? (
        <span style={dim}>{labels.scanning}</span>
      ) : (
        <>
          <span className="flex">
            {recent.map((i, k) => (
              <Initial key={i} cursor={plan.cursors[i]!} size={dot} overlap={k > 0 ? -unit * 4 : 0} unit={unit} />
            ))}
          </span>
          <span style={text}>
            {plan.cursors.length} <span style={dim}>{labels.cursors}</span>
          </span>
          <span style={text}>
            {built} <span style={dim}>/ {total} {labels.layers}</span>
          </span>
        </>
      )}
      <span className="relative overflow-hidden" style={{ width: unit * 54, height: unit * 2.5, borderRadius: unit * 2, background: "rgba(255,255,255,0.18)" }}>
        <span className="absolute inset-y-0 start-0" style={{ width: `${(built / Math.max(1, total)) * 100}%`, background: "#0D99FF" }} />
      </span>
    </div>
  );
}

function Initial({ cursor, size, overlap, unit }: { cursor: BuildCursor; size: number; overlap: number; unit: number }) {
  return (
    <span
      className="flex items-center justify-center"
      style={{
        width: size,
        height: size,
        marginInlineStart: overlap,
        borderRadius: size / 2,
        background: cursor.color,
        color: swarmTextColor(cursor.color),
        border: `${unit}px solid rgba(28,28,30,0.94)`,
        font: `700 ${unit * 7}px ${FONT}`,
      }}
    >
      {cursor.name[0]}
    </span>
  );
}

/** The progress panel's words. */
export interface ProgressLabels {
  title: string;
  parts: string;
  working: string;
  stages: Record<Exclude<PartStage, "queued">, string>;
}

/**
 * The build's progress on a sheet of liquid glass, top right: the whole build in per cent with a bar, how many parts
 * are done and how many cursors are at work, then the parts being made — each with a ring filling up, what is
 * happening to it, and its per cent — and a green tick once checked. Glass drawn here (frosted, a bright rim, a soft
 * inner light), not the app's theme: it is part of the picture.
 */
export function ProgressPanel({
  plan,
  ms,
  unit,
  canvas,
  active,
  labels,
}: {
  plan: SwarmBuildPlan;
  ms: number;
  unit: number;
  canvas: { width: number; height: number };
  active: number;
  labels: ProgressLabels;
}) {
  const opacity = Math.min(clamp01((ms - plan.introMs + 200) / 300), clamp01((plan.durationMs - 250 - ms) / 300));
  if (opacity <= 0) return null;
  const parts = plan.elements.map((e) => ({ e, ...partProgress(e, ms) }));
  const total = parts.reduce((sum, p) => sum + p.percent, 0) / Math.max(1, parts.length);
  const done = parts.filter((p) => p.stage === "done").length;
  // The latest parts started, in the order they were taken (rows don't jump about).
  const rows = parts
    .filter((p) => p.stage !== "queued")
    .sort((a, b) => b.e.claimAt - a.e.claimAt)
    .slice(0, 5)
    .sort((a, b) => a.e.claimAt - b.e.claimAt);
  const width = unit * 236;
  const radius = unit * 16;
  const hair = Math.max(1, unit * 0.75);
  return (
    <div
      className="absolute"
      style={{
        left: canvas.width - width - unit * 14,
        top: unit * 30,
        width,
        borderRadius: radius,
        opacity,
        transform: `translateY(${(1 - opacity) * unit * 8}px)`,
        background: "linear-gradient(150deg, rgba(255,255,255,0.62), rgba(255,255,255,0.30) 48%, rgba(255,255,255,0.46))",
        backdropFilter: `blur(${unit * 14}px) saturate(1.6) brightness(1.05)`,
        WebkitBackdropFilter: `blur(${unit * 14}px) saturate(1.6) brightness(1.05)`,
        boxShadow: [
          `inset 0 ${unit * 1.5}px ${unit}px rgba(255,255,255,0.9)`,
          `inset 0 -${unit * 1.5}px ${unit}px rgba(255,255,255,0.35)`,
          `inset ${unit}px 0 ${unit}px rgba(255,255,255,0.3)`,
          `inset 0 0 ${unit * 26}px rgba(255,255,255,0.2)`,
          `0 ${unit * 2}px ${unit * 4}px rgba(15,25,50,0.06)`,
          `0 ${unit * 16}px ${unit * 40}px rgba(15,25,50,0.16)`,
        ].join(", "),
        font: `500 ${unit * 9.5}px ${FONT}`,
        color: "#111827",
      }}
    >
      {/* The bright rim, strongest at two corners, as light catches glass. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          borderRadius: radius,
          padding: hair * 1.4,
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.95), rgba(255,255,255,0.22) 28%, rgba(255,255,255,0.05) 52%, rgba(255,255,255,0.28) 78%, rgba(255,255,255,0.85))",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
        }}
      />
      <div style={{ padding: `${unit * 11}px ${unit * 13}px ${unit * 9}px` }}>
        <div className="flex items-baseline">
          <span style={{ fontWeight: 700, fontSize: unit * 10.5 }}>{labels.title}</span>
          <span className="ms-auto" style={{ fontWeight: 800, fontSize: unit * 20, letterSpacing: -unit * 0.4, fontVariantNumeric: "tabular-nums" }}>
            {Math.round(total)}
            <span style={{ fontSize: unit * 11, fontWeight: 700, color: "#6B7280" }}>%</span>
          </span>
        </div>
        <div className="relative overflow-hidden" style={{ height: unit * 4, borderRadius: unit * 2, background: "rgba(17,24,39,0.08)", marginTop: unit * 5 }}>
          <div
            className="absolute inset-y-0 start-0"
            style={{
              width: `${total}%`,
              borderRadius: unit * 2,
              background: "linear-gradient(90deg, #0D99FF, #7C3AED)",
              boxShadow: `0 0 ${unit * 6}px rgba(13,153,255,0.45)`,
            }}
          />
        </div>
        <div className="flex" style={{ marginTop: unit * 5, color: "#4B5563", fontSize: unit * 8.5 }}>
          <span>
            <b style={{ color: "#111827" }}>{done}</b> / {parts.length} {labels.parts}
          </span>
          <span className="ms-auto flex items-center" style={{ gap: unit * 4 }}>
            <span
              style={{
                width: unit * 5,
                height: unit * 5,
                borderRadius: unit * 3,
                background: "#22C55E",
                boxShadow: `0 0 ${unit * 4}px rgba(34,197,94,${0.5 + 0.4 * Math.sin(ms / 160)})`,
              }}
            />
            {active} {labels.working}
          </span>
        </div>
      </div>
      <div style={{ borderTop: `${hair}px solid rgba(17,24,39,0.07)`, padding: `${unit * 5}px ${unit * 8}px ${unit * 7}px` }}>
        {rows.map(({ e, stage, percent }) => {
          const fresh = clamp01((ms - e.claimAt) / 240);
          const finished = stage === "done";
          return (
            <div
              key={e.element.id}
              className="flex items-center"
              style={{
                gap: unit * 7,
                padding: `${unit * 3.5}px ${unit * 5}px`,
                borderRadius: unit * 7,
                background: finished ? undefined : "rgba(255,255,255,0.35)",
                marginTop: unit * 2,
                opacity: fresh,
                transform: `translateY(${(1 - fresh) * unit * 6}px)`,
              }}
            >
              <ProgressRing percent={percent} done={finished} size={unit * 15} unit={unit} />
              <span className="min-w-0 flex-1 truncate" style={{ fontWeight: 600 }}>
                {e.element.label}
              </span>
              <span style={{ color: finished ? "#16A34A" : "#6B7280", fontSize: unit * 8.5, fontWeight: finished ? 700 : 500 }}>
                {labels.stages[stage as Exclude<PartStage, "queued">]}
              </span>
              <span
                style={{
                  width: unit * 24,
                  textAlign: "end",
                  fontVariantNumeric: "tabular-nums",
                  fontWeight: 700,
                  fontSize: unit * 8.5,
                  color: finished ? "#16A34A" : "#111827",
                }}
              >
                {Math.round(percent)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A ring that fills with the part's per cent; a green tick once it is done. */
function ProgressRing({ percent, done, size, unit }: { percent: number; done: boolean; size: number; unit: number }) {
  const stroke = unit * 2;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  if (done) {
    return (
      <span className="flex shrink-0 items-center justify-center" style={{ width: size, height: size, borderRadius: size / 2, background: "#16A34A" }}>
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 12 12" fill="none" aria-hidden>
          <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  return (
    <svg width={size} height={size} className="shrink-0" aria-hidden style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(17,24,39,0.1)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#0D99FF"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(length * percent) / 100} ${length}`}
      />
    </svg>
  );
}
