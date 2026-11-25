import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
  ImageToolsApplyRequest,
  ImageToolsBackgroundRequest,
  ImageToolsDuplicate,
  ImageToolsDuplicatesRequest,
  ImageToolsDuplicatesResponse,
  ImageToolsFillRequest,
  ImageToolsMark,
  ImageToolsMaskRequest,
  ImageToolsMaskResponse,
  ImageToolsEraseRequest,
  ImageToolsGrid,
  ImageToolsInfo,
  ImageToolsProposeRequest,
  ImageToolsProposeResponse,
  ImageToolsRegionsRequest,
  ImageToolsRegionsResponse,
  ImageToolsResult,
  ImageToolsSaveRequest,
  ImageToolsSaveResponse,
  ImageToolsTarget,
} from "../../../shared/image-tools.js";
import type { AssetCandidate, User } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { firstAvailableProvider, runTask, taskContextFor } from "../../services/ai/task.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { createLibraryAsset, listSceneResources, setSceneResource } from "../assets/repo.js";
import { loadPlanSetup } from "../edit-plan/plan-setup.js";
import { gridFromDescription, sheetGridInImage } from "../edit-plan/sprites.js";
import { runImageTool } from "./eraser.js";
import { boxPartsTask } from "./tasks/box-parts.js";
import { findDuplicatesTask, type FoundDuplicate } from "./tasks/find-duplicates.js";

type Caller = Pick<User, "id" | "role">;

/** The note a picture saved from the image tools carries (its library description starts with it). */
export const EDITED_MARK = "Công cụ ảnh:";

/** The caller's file, or an error a route answers with 404. */
export class NotFoundError extends Error {}

function fileOf(caller: Caller, fileId: string) {
  const file = getFileForUser(caller.id, caller.role === "admin", fileId);
  if (!file) throw new NotFoundError("Không tìm thấy ảnh.");
  if (!file.mime.startsWith("image/")) throw new Error("Tệp này không phải ảnh.");
  return file;
}

/** The video picture the tools were opened on (its words give the sprite grid); the caller's access is checked by the route. */
function videoAssetOf(caller: Caller, target: ImageToolsTarget) {
  if (!target.videoId || !target.assetId) return null;
  const { version } = loadPlanSetup(caller, target.videoId);
  return version.scenes.flatMap((s) => s.requiredAssets).find((a) => a.id === target.assetId) ?? null;
}

const clampGrid = (grid: ImageToolsGrid): [number, number] => [
  Math.min(8, Math.max(1, Math.round(grid.cols) || 1)),
  Math.min(8, Math.max(1, Math.round(grid.rows) || 1)),
];

/** The picture's size and grid: from the video picture's words, else read off the picture, else a single picture. */
export async function imageInfo(caller: Caller, target: ImageToolsTarget): Promise<ImageToolsInfo> {
  const file = fileOf(caller, target.fileId);
  const size = await probeMedia(file.absolutePath);
  if (!size.width || !size.height) throw new Error("Không đọc được kích thước ảnh.");
  const asset = videoAssetOf(caller, target);
  const { whole } = await runImageTool<{ whole: boolean }>({ cmd: "whole", image: file.absolutePath });
  const grid = whole
    ? { cols: 1, rows: 1, frames: 1 }
    : ((asset ? gridFromDescription(asset.description) : null) ??
      (await sheetGridInImage(file.absolutePath, size.width, size.height)) ?? { cols: 1, rows: 1, frames: 1 });
  return {
    width: size.width,
    height: size.height,
    grid: { cols: grid.cols, rows: grid.rows },
    frames: grid.frames,
    whole,
    ...(asset ? { description: asset.description } : {}),
  };
}

const cleanMarks = (marks: ImageToolsMark[] | undefined): ImageToolsMark[] => {
  const unit = (n: unknown) => Math.min(1, Math.max(0, Number(n) || 0));
  return (marks ?? [])
    .filter((m) => Array.isArray(m?.point) && m.point.length === 2)
    .slice(0, 40)
    .map((m) => ({
      point: [unit(m.point[0]), unit(m.point[1])] as [number, number],
      ...(Array.isArray(m.box) && m.box.length === 4
        ? { box: m.box.map(unit) as [number, number, number, number] }
        : {}),
      ...(Array.isArray(m.keep)
        ? {
            keep: m.keep
              .filter((k) => Array.isArray(k) && k.length === 2)
              .slice(0, 8)
              .map((k) => [unit(k[0]), unit(k[1])] as [number, number]),
          }
        : {}),
    }));
};

