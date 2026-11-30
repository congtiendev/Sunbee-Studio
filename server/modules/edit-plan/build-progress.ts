import type { EditBuildEvent, EditBuildEventInput } from "../../../shared/edit-plan.js";

/**
 * Where each running build is, so the page can show a percentage while it waits (it polls `GET /build/progress`).
 * In memory only: a build lives as long as one request, and a restart ends it.
 */
export interface BuildProgress {
  percent: number;
  label: string;
}

const running = new Map<string, BuildProgress>();
/** What each running build has done, numbered (the page asks for the ones after the last it has). */
const events = new Map<string, EditBuildEvent[]>();
/** At most this many kept per build (a long video's subtitles are many; the view needs the latest). */
const MAX_EVENTS = 1500;

export const buildProgressKey = (userId: string, videoId: string) => `${userId}|${videoId}`;
/** Never goes backwards: stages that report out of order (two scenes at once) don't make the bar jump back. */
export function setBuildProgress(key: string, percent: number, label: string): void {
  const before = running.get(key);
  running.set(key, { percent: Math.max(before?.percent ?? 0, percent), label });
}
export const getBuildProgress = (key: string): BuildProgress | null => running.get(key) ?? null;
/** The build is over: its progress goes, its events stay a minute (the page reads the last of them). */
export const clearBuildProgress = (key: string): void => {
  running.delete(key);
  const list = events.get(key);
  setTimeout(() => {
    if (events.get(key) === list) events.delete(key);
  }, 60_000).unref?.();
};

/** A new build starts from no events. */
export const resetBuildEvents = (key: string): void => void events.delete(key);

/** Records one thing the build did. */
export function pushBuildEvent(key: string, event: EditBuildEventInput): void {
  const list = events.get(key) ?? [];
  const seq = (list.at(-1)?.seq ?? 0) + 1;
  list.push({ ...event, seq } as EditBuildEvent);
  if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  events.set(key, list);
}

/** The build's events after `after` (at most 300 at a time, oldest first). */
export const buildEventsAfter = (key: string, after: number): EditBuildEvent[] =>
  (events.get(key) ?? []).filter((e) => e.seq > after).slice(0, 300);
