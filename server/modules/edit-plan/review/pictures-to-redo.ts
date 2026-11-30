import type { EditPictureToRedo } from "../../../../shared/edit-plan.js";
import type { PictureCheckItem } from "../../../../shared/types.js";
import {
  dropAdvice,
  isEditorText,
  isRealPhoto,
  needsImage,
} from "../../../../shared/types.js";
import type { ScriptScene } from "../../../../shared/types.js";
import { furnitureFaults } from "../../script/furniture-check.js";
import { detachedHandsFaults } from "../../script/hands-check.js";

/**
 * The pictures of a video that need making (again), found without asking the AI: what the user sees in the box of
 * problems besides the problems themselves (user 23/11/2026: a scan Claude Code ran by script must show on screen).
 *  - missing: a drawn picture with no image picked yet (new, or its description changed so the old pick was dropped);
 *  - review: the AI's look at a build said only a new picture can fix it (and it was sent to step 2);
 *  - check: the AI's check of the picked picture against its words, the roster and the character's other pictures
 *    found it wrong (`assets/picture-check.ts`; stored, so no AI call here);
 *  - seated: read from the words by `furniture-check.ts` (no picture is looked at): a sprite carrying a piece of
 *    furniture, or a person's sprite sat on furniture that only the background has, on a shot that isn't a close-up.
 *    (The older guess — "ngồi" in the sprite and "ghế/phòng" in the background — flagged V4 s29/1, whose chair is drawn
 *    with the sprite and whose background's chairs are "kéo ra khỏi khung"; user 25/11/2026: "đã xem ảnh chưa mà kết
 *    luận?". Removed.)
 */

export interface PictureNote {
  id?: string;
  sceneIndex: number;
  shotOrder: number;
  problem: string;
  assetId?: string;
  redo: boolean;
}

/** Whether a drawn picture of the scene (of one shot, when given) has no image picked yet. */
export function sceneHasMissing(
  scene: ScriptScene,
  picked: ReadonlyMap<string, string>,
  shotOrder?: number,
): boolean {
  return scene.requiredAssets.some(
    (a) =>
      (shotOrder === undefined || a.shot === shotOrder) &&
      needsImage(a) &&
      !isRealPhoto(a) &&
      !isEditorText(a) &&
      !picked.has(a.id),
  );
}

/** A line's key: what it is about and the picture picked now (marks hold only for that picture). */
export function redoKeyOf(item: Omit<EditPictureToRedo, "key" | "mark">): string {
  const about = item.noteId ?? item.assetId ?? `${item.sceneIndex}/${item.shotOrder ?? 0}/${item.description.slice(0, 60)}`;
  return `${item.reason}|${about}|${item.imageUrl ?? ""}`;
}

