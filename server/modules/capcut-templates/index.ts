import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { publishInfoTask } from "./tasks/publish-info.js";

/**
 * "Mẫu CapCut": a CapCut template rebuilt from its link as a CapCut PC project — the template's edit from CapCut's
 * public package, the sound from its preview video, fixed clips from CapCut PC's own template cache, library pictures
 * for the slots — then exported and compared with the preview. One AI task: the name and description to publish the
 * template with (`capcutTemplates.publishInfo`). Rules: skill `capcut-templates`.
 */
export const capcutTemplatesModule: FeatureModule = {
  key: "capcut-templates",
  mountPath: "capcut-templates",
  router,
  tasks: [publishInfoTask],
};
