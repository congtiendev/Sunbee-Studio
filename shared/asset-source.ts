import { isSpriteSheetText } from "./prompt-lock.js";
import {
  descriptionKey,
  isBackgroundPicture,
  realBackgroundDescription,
} from "./real-backgrounds.js";
import { REAL_ITEM_PREFIX, isDrawnItem, objectNameOf } from "./real-items.js";
import {
  isEditorText,
  isRealPhoto,
  type RequiredAsset,
  type ScriptScene,
  type VisualPlan,
} from "./types.js";

/**
 * Swapping a picture between a real photo and an AI-made picture, by hand (the Assets step's swap button). The
 * switches ("nền ảnh thật", "item ảnh thật") and the planner choose by rule; this is the user's own say on one
 * picture, and it sticks (`sourceLock`) so neither the switches nor planning again undo it.
 * Pure functions: the server applies them, the Assets step decides whether to show the button with them.
 */

export type AssetSource = "real" | "drawn";

const isSheet = (asset: RequiredAsset) => isSpriteSheetText(asset.description);

/** The source a picture has now: a real photo is found or imported, a drawn one is made with AI. */
export const sourceOf = (asset: RequiredAsset): AssetSource =>
  isRealPhoto(asset) ? "real" : "drawn";

/**
 * Whether a picture can be swapped: an image that is a character sprite sheet (always AI), editor text, or a plain
 * colour backdrop can't. Everything else — a place, an item, a vehicle, an object, a print — can.
 */
export function canSwapSource(asset: RequiredAsset): boolean {
  if (
    asset.type !== "image" ||
    isEditorText(asset) ||
    asset.text ||
    isSheet(asset)
  )
    return false;
  return (
    asset.layer !== "scene" || isBackgroundPicture(asset) || isRealPhoto(asset)
  );
}

/** The first clause of a description: a few words that name the object, for the search of a real photo. */
const nameOf = (text: string) => text.split(/[.;]/)[0]!.trim() || text.trim();

/** The description a picture has as a real photo. */
function realDescriptionOf(
  asset: RequiredAsset,
  scene: Pick<ScriptScene, "shots">,
  plan: VisualPlan | undefined,
): string {
  const drawn = asset.drawnDescription ?? asset.description;
  if (
    asset.layer === "scene" &&
    isBackgroundPicture({ ...asset, description: drawn })
  )
    return realBackgroundDescription(
      { ...asset, description: drawn },
      scene,
      plan,
    );
  if (asset.layer === "cutout") {
    const item = isDrawnItem({ ...asset, description: drawn });
    return `${REAL_ITEM_PREFIX}${item ? objectNameOf(drawn) : nameOf(drawn.replace(/^item\s*:\s*/i, ""))}`;
  }
  return `Ảnh thật: ${nameOf(drawn)}`;
}

/** The description a picture has as an AI-made picture: the one it had before, or its real description without the marker. */
function drawnDescriptionOf(asset: RequiredAsset): string {
  if (asset.drawnDescription !== undefined) return asset.drawnDescription;
  const rest = asset.description
    .replace(/^ảnh thật\s*(?:\([^)]*\))?\s*:\s*/i, "")
    .trim();
  return asset.layer === "cutout" ? `Item: ${rest}` : rest;
}

function swapped(
  asset: RequiredAsset,
  to: AssetSource,
  scene: Pick<ScriptScene, "shots">,
  plan: VisualPlan | undefined,
): RequiredAsset {
  if (to === "real") {
    const drawn = asset.drawnDescription ?? asset.description;
    return {
      ...asset,
      description: realDescriptionOf(asset, scene, plan),
      drawnDescription: drawn,
      sourceLock: "real",
    };
  }
  const next: RequiredAsset = {
    ...asset,
    description: drawnDescriptionOf(asset),
    sourceLock: "drawn",
  };
  delete next.drawnDescription;
  return next;
}

export interface SwappedScenes {
  scenes: ScriptScene[];
  /** Ids whose source really changed (their picked picture must go). */
  changedIds: string[];
  /** Every slot that shows the same picture as the one asked for. */
  slotIds: string[];
}

/**
 * The scenes with one picture — and every slot that reuses the very same picture — made a real photo or an AI-made
 * picture, and pinned so (`sourceLock`). Returns null when the asset isn't found or can't be swapped.
 */
export function swapAssetSource(
  scenes: ScriptScene[],
  assetId: string,
  to: AssetSource,
  plan: VisualPlan | undefined,
): SwappedScenes | null {
  const target = scenes
    .flatMap((scene) => scene.requiredAssets)
    .find((asset) => asset.id === assetId);
  if (!target || !canSwapSource(target)) return null;
  const key = descriptionKey(target.drawnDescription ?? target.description);
  const changedIds: string[] = [];
  const slotIds: string[] = [];
  const next = scenes.map((scene): ScriptScene => {
    let changed = false;
    const requiredAssets = scene.requiredAssets.map((asset) => {
      if (
        asset.type !== "image" ||
        !canSwapSource(asset) ||
        descriptionKey(asset.drawnDescription ?? asset.description) !== key
      )
        return asset;
      slotIds.push(asset.id);
      if (sourceOf(asset) !== to) changedIds.push(asset.id);
      changed = true;
      return sourceOf(asset) === to
        ? { ...asset, sourceLock: to }
        : swapped(asset, to, scene, plan);
    });
    return changed ? { ...scene, requiredAssets } : scene;
  });
  return { scenes: next, changedIds, slotIds };
}
