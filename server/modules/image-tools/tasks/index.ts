import { boxPartsTask } from "./box-parts.js";
import { findDuplicatesTask } from "./find-duplicates.js";

/** Every AI task of the image tools (drives their tab in Settings → Prompts). */
export const imageToolsTasks = [boxPartsTask, findDuplicatesTask];

export { boxPartsTask, findDuplicatesTask };
