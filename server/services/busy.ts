import type { RequestHandler } from "express";

/**
 * How much work the server is in the middle of, so `npm run prod` switches to a newly deployed release only when
 * nothing is cut off: API requests still open (a build, an AI call — they live as long as their request) plus the
 * background runs that registered a counter (e.g. a Threads load).
 */
let openRequests = 0;
const counters: Array<() => number> = [];

/** Counts every /api request until its response is done or the client goes away. */
export const countOpenRequests: RequestHandler = (_req, res, next) => {
  openRequests++;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    openRequests--;
  };
  res.on("finish", end);
  res.on("close", end);
  next();
};

/** A background run that isn't a request reports how many of it are going. */
export function registerBusyCounter(count: () => number): void {
  counters.push(count);
}

/** Open requests (the caller's own excluded) and background runs. */
export function busyCount(excludeOwn = 1): number {
  return Math.max(0, openRequests - excludeOwn) + counters.reduce((sum, count) => sum + count(), 0);
}
