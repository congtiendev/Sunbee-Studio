import type { CartoonBuildStatus, CartoonStage } from "../../../../shared/cartoon-film.js";
import type { User } from "../../../../shared/types.js";
import { registerBusyCounter } from "../../../services/busy.js";
import { logger } from "../../../services/logger.js";
import { assembleCartoonFilm } from "./assemble.js";
import { drawScenes, planScenes, type CartoonRequest } from "./film.js";

/** "Vẽ cảnh": one run per video, in the background; its progress lives in memory. */
const jobs = new Map<string, CartoonBuildStatus>();
registerBusyCounter(() => [...jobs.values()].filter((job) => job.running).length);

export function cartoonJob(videoId: string): CartoonBuildStatus {
  const job = jobs.get(videoId);
  return job ? { ...job, stages: { ...job.stages }, notes: [...job.notes] } : { running: false, step: "", done: 0, total: 0, stages: {}, notes: [] };
}

export function startCartoonBuild(user: User, videoId: string, request: CartoonRequest): CartoonBuildStatus {
  if (jobs.get(videoId)?.running) return cartoonJob(videoId);
  const status: CartoonBuildStatus = { running: true, step: "Chuẩn bị", done: 0, total: 0, startedAt: new Date().toISOString(), stages: {}, notes: [] };
  jobs.set(videoId, status);
  const report = (step: string) => (status.step = step);
  const stage = (index: number, at: CartoonStage) => (status.stages[index] = at);
  void (request.planOnly
    ? planScenes(user, videoId, request, report, stage)
    : drawScenes(user, videoId, request, report, (done, total) => Object.assign(status, { done, total }), stage)
  )
    .then(async (notes) => {
      status.notes.push(...notes);
      if (!request.planOnly) {
        status.step = "Ghép phim để dựng";
        status.notes.push(...(await assembleCartoonFilm(user, videoId)).notes);
      }
      status.step = "Xong";
    })
    .catch((err) => {
      status.error = err instanceof Error ? err.message : String(err);
      logger.warn("cartoon film failed", { videoId, error: status.error });
    })
    .finally(() => {
      status.running = false;
    });
  return cartoonJob(videoId);
}
