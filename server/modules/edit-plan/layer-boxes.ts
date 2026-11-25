import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AssetBox, RequiredAsset, ScriptAnalysisRecord } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { isFreshBuild } from "./fresh-build.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { boxOf } from "../script/schema.js";
import { gridFromDescription, isSpriteSheet, sheetGridInImage, type SpriteGrid } from "./sprites.js";
import { placeLayersTask, type LayerShotInput } from "./tasks/place-layers.js";

type Caller = { id: string; role: string };
type Scene = ScriptAnalysisRecord["scenes"][number];

/** A picked picture on disk (`fileId` names it: a new pick is a new layout). */
export interface PickedPicture {
  fileId: string;
  path: string;
  /** Its size, to read a sprite sheet's grid off the picture when its words call it a single one. */
  width?: number;
  height?: number;
}

/** The grid of a picture's frames: from its words, else (a cutout) the one seen in it (`sheetGridInImage`). */
async function gridOf(picture: PickedPicture, asset: RequiredAsset): Promise<SpriteGrid | null> {
  if (isSpriteSheet(asset.description)) return gridFromDescription(asset.description);
  if (asset.layer !== "cutout" || !picture.width || !picture.height) return null;
  return sheetGridInImage(picture.path, picture.width, picture.height).catch(() => null);
}

/** Bump when what's cached changes. */
const BOXES_VERSION = 5;
/** Scenes placed per AI call: enough to see the shots around each one, small enough to answer well. */
const SCENES_PER_CALL = 4;
/** Longest side of the pictures shown to the task (enough to see a desk top or a face; few tokens). */
const THUMB_PX = 384;

const hashOf = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);
const cacheFile = () => join(dataDir(), "cache", "layer-boxes", "scenes.json");

/** A layer the builder lays over the background: a cutout picture, a sprite sheet, a line of editor text. */
const isLayer = (a: RequiredAsset) => a.layer === "cutout" && (a.type === "image" || a.type === "graphic");

/** The shots of a scene as the placing task reads them: each shot's own background and layers. */
function shotsOf(scene: Scene): (LayerShotInput & { backgroundAsset?: RequiredAsset; layerAssets: RequiredAsset[] })[] {
  const shots = [...(scene.shots ?? [])].sort((a, b) => a.order - b.order);
  const orders = new Set(shots.map((s) => s.order));
  const ofShot = (order: number) =>
    scene.requiredAssets.filter((a) => a.shot === order || ((!a.shot || !orders.has(a.shot)) && order === shots[0]?.order));
  let lastBackground: RequiredAsset | undefined;
  return shots.map((shot) => {
    const own = ofShot(shot.order);
    const background = own.find((a) => a.layer === "scene");
    if (background) lastBackground = background;
    const layerAssets = own.filter(isLayer);
    return {
      id: `${scene.index}/${shot.order}`,
      shotSize: shot.shotSize,
      angle: shot.angle,
      cameraMovement: shot.cameraMovement,
      subject: shot.subject,
      technique: shot.technique ?? "",
      background: background?.description ?? "",
      backgroundAsset: lastBackground,
      layerAssets,
      layers: layerAssets.map((a) => ({
        id: a.id,
        kind: a.text ? "text" : isSpriteSheet(a.description) ? "sprite" : "picture",
        description: a.description,
        placement: a.placement ?? "",
        text: a.text ?? "",
        aspect: null,
        planned: a.box ?? null,
      })),
    };
  });
}

/** A small PNG of a picture (a sprite sheet: its first cell) for the task to look at, cached; with its aspect. */
async function thumbnailOf(picture: PickedPicture, asset: RequiredAsset): Promise<{ dataUrl: string; aspect: number } | null> {
  const grid = await gridOf(picture, asset);
  const out = join(dataDir(), "cache", "layer-boxes", "thumbs", `${picture.fileId}_${grid ? `${grid.cols}x${grid.rows}` : "1"}.png`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const crop = grid ? `crop=iw/${grid.cols}:ih/${grid.rows}:0:0,` : "";
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", ["-v", "error", "-y", "-i", picture.path, "-vf", `${crop}scale=${THUMB_PX}:${THUMB_PX}:force_original_aspect_ratio=decrease`, "-frames:v", "1", out]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (!ok) return null;
  }
  const png = await readFile(out);
  // PNG header: width and height at bytes 16–23.
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, aspect: width / Math.max(1, height) };
}

/**
 * The edit's layout of every frame, decided by Claude (the app's AI, `editPlan.placeLayers`) by the house layout
 * rules, LOOKING at the frame like an editor at the screen: each shot's background picture and each layer's
 * picture go with it, so a laptop stands on the desk top it sees and a blush goes on the cheeks it sees — not on a
 * number in the plan's words. Each layer's final box on screen comes back; the builder places it exactly there and
 * its own layout code doesn't move it again. Cached per scene (its shots and layers as written, the pictures
 * picked, the frame shape, the task's prompt): a scene is laid out once, and again only when any of those change.
 * Empty when there's no key or the AI fails (the builder then falls back to the planner's boxes, else the words,
 * and says so).
 */
