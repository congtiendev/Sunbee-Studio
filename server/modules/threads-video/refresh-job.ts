import type { ThreadsRefreshStatus } from "../../../shared/threads-video.js";
import { registerBusyCounter } from "../../services/busy.js";
import { logger } from "../../services/logger.js";
import { ThreadsBusyError } from "./browser.js";
import { refreshPost } from "./refresh.js";
import { dropPostsUnderBar, getPost, postIdsWithoutVideo } from "./repo.js";

/**
 * "Cập nhật bài cũ": reads every kept post no video was made from again, one after the other in the background, so
 * its numbers, pictures, profile pictures and comments are today's. Progress lives in memory, one run per user.
 */
const jobs = new Map<string, ThreadsRefreshStatus>();
registerBusyCounter(
  () => [...jobs.values()].filter((job) => job.running).length,
);

const NO_JOB: ThreadsRefreshStatus = {
  running: false,
  done: 0,
  total: 0,
  failed: 0,
};

export function refreshOldStatus(userId: string): ThreadsRefreshStatus {
  const job = jobs.get(userId);
  return job ? { ...job } : { ...NO_JOB };
}

export function startRefreshOld(userId: string): ThreadsRefreshStatus {
  if (jobs.get(userId)?.running) return refreshOldStatus(userId);
  const ids = postIdsWithoutVideo(userId);
  const status: ThreadsRefreshStatus = {
    running: ids.length > 0,
    done: 0,
    total: ids.length,
    failed: 0,
    startedAt: new Date().toISOString(),
    ...(ids.length === 0 ? { finishedAt: new Date().toISOString() } : {}),
  };
  jobs.set(userId, status);
  if (ids.length > 0) void run(userId, ids, status);
  return { ...status };
}

async function run(
  userId: string,
  ids: string[],
  status: ThreadsRefreshStatus,
): Promise<void> {
  try {
    for (const id of ids) {
      const post = getPost(userId, id);
      if (!post) {
        status.done++;
        continue;
      }
      status.step = `@${post.username}`;
      try {
        await refreshPost(userId, id);
      } catch (err) {
        // The browser is in use by something else (a sign-in window, a capture): stop and say so, the rest can wait.
        if (err instanceof ThreadsBusyError) throw err;
        status.failed++;
        logger.warn("threads refresh of a post failed", {
          postId: id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      status.done++;
    }
  } catch (err) {
    status.error = err instanceof Error ? err.message : String(err);
  } finally {
    // Posts the new numbers put under the bar of hearts leave the lists.
    dropPostsUnderBar(userId);
    status.running = false;
    delete status.step;
    status.finishedAt = new Date().toISOString();
  }
}
