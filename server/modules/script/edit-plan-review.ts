import type { ScriptScene, ShotTransitionType } from "../../../shared/types.js";

/**
 * The look-back after an edit plan is made: the skill's own checklists (`transitions.md` §5 and §8, `SKILL.md` §9)
 * applied to what the AI wrote, so a plan that broke a rule is corrected instead of carried into the edit. Code, not
 * a second opinion from the AI: the rules are exact, and the same plan always gets the same verdict.
 *
 * What it checks and does:
 *  1. A visible transition (crash zoom, whip pan, dissolve, morph, fade through black, mask wipe, paper wipe) at most once a
 *     chapter ("mỗi chương tối đa một"): the earliest stays, the others become a plain cut. A chapter is the run of scenes
 *     up to the next scene whose role is `transition` (one more allowed for every 8 scenes a long chapter holds).
 *  2. Never the same visible transition twice in a row.
 *  3. Never a push-in on two shots in a row.
 *  4. A match cut, cut on action, morph or whip pan needs its LINK (what matches across the cut): none → no way to make it at the
 *     edit ("không có ảnh khớp = không làm được") → a plain cut.
 */

const VISIBLE: ReadonlySet<ShotTransitionType> = new Set(["crashZoom", "whipPan", "dissolve", "morph", "fadeBlack", "maskWipe", "paperWipe"]);
const NEEDS_LINK: ReadonlySet<ShotTransitionType> = new Set(["matchCut", "cutOnAction", "morph", "whipPan"]);
/** A chapter that runs long may hold one more visible transition for each this many scenes. */
const SCENES_PER_EXTRA = 8;

export interface ReviewReport {
  /** Transitions turned into a plain cut, with why. */
  changes: { sceneIndex: number; shotOrder: number; was: ShotTransitionType; why: string }[];
}

/** The scenes with the plan's transitions corrected, and what was changed. Pure: the input is not modified. */
export function reviewEditPlan(scenes: ScriptScene[]): { scenes: ScriptScene[]; report: ReviewReport } {
  const out = scenes.map((scene) => ({ ...scene, shots: scene.shots?.map((shot) => ({ ...shot })) }));
  const changes: ReviewReport["changes"] = [];
  const cut = (scene: ScriptScene, shotOrder: number, why: string) => {
    const shot = scene.shots?.find((s) => s.order === shotOrder);
    if (!shot?.transitionIn) return;
    changes.push({ sceneIndex: scene.index, shotOrder, was: shot.transitionIn.type, why });
    shot.transitionIn = { type: "cut", link: "", reason: `${shot.transitionIn.reason} (xem lại: ${why} → cắt thẳng)`.slice(0, 220) };
  };

  // 4. The ones that need a link.
  for (const scene of out) {
    for (const shot of scene.shots ?? []) {
      const t = shot.transitionIn;
      if (t && NEEDS_LINK.has(t.type) && !t.link.trim()) cut(scene, shot.order, `${t.type} không ghi điểm nối`);
    }
  }

  // 1. Chapters and the visible transitions in them.
  const chapters: ScriptScene[][] = [];
  for (const scene of [...out].sort((a, b) => a.index - b.index)) {
    if (chapters.length === 0 || scene.narrativeRole === "transition") chapters.push([]);
    chapters.at(-1)!.push(scene);
  }
  for (const chapter of chapters) {
    const allowed = 1 + Math.floor(chapter.length / SCENES_PER_EXTRA);
    let seen = 0;
    for (const scene of chapter) {
      for (const shot of scene.shots ?? []) {
        if (!shot.transitionIn || !VISIBLE.has(shot.transitionIn.type)) continue;
        seen += 1;
        if (seen > allowed) cut(scene, shot.order, `đã có ${allowed} chuyển cảnh nhìn thấy được trong chương này`);
      }
    }
  }

  // 2 and 3, in the order the shots play.
  let lastVisible: ShotTransitionType | null = null;
  let lastWasPush = false;
  for (const scene of [...out].sort((a, b) => a.index - b.index)) {
    for (const shot of [...(scene.shots ?? [])].sort((a, b) => a.order - b.order)) {
      const type = shot.transitionIn?.type;
      if (type && VISIBLE.has(type)) {
        if (type === lastVisible) cut(scene, shot.order, `${type} hai lần liền nhau`);
        else lastVisible = type;
      }
      if (shot.transitionIn?.type === "pushIn") {
        if (lastWasPush) cut(scene, shot.order, "đẩy máy ở hai shot kề nhau");
      }
      lastWasPush = shot.transitionIn?.type === "pushIn";
    }
  }
  return { scenes: out, report: { changes } };
}
