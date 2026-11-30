import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import type { EditPlanDiagnostic, EditPlanScene } from "../../../shared/edit-plan.js";
import {
  DECOR_LAYER,
  type TimelineCanvas,
  type TimelineKeyframe,
  type TimelineMedia,
  type VisualClip,
} from "../../../shared/timeline.js";
import {
  SWARM_ARROW,
  SWARM_CURSORS,
  SWARM_KEY_STEP_MS,
  SWARM_MS,
  swarmArrowPx,
  swarmCursorLayout,
  swarmFlights,
  swarmTextColor,
  type SwarmTuning,
} from "../../../shared/swarm-motion.js";
import { dataDir } from "../../env.js";
import { vietnameseFonts } from "../../services/capcut/fonts.js";

/**
 * "Bầy con trỏ" — a decoration the user asked for (25/11/2026, after the swarm-cursors Chrome extension): a flock
 * of coloured multiplayer cursors, each with a name tag, flies in from both sides, circles the middle of the frame
 * and scatters out again at the start of the scenes picked in step 3's build dialog. Written for Sunbee from
 * scratch (the extension has no licence): own cursor drawing, own motion — a seek/orbit/separate steering run at
 * 60 Hz, sampled into linear keyframes so CapCut plays exactly what was simulated.
 *
 * Every cursor is one picture (pointer + tag, a PNG drawn here; the name written by ffmpeg) on its own layer from
 * `DECOR_LAYER` up: decoration, outside the shots — the layout checks and the AI's look at the frames skip it.
 * No sound and no AI call: switching it on or moving it costs nothing.
 */

// ---------------------------------------------------------------- drawing

interface CursorPicture {
  path: string;
  /** PNG pixels. */
  width: number;
  height: number;
  /** Where the pointer's tip is in the PNG. */
  hotX: number;
  hotY: number;
}

/** Drawn at twice the canvas size, so it stays sharp. */
const DRAW_SCALE = 2;
const DRAW_VERSION = 3;

function insidePolygon(x: number, y: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edgeDistance(x: number, y: number, poly: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j]!;
    const [bx, by] = poly[i]!;
    const vx = bx - ax;
    const vy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
    best = Math.min(best, Math.hypot(x - ax - t * vx, y - ay - t * vy));
  }
  return best;
}

/** Signed distance to a rounded rectangle (negative inside). */
function roundRect(x: number, y: number, left: number, top: number, w: number, h: number, r: number): number {
  const qx = Math.abs(x - (left + w / 2)) - (w / 2 - r);
  const qy = Math.abs(y - (top + h / 2)) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8);
  ihdr.writeUInt8(6, 9);
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** The pointer and an empty tag (pixels), and where the name goes — laid out by `swarmCursorLayout`. */
export function drawCursorShape(name: string, color: string, arrowPx: number): { width: number; height: number; rgba: Buffer; hotX: number; hotY: number; tag: { left: number; top: number; width: number; height: number }; fontPx: number } {
  const layout = swarmCursorLayout(name, arrowPx);
  const { unit: u, pad, width, height, fontPx, stroke } = layout;
  const { left: tagLeft, top: tagTop, width: tagW, height: tagH, radius } = layout.tag;
  const arrow = SWARM_ARROW.map(([x, y]) => [pad + x * u, pad + y * u] as const);
  const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
  const shadowOffset = 1.2 * u;
  const shadowSoft = 2.2 * u;
  /** The top-most colour at one point, alpha 0..1 (straight, not premultiplied). */
  const sample = (x: number, y: number): [number, number, number, number] => {
    if (roundRect(x, y, tagLeft, tagTop, tagW, tagH, radius) <= 0) return [cr, cg, cb, 1];
    if (insidePolygon(x, y, arrow)) return [cr, cg, cb, 1];
    if (edgeDistance(x, y, arrow) <= stroke) return [255, 255, 255, 1];
    // A soft shadow just below both shapes.
    const sy = y - shadowOffset;
    const toArrow = insidePolygon(x, sy, arrow) ? 0 : Math.max(0, edgeDistance(x, sy, arrow) - stroke);
    const toTag = Math.max(0, roundRect(x, sy, tagLeft, tagTop, tagW, tagH, radius));
    const d = Math.min(toArrow, toTag);
    return d < shadowSoft ? [0, 0, 0, 0.28 * (1 - d / shadowSoft)] : [0, 0, 0, 0];
  };
  const rgba = Buffer.alloc(width * height * 4);
  const SS = 4;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const [sr, sg, sb, sa] = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const o = (py * width + px) * 4;
      if (a > 0) {
        rgba[o] = Math.round(r / a);
        rgba[o + 1] = Math.round(g / a);
        rgba[o + 2] = Math.round(b / a);
        rgba[o + 3] = Math.round((a / (SS * SS)) * 255);
      }
    }
  }
  return { width, height, rgba, hotX: pad, hotY: pad, tag: { left: tagLeft, top: tagTop, width: tagW, height: tagH }, fontPx };
}

