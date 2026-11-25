import { logger } from "../../services/logger.js";
import { connectionOf } from "./browser.js";
import { loadStatus, startLoad } from "./load-job.js";
import { autoUsers, markAutoRun } from "./repo.js";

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
  const first = setTimeout(tick, FIRST_TICK_MS);
  const timer = setInterval(tick, TICK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
