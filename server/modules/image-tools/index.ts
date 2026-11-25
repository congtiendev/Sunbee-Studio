import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { imageToolsTasks } from "./tasks/index.js";

/**
 * Image tools ("Công cụ ảnh"): an element eraser ("bút xoá") and a background remover for drawn pictures and sprite
 * sheets — its own page in the library, and the same editor opened from the studio on a picked picture. Needs Python
 * with opencv-python-headless and numpy (`eraser.py`).
 */
export const imageToolsModule: FeatureModule = {
  key: "image-tools",
  mountPath: "image-tools",
  router,
  tasks: imageToolsTasks,
};
