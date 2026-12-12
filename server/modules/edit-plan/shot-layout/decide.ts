import type { AssetBox } from "../../../../shared/types.js";

/**
 * Where a layer's box comes from — one owner (plan "tối ưu quy trình", giai đoạn 3b, 29/11/2026). The builder read
 * boxes from four places (an edit's `layer.box`, the AI's layout, the scene thumbnail, the shot planner's words) and
 * decided in several spots which one won; whether a later rule may move the layer ("pinned") was decided again
 * elsewhere. Here, once, by precedence:
 *
 *   the drawing (the layer MEASURED on its shot's scene thumbnail by its pixels — 2/12/2026, "ghép cảnh ảnh phải chính
 *   xác như ảnh mẫu": the thumbnail is the drawing the shot is built to, so not even an edit moves a measured layer; an
 *   edit that would is reported, `overruledEdit`)
 *   > edit (the AI review's or a person's box) > scene thumbnail (the AI's box laid out from it, not measured)
 *   > the AI's box > the shot planner's box.
 *
 * `locked`: the drawing's box, an edit's or a thumbnail's — the rules that move, grow or spread layers after placement leave
 * it where it is. `exact`: the drawing's — laid at its numbers (`shot-layout/drawing.ts`), checked after the build.
 */

export type BoxSource = "edit" | "thumbnail" | "ai" | "planner" | "none";

export interface DecidedBox {
  box?: AssetBox;
  source: BoxSource;
  locked: boolean;
  /** Measured on the scene thumbnail: laid exactly there. */
  exact?: boolean;
  /** An edit's box the drawing overruled (reported, not applied). */
  overruledEdit?: AssetBox;
}

export interface BoxInputs {
  /** The layer's picture box measured on the shot's scene thumbnail (`layer-boxes.ts` measured, shares of the frame). */
  drawingBox?: AssetBox;
  /** The edit's box for this picture in this shot. */
  editBox?: AssetBox;
  /** The AI's layout box (`editPlan.placeLayers`, refined by `locate` when the shot has a thumbnail). */
  aiBox?: AssetBox;
  /** The shot was laid out from its scene thumbnail. */
  fromThumbnail: boolean;
  /** The shot planner's box (`RequiredAsset.box`). */
  plannerBox?: AssetBox;
}

export function decideBox({ drawingBox, editBox, aiBox, fromThumbnail, plannerBox }: BoxInputs): DecidedBox {
  if (drawingBox) return { box: drawingBox, source: "thumbnail", locked: true, exact: true, ...(editBox ? { overruledEdit: editBox } : {}) };
  if (editBox) return { box: editBox, source: "edit", locked: true };
  if (fromThumbnail) return { ...(aiBox ? { box: aiBox } : plannerBox ? { box: plannerBox } : {}), source: "thumbnail", locked: true };
  if (aiBox) return { box: aiBox, source: "ai", locked: false };
  if (plannerBox) return { box: plannerBox, source: "planner", locked: false };
  return { source: "none", locked: false };
}