/** A whole picture: what SAM takes for the marks, as a picture to light (white = what goes). */
export function wholeMask(caller: Caller, req: ImageToolsMaskRequest): Promise<ImageToolsMaskResponse> {
  const marks = cleanMarks(req.marks);
  if (marks.length === 0) throw new Error("Chưa chọn phần nào.");
  const file = fileOf(caller, req.fileId);
  return withTemp(async (dir) => {
    const out = join(dir, "mask.png");
    await runImageTool({ cmd: "sam", image: file.absolutePath, out, parts: marks });
    return { mask: `data:image/png;base64,${(await readFile(out)).toString("base64")}` };
  });
}

/** A whole picture: the marked parts taken out and what was behind painted in (SAM + LaMa) — a new picture. */
export function fillParts(caller: Caller, req: ImageToolsFillRequest): Promise<ImageToolsResult> {
  const marks = cleanMarks(req.marks);
  if (marks.length === 0) throw new Error("Chưa chọn phần nào để xoá.");
  const file = fileOf(caller, req.fileId);
  return withTemp(async (dir) => {
    const out = join(dir, "out.png");
    const answer = await runImageTool<{ erased: number[] }>({ cmd: "fill", image: file.absolutePath, out, parts: marks });
    return { ...(await keep(caller, out, file.originalName)), erased: answer.erased };
  });
}

/** The grid view of one frame of a picture, as a data URL (what the AI reads coordinates from). */
async function gridView(
  path: string,
  grid: [number, number],
  dir: string,
  name: string,
  frame = 0,
): Promise<{ image: string; size: { width: number; height: number } }> {
  const overlay = join(dir, `${name}.png`);
  const size = await runImageTool<{ width: number; height: number }>({ cmd: "grid", image: path, grid, frame, overlay });
  return {
    image: `data:image/png;base64,${(await readFile(overlay)).toString("base64")}`,
    size: { width: size.width, height: size.height },
  };
}

/** Kept per pair of pictures: the same background and sprites are not looked at twice. */
const duplicatesCache = (key: string) =>
  join(dataDir(), "cache", "image-tools-duplicates", `${createHash("sha1").update(key).digest("hex").slice(0, 24)}.json`);

/**
 * The AI looks at each shot's background and the pictures laid over it for a thing shown twice (two mics) and says
 * which copy goes (user 25/11/2026: "AI cần phân biệt được phần tử trùng lặp vô lý, và đề xuất phương án edit ảnh
 * xoá bỏ"). Nothing is changed here: the proposals are shown, then applied one by one (`applyFix`).
 */
