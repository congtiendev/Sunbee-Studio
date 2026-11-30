import { boxPartsTask } from "./box-parts.js";
import { findDuplicatesTask } from "./find-duplicates.js";
import { verifyFixTask } from "./verify-fix.js";

/** Every AI task of the image tools (drives their tab in Settings → Prompts). */
export const imageToolsTasks = [boxPartsTask, findDuplicatesTask, verifyFixTask];

export { boxPartsTask, findDuplicatesTask, verifyFixTask };
