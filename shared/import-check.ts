/**
 * Checks an image against the picture it is about to be set on, so an import that went to the wrong code is caught by
 * what the image IS, not only by its name (user 23/11/2026: "validate đi, đừng để import sai cảnh"). A background
 * ("scene") is a whole frame: an image of another shape (a sprite sheet, an icon grid, a portrait picture) is the wrong
 * picture for it.
 */

/** How far an image's width/height may be from the video frame's before it is no frame of that video (15%). */
export const FRAME_SHAPE_TOLERANCE = 0.15;

export type ImportProblem = "not-frame-shape";

export function importProblemOf(
  target: { layer?: "scene" | "cutout" },
  image: { width: number; height: number },
  frameAspect: number | undefined,
): ImportProblem | null {
  if (
    target.layer !== "scene" ||
    !frameAspect ||
    image.width <= 0 ||
    image.height <= 0
  )
    return null;
  const aspect = image.width / image.height;
  return Math.abs(aspect / frameAspect - 1) > FRAME_SHAPE_TOLERANCE
    ? "not-frame-shape"
    : null;
}
