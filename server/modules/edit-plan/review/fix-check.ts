import type { EditOp } from "../../../../shared/edit-overrides.js";
import type { Timeline } from "../../../../shared/timeline.js";
import { ideaKey } from "./review-store.js";

/**
 * Did the build keep what the AI's review fixed? A fix is saved as an edit and the video is built again — but the
 * builder's own rules run after it, and one of them can put things back (V4 23/11: the review moved Linh and her mother
 * onto the sofa and "dàn đều người" moved them back, so the error stayed in the export after being "fixed"). This
 * compares what the fix asked for with what the plan now holds, with no AI call.
 */

type Visual = Timeline["visual"][number];
/** [left, top, width, height], shares of the frame. */
export type Box = [number, number, number, number];

/** A box may end up this far (share of the frame) from the one asked for before it counts as moved. */
export const BOX_TOLERANCE = 0.06;
/** …and this much taller or shorter (ratio). */
export const SIZE_TOLERANCE = 0.15;

/** Where a clip sits on screen, as shares of the frame. */
export function boxOfClip(
  timeline: Pick<Timeline, "canvas" | "media">,
  clip: Visual,
): Box {
  const W = timeline.canvas.width;
  const H = timeline.canvas.height;
  const m = timeline.media.find((x) => x.id === clip.mediaId);
  const mw = m?.width ?? W;
  const mh = m?.height ?? H;
  const fit =
    clip.fit === "cover" ? Math.max(W / mw, H / mh) : Math.min(W / mw, H / mh);
  const w = (mw * fit * clip.transform.scale) / W;
  const h = (mh * fit * clip.transform.scale) / H;
  const cx = (clip.transform.x + 1) / 2;
  const cy = (clip.transform.y + 1) / 2;
  return [cx - w / 2, cy - h / 2, w, h];
}

export interface IgnoredFix {
  op: EditOp;
  /** The issue key: the same fix found ignored again is the same issue. */
  key: string;
  sceneIndex: number;
  shotOrder: number;
  problem: string;
  tried: string;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const words = (b: Box) =>
  `trái ${pct(b[0])}, trên ${pct(b[1])}, rộng ${pct(b[2])}, cao ${pct(b[3])}`;
/** A box of an edit in words ("trái 75%, trên 27%, …"). */
export const boxWords = (box: {
  left: number;
  top: number;
  width: number;
  height: number;
}) => words([box.left, box.top, box.width, box.height]);

/**
 * Looks at each fix of the review in the plan built after it. `held`: the plan keeps it; `ignored`: it does not.
 * A fix about a scene outside the plan, or a picture not on that shot, can't be judged and is left out of both.
 */
export function checkApplied(
  ops: EditOp[],
  timeline: Timeline,
  sceneIndices: ReadonlySet<number>,
  assetIdOf: (
    sceneIndex: number,
    assetIndex: number | undefined,
  ) => string | undefined,
): { held: EditOp[]; ignored: IgnoredFix[] } {
  const held: EditOp[] = [];
  const ignored: IgnoredFix[] = [];
  for (const op of ops) {
    if (op.kind === "shot.drop") {
      if (!sceneIndices.has(op.sceneIndex)) continue;
      const still = timeline.visual.some(
        (c) =>
          c.origin?.sceneIndex === op.sceneIndex &&
          (c.origin.shotOrder ?? 1) === op.shotOrder &&
          c.layer < 100,
      );
      if (!still) held.push(op);
      else {
        ignored.push({
          op,
          key: `fix-ignored|${ideaKey(op)}`,
          sceneIndex: op.sceneIndex,
          shotOrder: op.shotOrder,
          problem: `AI bỏ shot ${op.shotOrder} của cảnh ${op.sceneIndex} nhưng shot vẫn còn trong bản dựng.`,
          tried: "Sửa: bỏ shot. Kết quả: shot vẫn có hình trên timeline.",
        });
      }
      continue;
    }
    if (op.kind !== "layer.box") continue;
    if (!sceneIndices.has(op.sceneIndex)) continue;
    // The picture's clips on that shot (a sprite has one clip per drawing): the longest one is what viewers see.
    const clips = timeline.visual
      .filter(
        (c) =>
          c.origin?.sceneIndex === op.sceneIndex &&
          (c.origin.shotOrder ?? 1) === op.shotOrder &&
          c.layer < 100 &&
          assetIdOf(c.origin.sceneIndex, c.origin.assetIndex) === op.assetId,
      )
      .sort((a, b) => b.durationMs - a.durationMs);
    const clip = clips[0];
    if (!clip) continue;
    const want: Box = [op.box.left, op.box.top, op.box.width, op.box.height];
    const have = boxOfClip(timeline, clip);
    const off = Math.max(
      Math.abs(have[0] - want[0]),
      Math.abs(have[1] - want[1]),
    );
    const sizeOff = want[3] > 0 ? Math.abs(have[3] / want[3] - 1) : 0;
    if (off <= BOX_TOLERANCE && sizeOff <= SIZE_TOLERANCE) {
      held.push(op);
      continue;
    }
    ignored.push({
      op,
      key: `fix-ignored|${ideaKey(op)}`,
      sceneIndex: op.sceneIndex,
      shotOrder: op.shotOrder,
      problem: `AI đặt lại khung của một hình ở cảnh ${op.sceneIndex} shot ${op.shotOrder} nhưng bản dựng không giữ khung đó.`,
      tried: `AI yêu cầu: ${words(want)}. Bản dựng đang đặt: ${words(have)}.`,
    });
  }
  return { held, ignored };
}

/** The builder's rules that touched a shot (their diagnostic ids, in the order they were noted) — where to look. */
export function rulesAt(
  diagnostics: { ruleId: string; sceneIndex?: number; shotOrder?: number }[],
  sceneIndex: number,
  shotOrder: number,
  limit = 8,
): string[] {
  const ids: string[] = [];
  for (const d of diagnostics) {
    if (
      d.sceneIndex !== sceneIndex ||
      (d.shotOrder !== undefined && d.shotOrder !== shotOrder)
    )
      continue;
    if (d.ruleId.startsWith("REVIEW_") || d.ruleId === "LAY_REVIEW_BOX")
      continue;
    if (!ids.includes(d.ruleId)) ids.push(d.ruleId);
  }
  return ids.slice(0, limit);
}
