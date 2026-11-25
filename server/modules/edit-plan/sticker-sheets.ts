import type { RequiredAsset } from "../../../shared/types.js";

/**
 * A sheet of icons, from the retired "add stickers & key words" pass: older analyses still have them.
 * The edit plan places it only as its cells, one by one beside the speaker.
 */
export const isStickerSheet = (asset: RequiredAsset) => /^sticker sheet/i.test(asset.description.trim());