let fontFile: Promise<string | null> | null = null;
/** A bold sans with Vietnamese: Segoe UI Bold on Windows, else the first CapCut font that has it. */
function tagFont(): Promise<string | null> {
  fontFile ??= (async () => {
    const segoe = join(process.env.WINDIR ?? "C:\\Windows", "Fonts", "segoeuib.ttf");
    if (existsSync(segoe)) return segoe;
    const faces = await vietnameseFonts().catch(() => []);
    return faces[0]?.file ?? null;
  })();
  return fontFile;
}

const ffmpegPath = (path: string) => path.replace(/\\/g, "/").replace(/:/g, "\\:");
const ffmpegText = (text: string) => text.replace(/\\/g, "\\\\").replace(/'/g, "\u2019").replace(/:/g, "\\:").replace(/%/g, "\\%");

function runFfmpeg(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore", windowsHide: true });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

const swarmCursorDir = () => join(dataDir(), "cache", "swarm-cursors");

/** One cursor's picture (cached by name, colour and size). The tag stays empty when ffmpeg can't write the name. */
async function cursorPicture(name: string, color: string, arrowPx: number): Promise<CursorPicture> {
  const dir = swarmCursorDir();
  const key = createHash("sha1").update(JSON.stringify([DRAW_VERSION, name, color, arrowPx])).digest("hex").slice(0, 16);
  const path = join(dir, `${key}.png`);
  const shape = drawCursorShape(name, color, arrowPx);
  const picture = { path, width: shape.width, height: shape.height, hotX: shape.hotX, hotY: shape.hotY };
  if (existsSync(path)) return picture;
  await mkdir(dir, { recursive: true });
  const bare = join(dir, `${key}.shape.png`);
  await writeFile(bare, encodePng(shape.width, shape.height, shape.rgba));
  const font = await tagFont();
  const { tag, fontPx } = shape;
  const written =
    font &&
    (await runFfmpeg([
      "-y",
      "-loglevel",
      "error",
      "-i",
      bare,
      "-vf",
      `format=rgba,drawtext=fontfile='${ffmpegPath(font)}':text='${ffmpegText(name)}':fontsize=${fontPx}:fontcolor=${swarmTextColor(color)}:x=${tag.left}+(${tag.width}-text_w)/2:y=${tag.top}+(${tag.height}-(max_glyph_a-max_glyph_d))/2`,
      "-frames:v",
      "1",
      `${path}.tmp.png`,
    ]));
  if (written) {
    await rename(`${path}.tmp.png`, path);
    await rm(bare, { force: true });
  } else {
    await rename(bare, path);
  }
  return picture;
}

// ---------------------------------------------------------------- clips

/**
 * The swarm's clips starting at `startMs` (layers `DECOR_LAYER`…). `mediaIdOf` hands out media ids the way the
 * builder does; the swarm of every scene reuses the same pictures and layers.
 */
export async function swarmAt(opts: {
  canvas: TimelineCanvas;
  startMs: number;
  durationMs: number;
  seed: string;
  count?: number;
  tuning?: SwarmTuning;
  mediaIdFor: (picture: { path: string; width: number; height: number }) => string;
  idPrefix: string;
}): Promise<VisualClip[]> {
  const { canvas, startMs, durationMs } = opts;
  const flights = swarmFlights(canvas, opts.count ?? SWARM_CURSORS, durationMs, opts.seed, opts.tuning);
  const arrowPx = Math.round(swarmArrowPx(canvas.height, opts.tuning) * DRAW_SCALE);
  const clips: VisualClip[] = [];
  for (const [i, flight] of flights.entries()) {
    const picture = await cursorPicture(flight.name, flight.color, arrowPx);
    const mediaId = opts.mediaIdFor(picture);
    // Drawn at its own size on the canvas (half the PNG's pixels), placed by its centre.
    const contain = Math.min(canvas.width / picture.width, canvas.height / picture.height);
    const scale = 1 / (DRAW_SCALE * contain);
    const offX = (picture.width / 2 - picture.hotX) / DRAW_SCALE;
    const offY = (picture.height / 2 - picture.hotY) / DRAW_SCALE;
    const at = (p: { x: number; y: number }) => ({
      x: ((p.x + offX) / canvas.width) * 2 - 1,
      y: ((p.y + offY) / canvas.height) * 2 - 1,
    });
    const keyframes: TimelineKeyframe[] = flight.points
      .map((p, k) => ({ atMs: Math.min(durationMs, k * SWARM_KEY_STEP_MS), ...at(p), easing: "linear" as const }))
      .filter((k, n, all) => n === 0 || k.atMs > all[n - 1]!.atMs);
    // One still in the frame at the end fades out instead of vanishing (as `swarmFlightAt` plays it).
    if (flight.fadesOut) {
      const last = keyframes.at(-1)!;
      keyframes.splice(keyframes.length - 1, 0, { atMs: Math.max(0, durationMs - 160), opacity: 1 });
      last.opacity = 0;
    }
    clips.push({
      id: `${opts.idPrefix}-${i + 1}`,
      mediaId,
      role: "cutout",
      startMs,
      durationMs,
      layer: DECOR_LAYER + i,
      fit: "contain",
      transform: { ...at(flight.points[0]!), scale, rotation: 0, opacity: 1 },
      keyframes,
    });
  }
  return clips;
}

/**
 * Lays the swarm at the start of each scene the video picked (`Video.swarmScenes`, set in step 3's build dialog)
 * that this build reaches. A scene too close to the end for the whole flight gets a shorter one (≥ 1.5 s).
 */
export async function addSwarmCursors(opts: {
  video: { id: string; swarmScenes?: number[] };
  canvas: TimelineCanvas;
  scenes: EditPlanScene[];
  visual: VisualClip[];
  media: Map<string, TimelineMedia>;
  /** Where the timeline ends. */
  cursor: number;
  diag: (d: Omit<EditPlanDiagnostic, "autoFixed"> & { autoFixed?: boolean }) => void;
}): Promise<void> {
  const wanted = [...new Set(opts.video.swarmScenes ?? [])].sort((a, b) => a - b);
  if (wanted.length === 0) return;
  const mediaIdFor = (picture: { path: string; width: number; height: number }) => {
    const known = opts.media.get(picture.path);
    if (known) return known.id;
    const id = `m${opts.media.size + 1}`;
    opts.media.set(picture.path, { id, kind: "image", path: picture.path, width: picture.width, height: picture.height, hasAlpha: true });
    return id;
  };
  const laid: number[] = [];
  const outside: number[] = [];
  let previousEnd = -Infinity;
  for (const sceneIndex of wanted) {
    const scene = opts.scenes.find((s) => s.sceneIndex === sceneIndex);
    if (!scene) {
      outside.push(sceneIndex);
      continue;
    }
    // Two flights never overlap: they share the layers.
    const startMs = Math.max(scene.startMs, previousEnd);
    const durationMs = Math.min(SWARM_MS, opts.cursor - startMs);
    if (durationMs < 1500) {
      outside.push(sceneIndex);
      continue;
    }
    const clips = await swarmAt({
      canvas: opts.canvas,
      startMs,
      durationMs,
      seed: `${opts.video.id}|${sceneIndex}`,
      idPrefix: `swarm-s${sceneIndex}`,
      mediaIdFor,
    });
    opts.visual.push(...clips);
    previousEnd = startMs + durationMs;
    laid.push(sceneIndex);
  }
  if (laid.length > 0) {
    opts.diag({
      ruleId: "DECOR_SWARM",
      severity: "info",
      message: `Bầy con trỏ (${SWARM_CURSORS} con trỏ, ${(SWARM_MS / 1000).toFixed(1).replace(".", ",")} s) ở đầu cảnh ${laid.join(", ")}.`,
      owner: "builder",
      autoFixed: true,
    });
  }
  if (outside.length > 0) {
    opts.diag({
      ruleId: "DECOR_SWARM_SKIPPED",
      severity: "info",
      message: `Không đặt bầy con trỏ ở cảnh ${outside.join(", ")}: lần dựng này không tới cảnh đó, hoặc còn dưới 1,5 s tới cuối video.`,
      owner: "builder",
    });
  }
}
