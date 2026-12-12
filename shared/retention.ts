import type { FixStep } from "./edit-plan.js";

/**
 * "Giữ chân người xem": the audience-retention CSV YouTube Studio exports, read into points and diagnosed in code (no AI)
 * — module `server/modules/retention/`, shown in step 3. Adapted from the yt-retention skill of
 * jakeschincariol/youtube-agent-skill (MIT).
 */

/** One point of the curve: seconds into the video, and the audience still watching (% of the start; can pass 100 on rewatches). */
export interface RetentionPoint {
  sec: number;
  pct: number;
}

/** A scene as it plays in the report's video (from the last build; scaled when the video's length differs). */
export interface RetentionScene {
  sceneIndex: number;
  startSec: number;
  durationSec: number;
  narration: string;
}

/** One of the steepest drops of the curve after the hook. */
export interface RetentionCliff {
  fromSec: number;
  toSec: number;
  /** Audience lost over the drop, in points of the starting audience. */
  dropPct: number;
  /** Points lost per second. */
  ratePerSec: number;
  /** Steep enough to count as a problem (not just the curve's usual slope). */
  significant: boolean;
  sceneIndex?: number;
  narration?: string;
}

/** The one problem a report names: the hook, a cliff, the slow slide, or none of these (then the packaging). */
export type RetentionProblem = "hook" | "cliff" | "slide" | "packaging";

export interface RetentionDiagnosis {
  /** End of the hook window (30 s, or half a short video). */
  hookEndSec: number;
  /** Share of the starting audience gone by the end of the hook (%). */
  hookLossPct: number;
  hookHealthy: boolean;
  cliffs: RetentionCliff[];
  /** The middle the slide is measured over: from the hook's end to 90% of the video. */
  middle: { fromSec: number; toSec: number };
  /** Average points of the starting audience lost per minute over the middle. */
  slidePerMin: number;
  slideFlat: boolean;
  problem: RetentionProblem;
  /** The step that fixes it ("packaging": step 1's "Đóng gói"). */
  owner: FixStep | "packaging";
  /** The cliff named as the problem (index into `cliffs`). */
  cliff?: number;
  /** For a slide: the longest scenes of the middle, the ones to cut first. */
  longScenes?: RetentionScene[];
}

export interface RetentionReport {
  id: string;
  videoId: string;
  fileName: string;
  durationSec: number;
  /** Where the length came from: the CSV's own seconds, the person, or the last build. */
  durationFrom: "csv" | "user" | "plan";
  /** The scenes' times were scaled from the build to the report's length (they differ by more than 2%). */
  scenesScaled?: boolean;
  points: RetentionPoint[];
  scenes: RetentionScene[];
  diagnosis: RetentionDiagnosis;
  /** What the reader guessed about the file (columns used, units), shown under the chart. */
  readNotes: string[];
  createdAt: string;
}

export interface RetentionReportSummary {
  id: string;
  fileName: string;
  createdAt: string;
  problem: RetentionProblem;
}

/** GET /api/retention/reports?videoId= */
export interface RetentionReportsResponse {
  reports: RetentionReportSummary[];
  /** The last build's length (s): used when the CSV has only percents; null = the person types it. */
  planDurationSec: number | null;
}

/** POST /api/retention/reports */
export interface RetentionUploadRequest {
  videoId: string;
  fileName: string;
  /** The CSV's text. */
  csv: string;
  /** The video's length typed by the person (s); wins over the build's. */
  durationSec?: number;
}
