import { chooseStyleTask } from "./choose-style.js";
import { classifyPostsTask } from "./classify.js";
import { pickMemesTask } from "./pick-memes.js";
import { speechTextTask } from "./speech-text.js";

/** Every AI task of "Threads → Video" (drives its tab in Settings → Prompts). */
export const threadsVideoTasks = [
  classifyPostsTask,
  chooseStyleTask,
  pickMemesTask,
  speechTextTask,
];

export { chooseStyleTask, classifyPostsTask, pickMemesTask, speechTextTask };
