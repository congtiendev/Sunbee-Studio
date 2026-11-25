import { isRealBackground, isRealPhoto, isRealPhotoItem, type RequiredAsset } from "../../../shared/types.js";

/**
 * Whether a real photo is placed as a PRINT on the frame (a card with a border, tilted, never covering the frame) —
 * and therefore breaks a drawn video's style. A real BACKGROUND ("nền ảnh thật": the video's own switch) is the
 * opposite: it covers the frame like any background, so it is never a print whatever the AI tagged it, and a real
 * object with its background removed is placed like any drawn item.
 */
export function isPrintPhoto(
  asset: Pick<RequiredAsset, "type" | "layer" | "description">,
  tagRole: string | undefined,
): boolean {
  if (isRealBackground(asset) || isRealPhotoItem(asset)) return false;
  return tagRole !== undefined ? tagRole === "photo" : isRealPhoto(asset);
}
