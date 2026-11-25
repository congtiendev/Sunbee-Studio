/**
 * Where each running build is, so the page can show a percentage while it waits (it polls `GET /build/progress`).
 * In memory only: a build lives as long as one request, and a restart ends it.
 */
export interface BuildProgress {
  percent: number;
  label: string;
}

const running = new Map<string, BuildProgress>();

export const buildProgressKey = (userId: string, videoId: string) => `${userId}|${videoId}`;
/** Never goes backwards: stages that report out of order (two scenes at once) don't make the bar jump back. */
export function setBuildProgress(key: string, percent: number, label: string): void {
  const before = running.get(key);
  running.set(key, { percent: Math.max(before?.percent ?? 0, percent), label });
}
export const getBuildProgress = (key: string): BuildProgress | null => running.get(key) ?? null;
export const clearBuildProgress = (key: string): void => void running.delete(key);
