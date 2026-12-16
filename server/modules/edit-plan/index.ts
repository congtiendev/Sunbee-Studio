import type { StepModule } from "../types.js";
import router from "./routes.js";
import { learnStyleTask } from "./tasks/learn-style.js";
import { pickAmbienceTask } from "./tasks/pick-ambience.js";
import { pickFillerTask } from "./tasks/pick-filler.js";
import { pickFontsTask } from "./tasks/pick-fonts.js";
import { pickMusicCuesTask } from "./tasks/pick-music.js";
import { pickSoundsTask } from "./tasks/pick-sounds.js";
import { tagElementsTask } from "./tasks/tag-elements.js";
import { composeShotTask } from "./tasks/compose-shot.js";
import { placeAmbientTask } from "./tasks/place-ambient.js";
import { textMotionTask } from "./tasks/text-motion.js";
import { reviewVideoTask } from "./tasks/review-video.js";
import { reviewExportTask } from "./tasks/review-export.js";

/**
 * Step 3 — lays the scenes, their shots and picked images out on a timeline
 * (`build-timeline.ts`) and exports it — today as a CapCut draft
 * (`server/services/capcut/`), later also rendered with ffmpeg.
 */
export const editPlanModule: StepModule = {
  key: "editPlan",
  mountPath: "edit-plan",
  router,
  tasks: [learnStyleTask, pickFontsTask, textMotionTask, pickSoundsTask, pickMusicCuesTask, pickAmbienceTask, pickFillerTask, tagElementsTask, composeShotTask, placeAmbientTask, reviewVideoTask, reviewExportTask],
};
