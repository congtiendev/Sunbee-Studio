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
  /** A hand/arm cut at the wrist: the builder keeps its cut on the frame's edge whatever box it was given. */
  isLimb: (assetId: string) => boolean = () => false,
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
    // Where the builder finally laid the drawing (camera at rest, entrance played out, sprite frame trimmed to its
    // drawing). A clip's own transform is where it is at its START — a push-in has grown it and an entrance moved it
    // (V4 scene 17: the box was kept, the longest clip read 1.5× bigger and 5% to the right) — so it is only the
    // fallback, for a plan built before the builder wrote it down.
    const have: Box = clip.origin?.laid ?? boxOfClip(timeline, clip);
    const near = (box: Box) =>
      Math.max(Math.abs(have[0] - box[0]), Math.abs(have[1] - box[1])) <= BOX_TOLERANCE &&
      (box[3] > 0 ? Math.abs(have[3] / box[3] - 1) : 0) <= SIZE_TOLERANCE;
    if (near(want)) {
      held.push(op);
      continue;
    }
    // A hand cut at the wrist laid as asked across, but slid to keep its cut on the frame's edge (V4 s23/1, 27/11/2026:
    // the review boxed a phone-in-hand 12% above the bottom — the floating hand the user had just had fixed): the
    // builder's rule is right, the fix is not "ignored".
    const onEdge = have[1] <= 0.02 || have[1] + have[3] >= 0.98 || have[0] <= 0.02 || have[0] + have[2] >= 0.98;
    if (
      isLimb(op.assetId) &&
      onEdge &&
      Math.abs(have[0] - want[0]) <= BOX_TOLERANCE &&
      Math.abs(have[2] / Math.max(0.01, want[2]) - 1) <= SIZE_TOLERANCE
    ) {
      held.push(op);
      continue;
    }
    // A picture carried on across shots keeps ONE place, from the newest box edit of the run (the builder's rule): an
    // older edit of another shot that gave way to it is replaced, not ignored (V4 s17/3, 26/11/2026).
    const replaced = ops
      .slice(ops.indexOf(op) + 1)
      .some(
        (later) =>
          later.kind === "layer.box" &&
          later.sceneIndex === op.sceneIndex &&
          later.assetId === op.assetId &&
          later.shotOrder !== op.shotOrder &&
          near([later.box.left, later.box.top, later.box.width, later.box.height]),
      );
    if (replaced) {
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
