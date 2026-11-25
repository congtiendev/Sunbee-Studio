/**
 * The look-back after the AI picks the sound of the place under each scene: the sound skill's rule that the layer is felt, not
 * noticed (`sound.md` §2) and the task's own line that "các cảnh liền nhau cùng một nơi chọn cùng một bản (nối liền, không đổi
 * qua lại)". A place keeps ONE recording:
 *  1. a short scene between two scenes that have the same recording and itself has another one gets theirs (no flicker A, B, A);
 *  2. a short scene between two scenes that have the same recording and none itself gets theirs (no gap inside a stretch of the
 *     same place).
 * "Short" is a scene of under 8 seconds: a long one is a place of its own.
 */

export const SHORT_SCENE_MS = 8000;

export interface AmbienceSceneLike {
  index: number;
  startMs: number;
  durationMs: number;
}

export interface AmbienceReview {
  /** The scene → recording id ("none" for no place sound). */
  chosen: Map<number, string>;
  changes: { sceneIndex: number; was: string; now: string; why: string }[];
}

/** The picks with a place keeping its recording. Pure: the input map is not changed. */
export function reviewAmbiencePicks(picks: ReadonlyMap<number, string>, scenes: AmbienceSceneLike[]): AmbienceReview {
  const chosen = new Map(picks);
  const changes: AmbienceReview["changes"] = [];
  const ordered = [...scenes].sort((a, b) => a.startMs - b.startMs);
  for (let i = 1; i < ordered.length - 1; i++) {
    const scene = ordered[i]!;
    const before = chosen.get(ordered[i - 1]!.index) ?? "none";
    const after = chosen.get(ordered[i + 1]!.index) ?? "none";
    const own = chosen.get(scene.index) ?? "none";
    if (before === "none" || before !== after || own === before || scene.durationMs >= SHORT_SCENE_MS) continue;
    chosen.set(scene.index, before);
    changes.push({
      sceneIndex: scene.index,
      was: own,
      now: before,
      why: own === "none" ? "cảnh ngắn nằm giữa hai cảnh cùng nơi bị hở âm nền" : "cảnh ngắn đổi qua lại giữa hai bản âm nền của cùng một nơi",
    });
  }
  return { chosen, changes };
}
