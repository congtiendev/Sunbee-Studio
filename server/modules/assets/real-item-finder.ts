import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plainImageQuery } from "../../../shared/image-query.js";
import { realItemGroups } from "../../../shared/real-items.js";
import type { AssetCandidate, RealBackgroundFindRequest, RealBackgroundFindResponse, User } from "../../../shared/types.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { firstAvailableProvider, runTask, taskContextFor } from "../../services/ai/task.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { findResearchSource } from "../../services/research/registry.js";
import { getScriptAnalysisById } from "../script/repo.js";
import { setSceneResource } from "./repo.js";
import { searchQueryTask } from "./tasks/search-query.js";
import { downloadWebImage, saveWebImage } from "./web-image.js";

type Caller = Pick<User, "id" | "role">;

/** An item smaller than this (on its longer side) goes soft when it is laid on a 1080p frame. */
export const MIN_ITEM_SIDE = 400;
/** Longest side kept. */
const MAX_SIDE = 1600;
/** The picture is looked at on a grid this big to read its transparency. */
const GRID = 128;
const CANDIDATES_PER_QUERY = 10;
const ITEM_BRIEF = "PNG nền trong suốt (transparent background), MỘT vật thể ảnh chụp thật tách nền, rõ nét, không chữ, không watermark, không bóng đổ nền.";

/** What a picture's transparency looks like: how much is see-through, how much is object, whether the corners are clear. */
export interface AlphaStats {
  /** Share of the pixels that are (almost) fully transparent, 0–1. */
  transparent: number;
  /** Share that are opaque enough to be the object. */
  solid: number;
  /** How many of the four corners are transparent (0–4). */
  clearCorners: number;
  /** The object's box on the grid, in grid cells. */
  box: { left: number; top: number; right: number; bottom: number } | null;
}

/** Reads transparency off a GRID×GRID RGBA raster (what ffmpeg returns for the picture scaled to the grid). */
export function alphaStatsOf(rgba: Buffer, grid = GRID): AlphaStats {
  let transparent = 0;
  let solid = 0;
  let left = grid;
  let top = grid;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const alpha = rgba[(y * grid + x) * 4 + 3] ?? 255;
      if (alpha < 16) transparent++;
      if (alpha > 40) {
        solid++;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  const at = (x: number, y: number) => (rgba[(y * grid + x) * 4 + 3] ?? 255) < 16;
  const corners = [at(0, 0), at(grid - 1, 0), at(0, grid - 1), at(grid - 1, grid - 1)].filter(Boolean).length;
  const cells = grid * grid;
  return { transparent: transparent / cells, solid: solid / cells, clearCorners: corners, box: right < 0 ? null : { left, top, right, bottom } };
}

/** Whether a picture is an object with its background really removed: see-through around it, big enough, and an object at all. */
export function acceptsItemPng(
  size: { width: number; height: number },
  stats: AlphaStats,
): { ok: true } | { ok: false; reason: string } {
  if (!size.width || !size.height) return { ok: false, reason: "không đọc được kích thước" };
  if (Math.max(size.width, size.height) < MIN_ITEM_SIDE) return { ok: false, reason: `quá nhỏ (${size.width}×${size.height})` };
  if (stats.transparent < 0.08 || stats.clearCorners < 3) return { ok: false, reason: "chưa tách nền (không có nền trong suốt)" };
  if (stats.solid < 0.03) return { ok: false, reason: "gần như trống" };
  if (stats.transparent > 0.985) return { ok: false, reason: "vật thể quá nhỏ trong ảnh" };
  return { ok: true };
}

function ffmpegRun(args: string[], capture = false): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args]);
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(capture ? Buffer.concat(out) : Buffer.alloc(0)) : reject(new Error(err.trim() || `ffmpeg exited ${code}`))));
  });
}

/**
 * The photo as a PNG for an item: no side longer than MAX_SIDE, its transparency read, and — when it is an object with
 * its background really removed — cropped to the object (a small margin). Not accepted: the reason comes back instead.
 */
