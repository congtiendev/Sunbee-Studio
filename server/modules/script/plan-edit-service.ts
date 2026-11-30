import type { ScriptAnalysisRecord, ScriptScene, User } from "../../../shared/types.js";
import { MissingApiKeyError, hasProviderKey, runTask, taskContextFor } from "../../services/ai/task.js";
import { getTemplateById } from "../../services/db/style-templates-repo.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { VIDEO_GENRE_WORDS } from "../../../shared/video-format.js";
import { visualStyleFor } from "./context-loader.js";
import { getScriptAnalysisById, listVersionsForVideo, mergeAnalyzedScenes } from "./repo.js";
import { editSkillRules } from "./edit-skill-rules.js";
import { reviewEditPlan } from "./edit-plan-review.js";
import { logger } from "../../services/logger.js";
import { planEditTask, SHOT_TRANSITION_TYPES, type PlanEditOutput } from "./tasks/plan-edit.js";

type Caller = Pick<User, "id" | "role">;

/** Scenes per call (a whole long video doesn't fit one answer), and calls at once. */
const BATCH = 8;
const PARALLEL = 3;

/**
 * Plans the edit of a video's working analysis (`script.planEdit`): every scene's place, bed and voice
 * direction, every shot's transition and sounds — written into the same version's scenes (an annotation
 * pass: no new version, pictures untouched). The edit then follows it. Returns the updated version.
 */
export async function planEditForVideo(
  caller: Caller,
  videoId: string,
  versionId?: string,
  /** Only these scenes (the ones just given shots); the rest keep their plan. */
  range?: { fromScene: number; toScene: number },
): Promise<ScriptAnalysisRecord> {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  const wanted = versionId ?? video.scriptVersionId;
  const pointed = wanted ? getScriptAnalysisById(caller.id, admin, wanted) : null;
  const version =
    pointed?.kind === "analyzed" ? pointed : listVersionsForVideo(caller.id, admin, videoId).find((v) => v.kind === "analyzed" && v.scenes.length > 0);
  if (!version) throw new Error("Video chưa có kịch bản đã phân tích.");
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) throw new MissingApiKeyError("claude");
  const editSkill = version.editingStyleTemplateId ? getTemplateById(caller.id, admin, version.editingStyleTemplateId) : null;
  const visualStyle = visualStyleFor(caller, videoId);

  // Read the script (the whole video, scene by scene) and the skill's rules once; each batch of scenes is planned with both.
  const outline = version.scenes
    .map((scene) => `- cảnh ${scene.index} [${scene.narrativeRole}]${scene.music?.use ? " [nhạc nền]" : ""}: ${(scene.narration ?? scene.content).replace(/\s+/g, " ").slice(0, 90)}`)
    .join("\n");
  const skillRules = editSkillRules();
  if (!skillRules) logger.warn("edit plan: the capcut-editing skill folder was not found; planning with the built-in rules only");

  const batches: ScriptScene[][] = [];
  const scope = range ? version.scenes.filter((s) => s.index >= range.fromScene && s.index <= range.toScene) : version.scenes;
  for (let i = 0; i < scope.length; i += BATCH) batches.push(scope.slice(i, i + BATCH));
  const results: PlanEditOutput["scenes"] = [];
  for (let i = 0; i < batches.length; i += PARALLEL) {
    const answers = await Promise.all(
      batches.slice(i, i + PARALLEL).map((batch) => {
        const prev = version.scenes[version.scenes.indexOf(batch[0]!) - 1];
        return runTask(
          planEditTask,
          {
            scenes: batch.map((scene) => ({
              index: scene.index,
              role: scene.narrativeRole,
              hero: scene.heroMoment,
              narration: (scene.narration ?? scene.content).slice(0, 1200),
              visual: scene.visualDescription.slice(0, 1500),
              music: Boolean(scene.music?.use),
              shots: (scene.shots?.length ? scene.shots : [{ order: 1, subject: scene.visualDescription, purpose: "", technique: "", durationSec: scene.estimatedDurationSec }]).map((shot) => ({
                order: shot.order,
                subject: shot.subject.slice(0, 800),
                purpose: (shot.purpose ?? "").slice(0, 400),
                technique: shot.technique ?? "",
                durationSec: shot.durationSec,
              })),
            })),
            ...(prev ? { before: `cảnh ${prev.index}: ${(prev.narration ?? prev.content).slice(0, 300)}` } : {}),
            ...(editSkill?.type === "editing" && editSkill.editingStyle ? { editingStyle: editSkill.editingStyle } : {}),
            ...(video.videoGenre ? { videoGenre: VIDEO_GENRE_WORDS[video.videoGenre] } : {}),
            outline,
            ...(skillRules ? { skillRules } : {}),
            ...(visualStyle ? { visualStyle } : {}),
            provider: "claude",
          },
          ctx,
        );
      }),
    );
    for (const answer of answers) results.push(...answer.scenes);
  }

  const planOf = new Map(results.map((r) => [r.index, r]));
  const transitionTypes = new Set<string>(SHOT_TRANSITION_TYPES);
  const firstScene = version.scenes[0]?.index;
  const scenes = version.scenes.map((scene): ScriptScene => {
    const plan = planOf.get(scene.index);
    if (!plan) return scene;
    const shotPlans = new Map(plan.shots.map((s) => [s.order, s]));
    return {
      ...scene,
      place: plan.place.trim(),
      bed: plan.bed,
      voiceDirection: plan.voiceDirection.trim(),
      ...(scene.shots?.length
        ? {
            shots: scene.shots.map((shot, k) => {
              const p = shotPlans.get(shot.order);
              if (!p) return shot;
              // The very first shot of the video joins nothing.
              const first = scene.index === firstScene && k === 0;
              const type = first || !transitionTypes.has(p.transitionIn.type) ? "cut" : p.transitionIn.type;
              return {
                ...shot,
                transitionIn: { type, link: p.transitionIn.link.trim(), reason: p.transitionIn.reason.trim() },
                sounds: p.sounds.filter((s) => s.what.trim()).map((s) => ({ ...s, cue: s.cue.trim(), what: s.what.trim() })),
              };
            }),
          }
        : {}),
    };
  });
  // Look back: the plan checked against the skill's checklists, what broke a rule corrected.
  const reviewed = reviewEditPlan(scenes);
  if (reviewed.report.changes.length > 0) {
    logger.info("edit plan reviewed", { videoId, corrected: reviewed.report.changes.map((c) => `${c.sceneIndex}.${c.shotOrder} ${c.was}: ${c.why}`) });
  }
  // Only the planned scenes are written, into the version as it is now: other ranges may be planned meanwhile.
  return mergeAnalyzedScenes(caller.id, admin, version.id, reviewed.scenes, planOf.keys()) ?? version;
}
