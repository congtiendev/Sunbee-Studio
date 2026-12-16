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
import { editSkillRules } from "../script/edit-skill-rules.js";
import { boxOf } from "../script/schema.js";
import { isSpriteSheet } from "./sprites.js";
import { placeLayersTask, type LayerShotInput } from "./tasks/place-layers.js";
import { composeShotTask, type ComposeRelation, type ComposeShotDef } from "./tasks/compose-shot.js";
import { againstBox, anotherThing, coverOf, gridOf, LOCATE_MIN_SCORE, LOCATE_AGREED_SCORE, ThumbnailLocator, type PickedPicture } from "./thumbnail-locate.js";

type Caller = { id: string; role: string };
type Scene = ScriptAnalysisRecord["scenes"][number];

export type { PickedPicture } from "./thumbnail-locate.js";

/** The version the layouts of `editPlan.placeLayers` were cached under (read only now; don't change). */
const BOXES_VERSION = 8;
/** Bump when what's cached per shot by `editPlan.composeShot` changes. */
const COMPOSE_VERSION = 2;
/** How many layout calls (each a few scenes) run at the same time. */
const PLACE_PARALLEL = 4;
/** Scenes placed per AI call: enough to see the shots around each one, small enough to answer well. */
const SCENES_PER_CALL = 4;
/** Longest side of the pictures shown to the task (enough to see a desk top or a face; few tokens). */
const THUMB_PX = 384;

const hashOf = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);
/** The layouts `editPlan.placeLayers` made, per scene key (read only: kept so those videos don't pay to be laid out again). */
const cacheFile = () => join(dataDir(), "cache", "layer-boxes", "scenes.json");
/** What the AI saw each layer rest on (`restsOn`, per scene key) — placeLayers' layouts. */
const restsFile = () => join(dataDir(), "cache", "layer-boxes", "rests.json");
/** Which way each layer faces in its shot's scene thumbnail (`facing`, per scene key) — placeLayers' layouts. */
const facingFile = () => join(dataDir(), "cache", "layer-boxes", "facing.json");
/** The shot layouts of `editPlan.composeShot`, per shot key (its inputs and the shot before it). */
const shotsFile = () => join(dataDir(), "cache", "layer-boxes", "shots.json");
/** Longest side of a scene thumbnail shown to the task: the whole shot, big enough to read each layer's place and facing. */
const SHOT_THUMB_PX = 768;

export type ThumbnailFacing = "left" | "right" | "camera";

// The pixel measure on the scene thumbnail (`locate`, its thresholds, the way it is asked and its cache) is shared with
// step 2's picture check: `thumbnail-locate.ts`.

/**
 * A layer measured on its shot's scene thumbnail by its pixels — the drawing as an engineer reads it: where its first
 * frame's drawing is (shares of the FRAME: the thumbnail laid over the frame the way a background is, by cover), and
 * whether it is drawn mirrored there. The builder lays the layer exactly by this (`shot-layout/drawing.ts`).
 */
export interface DrawingMeasure {
  /** The first frame's drawn box in the thumbnail, as shares of the frame (may run past 0–1). */
  box: AssetBox;
  flipped: boolean;
  /** The frame of the sheet whose drawing matched (0 for a single picture). */
  frame: number;
  /** The pixel match's correlation (0–1). */
  score: number;
}

/** A surface of the backdrop a layer was put on, as the AI read it off the picture (shares of the frame's height). */
export interface SeenSurface {
  surface: string;
  surfaceTop: number;
  surfaceBottom: number;
  behind: boolean;
}

/** What the AI answered for one layer of a shot (`editPlan.composeShot`), kept per shot. */
interface ComposedEntry {
  box: AssetBox;
  facing?: ThumbnailFacing;
  framing?: "full" | "bust" | "closeup";
  relation?: Exclude<ComposeRelation, "none">;
  host?: string;
  ruleRefs?: string[];
  rest?: SeenSurface;
}

