import type { AssetBox } from "../../../../shared/types.js";

/**
 * Pictures that belong to another picture move with it — one owner (plan "tối ưu quy trình", giai đoạn 3d, 29/11/2026).
 * A blush or sweat drop is placed on a face, a red cross on its paper, a speech bubble by its speaker's head; then later
 * rules moved or grew the person or the paper and the mark stayed where it was (28/11 audit: face marks, strike marks
 * and bubbles left behind). The relation is read once, when the layout of boxes is decided; at the end, a dependent whose
 * host moved or changed size is put back in the same place relative to it.
 */

/** (`heldBy`: a thing in a person's hand — said by the layout AI, `editPlan.composeShot`.) */
export type RelationKind = "faceMarkOf" | "markOn" | "bubbleOf" | "heldBy";

export interface Relation {
  kind: RelationKind;
  dependent: string;
  host: string;
}

export interface LaidBox {
  id: string;
  box: AssetBox;
}

/** Moves smaller than this (share of the frame) and size changes under this share are let be. */
const FOLLOW_MOVE = 0.01;
const FOLLOW_SIZE = 0.03;

const middle = (b: AssetBox) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

/**
 * Where each dependent goes now: its place relative to its host when the boxes were decided (`decided`), carried over to
 * where the host ended (`laid`) — moved with the host's middle, scaled with the host's height. Dependents whose host
 * stayed put are not listed; neither is a dependent the caller says is locked (an edit placed it on purpose).
 */
export function followHosts(
  relations: Relation[],
  decided: Map<string, AssetBox>,
  laid: Map<string, AssetBox>,
  locked: (id: string) => boolean,
): { id: string; box: AssetBox; relation: RelationKind; host: string }[] {
  const out: { id: string; box: AssetBox; relation: RelationKind; host: string }[] = [];
  for (const rel of relations) {
    if (locked(rel.dependent)) continue;
    const hostThen = decided.get(rel.host);
    const hostNow = laid.get(rel.host);
    const depThen = decided.get(rel.dependent);
    const depNow = laid.get(rel.dependent);
    if (!hostThen || !hostNow || !depThen || !depNow) continue;
    const scale = hostNow.height / Math.max(0.001, hostThen.height);
    const h0 = middle(hostThen);
    const h1 = middle(hostNow);
    const moved = Math.max(Math.abs(h1.x - h0.x), Math.abs(h1.y - h0.y));
    if (moved <= FOLLOW_MOVE && Math.abs(scale - 1) <= FOLLOW_SIZE) continue;
    const d0 = middle(depThen);
    // Its offset from the host's middle, scaled as the host was; its own size as it is now, scaled the same way.
    const x = h1.x + (d0.x - h0.x) * scale;
    const y = h1.y + (d0.y - h0.y) * scale;
    const width = depNow.width * scale;
    const height = depNow.height * scale;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    out.push({
      id: rel.dependent,
      box: { left: r3(x - width / 2), top: r3(y - height / 2), width: r3(width), height: r3(height) },
      relation: rel.kind,
      host: rel.host,
    });
  }
  return out;
}

/** How much of `inner` lies inside `outer` (share of inner's area). */
export function coverage(inner: AssetBox, outer: AssetBox): number {
  const w = Math.min(inner.left + inner.width, outer.left + outer.width) - Math.max(inner.left, outer.left);
  const h = Math.min(inner.top + inner.height, outer.top + outer.height) - Math.max(inner.top, outer.top);
  return w > 0 && h > 0 ? (w * h) / Math.max(1e-6, inner.width * inner.height) : 0;
}
