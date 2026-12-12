import { DEFAULT_FRAME_RATIO } from "../../../shared/frame-ratio.js";
import { defaultRecipeFor, type EditRecipe } from "../../../shared/edit-recipe.js";
import { TIMELINE_CANVAS, type Timeline } from "../../../shared/timeline.js";
import type { ScriptAnalysisRecord, StyleTemplate, User, VideoSummary } from "../../../shared/types.js";
import { getTemplateById } from "../../services/db/style-templates-repo.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { getScriptAnalysisById, listVersionsForVideo } from "../script/repo.js";
import { droppedLayerIds } from "../../../shared/edit-overrides.js";
import { listEditOps } from "./overrides-repo.js";

export type Caller = Pick<User, "id" | "role">;

const FPS = 30;

/** What every format's builder starts from: the video, its working script, the editing skill and recipe, the frame. */
export interface PlanSetup {
  admin: boolean;
  video: VideoSummary;
  videoId: string;
  version: ScriptAnalysisRecord;
  editSkill: StyleTemplate | null;
  recipe: EditRecipe;
  /** The editing skill has a recipe of its own (learned from a sample video): then it decides how things come on. Else the skill's rules do, by role and tone. */
  recipeOwn: boolean;
  canvas: Timeline["canvas"];
}

/** The analyzed version a video works from (its pointer, else the newest analyzed one). */
export function workingVersion(caller: Caller, videoId: string, versionId: string | undefined): ScriptAnalysisRecord | null {
  const admin = caller.role === "admin";
  const pointed = versionId ? getScriptAnalysisById(caller.id, admin, versionId) : null;
  if (pointed?.kind === "analyzed") return pointed;
  return listVersionsForVideo(caller.id, admin, videoId).find((v) => v.kind === "analyzed" && v.scenes.length > 0) ?? null;
}

/** Loads what an edit plan is built from; throws when the video or its analyzed script is missing. */
export function loadPlanSetup(caller: Caller, videoId: string): PlanSetup {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  const version = workingVersion(caller, videoId, video.scriptVersionId);
  if (!version) throw new Error("Video chưa có kịch bản đã phân tích.");

  // The editing skill the plan follows: the video's own pick, else the one its script was analyzed with.
  const editSkillId = video.editSkillId ?? version.editingStyleTemplateId;
  const editSkill = editSkillId ? getTemplateById(caller.id, admin, editSkillId) : null;
  const recipeOwn = editSkill?.type === "editing" && Boolean(editSkill.editRecipe);
  const recipe: EditRecipe = recipeOwn ? editSkill!.editRecipe! : defaultRecipeFor(video.videoGenre);

  const ratio = video.frameRatio ?? DEFAULT_FRAME_RATIO;
  const canvas = { ratio, ...TIMELINE_CANVAS[ratio], fps: FPS };
  // Items the user chose to leave out (`layer.drop`): gone for the build, the picture check and the lists of pictures
  // to make — this copy is never written back, the script keeps them (deleting the edit brings them back).
  const dropped = droppedLayerIds(listEditOps(videoId));
  const kept: ScriptAnalysisRecord =
    dropped.size === 0
      ? version
      : { ...version, scenes: version.scenes.map((s) => ({ ...s, requiredAssets: s.requiredAssets.filter((a) => !dropped.has(a.id)) })) };
  return { admin, video, videoId, version: kept, editSkill, recipe, recipeOwn, canvas };
}
