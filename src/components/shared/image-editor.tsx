import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { AiIcon, BrushIcon, FloppyDiscIcon, LayerIcon, RegenerateIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  ImageToolsInfo,
  ImageToolsMark,
  ImageToolsSaveResponse,
  ImageToolsTarget,
} from "@shared/image-tools";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A frame's box in the picture — the same split as the server's (`eraser.py` `frames`). */
function frameBox(info: ImageToolsInfo, index: number) {
  const { cols, rows } = info.grid;
  const r = Math.floor(index / cols);
  const c = index % cols;
  const y0 = Math.round((r * info.height) / rows);
  const y1 = Math.round(((r + 1) * info.height) / rows);
  const x0 = Math.round((c * info.width) / cols);
  const x1 = Math.round(((c + 1) * info.width) / cols);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không tải được ảnh."));
    img.src = src;
  });
}

interface AreaMap {
  /** The area number at each pixel (0: none). */
  ids: Uint16Array;
  /** Drawn lines: shared by the areas on both sides, lit with any picked area next to them. */
  lines: Uint8Array;
  width: number;
  height: number;
  lineReach: number;
  /** Area → the much smaller areas inside its outline (a book's worn corners), picked with it. */
  children: Record<string, number[]>;
}

/** The frame's areas and lines, read from the server's map (blue = low byte, green = high byte; alpha 128 = a line). */
async function areaMap(
  dataUrl: string,
  lineReach: number,
  children: Record<string, number[]>,
): Promise<AreaMap> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const ids = new Uint16Array(canvas.width * canvas.height);
  const lines = new Uint8Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    const alpha = data[i * 4 + 3]!;
    // The PNG is written BGRA by OpenCV, read RGBA here: area low byte = blue = data[i*4+2].
    if (alpha > 200) ids[i] = data[i * 4 + 2]! + (data[i * 4 + 1]! << 8);
    else if (alpha > 60) lines[i] = 1;
  }
  return { ids, lines, width: canvas.width, height: canvas.height, lineReach, children };
}

/**
 * What lights up for the picked areas: the areas, and every line within reach of them — a line between a hand and the
 * paper is the hand's outline as much as the paper's (user 25/11/2026: "đầu ngón tay tô thiếu viền").
 */
function litPixels(map: AreaMap, picked: ReadonlySet<number>): Uint8Array {
  const { width: w, height: h, lineReach: r } = map;
  const lit = new Uint8Array(w * h);
  for (let i = 0; i < lit.length; i++) if (picked.has(map.ids[i]!)) lit[i] = 1;
  // Near a lit area, along rows then columns (a square reach, cheap and enough for an outline).
  const across = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) {
      if (lit[y * w + x]) last = x;
      if (x - last <= r) across[y * w + x] = 1;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (lit[y * w + x]) last = x;
      if (last - x <= r) across[y * w + x] = 1;
    }
  }
  const near = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (across[y * w + x]) last = y;
      if (y - last <= r) near[y * w + x] = 1;
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (across[y * w + x]) last = y;
      if (last - y <= r) near[y * w + x] = 1;
    }
  }
  for (let i = 0; i < lit.length; i++) if (!lit[i] && map.lines[i] && near[i]) lit[i] = 1;
  return lit;
}

/**
 * The image tools' editor ("Công cụ ảnh"): click the parts to take out (each click picks the whole area inside one
 * outline, creases and shading too, lit with its outline), or let the AI pick them from words, check what is lit,
 * erase — in every frame of a sprite sheet — or take the plain background off. Each step makes a new picture (undo goes back); "Lưu" keeps the last one in the library
 * and, opened from the studio, picks it for the picture.
 */
