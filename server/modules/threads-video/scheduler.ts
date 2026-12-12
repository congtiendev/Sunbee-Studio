import { logger } from "../../services/logger.js";
import { connectionOf } from "./browser.js";
import { loadStatus, startLoad } from "./load-job.js";
import { autoUsers, markAutoRun } from "./repo.js";
import { resumeAfterCapture } from "./after-capture.js";
import { resumeAutoStyle } from "./auto-style.js";
import { getVideo, videosToResume } from "./video-repo.js";

/** Wait after boot before work cut by the restart goes on. */
const RESUME_MS = 15 * 1000;

/**
 * Work the server was doing for a video when it stopped (the AI's style choice) goes on by itself; the mark of the old
 * run after a capture is cleared. It goes on by itself after a restart, whether or not the page is open (2/12/2026, the user: "the app keeps
 * running in the background when I am not in Chrome").
 */
function resumeVideos(): void {
  for (const { userId, id } of videosToResume()) {
    try {
      const found = getVideo(userId, id);
      const video = found && resumeAutoStyle(userId, found);
      if (video?.status === "ready") resumeAfterCapture(userId, video);
    } catch (err) {
      logger.warn("threads resume failed", {
        id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

/** How often the timer looks at who is due (the interval itself is each user's own setting). */
const TICK_MS = 5 * 60 * 1000;
/** Wait after boot before the first look, so the app is up and the user's own clicks come first. */
const FIRST_TICK_MS = 60 * 1000;
/** A scheduled run reads more than a click does: the feed, then the first posts of the hottest new topics. */
const SCHEDULED_WANT = 40;

/**
 * The automatic refresh: for each user who turned it on, every `intervalHours` the home feed is read again (sorted
 * into topics) and the hottest topics with few posts get their first batch. It never runs while the browser is in
 * use, and not at all unless the user is signed in to Threads. Returns the function that stops the timer.
 */
export function startThreadsScheduler(): () => void {
  const tick = () => {
    for (const { userId, settings } of autoUsers()) {
      try {
        const last = settings.lastRunAt ? Date.parse(settings.lastRunAt) : 0;
        if (Date.now() - last < settings.intervalHours * 3_600_000) continue;
        const connection = connectionOf(userId);
        if (!connection.loggedIn || connection.busy) continue;
        if (loadStatus(userId).running) continue;
        markAutoRun(userId);
        startLoad(userId, {
          want: SCHEDULED_WANT,
          scheduled: { maxTopics: settings.maxTopics },
        });
        logger.info("threads scheduled load started", { userId });
      } catch (err) {
        logger.warn("threads scheduled load skipped", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };
  const resume = setTimeout(resumeVideos, RESUME_MS);
  const first = setTimeout(tick, FIRST_TICK_MS);
  const timer = setInterval(tick, TICK_MS);
  return () => {
    clearTimeout(resume);
    clearTimeout(first);
    clearInterval(timer);
  };
}