export async function layerBoxesFor(
  caller: Caller,
  scenes: Scene[],
  canvas: { width: number; height: number },
  pictureOf: (asset: RequiredAsset, sceneIndex: number) => Promise<PickedPicture | null>,
  /** What each layer is for the layout (the element tags' role), when tagged. */
  roleOf: (asset: RequiredAsset) => string | undefined = () => undefined,
): Promise<{ boxes: Map<string, AssetBox>; note: string }> {
  const boxes = new Map<string, AssetBox>();
  const laidOut = scenes.filter((s) => s.requiredAssets.some(isLayer));
  if (laidOut.length === 0) return { boxes, note: "" };
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) return { boxes, note: "Chưa có API key Claude để AI đặt khung các lớp — vị trí đoán từ câu chữ." };
  const frameAspect = canvas.width / canvas.height;
  const promptHash = hashOf(promptOf(ctx, placeLayersTask, "system"));
  // Which picture each asset has (a new pick lays the scene out again).
  const pictures = new Map<string, PickedPicture | null>();
  // A picture seen to be a sheet though its words say single: its key changes, so only that scene is laid out again.
  const seenSheets = new Map<string, string>();
  for (const scene of laidOut) {
    for (const asset of scene.requiredAssets) {
      if (!((isLayer(asset) && !asset.text) || asset.layer === "scene")) continue;
      const picture = await pictureOf(asset, scene.index);
      pictures.set(asset.id, picture);
      if (picture && !isSpriteSheet(asset.description)) {
        const grid = await gridOf(picture, asset);
        if (grid) seenSheets.set(asset.id, `${grid.cols}x${grid.rows}`);
      }
    }
  }
  const plain = (shot: ReturnType<typeof shotsOf>[number]) => {
    const { backgroundAsset, layerAssets, ...rest } = shot;
    return {
      ...rest,
      bg: backgroundAsset ? (pictures.get(backgroundAsset.id)?.fileId ?? null) : null,
      files: layerAssets.map((a) => {
        const fileId = pictures.get(a.id)?.fileId ?? null;
        const sheet = seenSheets.get(a.id);
        return fileId && sheet ? `${fileId}#${sheet}` : fileId;
      }),
      roles: layerAssets.map((a) => roleOf(a) ?? null),
    };
  };
  const keyOf = (scene: Scene) => hashOf([BOXES_VERSION, frameAspect, promptHash, shotsOf(scene).map(plain)]);
  let cache: Record<string, Record<string, AssetBox>> = {};
  try {
    cache = JSON.parse(await readFile(cacheFile(), "utf8")) as typeof cache;
  } catch {
    // first run
  }
  const todo = laidOut.filter((s) => isFreshBuild() || !(keyOf(s) in cache));
  let failed = 0;
  /** Things the code moved onto the surface they are put on (`seatOnSurfaces`). */
  const seated: string[] = [];
  for (let from = 0; from < todo.length; from += SCENES_PER_CALL) {
    const part = todo.slice(from, from + SCENES_PER_CALL);
    // The pictures the shots point at, each once.
    const images: string[] = [];
    const indexOf = new Map<string, number>();
    const imageFor = async (asset: RequiredAsset | undefined): Promise<{ index: number; aspect: number } | undefined> => {
      const picture = asset ? pictures.get(asset.id) : null;
      if (!asset || !picture) return undefined;
      const key = `${picture.fileId}|${asset.description.slice(0, 40)}`;
      const thumb = await thumbnailOf(picture, asset).catch(() => null);
      if (!thumb) return undefined;
      if (!indexOf.has(key)) {
        indexOf.set(key, images.length);
        images.push(thumb.dataUrl);
      }
      return { index: indexOf.get(key)!, aspect: thumb.aspect };
    };
    const shots: LayerShotInput[] = [];
    for (const scene of part) {
      for (const shot of shotsOf(scene)) {
        const { backgroundAsset, layerAssets, ...input } = shot;
        const bg = await imageFor(backgroundAsset);
        const layers = await Promise.all(
          input.layers.map(async (layer, k) => {
            const seen = layer.kind === "text" ? undefined : await imageFor(layerAssets[k]);
            const role = roleOf(layerAssets[k]!);
            const tagged = role ? { ...layer, role } : layer;
            return seen ? { ...tagged, image: seen.index, aspect: Math.round(seen.aspect * 100) / 100 } : tagged;
          }),
        );
        shots.push({ ...input, layers, ...(bg ? { backgroundImage: bg.index } : {}) });
      }
    }
    try {
      const out = await runTask(placeLayersTask, { frameAspect, shots, images, provider }, ctx);
      seated.push(...(out.seated ?? []));
      const got = new Map(out.boxes.map(({ id, ...box }) => [id, boxOf(box).box]));
      for (const scene of part) {
        const placed: Record<string, AssetBox> = {};
        for (const layer of shotsOf(scene).flatMap((s) => s.layers)) {
          const box = got.get(layer.id);
          if (box) placed[layer.id] = box;
        }
        cache[keyOf(scene)] = placed;
      }
    } catch (err) {
      failed += part.length;
      logger.warn("place layers", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (todo.length > failed) {
    await mkdir(dirname(cacheFile()), { recursive: true });
    await writeFile(cacheFile(), JSON.stringify(cache));
  }
  for (const scene of laidOut) for (const [id, box] of Object.entries(cache[keyOf(scene)] ?? {})) boxes.set(id, box);
  const note = `Claude dàn khung hình (nhìn ảnh nền và ảnh từng lớp, theo luật bố cục của nhà) cho ${laidOut.length - failed}/${laidOut.length} cảnh${todo.length < laidOut.length ? " (một phần từ bộ nhớ đệm)" : ""}.${seated.length ? ` Kéo về đúng mặt đặt: ${seated.join("; ")}.` : ""}`;
  return { boxes, note };
}
