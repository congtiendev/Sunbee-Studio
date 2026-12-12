import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { SUBTITLE_TOP_SHARE } from "../../../shared/frame-zones.js";
import { areaWords, shotPictures } from "../../../shared/shot-thumbnail.js";
import type { AssetBox, RequiredAsset, ScriptAnalysisRecord, ScriptScene, User } from "../../../shared/types.js";
import { isRealPhoto } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import type { ProviderKey } from "../../services/ai/providers/index.js";
import { firstAvailableProvider, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { isLimbDescription, READABLE_OVERLAP_SHARE } from "../edit-plan/build-timeline.js";
import { storedElementTags, tagCharacterNames, type ElementTag } from "../edit-plan/element-tags.js";
import { loadPlanSetup } from "../edit-plan/plan-setup.js";
import { isSpriteSheet, type SpriteGrid } from "../edit-plan/sprites.js";
import {
  againstBox,
  coverOf,
  LOCATE_AGREED_SCORE,
  LOCATE_MAX_SHIFT,
  LOCATE_MIN_SCORE,
  LOCATE_WAY,
  LOCATE_WAY_PLANNED,
  LOCATE_WAY_WIDE,
  ThumbnailLocator,
  WHOLE_THUMBNAIL,
} from "../edit-plan/thumbnail-locate.js";
import type { PictureCheckRow } from "./picture-checks-repo.js";
import { listSceneResources } from "./repo.js";
import { readThumbnailTask, type ThumbnailEdge, type ThumbnailLayerReading } from "./tasks/read-thumbnail.js";
import { pickedThumbnails, thumbnailDataUrl, thumbnailKey, type PickedThumbnail } from "./thumbnails.js";

/**
 * Step 2's checks of each shot against its SCENE THUMBNAIL (2/12/2026: the last build's layers came out at another crop,
 * pose or expression than their thumbnails, hands floated off the frame's edge and a phone screen sat in the subtitle
 * band — and nobody saw it before the builder measured them at step 3):
 *  1. every picked layer is measured on its thumbnail by its pixels — the builder's own measure (`thumbnail-locate.ts`)
 *     — so a layer the builder could not lay from its thumbnail is a finding on that picture now;
 *  2. the thumbnail itself is checked before its layers are drawn: a thing to read below the subtitle band's top, a
 *     hand whose cut end does not reach a frame edge;
 *  3. the thumbnail is read like a drawing (`asset.readThumbnail`): each layer's crop, head size, pose, expression and
 *     facing, written as one line ("order sheet") the ChatGPT pack and the prompt writer hand each layer.
 * Findings are stored as picture-check rows (kind `thumb` on a layer, `thumbnail` on the thumbnail itself), so they show
 * wherever the picture check's findings show.
 */

type Caller = Pick<User, "id" | "role">;

/** Bump when what a reading holds or how it is asked changes. */
const READ_VERSION = 1;
/** Bump when the measure or the thumbnail's checks change (part of each row's key). */
export const THUMB_CHECK_VERSION = 1;
/** A hand's cut end further than this from the frame edge it comes in from (share of the frame) floats. */
const LIMB_EDGE_GAP_SHARE = 0.03;
/** Thumbnails read by the AI at the same time. */
const READ_PARALLEL = 3;

const hash = (...parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 20);
const readingsFile = () => join(dataDir(), "cache", "scene-thumbnails", "readings.json");

/** A layer of a thumbnail shot: a cutout picture laid over its background (not the background, not editor text). */
export const thumbnailLayers = (scene: ScriptScene, shotOrder: number): RequiredAsset[] =>
  shotPictures(scene, { order: shotOrder }).filter((a) => a.layer === "cutout");

const layerInputs = (layers: RequiredAsset[]) =>
  layers.map((a) => ({ id: a.id, kind: isSpriteSheet(a.description) ? ("sprite" as const) : ("picture" as const), description: a.description }));

async function readReadings(): Promise<Record<string, ThumbnailLayerReading[]>> {
  try {
    return JSON.parse(await readFile(readingsFile(), "utf8")) as Record<string, ThumbnailLayerReading[]>;
  } catch {
    // none yet
    return {};
  }
}

/** Per thumbnail ("scene/shot"), each layer's reading by id. */
export type Readings = Map<string, Map<string, ThumbnailLayerReading>>;

/**
 * The readings of these thumbnails: kept ones read back (per thumbnail file + its layers' words + the task's prompt), and —
 * when `ask` — the ones not read yet asked of the AI. A failed reading is left out (logged), never guessed.
 */
export async function readingsOf(
  caller: Caller,
  scenes: ScriptScene[],
  thumbnails: PickedThumbnail[],
  ask: { provider: ProviderKey } | null,
  report?: (label: string) => void,
): Promise<{ readings: Readings; asked: number }> {
  const ctx = taskContextFor(caller.id);
  const prompt = promptOf(ctx, readThumbnailTask, "system");
  const kept = await readReadings();
  const sceneOf = new Map(scenes.map((s) => [s.index, s]));
  const out: Readings = new Map();
  const todo: { thumb: PickedThumbnail; key: string; layers: ReturnType<typeof layerInputs> }[] = [];
  for (const thumb of thumbnails) {
    const scene = sceneOf.get(thumb.sceneIndex);
    if (!scene) continue;
    const layers = layerInputs(thumbnailLayers(scene, thumb.shotOrder));
    if (layers.length === 0) continue;
    const key = hash(READ_VERSION, thumb.fileId, layers, prompt);
    if (kept[key]) out.set(thumbnailKey(thumb.sceneIndex, thumb.shotOrder), new Map(kept[key].map((r) => [r.id, r])));
    else if (ask) todo.push({ thumb, key, layers });
  }
  if (todo.length === 0 || !ask) return { readings: out, asked: 0 };
  let done = 0;
  let dirty = false;
  for (let i = 0; i < todo.length; i += READ_PARALLEL)
    await Promise.all(
      todo.slice(i, i + READ_PARALLEL).map(async ({ thumb, key, layers }) => {
        try {
          const image = await thumbnailDataUrl(thumb);
          if (!image) return;
          const read = await runTask(readThumbnailTask, { image, layers, provider: ask.provider }, ctx);
          kept[key] = read;
          dirty = true;
          out.set(thumbnailKey(thumb.sceneIndex, thumb.shotOrder), new Map(read.map((r) => [r.id, r])));
        } catch (err) {
          logger.warn("read scene thumbnail", { error: err instanceof Error ? err.message : String(err), thumb: thumb.id });
        } finally {
          done += 1;
          report?.(`Đọc ảnh cảnh mẫu: ${done}/${todo.length}`);
        }
      }),
    );
  if (dirty) {
    // Merged with what another run wrote meanwhile.
    const onDisk = await readReadings();
    await mkdir(dirname(readingsFile()), { recursive: true });
    await writeFile(readingsFile(), JSON.stringify({ ...onDisk, ...kept }));
  }
  return { readings: out, asked: todo.length };
}

const CROP_WORDS: Record<ThumbnailLayerReading["crop"], string> = {
  fullBody: "toàn thân (thấy cả chân)",
  knees: "cắt ngang gối",
  waist: "cắt ngang hông",
  chest: "cắt ngang ngực",
  shoulders: "đầu và vai (cắt ngang vai)",
  face: "cận mặt",
  hand: "chỉ bàn tay/cánh tay",
  object: "cả vật",
};
const FACING_WORDS: Record<ThumbnailLayerReading["facing"], string | null> = {
  left: "quay sang trái khung",
  right: "quay sang phải khung",
  camera: "nhìn thẳng ra máy",
  none: null,
};
const EDGE_WORDS: Record<Exclude<ThumbnailEdge, "none">, string> = { bottom: "dưới", top: "trên", left: "trái", right: "phải" };
/** Where the held thing goes in a hand's picture: the side away from the edge the hand comes in from. */
const HELD_SIDE: Record<Exclude<ThumbnailEdge, "none">, string> = { bottom: "trên", top: "dưới", left: "bên phải", right: "bên trái" };

/** A hand or an arm (by its words, as the builder reads them, or as read on the thumbnail). */
const isLimb = (asset: RequiredAsset, r: ThumbnailLayerReading | undefined) => isLimbDescription(asset.description) || r?.crop === "hand";

/** How far each edge of a box (frame shares) is from the frame's edges. */
const gapTo = (box: AssetBox, edge: Exclude<ThumbnailEdge, "none">): number =>
  edge === "bottom" ? 1 - (box.top + box.height) : edge === "top" ? box.top : edge === "left" ? box.left : 1 - (box.left + box.width);
const EDGES = ["bottom", "left", "right", "top"] as const;
/** The edge a limb comes in from: the one read, else the nearest. */
const limbEdge = (box: AssetBox, r: ThumbnailLayerReading): Exclude<ThumbnailEdge, "none"> =>
  r.entersFrom !== "none" ? r.entersFrom : EDGES.reduce((best, e) => (gapTo(box, e) < gapTo(box, best) ? e : best), "bottom" as Exclude<ThumbnailEdge, "none">);

/**
 * The "order sheet" of one layer: what its thumbnail shows, measured, in one line the pack and the prompt writer hand the
 * picture ("Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22% khung; …"). Null when the thumbnail doesn't show it.
 */
export function orderSheetOf(asset: RequiredAsset, r: ThumbnailLayerReading | undefined, frameBox: AssetBox | null): string | null {
  if (!r?.found) return null;
  const limb = isLimb(asset, r);
  const parts: string[] = [limb && r.crop !== "hand" ? CROP_WORDS.hand : CROP_WORDS[r.crop]];
  if (r.headShare > 0 && !limb) parts.push(`đầu cao ~${Math.round(r.headShare * 100)}% khung`);
  if (r.pose) parts.push(`tư thế: ${r.pose}`);
  if (r.expression && !limb) parts.push(`nét mặt: ${r.expression}`);
  const facing = FACING_WORDS[r.facing];
  if (facing) parts.push(facing);
  if (frameBox) parts.push(`chiếm ${areaWords(frameBox)} khung`);
  if (limb) {
    const edge = frameBox ? limbEdge(frameBox, r) : r.entersFrom !== "none" ? r.entersFrom : "bottom";
    parts.push(
      `tay/ống tay vào từ mép ${EDGE_WORDS[edge]} — đầu cắt nằm ĐÚNG mép ${EDGE_WORDS[edge]} của ảnh, vật cầm ở 3/4 ${HELD_SIDE[edge]} của ảnh`,
    );
  } else if (r.entersFrom !== "none" && r.crop !== "fullBody" && r.crop !== "object")
    parts.push(`chỗ cắt nằm ĐÚNG mép ${EDGE_WORDS[r.entersFrom]} của ảnh`);
  if (isSpriteSheet(asset.description)) parts.push("mọi khung của sprite giữ đúng chỗ cắt và cỡ đầu này; tư thế trên là một khung của động tác");
  return `Đo từ ảnh cảnh mẫu: ${parts.join("; ")}`;
}

/** A picked layer of a thumbnail shot, as the picture check has it. */
export interface ThumbLayer {
  scene: ScriptScene;
  asset: RequiredAsset;
  /** The pick + its words (`picture-check.ts`): a row made with another pick is out of date. */
  pickKey: string;
  fileId: string;
  path: string;
  grid: SpriteGrid | null;
}

/** The key a layer's `thumb` row is stored under: its pick and its shot's thumbnail (a new thumbnail measures it again). */
export const thumbRowPickKey = (pickKey: string, thumbUrl: string) => `${pickKey}|${thumbUrl}`;

/** What one thumbnail shot gives: the frame box of each layer it shows (the pixel match when there is one, else the reading). */
interface ShotGeometry {
  thumb: PickedThumbnail;
  boxes: Map<string, AssetBox>;
}

/**
 * Measures the picked layers of these thumbnail shots on their thumbnails and checks each thumbnail's geometry: rows for
 * the picture check (`thumb` per layer, `thumbnail` per thumbnail). No AI here — the readings are passed in.
 */
export async function thumbnailRows(
  caller: Caller,
  videoId: string,
  version: Pick<ScriptAnalysisRecord, "characterRoster" | "scenes">,
  canvas: { width: number; height: number },
  thumbnails: PickedThumbnail[],
  readings: Readings,
  layers: ThumbLayer[],
  report?: (label: string) => void,
): Promise<Omit<PictureCheckRow, "checkedAt">[]> {
  const rows: Omit<PictureCheckRow, "checkedAt">[] = [];
  if (thumbnails.length === 0) return rows;
  const locator = await ThumbnailLocator.open();
  const sceneOf = new Map(version.scenes.map((s) => [s.index, s]));
  const geometry = new Map<string, ShotGeometry>();
  let measured = 0;
  const toMeasure = layers.filter(
    (l) => l.asset.layer === "cutout" && !isRealPhoto(l.asset) && thumbnails.some((t) => t.sceneIndex === l.scene.index && t.shotOrder === l.asset.shot),
  );
  for (const thumb of thumbnails) {
    const shotKey = thumbnailKey(thumb.sceneIndex, thumb.shotOrder);
    const read = readings.get(shotKey);
    const size = await locator.sizeOf(thumb);
    const cover = coverOf(canvas, size ?? undefined);
    const shot: ShotGeometry = { thumb, boxes: new Map() };
    geometry.set(shotKey, shot);
    for (const [id, r] of read ?? []) if (r.found) shot.boxes.set(id, cover.toFrame(r));
    if (size === null) continue;
    for (const layer of toMeasure.filter((l) => l.scene.index === thumb.sceneIndex && l.asset.shot === thumb.shotOrder)) {
      const r = read?.get(layer.asset.id);
      // Where to search: where the reading saw it on the thumbnail, else the shot plan's box, else everywhere.
      const [search, way] = r?.found
        ? [{ left: r.left, top: r.top, width: r.width, height: r.height }, LOCATE_WAY]
        : layer.asset.box
          ? [cover.toThumb(layer.asset.box), LOCATE_WAY_PLANNED]
          : [WHOLE_THUMBNAIL, LOCATE_WAY_WIDE];
      const found = await locator.locate(thumb, { fileId: layer.fileId, path: layer.path }, layer.grid, search, way);
      if (!found) break; // the tool can't run here: nothing measured (no row, tried again next time)
      measured += 1;
      report?.(`Đo ảnh lớp với ảnh cảnh mẫu: ${measured}/${toMeasure.length}`);
      const frameBox = shot.boxes.get(layer.asset.id) ?? null;
      const sheet = orderSheetOf(layer.asset, r, frameBox);
      const problems: string[] = [];
      let seen: string;
      if (!found.found || !found.box) {
        seen = "Đo điểm ảnh: không tìm thấy hình này trong ảnh cảnh mẫu.";
        problems.push(
          `Khác ảnh cảnh mẫu: đo điểm ảnh không tìm thấy hình này trong ảnh cảnh mẫu — bộ dựng sẽ không đặt được lớp này theo ảnh mẫu.${
            r && !r.found ? " (Ảnh mẫu cũng không thấy vẽ lớp này — nếu ảnh lớp đúng mô tả thì vẽ lại ảnh cảnh mẫu.)" : ""
          }${sheet ? ` ${sheet}.` : ""} Vẽ lại ảnh này đúng như trong ảnh mẫu.`,
        );
      } else {
        const [l, t, w, h] = found.box;
        const at = cover.toFrame({ left: l, top: t, width: w, height: h });
        const score = found.score ?? 0;
        // A weaker match still holds when the reading put the layer in the same place at the same size (`againstBox`).
        const agreed = frameBox ? againstBox(score, at, frameBox).agreed : false;
        seen = `Đo điểm ảnh trên ảnh cảnh mẫu: khớp ${score.toFixed(2)}${found.flipped ? " (vẽ ngược hướng — bộ dựng lật lại)" : ""}.`;
        if (score < LOCATE_MIN_SCORE && !agreed)
          problems.push(
            `Khác ảnh cảnh mẫu (đo điểm ảnh: khớp ${score.toFixed(2)} < ${LOCATE_MIN_SCORE}${
              score >= LOCATE_AGREED_SCORE && frameBox ? ", và lệch chỗ/cỡ của lớp trong ảnh mẫu" : ""
            }) — khác cách cắt, tư thế, nét mặt hoặc cỡ; bộ dựng sẽ không đặt được lớp này theo ảnh mẫu.${
              sheet ? ` ${sheet}.` : ""
            } Vẽ lại ảnh này đúng như trong ảnh mẫu.`,
          );
        // The pixel match is where the picture IS drawn: the thumbnail's checks below use it (unless it lies far from
        // where the reading saw the layer — another thing that looks alike).
        else if (!frameBox || againstBox(score, at, frameBox).shift <= LOCATE_MAX_SHIFT) shot.boxes.set(layer.asset.id, at);
      }
      rows.push({
        videoId,
        assetId: layer.asset.id,
        kind: "thumb",
        pickKey: thumbRowPickKey(layer.pickKey, thumb.url),
        inputKey: hash(THUMB_CHECK_VERSION, thumb.fileId, layer.fileId, search, way),
        ok: problems.length === 0,
        problems,
        seen: JSON.stringify({ seen }),
      });
    }
  }
  await locator.save();

  // The thumbnails themselves: what their layers will be built to.
  const characters = tagCharacterNames(version);
  const tags = await storedElementTags(caller.id, [...new Set(thumbnails.map((t) => sceneOf.get(t.sceneIndex)).filter((s): s is ScriptScene => Boolean(s)))], characters);
  for (const thumb of thumbnails) {
    const scene = sceneOf.get(thumb.sceneIndex);
    const read = readings.get(thumbnailKey(thumb.sceneIndex, thumb.shotOrder));
    if (!scene || !read) continue;
    const shot = geometry.get(thumbnailKey(thumb.sceneIndex, thumb.shotOrder))!;
    const problems = thumbnailProblems(thumbnailLayers(scene, thumb.shotOrder), read, shot.boxes, tags);
    rows.push({
      videoId,
      assetId: thumb.id,
      kind: "thumbnail",
      pickKey: thumb.url,
      inputKey: hash(THUMB_CHECK_VERSION, thumb.fileId, [...shot.boxes.entries()]),
      ok: problems.length === 0,
      problems,
      seen: null,
    });
  }
  return rows;
}

const brief = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 60);

