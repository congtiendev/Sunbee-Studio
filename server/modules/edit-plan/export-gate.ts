import type { EditPlanResponse } from "../../../shared/edit-plan.js";

/**
 * The gate before a plan becomes a CapCut project: every scene whose shots all have a picture is exported
 * (the in-order picture gate, `picture-gate.ts`, already cut the range at the first scene missing pictures).
 * A scene not voiced yet is exported too — on its estimated timing — and the export says so: the user edits
 * in CapCut and wants the whole run there; it's exported again once voiced. (Until 19/11/2026 unvoiced scenes
 * were left out, after a draft of scenes 37–46 had come out with no voice AND no pictures.)
 */

type PlanPart = Pick<EditPlanResponse, "scenes" | "warnings">;

/** Why each unready scene isn't ready (by scene index). */
function problemsByScene(plan: PlanPart): Map<number, string[]> {
  const problems = new Map<number, string[]>();
  const add = (scene: number, problem: string) => problems.set(scene, [...new Set([...(problems.get(scene) ?? []), problem])]);
  for (const w of plan.warnings) if (w.code === "noBackground" && w.sceneIndex !== undefined) add(w.sceneIndex, "picture");
  return problems;
}

/** What's missing, in words; empty = every scene is ready. */
export function exportBlockers(plan: PlanPart): string[] {
  const problems = problemsByScene(plan);
  const list = (kind: string) => [...problems].filter(([, p]) => p.includes(kind)).map(([s]) => s).sort((a, b) => a - b).join(", ");
  const blockers: string[] = [];
  if (list("picture")) blockers.push(`Cảnh ${list("picture")} có shot chưa có hình (bước Tài nguyên).`);
  return blockers;
}

/** The first run of consecutive ready scenes (in the plan's order), or null when none is ready. */
export function readyRange(plan: PlanPart): { fromScene: number; toScene: number } | null {
  const problems = problemsByScene(plan);
  let fromScene: number | null = null;
  let toScene: number | null = null;
  for (const scene of plan.scenes) {
    if (problems.has(scene.sceneIndex)) {
      if (fromScene !== null) break;
      continue;
    }
    fromScene ??= scene.sceneIndex;
    toScene = scene.sceneIndex;
  }
  return fromScene !== null && toScene !== null ? { fromScene, toScene } : null;
}

const span = (ids: number[]) => (ids.length > 1 && ids.at(-1)! - ids[0]! === ids.length - 1 ? `${ids[0]}–${ids.at(-1)}` : ids.join(", "));

/** Scenes of the plan left out of the range (a shot with no picture). */
export function skippedScenes(plan: PlanPart, range: { fromScene: number; toScene: number }): number[] {
  return plan.scenes.map((s) => s.sceneIndex).filter((i) => i < range.fromScene || i > range.toScene);
}

/** "Xuất cảnh 1–16; bỏ qua cảnh 17–46 vì …" and which exported scenes have no voice yet, for the export result. */
export function readyNote(plan: PlanPart, range: { fromScene: number; toScene: number }): string {
  const skipped = skippedScenes(plan, range);
  const unvoiced = plan.scenes.filter((s) => s.unvoiced && s.sceneIndex >= range.fromScene && s.sceneIndex <= range.toScene).map((s) => s.sceneIndex);
  const notes: string[] = [];
  if (skipped.length > 0) notes.push(`Chỉ xuất cảnh ${range.fromScene}–${range.toScene}; bỏ qua cảnh ${span(skipped)}: ${exportBlockers(plan).join(" ")}`);
  // A code video's film stops at the first scene it hasn't made (`buildCodePlan`): say where, and why.
  for (const w of plan.warnings) if (w.code === "notRendered" && w.sceneIndex !== undefined) notes.push(`Dừng trước cảnh ${w.sceneIndex}: ${w.detail ?? "chưa có phim"} — bấm Làm phim ở bước Phim rồi xuất lại.`);
  if (unvoiced.length > 0) notes.push(`Cảnh ${span(unvoiced)} chưa có giọng đọc: thời lượng theo ước tính, chưa có lời — lồng tiếng xong thì xuất lại.`);
  return notes.join(" ");
}
