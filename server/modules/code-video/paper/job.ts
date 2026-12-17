import type { PaperBuildStatus } from "../../../../shared/paper-film.js";
import type { User } from "../../../../shared/types.js";
import { registerBusyCounter } from "../../../services/busy.js";
import { logger } from "../../../services/logger.js";
import { assembleFilm } from "./assemble.js";
import { filmScenes, type FilmRequest } from "./film.js";

/** "Quay cảnh": one run per video, in the background; its progress lives in memory. */
const jobs = new Map<string, PaperBuildStatus>();
registerBusyCounter(() => [...jobs.values()].filter((job) => job.running).length);

export function paperJob(videoId: string): PaperBuildStatus {
  const job = jobs.get(videoId);
  return job ? { ...job, stages: { ...job.stages }, notes: [...job.notes] } : { running: false, step: "", stages: {}, done: 0, total: 0, notes: [] };
}

export function startPaperBuild(user: User, videoId: string, request: FilmRequest): PaperBuildStatus {
  if (jobs.get(videoId)?.running) return paperJob(videoId);
  const status: PaperBuildStatus = { running: true, step: "Chuẩn bị", stages: {}, done: 0, total: 0, startedAt: new Date().toISOString(), notes: [] };
  jobs.set(videoId, status);
  const run = async () => {
    status.notes.push(
      ...(await filmScenes(
        user,
        videoId,
        request,
        (step, staged) => {
          // An empty step only moves the scenes' stages (a scene is done with its work).
          if (step) status.step = step;
          for (const scene of staged?.scenes ?? []) {
            if (staged?.stage) status.stages[scene] = staged.stage;
            else delete status.stages[scene];
          }
        },
        (done, total) => Object.assign(status, { done, total }),
      )),
    );
    status.stages = {};
    status.step = "Ghép phim: giọng, hiệu ứng, nhạc, phụ đề";
    status.notes.push(...(await assembleFilm(user, videoId)).notes);
    status.step = "Xong";
  };
  void run()
    .catch((err) => {
      status.error = err instanceof Error ? err.message : String(err);
      logger.warn("paper film failed", { videoId, error: status.error });
    })
    .finally(() => {
      status.running = false;
      status.stages = {};
    });
  return paperJob(videoId);
}