/** Whether the builder treats a layer as a person (no subtitle rule for them): by its tag, else by the reading. */
function isPerson(tag: ElementTag | undefined, asset: RequiredAsset, r: ThumbnailLayerReading): boolean {
  if (tag) return asset.type !== "graphic" && (tag.role === "presenter" || tag.role === "character" || tag.role === "group");
  return r.crop !== "hand" && r.crop !== "object";
}

/**
 * What is wrong with a thumbnail before its layers are drawn to it (`TXT_SUBTITLE_OVER_READABLE` and the limb rule, as the
 * builder would find them on the layers laid from it):
 *  - a thing the viewer reads (by the builder's tag, else the reading) whose bottom reaches into the subtitle band;
 *  - a hand/arm whose cut end does not reach the frame edge it comes in from.
 */
export function thumbnailProblems(
  layers: RequiredAsset[],
  read: ReadonlyMap<string, ThumbnailLayerReading>,
  boxes: ReadonlyMap<string, AssetBox>,
  tags: ReadonlyMap<string, ElementTag>,
): string[] {
  const problems: string[] = [];
  // The builder's own line (resolve.ts): a little above the band's top, a bottom edge only just in it let be.
  const limit = SUBTITLE_TOP_SHARE - 0.01;
  for (const asset of layers) {
    const r = read.get(asset.id);
    const box = boxes.get(asset.id);
    if (!r?.found || !box) continue;
    const tag = tags.get(asset.id);
    const readable = tag ? tag.readable : r.readable;
    // The part read (the screen, the card), not the hand holding it: a hand's wrist is meant to reach the frame's
    // bottom, so the whole layer's bottom says nothing of the screen (2/12/2026: s5/1 read 114% with its screen at ~80%).
    const bottom = r.readableBottom > 0 ? r.readableBottom : box.top + box.height;
    // The skill's rule for a thumbnail: the part read lies WHOLLY above the band — with its own bottom known, more than a
    // sliver in it is a fault; with only the layer's box, the builder's share of its height.
    const overlap = r.readableBottom > 0 ? 0.02 : READABLE_OVERLAP_SHARE * box.height;
    if (readable && !asset.text && !isPerson(tag, asset, r) && bottom > limit + 0.005 && bottom - limit >= overlap)
      problems.push(
        `Ảnh cảnh mẫu đặt vật cần đọc "${brief(asset.description)}" xuống dải phụ đề (đáy ở ${Math.round(bottom * 100)}% khung, dải phụ đề từ ${Math.round(
          SUBTITLE_TOP_SHARE * 100,
        )}%) — vẽ lại ảnh cảnh mẫu với vật này cao hơn, đáy trên ${Math.round(SUBTITLE_TOP_SHARE * 100)}% khung.`,
      );
    if (isLimb(asset, r)) {
      const edge = limbEdge(box, r);
      const gap = gapTo(box, edge);
      if (gap > LIMB_EDGE_GAP_SHARE)
        problems.push(
          `Ảnh cảnh mẫu vẽ tay "${brief(asset.description)}" lơ lửng: đầu cắt cổ tay/ống tay cách mép ${EDGE_WORDS[edge]} ${Math.round(gap * 100)}% khung — vẽ lại ảnh cảnh mẫu với tay đi vào từ mép ${EDGE_WORDS[edge]}, đầu cắt nằm ĐÚNG mép khung.`,
        );
    }
  }
  return problems;
}