export function ImageEditor({
  target,
  suggestion = "",
  onSaved,
}: {
  target: ImageToolsTarget;
  /** Words to start the AI box with ("mẩu bàn dưới tay"). */
  suggestion?: string;
  onSaved?: (result: ImageToolsSaveResponse) => void;
}) {
  const t = useTranslations("imageTools");
  // Plain values, so a parent passing a new object each render doesn't reload the picture.
  const { fileId, videoId, assetId } = target;
  const place = useMemo(
    () => ({ ...(videoId ? { videoId } : {}), ...(assetId ? { assetId } : {}) }),
    [videoId, assetId],
  );
  const [info, setInfo] = useState<ImageToolsInfo | null>(null);
  /** The pictures made so far: the original first, the current one last. */
  const [history, setHistory] = useState<string[]>([fileId]);
  const current = history.at(-1)!;
  const [frame, setFrame] = useState(0);
  const [map, setMap] = useState<AreaMap | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  /** A whole picture (a background): the spots clicked or given by the AI, and what SAM takes for them (lit). */
  const [marks, setMarks] = useState<ImageToolsMark[]>([]);
  const [wholeLit, setWholeLit] = useState<Uint8Array | null>(null);
  const whole = info?.whole === true;
  const [instruction, setInstruction] = useState(suggestion);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<ImageToolsSaveResponse | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const picture = useRef<HTMLImageElement | null>(null);

  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }, []);

  // The picture's size and grid (from the studio picture's words, else read off the picture).
  useEffect(() => {
    let active = true;
    void run("info", async () => {
      const next = await apiClient.imageTools.info({ fileId, ...place });
      if (active) setInfo(next);
    });
    return () => {
      active = false;
    };
  }, [fileId, place, run]);

  // The current picture and the frame's clickable areas, whenever either changes.
  useEffect(() => {
    if (!info) return;
    let active = true;
    setMap(null);
    setSelected(new Set());
    setMarks([]);
    setWholeLit(null);
    if (info.whole) {
      // A whole picture: no areas to read — SAM finds the thing under each click.
      void run("regions", async () => {
        const img = await loadImage(`/api/files/${current}`);
        if (!active) return;
        picture.current = img;
        setMap({
          ids: new Uint16Array(0),
          lines: new Uint8Array(0),
          width: img.naturalWidth,
          height: img.naturalHeight,
          lineReach: 0,
          children: {},
        });
      });
      return () => {
        active = false;
      };
    }
    void run("regions", async () => {
      const [img, regions] = await Promise.all([
        loadImage(`/api/files/${current}`),
        apiClient.imageTools.regions({ ...place, fileId: current, grid: info.grid, frame }),
      ]);
      const next = await areaMap(regions.map, regions.lineReach, regions.children);
      if (!active) return;
      picture.current = img;
      setMap(next);
    });
    return () => {
      active = false;
    };
  }, [info, current, frame, place, run]);

  // A whole picture: what SAM takes for the marks, whenever they change.
  useEffect(() => {
    if (!whole) return;
    if (marks.length === 0) {
      setWholeLit(null);
      return;
    }
    let active = true;
    void run("mask", async () => {
      const answer = await apiClient.imageTools.mask({ ...place, fileId: current, marks });
      const img = await loadImage(answer.mask);
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const lit = new Uint8Array(canvas.width * canvas.height);
      for (let i = 0; i < lit.length; i++) lit[i] = data[i * 4]! > 127 ? 1 : 0;
      if (active) setWholeLit(lit);
    });
    return () => {
      active = false;
    };
  }, [whole, marks, current, place, run]);

  // Draw the frame, with the picked areas lit.
  useEffect(() => {
    const canvas = view.current;
    const img = picture.current;
    if (!canvas || !img || !info || !map) return;
    const box = frameBox(info, frame);
    canvas.width = box.w;
    canvas.height = box.h;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, box.w, box.h);
    ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    const lit = whole ? wholeLit : selected.size > 0 ? litPixels(map, selected) : null;
    if (!lit || lit.length !== box.w * box.h) return;
    const shade = ctx.getImageData(0, 0, box.w, box.h);
    for (let i = 0; i < lit.length; i++) {
      if (!lit[i]) continue;
      // Lit in magenta: what the eraser will take out.
      shade.data[i * 4] = Math.round(shade.data[i * 4]! * 0.35 + 236 * 0.65);
      shade.data[i * 4 + 1] = Math.round(shade.data[i * 4 + 1]! * 0.35 + 72 * 0.65);
      shade.data[i * 4 + 2] = Math.round(shade.data[i * 4 + 2]! * 0.35 + 153 * 0.65);
      shade.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(shade, 0, 0);
  }, [info, map, frame, selected, current, whole, wholeLit]);

  /** A click picks (or unpicks) the area under it — or the nearest one, a click on a drawn line being common. */
  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!map || busy) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (whole) {
      // A whole picture: a click adds a spot for SAM; a click on what is already lit takes the nearest spot away.
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const at = Math.floor(py * map.height) * map.width + Math.floor(px * map.width);
      if (wholeLit?.[at]) {
        setMarks((prev) => {
          if (prev.length === 0) return prev;
          let best = 0;
          prev.forEach((m, i) => {
            const d = (m.point[0] - px) ** 2 + (m.point[1] - py) ** 2;
            const b = (prev[best]!.point[0] - px) ** 2 + (prev[best]!.point[1] - py) ** 2;
            if (d < b) best = i;
          });
          return prev.filter((_, i) => i !== best);
        });
      } else setMarks((prev) => [...prev, { point: [px, py] }]);
      return;
    }
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * map.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * map.height);
    let id = 0;
    for (let r = 0; r <= 8 && !id; r++) {
      for (let dy = -r; dy <= r && !id; dy++)
        for (let dx = -r; dx <= r && !id; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (px >= 0 && py >= 0 && px < map.width && py < map.height) id = map.ids[py * map.width + px]!;
        }
    }
    if (!id) return;
    // The area with the small ones inside its outline (a book with its worn corners).
    const group = [id, ...(map.children[String(id)] ?? [])];
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !next.has(id);
      for (const area of group) {
        if (on) next.add(area);
        else next.delete(area);
      }
      return next;
    });
  };

  const propose = () =>
    void run("propose", async () => {
      if (!info) return;
      const answer = await apiClient.imageTools.propose({ ...place, fileId: current, grid: info.grid, frame, instruction });
      if (answer.marks) setMarks(answer.marks);
      else setSelected(new Set(answer.ids));
      const any = answer.marks ? answer.marks.length > 0 : answer.ids.length > 0;
      setNotice(
        [
          any ? t("proposed", { parts: answer.parts.join(", ") }) : t("proposedNone"),
          answer.cannot.length ? t("cannot", { parts: answer.cannot.join("; ") }) : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    });

  const erase = () =>
    void run("erase", async () => {
      if (!info) return;
      if (whole) {
        if (marks.length === 0) return;
        // SAM takes the parts, LaMa paints what was behind.
        const result = await apiClient.imageTools.fill({ ...place, fileId: current, marks });
        setHistory((prev) => [...prev, result.fileId]);
        setSaved(null);
        setNotice(t("filled"));
        return;
      }
      if (selected.size === 0) return;
      const result = await apiClient.imageTools.erase({ ...place, fileId: current, grid: info.grid, frame, ids: [...selected] });
      setHistory((prev) => [...prev, result.fileId]);
      setSaved(null);
      setNotice(info.frames > 1 ? t("erasedSheet", { frames: info.frames }) : t("erased"));
    });

  const background = () =>
    void run("background", async () => {
      const result = await apiClient.imageTools.background({ ...place, fileId: current });
      setHistory((prev) => [...prev, result.fileId]);
      setSaved(null);
      setNotice(t("backgroundDone"));
    });

  const save = () =>
    void run("save", async () => {
      const result = await apiClient.imageTools.save({
        fileId: current,
        sourceFileId: fileId,
        ...place,
        ...(notice ? { note: notice } : {}),
      });
      setSaved(result);
      setNotice(result.picked ? t("savedPicked", { count: result.picked }) : t("saved"));
      onSaved?.(result);
    });

  const changed = history.length > 1;
  return (
    <div className="flex min-h-0 flex-col gap-4 lg:flex-row">
      {/* The frame, large: click a part to light it. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-[repeating-conic-gradient(#e5e7eb_0_25%,#f9fafb_0_50%)] bg-[length:20px_20px] dark:border-gray-800 dark:bg-[repeating-conic-gradient(#1f2937_0_25%,#111827_0_50%)]">
          <canvas
            ref={view}
            onClick={pick}
            className={cn("max-h-[60vh] w-auto max-w-full", map && !busy ? "cursor-crosshair" : "opacity-60")}
            aria-label={t("canvasLabel")}
          />
          {busy && busy !== "info" ? (
            <span className="absolute inset-0 flex items-center justify-center gap-2 bg-white/40 text-sm font-medium text-gray-700 dark:bg-gray-900/40 dark:text-gray-200">
              <Spinner className="size-5" />
              {t(`busy.${busy}`)}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">{whole ? t("clickHintWhole") : t("clickHint")}</p>
        {info && info.frames > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="me-1 text-xs text-gray-500 dark:text-gray-400">{t("frame")}</span>
            {Array.from({ length: info.frames }, (_, i) => (
              <button
                key={i}
                type="button"
                disabled={busy !== null}
                onClick={() => setFrame(i)}
                className={cn(
                  "size-7 cursor-pointer rounded-md border text-xs font-semibold tabular-nums transition-colors disabled:cursor-default",
                  i === frame
                    ? "border-brand-500 bg-brand-500 text-white dark:border-brand-400"
                    : "border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:text-gray-300 dark:hover:border-gray-700",
                )}
              >
                {i + 1}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* The tools. */}
      <div className="flex w-full shrink-0 flex-col gap-4 lg:w-80">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("aiTitle")}</h3>
          <Input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder={t("aiPlaceholder")}
            aria-label={t("aiTitle")}
            disabled={busy !== null}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full rounded-full"
            disabled={busy !== null || !instruction.trim() || !map}
            onClick={propose}
          >
            <AiIcon className="size-4" />
            {t("aiPick")}
          </Button>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {whole ? t("marked", { count: marks.length }) : t("selected", { count: selected.size })}
            </h3>
            {selected.size > 0 || marks.length > 0 ? (
              <button
                type="button"
                className="cursor-pointer text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                onClick={() => {
                  setSelected(new Set());
                  setMarks([]);
                }}
              >
                {t("clear")}
              </button>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            className="w-full rounded-full"
            disabled={busy !== null || (whole ? marks.length === 0 || !wholeLit : selected.size === 0)}
            onClick={erase}
          >
            <BrushIcon className="size-4" />
            {info && info.frames > 1 ? t("eraseSheet", { frames: info.frames }) : t("erase")}
          </Button>
          {whole ? null : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full rounded-full"
              disabled={busy !== null || !map}
              onClick={background}
            >
              <LayerIcon className="size-4" />
              {t("background")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full rounded-full"
            disabled={busy !== null || !changed}
            onClick={() => {
              setHistory((prev) => prev.slice(0, -1));
              setSaved(null);
              setNotice(null);
            }}
          >
            <RegenerateIcon className="size-4" />
            {t("undo")}
          </Button>
        </section>

        <section className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-800">
          <Button
            type="button"
            className="w-full rounded-full"
            disabled={busy !== null || !changed || saved !== null}
            onClick={save}
          >
            <FloppyDiscIcon className="size-4" />
            {videoId && assetId ? t("saveAndPick") : t("save")}
          </Button>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("saveHint")}</p>
        </section>

        {notice ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
            {notice}
          </p>
        ) : null}
        {error ? <p className="text-xs text-red-500 dark:text-red-400">{error}</p> : null}
        {changed ? (
          <a
            href={`/api/files/${current}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            {t("openWhole")}
          </a>
        ) : null}
      </div>
    </div>
  );
}