/** A layer that belongs to another of its shot, as the AI read it (the builder keeps it with its host). */
export interface ComposedRelation {
  kind: Exclude<ComposeRelation, "none">;
  dependent: string;
  host: string;
}

/** A layer the builder lays over the background: a cutout picture, a sprite sheet, a line of editor text. */
// (Not a background's ambient sprite: laid by the builder over its spot on the background, outside the layout.)
// (Nor a puppet body's face sheet: it is only cut into the body's mouth and eyes.)
const isLayer = (a: RequiredAsset) => a.layer === "cutout" && (a.type === "image" || a.type === "graphic") && !a.ambientOf && !a.faceOf;

/** The shots of a scene as the placing task reads them: each shot's own background and layers. */
function shotsOf(scene: Scene): (LayerShotInput & { backgroundAsset?: RequiredAsset; layerAssets: RequiredAsset[] })[] {
  const shots = [...(scene.shots ?? [])].sort((a, b) => a.order - b.order);
  const orders = new Set(shots.map((s) => s.order));
  const ofShot = (order: number) =>
    scene.requiredAssets.filter((a) => !a.ambientOf && !a.faceOf && (a.shot === order || ((!a.shot || !orders.has(a.shot)) && order === shots[0]?.order)));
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

/** A shot's scene thumbnail as the task sees it (a JPEG, the whole frame), cached by file. */
async function shotThumbnailImage(picture: PickedPicture): Promise<string | null> {
  const out = join(dataDir(), "cache", "layer-boxes", "thumbs", `${picture.fileId}_shot.jpg`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", ["-v", "error", "-y", "-i", picture.path, "-vf", `scale=${SHOT_THUMB_PX}:${SHOT_THUMB_PX}:force_original_aspect_ratio=decrease`, "-frames:v", "1", "-q:v", "3", out]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (!ok) return null;
  }
  return `data:image/jpeg;base64,${(await readFile(out)).toString("base64")}`;
}

/** A small PNG of a picture (a sprite sheet: its first cell) for the task to look at, cached; with its aspect. */
export async function thumbnailOf(picture: PickedPicture, asset: RequiredAsset): Promise<{ dataUrl: string; aspect: number } | null> {
  const grid = await gridOf(picture, asset);
  // Named by the file it is made from as well (2/12/2026: a copy of the picture made by the build under the same file id
  // — the old desk-strip removal — was read back by later builds as the picture itself).
  const from = createHash("sha1").update(picture.path).digest("hex").slice(0, 10);
  const out = join(dataDir(), "cache", "layer-boxes", "thumbs", `${picture.fileId}_${from}_${grid ? `${grid.cols}x${grid.rows}` : "1"}.png`);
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

async function readJson<T>(file: string): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    // none yet
    return {} as T;
  }
}

/**
 * The edit's layout of every frame, decided by Claude (`editPlan.composeShot`, giai đoạn 7) by the house layout rules,
 * LOOKING at the frame like an editor at the screen: the shot's scene thumbnail, its background and each layer's picture
 * go with it, so a laptop stands on the desk top it sees and a blush goes on the cheeks it sees — not on a number in the
 * plan's words. One answer per layer: its box on screen, its facing and framing as seen, the layer it belongs to (a mark
 * on a face, a label under its picture), the rule codes that placed it. Cached per SHOT (its words, pictures and
 * thumbnail, the shot before it, the frame shape, the task's prompt): a changed shot is asked again with the other shots
 * of its scene sent as already laid out, so it keeps to them. A scene laid out before by `editPlan.placeLayers` keeps that
 * layout (read from its cache) until it changes. Empty when there's no key or the AI fails (the builder then falls back to
 * the planner's boxes, else the words, and says so).
 */
