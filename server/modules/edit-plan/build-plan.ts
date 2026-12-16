import type { EditPlanResponse } from "../../../shared/edit-plan.js";
import type { Timeline } from "../../../shared/timeline.js";
import type { VideoFormat } from "../../../shared/video-format.js";
import type { User } from "../../../shared/types.js";
import { buildImagePlan, checkPicturePace, type SceneRange } from "./build-timeline.js";
import type { Diag } from "./finish-plan.js";
import { buildCodePlan } from "./code-film/build.js";
import { keepBackdropsCovering } from "./backdrop-cover.js";
import { checkFrame } from "./frame-checks.js";
import { loadPlanSetup } from "./plan-setup.js";

type Caller = Pick<User, "id" | "role">;

/**
 * A video's edit plan, built by its format's builder: still images today (`build-timeline.ts`); clips
 * later. Every builder lays its picture track, then hands the rest to `finishPlan` (sound, music, mix,
 * text motion, assembly), so all formats share those rules.
 */
export async function buildEditPlan(caller: Caller, videoId: string, range: SceneRange = {}): Promise<EditPlanResponse> {
  const setup = loadPlanSetup(caller, videoId);
  switch (setup.video.videoFormat) {
    case "image": {
      const plan = await buildImagePlan(caller, setup, range);
      // The backdrop's edge never shows, whatever moved the camera.
      keepBackdropsCovering(plan.timeline, (d) => plan.diagnostics.push({ autoFixed: false, ...d }));
      // What the finished frames show wrong (off the frame, a size jump at a cut, words on the subtitles…).
      checkFrame(plan.timeline, (d) => plan.diagnostics.push({ autoFixed: false, ...d }));
      return plan;
    }
    case "code":
      // The film is already drawn: its manifest is the plan (the range of scenes doesn't cut a finished film).
      return buildCodePlan(setup);
    case "clip":
      throw new Error("Dạng video này chưa được hỗ trợ.");
  }
}

/** The format's own checks that still hold on a timeline changed by hand (the picture pace, for images). */
export function recheckFormat(format: VideoFormat, timeline: Timeline, diag: Diag): void {
  switch (format) {
    case "image":
      checkPicturePace(timeline.visual, timeline.durationMs, diag);
      checkFrame(timeline, diag);
      return;
    case "code":
    case "clip":
      return;
  }
}
