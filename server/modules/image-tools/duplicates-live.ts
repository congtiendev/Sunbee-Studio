import type { ImageToolsDuplicatesLive } from "../../../shared/image-tools.js";

/**
 * The duplicates look of a video as it runs (`GET /api/image-tools/duplicates/live`): the shots it will look at, which
 * one now, what it found in each. Kept per video (one look per video at a time is what the page asks for). Nothing
 * here is made up: when nothing runs, nothing shows.
 */
interface Session {
  startedAt: number;
  finished: boolean;
  shots: ImageToolsDuplicatesLive["shots"];
}

const sessions = new Map<string, Session>();
/** A finished look stays this long, so a page that polls late still sees it end. */
const KEEP_MS = 15_000;

export interface LiveDuplicates {
  started(index: number, cached: boolean): void;
  done(index: number, found: string[]): void;
  finish(): void;
}

export function beginLiveDuplicates(
  videoId: string,
  shots: { sceneIndex: number; shotOrder: number; backgroundUrl: string; layerUrls: string[] }[],
): LiveDuplicates {
  const s: Session = { startedAt: Date.now(), finished: false, shots: shots.map((x) => ({ ...x, state: "waiting", found: [] })) };
  sessions.set(videoId, s);
  return {
    started(index, cached) {
      const shot = s.shots[index];
      if (shot) Object.assign(shot, { state: "working", cached });
    },
    done(index, found) {
      const shot = s.shots[index];
      if (shot) Object.assign(shot, { state: "done", found });
    },
    finish() {
      s.finished = true;
      setTimeout(() => {
        if (sessions.get(videoId) === s) sessions.delete(videoId);
      }, KEEP_MS).unref();
    },
  };
}

export function liveDuplicatesOf(videoId: string): ImageToolsDuplicatesLive {
  const s = sessions.get(videoId);
  if (!s) return { active: false, shots: [], elapsedMs: 0 };
  return { active: !s.finished, shots: s.shots, elapsedMs: Date.now() - s.startedAt };
}
