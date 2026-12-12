import { captionTask } from "./caption.js";
import { chooseStyleTask } from "./choose-style.js";
import { classifyPostsTask } from "./classify.js";
import { pickAnswersTask } from "./pick-answers.js";
import { pickMemesTask } from "./pick-memes.js";
import { rateVideoTask } from "./rate-video.js";
import { speechTextTask } from "./speech-text.js";

/** Every AI task of "Threads → Video" (drives its tab in Settings → Prompts). */
export const threadsVideoTasks = [
  classifyPostsTask,
  chooseStyleTask,
  pickAnswersTask,
  pickMemesTask,
  speechTextTask,
  rateVideoTask,
  captionTask,
];

export {
  captionTask,
  chooseStyleTask,
  classifyPostsTask,
  pickAnswersTask,
  pickMemesTask,
  rateVideoTask,
  speechTextTask,
};