/**
 * The order sheet of every layer of a picked thumbnail of these scenes (asset id → line), for the ChatGPT pack and the
 * prompt writer: the thumbnails not read yet are read first when `ask` (AI; the desktop queue or the API).
 */
export async function thumbnailOrderSheets(
  caller: Caller,
  videoId: string,
  range: { fromScene?: number; toScene?: number },
  ask: boolean,
): Promise<Record<string, string>> {
  const { version, canvas } = loadPlanSetup(caller, videoId);
  const scenes = version.scenes.filter(
    (s) => (range.fromScene === undefined || s.index >= range.fromScene) && (range.toScene === undefined || s.index <= range.toScene),
  );
  const thumbnails = [...pickedThumbnails(caller, new Map(listSceneResources(videoId).map((r) => [r.assetId, r])), scenes).values()];
  const provider = ask ? firstAvailableProvider(taskContextFor(caller.id), "claude") : null;
  const { readings } = await readingsOf(caller, scenes, thumbnails, provider ? { provider } : null);
  const locator = await ThumbnailLocator.open();
  const out: Record<string, string> = {};
  for (const thumb of thumbnails) {
    const scene = scenes.find((s) => s.index === thumb.sceneIndex);
    const read = readings.get(thumbnailKey(thumb.sceneIndex, thumb.shotOrder));
    if (!scene || !read) continue;
    // Only the size (no measuring): the reading's box in the frame's shares.
    const size = await locator.sizeOf(thumb);
    const cover = coverOf(canvas, size ?? undefined);
    for (const asset of thumbnailLayers(scene, thumb.shotOrder)) {
      const r = read.get(asset.id);
      const sheet = orderSheetOf(asset, r, r?.found ? cover.toFrame(r) : null);
      if (sheet) out[asset.id] = sheet;
    }
  }
  await locator.save();
  return out;
}
