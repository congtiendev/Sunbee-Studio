import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { cartoonPlanTask } from "./tasks/cartoon-plan.js";
import { cartoonReviewTask } from "./tasks/cartoon-review.js";
import { cartoonSceneTask } from "./tasks/cartoon-scene.js";
import { paperPlanTask } from "./tasks/paper-plan.js";
import { paperReviewTask } from "./tasks/paper-review.js";
import { paperSceneTask } from "./tasks/paper-scene.js";

/** Code videos: filmed in pop-up paper (skill `papercraft`, `paper/`), and the old painter's style previews. */
export const codeVideoModule: FeatureModule = {
  key: "codeVideo",
  mountPath: "code-video",
  router,
  tasks: [paperPlanTask, paperSceneTask, paperReviewTask, cartoonPlanTask, cartoonSceneTask, cartoonReviewTask],
};
