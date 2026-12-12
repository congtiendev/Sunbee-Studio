import { createFrameAt } from "@shared/frame-at";
import type { Timeline } from "@shared/timeline";
import { useEffect, useMemo } from "react";
import { mediaUrl } from "./editor-audio";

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

  // What is on screen is worked out by the one shared function the code renderer draws from, so this preview and the
  // MP4 never disagree (flip, brightness, stacking, easing); decoration layers are not part of the video.
  const frameOf = useMemo(() => createFrameAt(timeline), [timeline]);
  const frame = frameOf(ms);
  const maxWidthOf = useMemo(() => new Map((timeline.texts ?? []).map((t) => [t.id, t.maxWidth])), [timeline]);
  const seen = new Map<number, number>();
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
      <div className="relative h-full max-w-full overflow-hidden" style={{ aspectRatio: `${cw} / ${ch}`, containerType: "size" }}>
        {frame.layers.map((layer) => {
          const m = layer.media;
          if (!m.width || !m.height) return null;
          const fit = layer.fit === "cover" ? Math.max(cw / m.width, ch / m.height) : layer.fit === "contain" ? Math.min(cw / m.width, ch / m.height) : 1;
          const nth = seen.get(layer.layer) ?? 0;
          seen.set(layer.layer, nth + 1);
          return (
            <img
              // One element per layer: a sprite's next frame swaps the picture in place instead of blinking.
              key={`${layer.layer}-${nth}`}
              src={mediaUrl(videoId, m.path)}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: `${((m.width * fit * layer.scale) / cw) * 100}%`,
                height: `${((m.height * fit * layer.scale) / ch) * 100}%`,
                left: `${((layer.x + 1) / 2) * 100}%`,
                top: `${((layer.y + 1) / 2) * 100}%`,
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)${layer.flipH ? " scaleX(-1)" : ""}`,
                opacity: layer.opacity,
                ...(layer.brightness ? { filter: `brightness(${Math.max(0, 1 + layer.brightness)})` } : {}),
              }}
            />
          );
        })}
        {frame.words.map((word) =>
          word.kind === "text" ? (
            <span
              key={word.id}
              className="pointer-events-none absolute text-center leading-tight font-bold whitespace-pre-line text-white select-none [text-shadow:0_0_2px_#000,0_0_3px_#000]"
              style={{
                left: `${((word.x + 1) / 2) * 100}%`,
                top: `${((word.y + 1) / 2) * 100}%`,
                transform: `translate(-50%, -50%) scale(${word.scale})`,
                width: `${(maxWidthOf.get(word.id) ?? 0.8) * 100}%`,
                fontSize: `${word.style.size * 100}cqh`,
                color: word.style.color,
                opacity: word.opacity,
              }}
            >
              {words?.[word.id] ?? word.text}
            </span>
          ) : (
            <span
              key={word.id}
              className="pointer-events-none absolute inset-x-[8%] text-center leading-tight select-none"
              style={{
                top: `${((word.y + 1) / 2) * 100}%`,
                transform: "translateY(-50%)",
                fontSize: `${word.style.size * 100}cqh`,
                fontWeight: word.style.bold ? 700 : 500,
                color: word.style.color,
                opacity: word.opacity,
                textShadow: word.style.strokeColor
                  ? `0 0 2px ${word.style.strokeColor}, 0 0 3px ${word.style.strokeColor}, 0 0 4px ${word.style.strokeColor}`
                  : "0 0 3px #000",
              }}
            >
              {words?.[word.id] ?? word.text}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
