import {
  isEditorText,
  isRealPhoto,
  needsImage,
  type ScriptScene,
} from "./types.js";

/**
 * Where step 2's prompt dialog starts its scene range (user 24/11/2026: "nên khởi đầu từ các cảnh tiếp theo, cảnh đã
 * duyệt không cần chọn lại nữa"): the first scene, in order, that is neither approved (step 3) nor done — a scene is
 * done when its shots are planned and every drawn picture it needs has one picked (real photos are found by the app,
 * not drawn from a prompt). Null when every scene is.
 */
export function firstSceneToDo(
  scenes: readonly Pick<ScriptScene, "index" | "shots" | "requiredAssets">[],
  picked: ReadonlySet<string>,
  approved: ReadonlySet<number>,
): number | null {
  const done = (scene: (typeof scenes)[number]) =>
    approved.has(scene.index) ||
    (Boolean(scene.shots?.length) &&
      scene.requiredAssets.every(
        (a) =>
          !needsImage(a) ||
          isRealPhoto(a) ||
          isEditorText(a) ||
          picked.has(a.id),
      ));
  return (
    [...scenes].sort((a, b) => a.index - b.index).find((scene) => !done(scene))
      ?.index ?? null
  );
}