export async function preparedItemPng(
  image: { buffer: Buffer; mime: string },
): Promise<{ ok: true; buffer: Buffer; mime: string; width: number; height: number } | { ok: false; reason: string }> {
  const dir = await mkdtemp(join(tmpdir(), "sunbee-item-"));
  try {
    const input = join(dir, "in.bin");
    const normal = join(dir, "n.png");
    const cropped = join(dir, "out.png");
    await writeFile(input, image.buffer);
    await ffmpegRun(["-i", input, "-vf", `scale=w=min(${MAX_SIDE}\\,iw):h=min(${MAX_SIDE}\\,ih):force_original_aspect_ratio=decrease,format=rgba`, "-frames:v", "1", normal]);
    const size = await probeMedia(normal);
    const raster = await ffmpegRun(["-i", normal, "-vf", `scale=${GRID}:${GRID}:flags=area,format=rgba`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"], true);
    const stats = alphaStatsOf(raster);
    const check = acceptsItemPng({ width: size.width ?? 0, height: size.height ?? 0 }, stats);
    if (!check.ok) return check;
    // Cropped to the object with a margin of 2% of the longer side.
    const box = stats.box!;
    const w = size.width!;
    const h = size.height!;
    const pad = Math.round(Math.max(w, h) * 0.02);
    const x0 = Math.max(0, Math.floor((box.left / GRID) * w) - pad);
    const y0 = Math.max(0, Math.floor((box.top / GRID) * h) - pad);
    const x1 = Math.min(w, Math.ceil(((box.right + 1) / GRID) * w) + pad);
    const y1 = Math.min(h, Math.ceil(((box.bottom + 1) / GRID) * h) + pad);
    // The object itself must still be big enough once cut out of its canvas.
    if (Math.max(x1 - x0, y1 - y0) < MIN_ITEM_SIDE * 0.75) return { ok: false, reason: `vật thể quá nhỏ sau khi cắt (${x1 - x0}×${y1 - y0})` };
    await ffmpegRun(["-i", normal, "-vf", `crop=${x1 - x0}:${y1 - y0}:${x0}:${y0}`, "-frames:v", "1", cropped]);
    return { ok: true, buffer: await readFile(cropped), mime: "image/png", width: x1 - x0, height: y1 - y0 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Finds a real photo of an object with its background already removed, for one real item: asks the web search for a
 * transparent-background PNG, downloads the candidates (PNG/WebP first) one by one and takes the FIRST whose
 * transparency is real (see-through corners and surroundings, big enough) — a "PNG" that is really a white box is
 * refused. It is saved to the library and picked for every scene that shows the same item.
 */
export async function findRealItem(caller: Caller, req: RealBackgroundFindRequest): Promise<RealBackgroundFindResponse> {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, req.videoId);
  if (!video?.scriptVersionId) throw new Error("Video chưa có bản phân cảnh.");
  const version = getScriptAnalysisById(caller.id, admin, video.scriptVersionId);
  if (!version) throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const group = realItemGroups(version.scenes).find((g) => g.slots.some((s) => s.assetId === req.assetId));
  if (!group) throw new Error("Tài nguyên này không phải item ảnh thật.");

  const ctx = taskContextFor(caller.id);
  const provider = firstAvailableProvider(ctx);
  const source = findResearchSource("claude-image-search");
  if (!source || !provider) throw new Error("Cần thiết lập Anthropic API key để tìm ảnh trên web.");
  const scene = version.scenes.find((s) => s.index === group.slots[0]!.sceneIndex);
  const sceneContext = scene ? `${scene.content} | ${scene.visualDescription}`.slice(0, 600) : undefined;

  let queries: string[] = [];
  try {
    queries = await runTask(searchQueryTask, { description: group.object, sceneContext, mediaType: "image", provider }, ctx);
  } catch {
    // The plain query below stands in.
  }
  if (queries.length === 0) queries = [plainImageQuery(group.object)];

  const looksTransparent = (url: string) => (/\.(png|webp)(?:[?#]|$)/i.test(url) ? 0 : 1);
  let tried = 0;
  const reasons: string[] = [];
  for (const query of queries.slice(0, 2)) {
    let candidates: AssetCandidate[];
    try {
      const found = await source.search(
        { query: `${query} PNG transparent background. ${ITEM_BRIEF}`, mediaType: "image" },
        { userId: caller.id, isAdmin: admin, apiKey: undefined, ai: ctx, description: group.object, sceneContext },
      );
      candidates = found.candidates;
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : String(err));
      continue;
    }
    const usable = candidates.filter((c) => c.mediaType === "image" && c.url).sort((a, b) => looksTransparent(a.url!) - looksTransparent(b.url!));
    for (const candidate of usable.slice(0, CANDIDATES_PER_QUERY)) {
      tried += 1;
      try {
        const prepared = await preparedItemPng(await downloadWebImage(candidate.url!));
        if (!prepared.ok) {
          reasons.push(prepared.reason);
          continue;
        }
        const saved = await saveWebImage(caller, prepared, {
          name: `${group.code} ${group.object}`.slice(0, 120),
          tags: ["item-anh-that", "tim-tu-dong"],
          description: `Item ảnh thật: ${group.object}. Nguồn: ${candidate.pageUrl ?? candidate.url}`,
        });
        const fileUrl = `/api/files/${saved.fileId}`;
        const pick: AssetCandidate = { sourceKey: "library", externalId: saved.id, mediaType: "image", title: saved.name, previewUrl: fileUrl, url: fileUrl, description: saved.description };
        for (const slot of group.slots) {
          setSceneResource(caller.id, { videoId: req.videoId, assetId: slot.assetId, assetDescription: group.description, candidate: pick });
        }
        return { found: true, tried, width: prepared.width, height: prepared.height, candidate: pick };
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : String(err));
      }
    }
  }
  return { found: false, tried, reason: reasons.length ? [...new Set(reasons)].slice(0, 3).join("; ") : "Không tìm được PNG nền trong suốt phù hợp." };
}
