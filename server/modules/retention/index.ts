import type { FeatureModule } from "../types.js";
import router from "./routes.js";

/**
 * "Giữ chân người xem": the audience-retention CSV exported from YouTube Studio, read and diagnosed in code (no AI) — one
 * problem (hook, a cliff, the slide, or the packaging) and the step that fixes it. Shown in step 3.
 */
export const retentionModule: FeatureModule = {
  key: "retention",
  mountPath: "retention",
  router,
  tasks: [],
};
