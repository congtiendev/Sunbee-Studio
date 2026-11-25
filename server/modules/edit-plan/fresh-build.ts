import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A build that asks the AI again for everything in its range, ignoring the per-scene answers kept from earlier builds
 * ("dựng lại ép buộc"). The AI-answer caches read `isFreshBuild()` and skip what they hold; the new answers still
 * replace the old ones, so the next ordinary build reuses them. Scoped to one build through async local storage, so
 * a build running at the same time for another video is unaffected.
 */
const store = new AsyncLocalStorage<{ fresh: boolean; report?: (percent: number, label: string) => void }>();

export const runBuild = <T>(fresh: boolean, run: () => Promise<T>, report?: (percent: number, label: string) => void): Promise<T> =>
  store.run({ fresh, ...(report ? { report } : {}) }, run);

/** Where the build is, as a percentage and a few words ("Gắn nhãn hình bằng AI"); nothing happens outside a reported build. */
export const reportBuild = (percent: number, label: string): void => store.getStore()?.report?.(Math.max(0, Math.min(100, Math.round(percent))), label);
export const isFreshBuild = (): boolean => store.getStore()?.fresh === true;
