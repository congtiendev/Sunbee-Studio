import type { ClipTransform, Timeline, TimelineKeyframe } from "@shared/timeline";
import { useEffect, useMemo } from "react";
import { mediaUrl } from "./editor-audio";

type Key = "x" | "y" | "scale" | "opacity";

/** A clip's value `t` ms into it: linear between its keyframes, its own transform when it has none. */
function valueAt(clip: { transform: Pick<ClipTransform, Key>; keyframes?: TimelineKeyframe[] }, key: Key, t: number): number {
  const points = (clip.keyframes ?? []).filter((k) => k[key] !== undefined).sort((a, b) => a.atMs - b.atMs);
  const base = clip.transform[key];
  if (points.length === 0) return base;
  if (t <= points[0]!.atMs) return points[0]![key]!;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b.atMs) return a[key]! + (b[key]! - a[key]!) * ((t - a.atMs) / Math.max(1, b.atMs - a.atMs));
  }
  return points.at(-1)![key]!;
}

/** A picture adjustment `t` ms into a clip (0 = unchanged): linear between the keyframes that set it. */
function adjustAt(clip: { keyframes?: TimelineKeyframe[] }, t: number): number {
  const points = (clip.keyframes ?? []).filter((k) => k.brightness !== undefined).sort((a, b) => a.atMs - b.atMs);
  if (points.length === 0) return 0;
  if (t <= points[0]!.atMs) return points[0]!.brightness!;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b.atMs) return a.brightness! + (b.brightness! - a.brightness!) * ((t - a.atMs) / Math.max(1, b.atMs - a.atMs));
  }
  return points.at(-1)!.brightness!;
}

const preloaded = new Set<string>();
/** Fetches pictures before they are shown (a sprite's frames swap fast; one not loaded yet would blink). */
function preload(urls: string[]) {
  for (const url of urls) {
    if (preloaded.has(url)) continue;
    preloaded.add(url);
    const img = new Image();
    img.src = url;
  }
}

/**
 * The video at `ms`, drawn from the plan the way the builder laid it: every picture on screen then (background, the
 * people and things above it, sprite frames — so it moves as it plays), with its motion, then the words on screen and
 * the subtitle. `words` replaces the text of a subtitle / on-screen text by id (edits not saved yet). Fills its parent.
 */
export function LiveMonitor({ videoId, timeline, ms, words }: { videoId: string; timeline: Timeline; ms: number; words?: Record<string, string> }) {
  const { width: cw, height: ch } = timeline.canvas;
  const media = useMemo(() => new Map(timeline.media.map((m) => [m.id, m])), [timeline]);
  const visual = useMemo(() => [...timeline.visual].sort((a, b) => a.startMs - b.startMs), [timeline]);
  // The pictures of the next few seconds, fetched ahead.
  const ahead = Math.floor(ms / 3000);
  useEffect(() => {
    const from = ahead * 3000 - 500;
    const to = from + 9000;
    preload(
      visual
        .filter((c) => c.startMs < to && c.startMs + c.durationMs > from)
        .flatMap((c) => {
          const m = media.get(c.mediaId);
          return m && m.kind === "image" ? [mediaUrl(videoId, m.path)] : [];
        }),
    );
  }, [ahead, visual, media, videoId]);

  const on = visual.filter((c) => c.startMs <= ms && ms < c.startMs + c.durationMs).sort((a, b) => a.layer - b.layer);
  const texts = (timeline.texts ?? []).filter((c) => c.startMs <= ms && ms < c.startMs + c.durationMs);
  const cue = timeline.subtitles.find((c) => c.startMs <= ms && ms < c.startMs + c.durationMs);
  const sub = timeline.subtitleStyle;
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
      <div className="relative h-full max-w-full overflow-hidden" style={{ aspectRatio: `${cw} / ${ch}`, containerType: "size" }}>
        {on.map((clip) => {
          const m = media.get(clip.mediaId);
          if (!m || m.kind !== "image" || !m.width || !m.height) return null;
          const at = ms - clip.startMs;
          const fit = clip.fit === "cover" ? Math.max(cw / m.width, ch / m.height) : clip.fit === "contain" ? Math.min(cw / m.width, ch / m.height) : 1;
          const scale = valueAt(clip, "scale", at);
          // The backdrop dimmed while illustrations are on (the builder's brightness keyframes, as CapCut plays them).
          const brightness = adjustAt(clip, at);
          return (
            <img
              // One element per layer: a sprite's next frame swaps the picture in place instead of blinking.
              key={`${clip.layer}-${clip.role}`}
              src={mediaUrl(videoId, m.path)}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: `${((m.width * fit * scale) / cw) * 100}%`,
                height: `${((m.height * fit * scale) / ch) * 100}%`,
                left: `${((valueAt(clip, "x", at) + 1) / 2) * 100}%`,
                top: `${((valueAt(clip, "y", at) + 1) / 2) * 100}%`,
                transform: `translate(-50%, -50%) rotate(${clip.transform.rotation}deg)`,
                opacity: valueAt(clip, "opacity", at),
                ...(brightness ? { filter: `brightness(${Math.max(0, 1 + brightness)})` } : {}),
              }}
            />
          );
        })}
        {texts.map((clip) => (
          <span
            key={clip.id}
            className="pointer-events-none absolute text-center leading-tight font-bold whitespace-pre-line text-white select-none [text-shadow:0_0_2px_#000,0_0_3px_#000]"
            style={{
              left: `${((valueAt(clip, "x", ms - clip.startMs) + 1) / 2) * 100}%`,
              top: `${((valueAt(clip, "y", ms - clip.startMs) + 1) / 2) * 100}%`,
              transform: "translate(-50%, -50%)",
              width: `${clip.maxWidth * 100}%`,
              fontSize: `${clip.style.size * 100}cqh`,
              color: clip.style.color,
              opacity: valueAt(clip, "opacity", ms - clip.startMs),
            }}
          >
            {words?.[clip.id] ?? clip.text}
          </span>
        ))}
        {cue && (
          <span
            className="pointer-events-none absolute inset-x-[8%] text-center leading-tight select-none"
            style={{
              top: `${((sub.y + 1) / 2) * 100}%`,
              transform: "translateY(-50%)",
              fontSize: `${sub.size * 100}cqh`,
              fontWeight: sub.bold ? 700 : 500,
              color: sub.color,
              textShadow: sub.strokeColor ? `0 0 2px ${sub.strokeColor}, 0 0 3px ${sub.strokeColor}, 0 0 4px ${sub.strokeColor}` : "0 0 3px #000",
            }}
          >
            {words?.[cue.id] ?? cue.text}
          </span>
        )}
      </div>
    </div>
  );
}
