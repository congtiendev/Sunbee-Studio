import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { SpritePreviewResponse, SpritePreviewTalk } from "@shared/edit-plan";
import type { FrameRatio, RequiredAsset } from "@shared/types";
import { useEffect, useMemo, useRef, useState } from "react";

type PlayMode = "builder" | "pingpong" | "loop" | "hold";
type Backdrop = "room" | "dark" | "check" | "white";

/** A neighbouring pair of drawings differing on more than this share of the figure redraws hair/ears/clothes: it shimmers. */
const SHIMMER_SHARE = 0.1;
/** Height of the stage (px) the frame ratio sets the width from. */
const STAGE_H = 420;

/** Share of the figure's pixels that change between two cut frames (they share one box, so no alignment is needed). */
function differenceOf(a: ImageData, b: ImageData): number {
  let body = 0;
  let diff = 0;
  for (let p = 0; p < a.data.length; p += 4) {
    if (a.data[p + 3]! <= 20 && b.data[p + 3]! <= 20) continue;
    body++;
    const d =
      Math.abs(a.data[p]! - b.data[p]!) + Math.abs(a.data[p + 1]! - b.data[p + 1]!) + Math.abs(a.data[p + 2]! - b.data[p + 2]!) + Math.abs(a.data[p + 3]! - b.data[p + 3]!);
    if (d > 90) diff++;
  }
  return body ? diff / body : 0;
}

/**
 * Step 2's sprite preview: the picked sheet cut into frames by the builder's own code and played as a shot would play
 * it (its schedule against a made-up voice), or back and forth / round / held — with the size in the frame, the
 * backdrop, the frame before shown faintly, and how much each drawing differs from the next.
 */
