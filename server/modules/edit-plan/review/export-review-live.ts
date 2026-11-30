import type { EditReviewExportLive } from "../../../../shared/edit-plan.js";

/**
 * The AI's look at an exported video as it runs (`GET /api/edit-plan/review/exports/live`): the frame sheets cut from
 * it one by one, the sound measured, each AI call over a few sheets, what was found. One look per video at a time
 * (`reviewExport`), so the state is kept per video. Nothing here is made up: when nothing runs, nothing shows.
 */
interface Session extends Omit<EditReviewExportLive, "active" | "elapsedMs"> {
  startedAt: number;
  finished: boolean;
}

const sessions = new Map<string, Session>();
/** A finished look stays this long, so a page that polls late still sees it end. */
const KEEP_MS = 15_000;

export interface LiveExportLook {
  frames(total: number): void;
  sheet(index: number, labels: string[]): void;
  sound(): void;
  measured(loudnessLufs: number | undefined, silences: number): void;
  calls(sheetsPerCall: number): void;
  callStarted(index: number): void;
  callDone(index: number, found: number): void;
  saving(): void;
  finish(): void;
}

export function beginLiveExportLook(videoId: string, name: string): LiveExportLook {
  const s: Session = { startedAt: Date.now(), finished: false, name, phase: "frames", sheets: [], totalSheets: 0, calls: [], found: 0 };
  sessions.set(videoId, s);
  return {
    frames(total) {
      s.totalSheets = total;
    },
    sheet(index, labels) {
      s.sheets.push({ index, labels });
    },
    sound() {
      s.phase = "sound";
    },
    measured(loudnessLufs, silences) {
      s.sound = { ...(loudnessLufs !== undefined ? { loudnessLufs } : {}), silences };
    },
    calls(sheetsPerCall) {
      s.phase = "looking";
      s.calls = [];
      for (let from = 0; from < s.sheets.length; from += sheetsPerCall)
        s.calls.push({ sheets: s.sheets.slice(from, from + sheetsPerCall).map((x) => x.index), state: "waiting", found: 0 });
    },
    callStarted(index) {
      const call = s.calls[index];
      if (call) call.state = "working";
    },
    callDone(index, found) {
      const call = s.calls[index];
      if (!call) return;
      call.state = "done";
      call.found = found;
      s.found += found;
    },
    saving() {
      s.phase = "saving";
    },
    finish() {
      s.finished = true;
      s.phase = "done";
      setTimeout(() => {
        if (sessions.get(videoId) === s) sessions.delete(videoId);
      }, KEEP_MS).unref();
    },
  };
}

export function liveExportLookOf(videoId: string): EditReviewExportLive {
  const s = sessions.get(videoId);
  if (!s) return { active: false, name: "", phase: "done", sheets: [], totalSheets: 0, calls: [], found: 0, elapsedMs: 0 };
  const { startedAt, finished, ...rest } = s;
  return { ...rest, active: !finished, elapsedMs: Date.now() - startedAt };
}