export function picturesToRedo(
  scenes: ScriptScene[],
  /** The picked image of each picture that has one (asset id → the URL its thumbnail loads from). */
  picked: ReadonlyMap<string, string>,
  notes: PictureNote[],
  /** What the picture check found wrong in the pictures picked now. */
  checks: PictureCheckItem[] = [],
  /** Pictures each asset had before the one picked now (`earlierPicksOf`). */
  earlier: ReadonlyMap<string, number> = new Map(),
  /** Assets whose picked picture came from the eraser (its furniture piece is already cut off). */
  erased: ReadonlySet<string> = new Set(),
  /** Character names: only a person's sprite can sit (`furnitureFaults`). */
  names: readonly string[] = [],
): Omit<EditPictureToRedo, "key">[] {
  const assetOf = new Map(scenes.flatMap((s) => s.requiredAssets.map((a) => [a.id, a] as const)));
  // Leaving an item out is offered only where the picture check still finds the PICTURE wrong: a review note can be
  // the builder's fault (V4 s3/1: "the whole sprite sheet shows" — fixed by cutting it, not by dropping the father).
  const advice = (assetId: string | undefined, offerDrop: boolean) => {
    const asset = assetId ? assetOf.get(assetId) : undefined;
    if (!asset) return {};
    const { tries, dropAdvised } = dropAdvice(asset, 1 + (earlier.get(asset.id) ?? 0));
    return { assetId: asset.id, ...(tries ? { tries } : {}), ...(offerDrop && dropAdvised ? { dropAdvised } : {}) };
  };
  const out: Omit<EditPictureToRedo, "key">[] = [];
  const brief = (text: string) =>
    text.replace(/\s+/g, " ").trim().slice(0, 110);
  for (const scene of scenes) {
    // Furniture a sprite carries, or a person sat on the background's own furniture (`furniture-check.ts`).
    const faults = furnitureFaults({ shots: scene.shots ?? [], requiredAssets: scene.requiredAssets }, names);
    const twice = new Map(faults.filter((f) => f.kind !== "seatedOn").map((f) => [f.sprite.id, f.things] as const));
    const seatedOn = new Set(faults.filter((f) => f.kind === "seatedOn").map((f) => f.sprite.id));
    // A person drawn in from behind whose own hands are a separate sprite (`hands-check.ts`, V4 s28).
    const detached = new Map(
      detachedHandsFaults({ requiredAssets: scene.requiredAssets, shots: scene.shots ?? [] }, names).map(
        (f) => [f.sprite.id, f.name] as const,
      ),
    );
    for (const a of scene.requiredAssets) {
      if (!needsImage(a) || isRealPhoto(a) || isEditorText(a)) continue;
      const shot = a.shot !== undefined ? { shotOrder: a.shot } : {};
      if (!picked.has(a.id)) {
        out.push({
          sceneIndex: scene.index,
          ...shot,
          description: brief(a.description),
          reason: "missing",
        });
        continue;
      }
      const owner = detached.get(a.id);
      if (owner) {
        out.push({
          sceneIndex: scene.index,
          ...shot,
          description: brief(a.description),
          reason: "hands",
          imageUrl: picked.get(a.id),
          assetId: a.id,
          things: [owner],
        });
        continue;
      }
      if (erased.has(a.id)) continue;
      const things = twice.get(a.id);
      if (things) {
        out.push({
          sceneIndex: scene.index,
          ...shot,
          description: brief(a.description),
          reason: "seated",
          imageUrl: picked.get(a.id),
          assetId: a.id,
          things,
        });
        continue;
      }
      if (!seatedOn.has(a.id)) continue;
      out.push({
        sceneIndex: scene.index,
        ...shot,
        description: brief(a.description),
        reason: "seated",
        imageUrl: picked.get(a.id),
        assetId: a.id,
      });
    }
  }
  // One line per picture the review sent back (it may have noted the same one on several builds), and none where that
  // shot's picture is missing anyway (it is made again with the missing ones).
  const missingShots = new Set(
    out
      .filter((i) => i.reason === "missing")
      .map((i) => `${i.sceneIndex}|${i.shotOrder ?? 0}`),
  );
  const seen = new Set<string>();
  for (const c of checks) {
    if (missingShots.has(`${c.sceneIndex}|${c.shotOrder ?? 0}`)) continue;
    seen.add(`${c.sceneIndex}|${c.shotOrder ?? 0}|${c.assetId}`);
    out.push({
      sceneIndex: c.sceneIndex,
      ...(c.shotOrder !== undefined ? { shotOrder: c.shotOrder } : {}),
      description: c.problems.join(" · ").replace(/\s+/g, " ").slice(0, 400),
      reason: "check",
      imageUrl: c.imageUrl,
      ...advice(c.assetId, true),
    });
  }
  for (const n of notes) {
    if (!n.redo || missingShots.has(`${n.sceneIndex}|${n.shotOrder}`)) continue;
    const key = `${n.sceneIndex}|${n.shotOrder}|${n.assetId ?? n.problem}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      sceneIndex: n.sceneIndex,
      shotOrder: n.shotOrder,
      description: brief(n.problem),
      reason: "review",
      ...(n.assetId && picked.get(n.assetId)
        ? { imageUrl: picked.get(n.assetId) }
        : {}),
      ...advice(n.assetId, false),
      ...(n.id ? { noteId: n.id } : {}),
    });
  }
  return out.sort(
    (a, b) =>
      a.sceneIndex - b.sceneIndex || (a.shotOrder ?? 0) - (b.shotOrder ?? 0),
  );
}
