import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import type { EditPlanScene } from "@shared/edit-plan";
import type {
  ClipTransform,
  TextClip,
  Timeline,
  TimelineKeyframe,
  VisualClip,
} from "@shared/timeline";
import { mediaUrl } from "./editor-audio";

/** How far into a shot its picture is drawn: past its entrance, so every layer is already where it settles. */
const SETTLED_MS = 700;
/** Layers lifted this high are the pictures of the shot before, fading out through a cross-dissolve. */
const LEAVING_LAYER = 100;

type Key = "x" | "y" | "scale" | "opacity";

/** A clip's value `t` ms into it: linear between its keyframes, its own transform when it has none. */
function valueAt(
  clip: { transform: Pick<ClipTransform, Key>; keyframes?: TimelineKeyframe[] },
  key: Key,
  t: number,
): number {
  const points = (clip.keyframes ?? [])
    .filter((k) => k[key] !== undefined)
    .sort((a, b) => a.atMs - b.atMs);
  const base = clip.transform[key];
  if (points.length === 0) return base;
  if (t <= points[0]!.atMs) return points[0]![key]!;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b.atMs)
      return (
        a[key]! +
        (b[key]! - a[key]!) * ((t - a.atMs) / Math.max(1, b.atMs - a.atMs))
      );
  }
  return points.at(-1)![key]!;
}

interface Shot {
  order: number;
  startMs: number;
  /** The pictures on screen at the shot's settled moment, bottom first. */
  pictures: { clip: VisualClip; at: number }[];
  words: { clip: TextClip; at: number }[];
}

/** The scene's shots as frames: what is on screen a moment into each, by the shot each clip was laid for. */
function shotsOf(timeline: Timeline, scene: EditPlanScene): Shot[] {
  const own = timeline.visual.filter(
    (c) => c.origin?.sceneIndex === scene.sceneIndex && c.layer < LEAVING_LAYER,
  );
  const orders = [...new Set(own.map((c) => c.origin?.shotOrder ?? 0))].sort(
    (a, b) => a - b,
  );
  return orders.flatMap((order) => {
    const clips = own.filter((c) => (c.origin?.shotOrder ?? 0) === order);
    const startMs = Math.min(...clips.map((c) => c.startMs));
    const endMs = Math.max(...clips.map((c) => c.startMs + c.durationMs));
    const at = startMs + Math.min(SETTLED_MS, (endMs - startMs) / 2);
    // One picture per layer: the clip showing at that moment (a sprite has one clip per frame).
    const byLayer = new Map<number, VisualClip>();
    for (const c of clips)
      if (c.startMs <= at && at < c.startMs + c.durationMs)
        byLayer.set(c.layer, c);
    const pictures = [...byLayer.values()]
      .sort((a, b) => a.layer - b.layer)
      .map((clip) => ({ clip, at: at - clip.startMs }));
    if (pictures.length === 0) return [];
    const words = (timeline.texts ?? [])
      .filter(
        (w) =>
          w.origin?.sceneIndex === scene.sceneIndex &&
          (w.origin?.shotOrder ?? 0) === order &&
          w.startMs <= at &&
          at < w.startMs + w.durationMs,
      )
      .map((clip) => ({ clip, at: at - clip.startMs }));
    return [{ order, startMs, pictures, words }];
  });
}

/**
 * One shot drawn the way the build laid it (the backdrop, the people and things above it, the words). It fills the
 * height it is given; the words' size is in container units, so the same frame reads right as a thumbnail or enlarged.
 */