export async function layerBoxesFor(
  caller: Caller,
  scenes: Scene[],
  canvas: { width: number; height: number },
  pictureOf: (asset: RequiredAsset, sceneIndex: number) => Promise<PickedPicture | null>,
  /** What each layer is for the layout (the element tags' role), when tagged. */
  roleOf: (asset: RequiredAsset) => string | undefined = () => undefined,
  /** Whether a picked picture had its drawn desk strip erased (its bottom is the person's straight cut). */
  desklessOf: (fileId: string) => boolean = () => false,
  /** How tall a picture's own drawn desk strip is (share of its height; 0 = none): its top goes on the desk's far edge. */
  stripOf: (fileId: string) => number = () => 0,
  /** A shot's scene thumbnail (`shared/shot-thumbnail.ts`) when one is picked and still holds: the target layout. */
  shotThumbnailOf: (sceneIndex: number, shotOrder: number) => PickedPicture | null = () => null,
): Promise<{
  boxes: Map<string, AssetBox>;
  rests: Map<string, SeenSurface>;
  /** Which way each layer faces in its shot's scene thumbnail. */
  facing: Map<string, ThumbnailFacing>;
  /** The layers of shots laid out from a scene thumbnail. */
  fromThumbnail: Set<string>;
  /** Layers whose picture matches its thumbnail MIRRORED (found by pixels): the builder flips them. */
  mirrored: Set<string>;
  /** Per shot layer ("scene/order/assetId"): measured on the shot's scene thumbnail by its pixels — the exact target. */
  measured: Map<string, DrawingMeasure>;
  /** Per shot layer ("scene/order/assetId"): a picture of a thumbnail shot that could NOT be measured on it, and why. */
  unmeasured: Map<string, string>;
  /** A person's framing as the AI saw it in their picture (`composeShot` only). */
  framing: Map<string, "full" | "bust" | "closeup">;
  /** Per shot ("scene/order"), the layers that belong to another (`composeShot` only). */
  relations: Map<string, ComposedRelation[]>;
  /** The rule codes that placed each layer (`composeShot` only). */
  ruleRefs: Map<string, string[]>;
  note: string;
}> {
  const boxes = new Map<string, AssetBox>();
  const rests = new Map<string, SeenSurface>();
  const facing = new Map<string, ThumbnailFacing>();
  const fromThumbnail = new Set<string>();
  const framing = new Map<string, "full" | "bust" | "closeup">();
  const relations = new Map<string, ComposedRelation[]>();
  const ruleRefs = new Map<string, string[]>();
  const empty = (note: string) => ({
    boxes,
    rests,
    facing,
    fromThumbnail,
    mirrored: new Set<string>(),
    measured: new Map<string, DrawingMeasure>(),
    unmeasured: new Map<string, string>(),
    framing,
    relations,
    ruleRefs,
    note,
  });
  const laidOut = scenes.filter((s) => s.requiredAssets.some(isLayer));
  if (laidOut.length === 0) return empty("");
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) return empty("Chưa có API key Claude để AI đặt khung các lớp — vị trí đoán từ câu chữ.");
  const shotThumbnail = (id: string) => {
    const [sceneIndex, order] = id.split("/").map(Number);
    return shotThumbnailOf(sceneIndex!, order!);
  };
  const frameAspect = canvas.width / canvas.height;
  const skillRules = editSkillRules("layout");
  // Which picture each asset has (a new pick lays the shot out again).
  const pictures = new Map<string, PickedPicture | null>();
  // A picture seen to be a sheet though its words say single: its key changes, so only that shot is laid out again.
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
  const shotsBy = new Map(laidOut.map((scene) => [scene.index, shotsOf(scene)] as const));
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
      // A scene thumbnail picked (or changed) lays the shot out again.
      ...(shotThumbnail(shot.id) ? { thumb: shotThumbnail(shot.id)!.fileId } : {}),
    };
  };
  // The layouts `editPlan.placeLayers` made before (per scene), read as they are.
  const legacyHash = hashOf([promptOf(ctx, placeLayersTask, "system"), skillRules ?? ""]);
  const legacyKeyOf = (scene: Scene) => hashOf([BOXES_VERSION, frameAspect, legacyHash, shotsBy.get(scene.index)!.map(plain)]);
  const legacyBoxes = await readJson<Record<string, Record<string, AssetBox>>>(cacheFile());
  const legacyRests = await readJson<Record<string, Record<string, SeenSurface>>>(restsFile());
  const legacyFacing = await readJson<Record<string, Record<string, ThumbnailFacing>>>(facingFile());
  const composeHash = hashOf([promptOf(ctx, composeShotTask, "system"), skillRules ?? ""]);
  const shotKeyOf = (scene: Scene, i: number) => {
    const shots = shotsBy.get(scene.index)!;
    return hashOf([COMPOSE_VERSION, frameAspect, composeHash, plain(shots[i]!), i > 0 ? plain(shots[i - 1]!) : null]);
  };
  const shotCache = await readJson<Record<string, Record<string, ComposedEntry>>>(shotsFile());
  const fresh = isFreshBuild();
  // Per scene: laid out by composeShot (every shot cached), kept from placeLayers, or (partly) to ask.
  const legacyScenes = new Set<number>();
  const todo: Scene[] = [];
  for (const scene of laidOut) {
    const shots = shotsBy.get(scene.index)!;
    const cached = shots.filter((_, i) => !fresh && shotKeyOf(scene, i) in shotCache).length;
    if (cached === shots.length) continue;
    if (cached === 0 && !fresh && legacyKeyOf(scene) in legacyBoxes) {
      legacyScenes.add(scene.index);
      continue;
    }
    todo.push(scene);
  }
  let failed = 0;
  let askedShots = 0;
  let dirty = false;
  const failures: string[] = [];
  /** Things the code moved onto the surface they are put on (`seatOnSurfaces`). */
  const seated: string[] = [];
  // The calls are independent (each reads its own scenes' shots and pictures): PLACE_PARALLEL at a time, not one after the
  // other (V4 28/11/2026: 8 calls in a row took 12 minutes of a 63-minute build).
  const parts: Scene[][] = [];
  for (let from = 0; from < todo.length; from += SCENES_PER_CALL) parts.push(todo.slice(from, from + SCENES_PER_CALL));
  const placePart = async (part: Scene[]): Promise<void> => {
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
    const shots: ComposeShotDef[] = [];
    const keyOfShot = new Map<string, string>();
    for (const scene of part) {
      for (const [i, shot] of shotsBy.get(scene.index)!.entries()) {
        const { backgroundAsset, layerAssets, ...input } = shot;
        const key = shotKeyOf(scene, i);
        keyOfShot.set(input.id, key);
        // A shot already laid out (or with nothing to lay out) is sent as it is: the frame the others keep to.
        const kept = input.layers.length === 0 ? {} : fresh ? undefined : shotCache[key];
        const bg = await imageFor(backgroundAsset);
        const layers = await Promise.all(
          input.layers.map(async (layer, k) => {
            const seen = layer.kind === "text" ? undefined : await imageFor(layerAssets[k]);
            const role = roleOf(layerAssets[k]!);
            const fileId = pictures.get(layerAssets[k]!.id)?.fileId;
            const deskless = fileId ? desklessOf(fileId) : false;
            const tagged = { ...layer, ...(role ? { role } : {}), ...(deskless ? { deskless: true } : {}) };
            return seen ? { ...tagged, image: seen.index, aspect: Math.round(seen.aspect * 100) / 100 } : tagged;
          }),
        );
        const thumb = shotThumbnail(input.id);
        const thumbImage = thumb ? await shotThumbnailImage(thumb).catch(() => null) : null;
        let thumbnailImage: number | undefined;
        if (thumb && thumbImage) {
          const tk = `${thumb.fileId}|shot`;
          if (!indexOf.has(tk)) {
            indexOf.set(tk, images.length);
            images.push(thumbImage);
          }
          thumbnailImage = indexOf.get(tk)!;
        }
        shots.push({
          ...input,
          layers,
          ...(bg ? { backgroundImage: bg.index } : {}),
          ...(thumbnailImage !== undefined ? { thumbnailImage } : {}),
          ...(kept ? { decided: Object.entries(kept).map(([id, e]) => ({ id, ...e.box })) } : {}),
        });
      }
    }
    let last = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await runTask(composeShotTask, { frameAspect, shots, images, provider, ...(skillRules ? { skillRules } : {}) }, ctx);
        seated.push(...(out.seated ?? []));
        const restOf = new Map((out.restsOn ?? []).map((r) => [r.id, r]));
        const got = new Map(out.layers.map((l) => [l.id, l]));
        for (const shot of shots) {
          const key = keyOfShot.get(shot.id)!;
          if (shot.decided) {
            if (shot.layers.length === 0 && !(key in shotCache)) shotCache[key] = {};
            continue;
          }
          const entries: Record<string, ComposedEntry> = {};
          for (const layer of shot.layers) {
            const l = got.get(layer.id);
            if (!l) continue;
            const r = restOf.get(layer.id);
            entries[layer.id] = {
              // As answered, past the frame's edges too (the answer check allows −1…1.5): a layer the scene thumbnail
              // draws past an edge keeps that box (2/12/2026: `boxOf` clamped the three girls of s4/3 from 1.2 to 0.87
              // high, and the fan of s5/3 from −6.7% to 0 at the top — both then laid smaller than the thumbnail).
              box: ((b) => (shotThumbnail(shot.id) ? b : (boxOf(b).box ?? b)))({
                left: Math.round(l.left * 1000) / 1000,
                top: Math.round(l.top * 1000) / 1000,
                width: Math.round(l.width * 1000) / 1000,
                height: Math.round(l.height * 1000) / 1000,
              }),
              ...(l.facing !== "none" ? { facing: l.facing } : {}),
              ...(l.framing !== "none" ? { framing: l.framing } : {}),
              ...(l.relation !== "none" && l.host ? { relation: l.relation, host: l.host } : {}),
              ruleRefs: l.ruleRefs,
              ...(r
                ? {
                    rest: {
                      surface: r.surface,
                      surfaceTop: Math.min(r.surfaceTop, r.surfaceBottom),
                      surfaceBottom: Math.max(r.surfaceTop, r.surfaceBottom),
                      behind: r.behind === true,
                    },
                  }
                : {}),
            };
          }
          shotCache[key] = entries;
          askedShots += 1;
        }
        dirty = true;
        return;
      } catch (err) {
        last = err instanceof Error ? err.message : String(err);
        logger.warn("compose shots", { error: last });
      }
    }
    failed += part.length;
    failures.push(last);
  };
  for (let i = 0; i < parts.length; i += PLACE_PARALLEL) await Promise.all(parts.slice(i, i + PLACE_PARALLEL).map(placePart));
  if (dirty) {
    await mkdir(dirname(shotsFile()), { recursive: true });
    await writeFile(shotsFile(), JSON.stringify(shotCache));
  }
  // Each scene's layout as it stands: from composeShot per shot, or as placeLayers left it.
  const layoutOf = (scene: Scene) => {
    if (legacyScenes.has(scene.index)) {
      const key = legacyKeyOf(scene);
      return { laid: legacyBoxes[key] ?? {}, kept: legacyRests[key] ?? {}, faces: legacyFacing[key] ?? {} };
    }
    const laid: Record<string, AssetBox> = {};
    const kept: Record<string, SeenSurface> = {};
    const faces: Record<string, ThumbnailFacing> = {};
    for (const [i, shot] of shotsBy.get(scene.index)!.entries()) {
      const entries = shotCache[shotKeyOf(scene, i)];
      if (!entries) continue;
      const shotRelations: ComposedRelation[] = [];
      for (const [id, e] of Object.entries(entries)) {
        laid[id] = e.box;
        if (e.rest) kept[id] = e.rest;
        if (e.facing) faces[id] = e.facing;
        if (e.framing) framing.set(id, e.framing);
        if (e.ruleRefs?.length) ruleRefs.set(id, e.ruleRefs);
        if (e.relation && e.host) shotRelations.push({ kind: e.relation, dependent: id, host: e.host });
      }
      if (shotRelations.length) relations.set(shot.id, shotRelations);
    }
    return { laid, kept, faces };
  };
  // A person sitting behind the backdrop's desk is seated again on every build, from the boxes and desk edges kept (no AI
  // call): whether their picture draws its own desk is read off its pixels now, and a cached box seated by the old reading
  // would keep them floating over the desk or sunk over its top (V4 27/11/2026, lỗi 2, 4, 8: "nhân vật cần đặt sát mép bàn").
  for (const scene of laidOut) {
    const { laid, kept, faces } = layoutOf(scene);
    for (const [id, box] of Object.entries(laid)) {
      const rest = kept[id];
      const fileId = pictures.get(id)?.fileId;
      if (rest?.behind && rest.surfaceBottom - rest.surfaceTop >= 0.02) {
        const deskless = fileId ? desklessOf(fileId) : false;
        const strip = fileId && !deskless ? stripOf(fileId) : 0;
        // No desk of its own (drawn so, or taken out by the builder): the person's cut on the far edge, the backdrop's desk in
        // front with their hands on it. A desk strip the builder could not take out: the strip's top on the far edge.
        const edge = deskless ? rest.surfaceTop : strip > 0 ? rest.surfaceTop + strip * box.height : rest.surfaceBottom;
        const foot = box.top + box.height;
        if (Math.abs(foot - edge) > 0.015) {
          boxes.set(id, { ...box, top: Math.round((edge - box.height) * 1000) / 1000 });
          seated.push(
            `${id}: đáy ${Math.round(foot * 100)}% → ${Math.round(edge * 100)}% (ngồi sau ${rest.surface}, ${deskless ? "mép xa — ảnh không có bàn riêng" : strip > 0 ? "dải bàn của ảnh ở mép xa" : "mép gần — ảnh vẽ kèm bàn"})`,
          );
          continue;
        }
      }
      boxes.set(id, box);
    }
    for (const [id, surface] of Object.entries(kept)) rests.set(id, surface);
    for (const shot of shotsBy.get(scene.index)!) if (shotThumbnail(shot.id)) for (const layer of shot.layers) fromThumbnail.add(layer.id);
    // A facing is only taken from a shot laid out from its scene thumbnail: elsewhere the AI can only guess it from the
    // script, and the picture may face the other way (the builder reads that off the picture itself).
    for (const [id, way] of Object.entries(faces)) if (fromThumbnail.has(id)) facing.set(id, way);
  }
  const tied = [...relations.values()].flat().length;
  const note = `Claude dàn khung hình (nhìn ảnh mẫu, ảnh nền và ảnh từng lớp, theo luật bố cục của nhà) cho ${laidOut.length - failed}/${laidOut.length} cảnh${
    askedShots ? ` — ${askedShots} shot dàn mới` : " — từ bộ nhớ đệm"
  }${legacyScenes.size ? `; ${legacyScenes.size} cảnh giữ bản dàn cũ (placeLayers, chưa có quan hệ giữa các lớp)` : ""}${tied ? `; ${tied} lớp gắn với lớp chủ` : ""}.${
    failures.length ? ` AI dàn chưa được ${failed} cảnh (${failures[0]!.slice(0, 160)}) — các cảnh đó theo khung gợi ý của kế hoạch shot.` : ""
  }${seated.length ? ` Kéo về đúng mặt đặt: ${seated.join("; ")}.` : ""}`;
  // The AI's box of each picture of a thumbnail shot is made exact by finding the picture in the thumbnail by its
  // pixels (OpenCV, `eraser.py locate`): its outline matched at sizes around the box, mirrored too. The thumbnail is the
  // drawing the shot is built to (2/12/2026, "ghép cảnh ảnh phải chính xác như ảnh mẫu"): a measured layer — seated
  // behind a desk or not — goes exactly where it is drawn there; one that can't be measured is listed with the reason.
  const mirrored = new Set<string>();
  const measuredBoxes = new Map<string, DrawingMeasure>();
  const unmeasured = new Map<string, string>();
  const locator = await ThumbnailLocator.open();
  const matched: string[] = [];
  const toolMissing = "không chạy được công cụ đo điểm ảnh (Python/OpenCV)";
  const round = (v: number) => Math.round(v * 10000) / 10000;
  for (const scene of laidOut)
    for (const shot of shotsBy.get(scene.index)!) {
      const thumb = shotThumbnail(shot.id);
      if (!thumb) continue;
      for (const asset of shot.layerAssets) {
        if (asset.text) continue;
        const layerKey = `${shot.id}/${asset.id}`;
        const box = boxes.get(asset.id);
        const picture = pictures.get(asset.id);
        if (locator.failed) {
          unmeasured.set(layerKey, toolMissing);
          continue;
        }
        if (!picture) {
          unmeasured.set(layerKey, "lớp chưa có ảnh");
          continue;
        }
        if (!box) {
          unmeasured.set(layerKey, "AI dàn khung chưa trả lời cho lớp này (không có chỗ để tìm)");
          continue;
        }
        const grid = await gridOf(picture, asset);
        // The thumbnail's size (read once, cached with the measurements): the AI's box goes in its shares.
        const size = await locator.sizeOf(thumb);
        if (size === null) {
          unmeasured.set(layerKey, toolMissing);
          continue;
        }
        const search = coverOf(canvas, size).toThumb(box);
        // No Python/OpenCV here: the AI's boxes stand (reported per layer).
        const found = await locator.locate(thumb, picture, grid, search);
        if (!found) {
          unmeasured.set(layerKey, toolMissing);
          continue;
        }
        if (!found.found || !found.box) {
          unmeasured.set(layerKey, "không tìm thấy hình này trong ảnh cảnh mẫu");
          continue;
        }
        const [l, t, w, h] = found.box;
        const at = coverOf(canvas, found.size ?? size).toFrame({ left: l, top: t, width: w, height: h });
        const score = found.score ?? 0;
        const { shift, sizeRatio, agreed } = againstBox(score, at, box);
        if (score < LOCATE_MIN_SCORE && !agreed) {
          unmeasured.set(
            layerKey,
            `hình trong ảnh cảnh mẫu khác ảnh lớp (khớp điểm ảnh ${score.toFixed(2)} < ${LOCATE_MIN_SCORE}${
              score >= LOCATE_AGREED_SCORE ? `, và lệch khung AI dàn ${Math.round(shift * 100)}% / cỡ ×${sizeRatio.toFixed(2)}` : ""
            })`,
          );
          continue;
        }
        if (anotherThing(score, at, box)) {
          unmeasured.set(
            layerKey,
            `chỗ khớp nhất cách khung AI ${Math.round(shift * 100)}% khung hình, cỡ ×${sizeRatio.toFixed(2)} — có thể là vật khác giống nó`,
          );
          continue;
        }
        const exact = { left: round(at.left), top: round(at.top), width: round(at.width), height: round(at.height) };
        measuredBoxes.set(layerKey, { box: exact, flipped: found.flipped === true, frame: found.frame ?? 0, score: Math.round(score * 1000) / 1000 });
        boxes.set(asset.id, exact);
        if (found.flipped) mirrored.add(asset.id);
        matched.push(asset.id);
      }
    }
  await locator.save();
  const thumbs = laidOut.flatMap((scene) => shotsBy.get(scene.index)!.filter((shot) => shotThumbnail(shot.id))).length;
  return {
    boxes,
    rests,
    facing,
    fromThumbnail,
    mirrored,
    measured: measuredBoxes,
    unmeasured,
    framing,
    relations,
    ruleRefs,
    note: thumbs
      ? `${note} ${thumbs} shot dàn theo ảnh cảnh mẫu${matched.length ? `, ${matched.length} lớp khớp đúng chỗ bằng điểm ảnh` : ""}${mirrored.size ? ` (${mirrored.size} lớp vẽ ngược hướng so với ảnh mẫu — lật lại)` : ""}.`
      : note,
  };
}
