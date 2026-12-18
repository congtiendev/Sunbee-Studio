import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { cartoonPlanTask } from "./tasks/cartoon-plan.js";
import { cartoonReviewTask } from "./tasks/cartoon-review.js";
import { cartoonSceneTask } from "./tasks/cartoon-scene.js";
import { paperPlanTask, paperV2PlanTask } from "./tasks/paper-plan.js";
import { paperReviewTask, paperV2ReviewTask } from "./tasks/paper-review.js";
import { paperSceneTask, paperV2SceneTask } from "./tasks/paper-scene.js";

/** Code videos: filmed in pop-up paper (skill `papercraft`, `paper/`), and the old painter's style previews. */
export const codeVideoModule: FeatureModule = {
  key: "codeVideo",
  mountPath: "code-video",
  router,
  tasks: [paperPlanTask, paperSceneTask, paperReviewTask, paperV2PlanTask, paperV2SceneTask, paperV2ReviewTask, cartoonPlanTask, cartoonSceneTask, cartoonReviewTask],
};