function ShotFrame({
  videoId,
  timeline,
  shot,
  height,
}: {
  videoId: string;
  timeline: Timeline;
  shot: Shot;
  height: string;
}) {
  const { width: cw, height: ch } = timeline.canvas;
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  return (
    <div
      className="relative overflow-hidden rounded-lg bg-black ring-1 ring-white/10"
      style={{ aspectRatio: `${cw} / ${ch}`, height, containerType: "size" }}
    >
      {shot.pictures.map(({ clip, at }) => {
        const m = media.get(clip.mediaId);
        if (!m || m.kind !== "image" || !m.width || !m.height) return null;
        // The size the writers give it: fitted inside the canvas, covering it, or its own pixels — times the clip's scale.
        const fit =
          clip.fit === "cover"
            ? Math.max(cw / m.width, ch / m.height)
            : clip.fit === "contain"
              ? Math.min(cw / m.width, ch / m.height)
              : 1;
        const scale = valueAt(clip, "scale", at);
        const w = ((m.width * fit * scale) / cw) * 100;
        const h = ((m.height * fit * scale) / ch) * 100;
        return (
          <img
            key={clip.id}
            src={mediaUrl(videoId, m.path)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="pointer-events-none absolute max-w-none select-none"
            style={{
              width: `${w}%`,
              height: `${h}%`,
              left: `${((valueAt(clip, "x", at) + 1) / 2) * 100}%`,
              top: `${((valueAt(clip, "y", at) + 1) / 2) * 100}%`,
              transform: "translate(-50%, -50%)",
              opacity: valueAt(clip, "opacity", at),
            }}
          />
        );
      })}
      {shot.words.map(({ clip, at }) => (
        <span
          key={clip.id}
          className="pointer-events-none absolute text-center leading-tight font-bold text-white select-none [text-shadow:0_0_2px_#000,0_0_3px_#000]"
          style={{
            left: `${((valueAt(clip, "x", at) + 1) / 2) * 100}%`,
            top: `${((valueAt(clip, "y", at) + 1) / 2) * 100}%`,
            transform: "translate(-50%, -50%)",
            width: `${clip.maxWidth * 100}%`,
            // The words' size is a share of the frame's height (the build's 92 px thumbnail is 1:1 with 100cqh).
            fontSize: `${clip.style.size * 100}cqh`,
            opacity: valueAt(clip, "opacity", at),
          }}
        >
          {clip.text}
        </span>
      ))}
    </div>
  );
}

/**
 * A strip of the scene's pictures, one frame per shot — drawn the way the build laid them (the backdrop, the people and
 * things above it, the words), a moment into the shot, so the sounds and words below can be read against what is seen.
 * It is a still of the plan, not a player: positions are the plan's, motion and cuts are not shown. A click on a frame
 * opens it large.
 */
export default function SceneFrames({
  videoId,
  timeline,
  scene,
}: {
  videoId: string;
  timeline: Timeline;
  scene: EditPlanScene;
}) {
  const t = useTranslations("videoStudio.editPlan.picks");
  const [enlarged, setEnlarged] = useState<Shot | null>(null);
  const shots = shotsOf(timeline, scene);
  if (shots.length === 0) return null;
  const { width: cw, height: ch } = timeline.canvas;
  // As large as the window allows: at most 78% of its height, 92% of its width and 1100 px wide.
  const largeHeight = `min(78vh, ${(ch / cw) * 92}vw, ${(ch / cw) * 1100}px)`;

  return (
    <>
      <div
        className="-mx-1 no-scrollbar flex gap-2 overflow-x-auto px-1 pb-1"
        aria-label={t("frames")}
      >
        {shots.map((shot) => (
          <figure key={shot.order} className="shrink-0 space-y-1">
            <button
              type="button"
              onClick={() => setEnlarged(shot)}
              title={t("enlarge")}
              aria-label={`${t("enlarge")}: ${t("shot", { n: shot.order || 1 })}`}
              className="block cursor-zoom-in rounded-lg transition hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
            >
              <ShotFrame
                videoId={videoId}
                timeline={timeline}
                shot={shot}
                height="92px"
              />
            </button>
            <figcaption className="text-[11px] text-gray-400 tabular-nums">
              {t("shot", { n: shot.order || 1 })}
            </figcaption>
          </figure>
        ))}
      </div>
      <Dialog
        open={enlarged !== null}
        onOpenChange={(open) => !open && setEnlarged(null)}
      >
        <DialogContent className="flex w-fit max-w-[96vw] flex-col items-center sm:max-w-[96vw]">
          <DialogTitle>
            {t("scene", { n: scene.sceneIndex })} ·{" "}
            {t("shot", { n: enlarged?.order || 1 })}
          </DialogTitle>
          {enlarged && (
            <ShotFrame
              videoId={videoId}
              timeline={timeline}
              shot={enlarged}
              height={largeHeight}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