export async function findDuplicates(
  caller: Caller,
  req: ImageToolsDuplicatesRequest,
): Promise<ImageToolsDuplicatesResponse> {
  const { version } = loadPlanSetup(caller, req.videoId);
  const ctx = taskContextFor(caller.id);
  const provider = firstAvailableProvider(ctx, "claude");
  if (!provider) throw new Error("Cần thiết lập API key (Anthropic hoặc OpenAI) để AI soát ảnh.");
  const picks = new Map(listSceneResources(req.videoId).map((r) => [r.assetId, r] as const));
  const fileOfPick = (assetId: string) => {
    const url = picks.get(assetId)?.candidate.url;
    const id = url ? /^\/api\/files\/([^/?#]+)/.exec(url)?.[1] : undefined;
    return id ? getFileForUser(caller.id, caller.role === "admin", id) : null;
  };
  const out: ImageToolsDuplicate[] = [];
  let checked = 0;
  const seen = new Set<string>();
  await withTemp(async (dir) => {
    for (const scene of version.scenes) {
      if (req.fromScene !== undefined && scene.index < req.fromScene) continue;
      if (req.toScene !== undefined && scene.index > req.toScene) continue;
      const shots = [...new Set(scene.requiredAssets.map((a) => a.shot).filter((s): s is number => s !== undefined))];
      for (const shot of shots) {
        const assets = scene.requiredAssets.filter((a) => a.shot === shot && (a.type === "image" || a.type === "graphic"));
        const bg = assets.find((a) => a.layer === "scene");
        const bgFile = bg ? fileOfPick(bg.id) : null;
        const layers = assets
          .filter((a) => a.layer === "cutout")
          .map((a) => ({ asset: a, file: fileOfPick(a.id) }))
          .filter((l): l is { asset: typeof l.asset; file: NonNullable<typeof l.file> } => l.file !== null);
        if (!bg || !bgFile || layers.length === 0) continue;
        const key = [bgFile.id, ...layers.map((l) => l.file.id)].join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        checked++;
        const grids = await Promise.all(
          layers.map(async (l) => {
            const size = await probeMedia(l.file.absolutePath);
            const g =
              gridFromDescription(l.asset.description) ??
              (size.width && size.height ? await sheetGridInImage(l.file.absolutePath, size.width, size.height) : null) ??
              { cols: 1, rows: 1, frames: 1 };
            return { cols: g.cols, rows: g.rows };
          }),
        );
        const cachePath = duplicatesCache(key);
        let found: FoundDuplicate[];
        try {
          found = JSON.parse(await readFile(cachePath, "utf8")) as FoundDuplicate[];
        } catch {
          const bgView = await gridView(bgFile.absolutePath, [1, 1], dir, `bg-${checked}`);
          found = await runTask(
            findDuplicatesTask,
            {
              background: bgView.image,
              backgroundSize: bgView.size,
              layers: await Promise.all(
                layers.map(async (l, i) => {
                  const view = await gridView(l.file.absolutePath, [grids[i]!.cols, grids[i]!.rows], dir, `l-${checked}-${i}`);
                  return { image: view.image, size: view.size, description: l.asset.description };
                }),
              ),
              shot: bg.description,
              provider,
            },
            ctx,
          );
          await mkdir(dirname(cachePath), { recursive: true });
          await writeFile(cachePath, JSON.stringify(found));
        }
        for (const d of found) {
          const layerIndex = d.remove === "background" ? -1 : Number(d.remove) - 1;
          const target = layerIndex < 0 ? { asset: bg, file: bgFile } : layers[layerIndex];
          if (!target) continue;
          out.push({
            sceneIndex: scene.index,
            shotOrder: shot,
            what: d.what,
            why: d.why,
            remove: layerIndex < 0 ? "background" : "sprite",
            fileId: target.file.id,
            assetId: target.asset.id,
            imageUrl: `/api/files/${target.file.id}`,
            grid: layerIndex < 0 ? { cols: 1, rows: 1 } : grids[layerIndex]!,
            mark: { point: d.point, box: d.box, ...(d.keep?.length ? { keep: d.keep } : {}) },
          });
        }
      }
    }
  });
  return { duplicates: out, checked };
}

/**
 * Takes one marked part out of a picture and saves the result, picked for every slot that showed it: a whole picture
 * is painted over (SAM + LaMa); a cutout or a sprite sheet loses the part by its own lines in every frame.
 */
export async function applyFix(caller: Caller, req: ImageToolsApplyRequest): Promise<ImageToolsSaveResponse> {
  const target = { fileId: req.fileId, videoId: req.videoId, assetId: req.assetId };
  const info = await imageInfo(caller, target);
  let result: ImageToolsResult;
  const marks = cleanMarks(req.marks);
  if (marks.length === 0) throw new Error("Không có chỗ nào để xoá.");
  if (info.whole) {
    result = await fillParts(caller, { ...target, marks });
  } else {
    const file = fileOf(caller, req.fileId);
    const grid = clampGrid(req.grid);
    const { ids } = await runImageTool<{ ids: number[] }>({
      cmd: "propose",
      image: file.absolutePath,
      grid,
      frame: 0,
      parts: marks.map((m) => ({ box: m.box ?? [0, 0, 1, 1], point: m.point })),
    });
    if (ids.length === 0) throw new Error("Không tìm được phần cần xoá ở chỗ AI chỉ.");
    result = await erasePatches(caller, { ...target, grid: req.grid, frame: 0, ids });
    const biggest = Math.max(0, ...(result.erased ?? []));
    if (biggest > 0.3) throw new Error(`Vùng xoá lớn bất thường (${Math.round(biggest * 100)}% khung) — xem tay bằng "Sửa ảnh".`);
  }
  return saveEdited(caller, {
    fileId: result.fileId,
    sourceFileId: req.fileId,
    videoId: req.videoId,
    assetId: req.assetId,
    ...(req.note ? { note: req.note } : {}),
  });
}

async function withTemp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "sunbee-image-tools-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** One frame split into the patches the user can click (as a picture of patch numbers). */
export function imageRegions(caller: Caller, req: ImageToolsRegionsRequest): Promise<ImageToolsRegionsResponse> {
  const file = fileOf(caller, req.fileId);
  return withTemp(async (dir) => {
    const out = join(dir, "regions.png");
    const answer = await runImageTool<{ width: number; height: number; lineReach: number; children: Record<string, number[]> }>({
      cmd: "regions",
      image: file.absolutePath,
      grid: clampGrid(req.grid),
      frame: Math.max(0, Math.floor(req.frame)),
      out,
    });
    return {
      map: `data:image/png;base64,${(await readFile(out)).toString("base64")}`,
      width: answer.width,
      lineReach: answer.lineReach,
      children: answer.children ?? {},
      height: answer.height,
    };
  });
}

/** The AI boxes the parts named; the eraser turns the boxes into patches, shown to the user before anything goes. */
export async function proposeParts(caller: Caller, req: ImageToolsProposeRequest): Promise<ImageToolsProposeResponse> {
  const instruction = req.instruction.trim();
  if (!instruction) throw new Error("Hãy nói cần xoá phần nào.");
  const file = fileOf(caller, req.fileId);
  const ctx = taskContextFor(caller.id);
  const provider = firstAvailableProvider(ctx, "claude");
  if (!provider) throw new Error("Cần thiết lập API key (Anthropic hoặc OpenAI) để AI chọn giúp.");
  const grid = clampGrid(req.grid);
  const frame = Math.max(0, Math.floor(req.frame));
  return withTemp(async (dir) => {
    const view = await gridView(file.absolutePath, grid, dir, "grid", frame);
    const boxed = await runTask(
      boxPartsTask,
      {
        image: view.image,
        imageSize: view.size,
        description: videoAssetOf(caller, req)?.description ?? "",
        instruction,
        frames: grid[0] * grid[1],
        provider,
      },
      ctx,
    );
    if (boxed.parts.length === 0) return { ids: [], parts: [], cannot: boxed.cannot };
    const { whole } = await runImageTool<{ whole: boolean }>({ cmd: "whole", image: file.absolutePath });
    if (whole)
      // A whole picture: SAM finds each part from the AI's box and point.
      return {
        ids: [],
        marks: boxed.parts.map((p) => ({ point: p.point, box: p.box })),
        parts: boxed.parts.map((p) => p.what),
        cannot: boxed.cannot,
      };
    const { ids } = await runImageTool<{ ids: number[] }>({
      cmd: "propose",
      image: file.absolutePath,
      grid,
      frame,
      parts: boxed.parts.map((p) => ({ box: p.box, point: p.point })),
    });
    return { ids, parts: boxed.parts.map((p) => p.what), cannot: boxed.cannot };
  });
}

/** A step's picture into storage (not the library yet: that is "save"). */
async function keep(caller: Caller, path: string, from: string): Promise<ImageToolsResult> {
  const stored = await saveFile(caller.id, "asset", await readFile(path), `${from} (đã sửa).png`, "image/png");
  return { fileId: stored.id, url: `/api/files/${stored.id}` };
}

/** Makes the picked patches transparent in every frame — a new picture, the old one untouched. */
export function erasePatches(caller: Caller, req: ImageToolsEraseRequest): Promise<ImageToolsResult> {
  const ids = [...new Set(req.ids.filter((i) => Number.isInteger(i) && i > 0))];
  if (ids.length === 0) throw new Error("Chưa chọn phần nào để xoá.");
  const file = fileOf(caller, req.fileId);
  return withTemp(async (dir) => {
    const out = join(dir, "out.png");
    const answer = await runImageTool<{ erased: number[] }>({
      cmd: "erase",
      image: file.absolutePath,
      out,
      grid: clampGrid(req.grid),
      frame: Math.max(0, Math.floor(req.frame)),
      ids,
    });
    return { ...(await keep(caller, out, file.originalName)), erased: answer.erased };
  });
}

/** Makes the plain background transparent — a new picture, the old one untouched. */
export function removeBackground(caller: Caller, req: ImageToolsBackgroundRequest): Promise<ImageToolsResult> {
  const file = fileOf(caller, req.fileId);
  return withTemp(async (dir) => {
    const out = join(dir, "out.png");
    await runImageTool({ cmd: "background", image: file.absolutePath, out });
    return keep(caller, out, file.originalName);
  });
}

/**
 * Keeps the edited picture in the library; opened from the studio, it is also picked for the picture — and for every
 * other slot of the video that showed the same file (a shared sprite). The old pick stays in the history.
 */
export function saveEdited(caller: Caller, req: ImageToolsSaveRequest): ImageToolsSaveResponse {
  const file = fileOf(caller, req.fileId);
  const source = fileOf(caller, req.sourceFileId);
  const note = (req.note ?? "").trim().slice(0, 200);
  const name = `${source.originalName.replace(/\.[a-z0-9]+$/i, "")} (đã sửa)`.slice(0, 120);
  const libraryAssetId = createLibraryAsset(caller.id, {
    fileId: file.id,
    mediaType: "image",
    name,
    tags: ["cong-cu-anh"],
    description: `${EDITED_MARK} ${note || "sửa ảnh"}. Từ ảnh /api/files/${source.id}`,
  });
  const url = `/api/files/${file.id}`;
  let picked = 0;
  if (req.videoId && req.assetId) {
    const sourceUrl = `/api/files/${source.id}`;
    const candidate: AssetCandidate = {
      sourceKey: "library",
      externalId: libraryAssetId,
      mediaType: "image",
      title: name,
      previewUrl: url,
      url,
      description: `${EDITED_MARK} ${note || "sửa ảnh"}`,
    };
    const slots = listSceneResources(req.videoId).filter(
      (r) => r.assetId === req.assetId || r.candidate.url === sourceUrl,
    );
    for (const r of slots) {
      setSceneResource(caller.id, {
        videoId: req.videoId,
        assetId: r.assetId,
        assetDescription: r.assetDescription,
        candidate,
      });
      picked++;
    }
  }
  return { libraryAssetId, url, picked };
}