export default function SpritePreviewDialog({
  open,
  onOpenChange,
  videoId,
  asset,
  frameRatio,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  asset: RequiredAsset | null;
  frameRatio: FrameRatio;
}) {
  const t = useTranslations("videoStudio.assets.spritePreview");
  const [person, setPerson] = useState<boolean | undefined>(undefined);
  const [talk, setTalk] = useState<SpritePreviewTalk>("pattern");
  const [data, setData] = useState<SpritePreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [mode, setMode] = useState<PlayMode>("builder");
  const [ms, setMs] = useState(125);
  const [size, setSize] = useState(80);
  const [backdrop, setBackdrop] = useState<Backdrop>("room");
  const [onion, setOnion] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(0);
  const [shown, setShown] = useState(0);
  const [diffs, setDiffs] = useState<number[]>([]);
  const stage = useRef<HTMLCanvasElement>(null);
  const assetId = asset?.id;

  // The preview from the server (again when it is said to be a person or a thing, or the voice changes).
  useEffect(() => {
    if (!open || !assetId) return;
    let live = true;
    setError(null);
    apiClient.editPlan
      .spritePreview(videoId, assetId, { person, talk })
      .then((r) => {
        if (!live) return;
        setData(r);
        setMs(r.frameMs);
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, [open, videoId, assetId, person, talk]);

  // Its frames as pictures, and how much each differs from the next.
  useEffect(() => {
    if (!data || !assetId) return;
    let live = true;
    const loads = Array.from(
      { length: data.frames },
      (_, i) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`frame ${i + 1}`));
          img.src = apiClient.editPlan.spritePreviewFrameUrl(videoId, assetId, i, { person: data.person });
        }),
    );
    Promise.all(loads)
      .then((imgs) => {
        if (!live) return;
        setImages(imgs);
        const pixels = imgs.map((img) => {
          const c = document.createElement("canvas");
          c.width = data.frameWidth;
          c.height = data.frameHeight;
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, c.width, c.height);
        });
        setDiffs(pixels.length > 1 ? pixels.map((p, i) => differenceOf(p, pixels[(i + 1) % pixels.length]!)) : []);
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, [data, videoId, assetId]);

  const [rw, rh] = frameRatio.split(":").map(Number) as [number, number];
  const stageW = Math.round((STAGE_H * rw) / rh);

  /** The frame shown at a moment of play (ms since it started). */
  const order = useMemo(() => {
    const n = images.length;
    const all = Array.from({ length: n }, (_, k) => k);
    return mode === "pingpong" && n > 2 ? [...all, ...all.slice(1, -1).reverse()] : all;
  }, [images.length, mode]);
  const frameAt = (elapsed: number): number => {
    if (!data || images.length === 0) return 0;
    if (mode === "hold") return held;
    if (mode === "builder") {
      const t = elapsed % data.durationMs;
      return data.schedule.find((s) => t >= s.from && t < s.to)?.frame ?? 0;
    }
    return order[Math.floor(elapsed / ms) % order.length] ?? 0;
  };
  const speakingAt = (elapsed: number) => {
    if (!data) return false;
    if (data.talk !== "pattern") return data.talk === "always";
    return (elapsed % data.durationMs) % data.talkPattern.cycleMs < data.talkPattern.onMs;
  };

  // The stage, drawn every animation frame.
  const clock = useRef({ start: 0, at: 0 });
  const shownRef = useRef(0);
  const tickRef = useRef(-1);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let previous = -1;
    const c = clock.current;
    c.start = performance.now() - c.at;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = stage.current;
      const g = canvas?.getContext("2d");
      if (!canvas || !g) return;
      if (playing) c.at = performance.now() - c.start;
      const elapsed = c.at;
      const frame = frameAt(elapsed);
      if (frame !== shownRef.current) {
        previous = shownRef.current;
        shownRef.current = frame;
        setShown(frame);
      }
      // (The voice bar's cursor: redrawn ten times a second, not every frame.)
      if (Math.floor(elapsed / 100) !== tickRef.current) {
        tickRef.current = Math.floor(elapsed / 100);
        setNow(elapsed);
      }
      // Backdrop.
      if (backdrop === "check") {
        for (let y = 0; y < canvas.height; y += 16)
          for (let x = 0; x < canvas.width; x += 16) {
            g.fillStyle = (x + y) % 32 ? "#bbb" : "#eee";
            g.fillRect(x, y, 16, 16);
          }
      } else {
        g.fillStyle = { room: "#efe3c6", dark: "#202228", white: "#ffffff" }[backdrop];
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
      if (!data || images.length === 0) return;
      // The frames share one box: the figure as tall as `size`% of the frame, on the bottom edge when cut off there.
      const k = (canvas.height * size) / 100 / data.frameHeight;
      const w = data.frameWidth * k;
      const h = data.frameHeight * k;
      const x = (canvas.width - w) / 2;
      const y = data.hints.bust ? canvas.height - h : canvas.height * 0.94 - h;
      if (onion && previous >= 0 && previous !== frame && images[previous]) {
        g.globalAlpha = 0.35;
        g.drawImage(images[previous], x, y, w, h);
        g.globalAlpha = 1;
      }
      const img = images[frame];
      if (img) g.drawImage(img, x, y, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open, data, images, mode, ms, size, backdrop, onion, playing, held, order]);

  const restart = () => {
    clock.current.at = 0;
    clock.current.start = performance.now();
  };
  const hold = (i: number) => {
    setMode("hold");
    setHeld(i);
  };

  const pairs = diffs.map((d, i) => ({ from: i + 1, to: ((i + 1) % diffs.length) + 1, d }));
  // Pairs the play order really goes through: only a forward cycle jumps from the last drawing back to the first.
  const wraps = mode === "loop" || (mode === "builder" && data?.mode === "loop" && !data.person);
  const played = pairs.filter((_, i) => wraps || diffs.length <= 2 || i < diffs.length - 1);
  const shimmer = played.filter((p) => p.d > SHIMMER_SHARE);
  const upscale = data ? (1080 * (size / 100)) / data.frameHeight : 0;
  const select = "h-8 w-full rounded-md border border-gray-300 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200";
  const label = "mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94vh] flex-col sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="line-clamp-2">{asset?.description}</DialogDescription>
        </DialogHeader>

        {error && <p className="text-sm text-red-500 dark:text-red-400">{error}</p>}
        {!data && !error && (
          <div className="flex items-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400">
            <Spinner /> {t("loading")}
          </div>
        )}

        {data && (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <div className="flex justify-center overflow-hidden rounded-lg bg-gray-950 p-2">
                <canvas ref={stage} width={stageW} height={STAGE_H} className="max-h-[52vh] max-w-full rounded" style={{ aspectRatio: `${rw} / ${rh}` }} />
              </div>

              {/* The made-up voice and where play is in it (only the builder's order follows it). */}
              {mode === "builder" && (
                <div>
                  <div className="relative h-5 overflow-hidden rounded bg-gray-200 dark:bg-gray-800">
                    {data.schedule.map((s) => (
                      <span
                        key={`${s.from}-${s.frame}`}
                        className="absolute top-0 h-full border-e border-white/60 text-center text-[9px] leading-5 font-semibold text-gray-700 dark:border-black/40 dark:text-gray-200"
                        style={{
                          left: `${(100 * s.from) / data.durationMs}%`,
                          width: `${(100 * (s.to - s.from)) / data.durationMs}%`,
                          background: speakingAt(s.from) ? "rgba(45,140,235,.25)" : "transparent",
                        }}
                      >
                        {s.to - s.from >= 200 ? s.frame + 1 : ""}
                      </span>
                    ))}
                    <span className="absolute top-0 h-full w-0.5 bg-red-500" style={{ left: `${(100 * (now % data.durationMs)) / data.durationMs}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{t("timelineHint", { seconds: data.durationMs / 1000 })}</p>
                </div>
              )}

              {/* Every cut frame: click to hold it. */}
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(6, Math.max(1, images.length))}, minmax(0, 1fr))` }}>
                {images.map((img, i) => (
                  <button
                    key={img.src}
                    type="button"
                    onClick={() => hold(i)}
                    className={cn(
                      "overflow-hidden rounded-md border bg-[repeating-conic-gradient(#d4d4d4_0%_25%,#f4f4f4_0%_50%)] bg-[length:12px_12px] text-start dark:bg-[repeating-conic-gradient(#2a2a2a_0%_25%,#202020_0%_50%)]",
                      i === shown ? "border-brand-500 ring-brand-500 ring-1" : "border-gray-200 dark:border-gray-700",
                    )}
                  >
                    <img src={img.src} alt="" className="aspect-square w-full object-contain" />
                    <span className="block bg-white/90 px-1.5 py-0.5 text-[10px] text-gray-700 tabular-nums dark:bg-gray-900/90 dark:text-gray-300">
                      {t("frameLabel", { n: i + 1 })}
                      {data.frameShape?.[i] !== undefined && i > 0 && ` · ${t("outline", { pct: Math.round(data.frameShape[i]! * 100) })}`}
                      {data.loopFrames && !data.loopFrames.includes(i) && ` · ${t("notLooped")}`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setPlaying((p) => !p)}>
                  {playing ? t("pause") : t("play")}
                </Button>
                <Button size="sm" variant="outline" onClick={restart}>
                  {t("restart")}
                </Button>
              </div>
              <div>
                <label className={label}>{t("modeLabel")}</label>
                <select className={select} value={mode} onChange={(e) => setMode(e.target.value as PlayMode)}>
                  {(["builder", "pingpong", "loop", "hold"] as const).map((m) => (
                    <option key={m} value={m}>
                      {t(`modes.${m}`)}
                    </option>
                  ))}
                </select>
              </div>
              {mode === "builder" ? (
                <div>
                  <label className={label}>{t("talkLabel")}</label>
                  <select className={select} value={talk} onChange={(e) => setTalk(e.target.value as SpritePreviewTalk)}>
                    {(["pattern", "always", "never"] as const).map((v) => (
                      <option key={v} value={v}>
                        {t(`talk.${v}`)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                mode !== "hold" && (
                  <div>
                    <label className={label}>{t("msLabel", { ms, builder: data.frameMs })}</label>
                    <input type="range" min={60} max={500} step={5} value={ms} onChange={(e) => setMs(Number(e.target.value))} className="w-full" />
                  </div>
                )
              )}
              <div>
                <label className={label}>{t("sizeLabel", { pct: size })}</label>
                <input type="range" min={20} max={100} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-full" />
              </div>
              <div>
                <label className={label}>{t("backdropLabel")}</label>
                <select className={select} value={backdrop} onChange={(e) => setBackdrop(e.target.value as Backdrop)}>
                  {(["room", "dark", "check", "white"] as const).map((b) => (
                    <option key={b} value={b}>
                      {t(`backdrops.${b}`)}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={onion} onChange={(e) => setOnion(e.target.checked)} />
                {t("onion")}
              </label>
              <div>
                <label className={label}>{t("cutAs")}</label>
                <div className="flex gap-1.5">
                  {[true, false].map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => setPerson(v)}
                      className={cn(
                        "h-7 flex-1 cursor-pointer rounded-md border text-[11px] font-semibold",
                        data.person === v
                          ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                          : "border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5",
                      )}
                    >
                      {t(v ? "asPerson" : "asThing")}
                    </button>
                  ))}
                </div>
                {data.person !== data.guessedPerson && <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">{t("overridden")}</p>}
              </div>

              {/* What the builder made of it. */}
              <dl className="space-y-1 rounded-md bg-gray-50 p-2.5 text-[11px] text-gray-700 dark:bg-white/5 dark:text-gray-300">
                <div>{t("stats.grid", { cols: data.grid.cols, rows: data.grid.rows, frames: data.grid.frames, from: t(`gridFrom.${data.gridFrom}`) })}</div>
                <div>{t("stats.cell", { w: Math.floor(data.sourceWidth / data.grid.cols), h: Math.floor(data.sourceHeight / data.grid.rows), fw: data.frameWidth, fh: data.frameHeight })}</div>
                <div className={cn(upscale > 1.6 && "text-amber-600 dark:text-amber-400")}>{t("stats.upscale", { x: upscale.toFixed(1) })}</div>
                <div>{t(`playModes.${data.mode}`, { ms: data.frameMs })}</div>
                {data.loopFrames && data.loopFrames.length < data.frames && <div>{t("stats.loopFrames", { list: data.loopFrames.map((k) => k + 1).join(", ") })}</div>}
                {data.poses && <div>{t("stats.poses", { list: data.poses.map((g) => g.map((k) => k + 1).join("-")).join(" | ") })}</div>}
                {data.distinct !== undefined && <div>{t("stats.distinct", { n: data.distinct, total: data.frames })}</div>}
                {pairs.length > 0 && (
                  <div className="pt-1">
                    <p className="font-semibold">{t("stats.diffTitle")}</p>
                    {pairs.map((p) => (
                      <p key={p.from} className={cn("tabular-nums", p.d > SHIMMER_SHARE && "text-amber-600 dark:text-amber-400", !played.includes(p) && "opacity-50")}>
                        {p.from}→{p.to}: {(p.d * 100).toFixed(1)}%
                      </p>
                    ))}
                  </div>
                )}
              </dl>
              {shimmer.length > 0 ? (
                <p className="rounded-md bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                  {t("shimmer", { pairs: shimmer.map((p) => `${p.from}→${p.to}`).join(", ") })}
                </p>
              ) : (
                pairs.length > 0 && <p className="rounded-md bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">{t("smooth")}</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
