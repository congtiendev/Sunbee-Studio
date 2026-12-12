import type { AssetBox } from "../../../../shared/types.js";
import { IDENTITY_TRANSFORM, type ClipTransform } from "../../../../shared/timeline.js";
import { halfExtents } from "../layout.js";

/**
 * The scene thumbnail read as an engineer reads a drawing — one owner (2/12/2026, user: "ghép cảnh ảnh phải chính xác như
 * ảnh mẫu", "như cách 1 kỹ sư đọc bản vẽ"). Each layer of a shot with a picked scene thumbnail is MEASURED on it by its
 * pixels (`eraser.py locate`, `layer-boxes.ts`: place, size, mirrored), then laid at exactly those numbers: no estimate by
 * eye, no "close enough", no builder rule adjusting it afterwards. A layer that ends off its measurement is a fault with the
 * numbers (`LAY_OFF_DRAWING`, the build's handover is stopped); a layer that could not be measured is reported with the
 * reason (`LAY_OFF_THUMBNAIL` / `LAY_NOT_MEASURED`) — its fault is the picture's or the thumbnail's (step 2), never fixed by
 * moving it.
 */

/** A measured layer may end this far (share of the frame, any edge) from its measurement: the pixel grid's rounding. */
export const DRAWING_TOLERANCE = 0.02;

/** A frame's drawn box in a cut picture, as shares of the picture (may run past 0–1 where its cut trims it); a
 * picture without one is all drawing. */
export interface FrameDrawing {
  left: number;
  top: number;
  width: number;
  height: number;
}

const WHOLE: FrameDrawing = { left: 0, top: 0, width: 1, height: 1 };

/**
 * The box the whole picture takes in the frame so the measured frame's drawing lands on the measured box (`drawn`, shares
 * of the frame). Mirrored, the drawing's place inside the picture is mirrored too.
 */
export function pictureBoxFromDrawing(drawn: AssetBox, frame: FrameDrawing | null | undefined, flipped: boolean): AssetBox {
  const f = frame && frame.width > 0 && frame.height > 0 ? frame : WHOLE;
  const width = drawn.width / f.width;
  const height = drawn.height / f.height;
  const fromLeft = flipped ? 1 - f.left - f.width : f.left;
  return { left: drawn.left - fromLeft * width, top: drawn.top - f.top * height, width, height };
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * The layer's transform that shows the picture exactly over `box` (shares of the frame): centred on it, scaled so its
 * height is the box's. (Its width follows: the box was measured with the picture's own proportions.)
 */
export function transformForBox(box: AssetBox, media: { width: number; height: number }, canvas: { width: number; height: number }, from: ClipTransform = IDENTITY_TRANSFORM): ClipTransform {
  const unit = halfExtents({ ...IDENTITY_TRANSFORM, scale: 1 }, media, canvas);
  return {
    ...from,
    x: r4((box.left + box.width / 2) * 2 - 1),
    y: r4((box.top + box.height / 2) * 2 - 1),
    scale: r4(box.height / Math.max(1e-6, unit.hh)),
  };
}

/** Where a layer is in the frame (shares), from its transform. */
export function boxOfTransform(base: ClipTransform, media: { width: number; height: number }, canvas: { width: number; height: number }): AssetBox {
  const e = halfExtents(base, media, canvas);
  return { left: (base.x + 1) / 2 - e.hw / 2, top: (base.y + 1) / 2 - e.hh / 2, width: e.hw, height: e.hh };
}

/** Where a frame's drawing is in the frame (shares) when the picture is laid over `picture` — the inverse of the above. */
export function drawingBoxIn(picture: AssetBox, frame: FrameDrawing | null | undefined, flipped: boolean): AssetBox {
  const f = frame && frame.width > 0 && frame.height > 0 ? frame : WHOLE;
  const fromLeft = flipped ? 1 - f.left - f.width : f.left;
  return { left: picture.left + fromLeft * picture.width, top: picture.top + f.top * picture.height, width: f.width * picture.width, height: f.height * picture.height };
}

/** How far a laid box is from its measurement: the largest gap of any edge, as a share of the frame. */
export function offDrawing(laid: AssetBox, target: AssetBox): number {
  return Math.max(
    Math.abs(laid.left - target.left),
    Math.abs(laid.top - target.top),
    Math.abs(laid.left + laid.width - (target.left + target.width)),
    Math.abs(laid.top + laid.height - (target.top + target.height)),
  );
}

/** A box in words for a report: "trái 12%, trên 30%, rộng 40%, cao 60%". */
export function boxWords(b: AssetBox): string {
  const p = (v: number) => `${Math.round(v * 1000) / 10}%`;
  return `trái ${p(b.left)}, trên ${p(b.top)}, rộng ${p(b.width)}, cao ${p(b.height)}`;
}
