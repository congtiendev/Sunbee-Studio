import "./load-env.js";
import { createApp } from "./app.js";
import { PORT } from "./env.js";
import { startThreadsScheduler } from "./modules/threads-video/scheduler.js";
import { sweepQueueOnStart } from "./services/ai/queue-repo.js";
import { startVideoSync } from "./services/capcut/video-sync.js";
import { logger } from "./services/logger.js";
import {
  getVoiceEngineBaseUrl,
  stopVoiceEngine,
} from "./services/voice/engine-process.js";

const app = createApp();

const server = app.listen(PORT, () => {
  logger.info("server started", { port: PORT });
});

// SUNBEE_BACKGROUND_JOBS=0: another Sunbee server on the same data does the jobs below (`npm run prod` while `npm run dev`).
const backgroundJobs = process.env.SUNBEE_BACKGROUND_JOBS !== "0";
if (!backgroundJobs) logger.info("background jobs off (SUNBEE_BACKGROUND_JOBS=0)");

// Requests waiting for Claude Desktop belong to a process that no longer exists: drop them (and old finished ones).
if (backgroundJobs) sweepQueueOnStart();

// Pre-warm the voice sidecar (venv + model load) at boot instead of on the
// user's first "nghe thử" click — the first-ever call is otherwise minutes
// slow (pip install, model download). Swallow errors: a real request still
// surfaces a clear one if Python/the venv genuinely isn't set up.
if (backgroundJobs) {
  void getVoiceEngineBaseUrl().catch((err) => {
    logger.warn("voice engine pre-warm failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  });
}
// Videos CapCut exports are copied into the project's git-ignored videos/ folder (when it exists).
const stopVideoSync = backgroundJobs ? startVideoSync() : () => {};
// "Threads → Video": the automatic refresh, for the users who turned it on.
const stopThreadsScheduler = backgroundJobs ? startThreadsScheduler() : () => {};
// Some AI jobs run for minutes (e.g. training a skill on several long scripts);
// Node's default 5-minute request timeout would cut them off.
server.requestTimeout = 30 * 60_000;

process.on("SIGTERM", () => {
  logger.info("server stopping", { signal: "SIGTERM" });
  stopVoiceEngine();
  stopVideoSync();
  stopThreadsScheduler();
  server.close();
});
process.on("SIGINT", () => {
  logger.info("server stopping", { signal: "SIGINT" });
  stopVoiceEngine();
  stopVideoSync();
  stopThreadsScheduler();
  server.close();
});
