import type { AssetBox } from "../../../../shared/types.js";

/**
 * Where a layer's box comes from — one owner (plan "tối ưu quy trình", giai đoạn 3b, 29/11/2026). The builder read
 * boxes from four places (an edit's `layer.box`, the AI's layout, the scene thumbnail, the shot planner's words) and
 * decided in several spots which one won; whether a later rule may move the layer ("pinned") was decided again
 * elsewhere. Here, once, by precedence:
 *
 *   edit (the AI review's or a person's box) > scene thumbnail (the AI's box laid out from it, refined by pixels)
 *   > the AI's box > the shot planner's box.
 *
 * `locked`: an edit's box or a thumbnail's — the rules that move, grow or spread layers after placement leave it where it is.
 */

export type BoxSource = "edit" | "thumbnail" | "ai" | "planner" | "none";

export interface DecidedBox {
  box?: AssetBox;
  source: BoxSource;
  locked: boolean;
}

export interface BoxInputs {
  /** The edit's box for this picture in this shot. */
  editBox?: AssetBox;
  /** The AI's layout box (`editPlan.placeLayers`, refined by `locate` when the shot has a thumbnail). */
  aiBox?: AssetBox;
  /** The shot was laid out from its scene thumbnail. */
  fromThumbnail: boolean;
  /** The shot planner's box (`RequiredAsset.box`). */
  plannerBox?: AssetBox;
}

export function decideBox({ editBox, aiBox, fromThumbnail, plannerBox }: BoxInputs): DecidedBox {
  if (editBox) return { box: editBox, source: "edit", locked: true };
  if (fromThumbnail) return { ...(aiBox ? { box: aiBox } : plannerBox ? { box: plannerBox } : {}), source: "thumbnail", locked: true };
  if (aiBox) return { box: aiBox, source: "ai", locked: false };
  if (plannerBox) return { box: plannerBox, source: "planner", locked: false };
  return { source: "none", locked: false };
}
