import { createFrameAt } from "@shared/frame-at";
import type { Timeline } from "@shared/timeline";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { mediaUrl } from "./editor-audio";
import { filmFontFamily, useFilmFonts } from "./film-fonts";

/** The size a picture's box is laid out at, in steps of 1.25× so a zoom keeps one box; the transform does the rest. */
const boxScale = (scale: number) => (scale > 0 ? 1.25 ** Math.round(Math.log(scale) / Math.log(1.25)) : 1);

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

/** How far (s) a playing film may drift from the sound's clock before it is put back. */
const DRIFT_S = 0.2;

/** A layer that is a video file (a code video's film): muted, kept at the moment the player's clock says. */
function FilmLayer({ src, atMs, playing, style }: { src: string; atMs: number; playing: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const at = atMs / 1000;
    if (playing) {
      if (Math.abs(video.currentTime - at) > DRIFT_S) video.currentTime = at;
      // Refused until the file can be read: the next tick asks again.
      if (video.paused && !video.ended) void video.play().catch(() => undefined);
    } else {
      if (!video.paused) video.pause();
      if (Math.abs(video.currentTime - at) > 0.02) video.currentTime = at;
    }
  }, [atMs, playing]);
  return <video ref={ref} src={src} muted playsInline preload="auto" className="pointer-events-none absolute max-w-none select-none" style={style} />;
}

/**
 * The video at `ms`, drawn from the plan the way the builder laid it: every picture on screen then (background, the
 * people and things above it, sprite frames — so it moves as it plays), with its motion, then the words on screen and
 * the subtitle. `words` replaces the text of a subtitle / on-screen text by id (edits not saved yet). A video picture
 * (a code video's film) plays along while `playing`. Fills its parent.
 */
export function LiveMonitor({ videoId, timeline, ms, words, playing = false }: { videoId: string; timeline: Timeline; ms: number; words?: Record<string, string>; playing?: boolean }) {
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
  const frameOf = useMemo(() => createFrameAt(timeline, { video: true }), [timeline]);
  const frame = frameOf(ms);
  const maxWidthOf = useMemo(() => new Map((timeline.texts ?? []).map((t) => [t.id, t.maxWidth])), [timeline]);
  const seen = new Map<number, number>();
  // A film's subtitles are drawn in their own CapCut font, outlined as the export draws them (a code video's look).
  const subtitle = timeline.subtitleStyle;
  const filmFont = subtitle.font?.key.startsWith("cover:") ? subtitle.font.resourceId : null;
  useFilmFonts(filmFont ? [filmFont] : []);
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
      <div className="relative h-full max-w-full overflow-hidden" style={{ aspectRatio: `${cw} / ${ch}`, containerType: "size" }}>
        {frame.layers.map((layer) => {
          const m = layer.media;
          if (!m.width || !m.height) return null;
          const fit = layer.fit === "cover" ? Math.max(cw / m.width, ch / m.height) : layer.fit === "contain" ? Math.min(cw / m.width, ch / m.height) : 1;
          const nth = seen.get(layer.layer) ?? 0;
          seen.set(layer.layer, nth + 1);
          const box = boxScale(layer.scale);
          const zoom = layer.scale / box;
          const style: CSSProperties = {
            // Moved and zoomed by the transform only: the browser snaps left/top/width/height to whole pixels, so
            // a slow zoom laid out that way trembles.
            width: `${((m.width * fit * box) / cw) * 100}%`,
            height: `${((m.height * fit * box) / ch) * 100}%`,
            left: 0,
            top: 0,
            transform: `translate(${((layer.x + 1) / 2) * 100}cqw, ${((layer.y + 1) / 2) * 100}cqh) translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.flipH ? -zoom : zoom}, ${zoom})`,
            willChange: "transform",
            opacity: layer.opacity,
            ...(layer.brightness ? { filter: `brightness(${Math.max(0, 1 + layer.brightness)})` } : {}),
          };
          // One element per layer: a sprite's next frame swaps the picture in place instead of blinking (and a film's
          // next shot seeks the same video instead of loading it again).
          const key = `${layer.layer}-${nth}`;
          if (m.kind === "video") return <FilmLayer key={key} src={mediaUrl(videoId, m.path)} atMs={layer.sourceMs ?? 0} playing={playing} style={style} />;
          return <img key={key} src={mediaUrl(videoId, m.path)} alt="" draggable={false} className="pointer-events-none absolute max-w-none select-none" style={style} />;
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
          ) : filmFont ? (
            <span
              key={word.id}
              className="pointer-events-none absolute inset-x-[4%] text-center text-balance whitespace-pre-line select-none"
              style={{
                top: `${((word.y + 1) / 2) * 100}%`,
                transform: "translateY(-50%)",
                fontFamily: `"${filmFontFamily(filmFont)}"`,
                fontSize: `${word.style.size * 100}cqh`,
                lineHeight: 1.2,
                color: word.style.color,
                opacity: word.opacity,
                // Half of a stroke lies under the fill: twice the export's outline.
                WebkitTextStroke: word.style.strokeColor ? `${(word.style.strokeWidth ?? 0) * word.style.size * 200}cqh ${word.style.strokeColor}` : undefined,
                paintOrder: "stroke fill",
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
