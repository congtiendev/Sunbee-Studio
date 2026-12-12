import { checkBackgroundPhotoTask } from "./check-background-photo.js";
import { checkLooksTask, checkPicturesTask } from "./check-pictures.js";
import { findImagesTask } from "./find-images.js";
import { imagePromptTask } from "./image-prompt.js";
import { readThumbnailTask } from "./read-thumbnail.js";
import { searchQueryTask } from "./search-query.js";
import { webResearchTask } from "./web-research.js";

/** Every AI task of the assets step (drives Settings → Prompts). */
export const assetTasks = [
  searchQueryTask,
  webResearchTask,
  imagePromptTask,
  findImagesTask,
  checkBackgroundPhotoTask,
  checkPicturesTask,
  checkLooksTask,
  readThumbnailTask,
];

export { checkBackgroundPhotoTask, checkLooksTask, checkPicturesTask, findImagesTask, imagePromptTask, readThumbnailTask, searchQueryTask, webResearchTask };
