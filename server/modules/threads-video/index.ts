import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { threadsVideoTasks } from "./tasks/index.js";

/**
 * "Threads → Video": finds the viral posts of the topics a user follows on Threads (hashtags and search phrases), reads
 * a post and its comments, and — in a later step — turns one into a TikTok video (post card over a background video,
 * read aloud). Threads is read through the user's own Chrome signed in once (`browser.ts`); there is no Threads API
 * that lists trends, and its search needs an approval from Meta.
 * One AI task files the posts Threads gave no topic tag under a topic (`tasks/classify.ts`).
 */
export const threadsVideoModule: FeatureModule = {
  key: "threads-video",
  mountPath: "threads-video",
  router,
  tasks: threadsVideoTasks,
};
