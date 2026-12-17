import type { FrameRatio } from "./types.js";

/**
 * A code video in the drawing style "papercraft" (pop-up paper, skill `papercraft`): what the studio's "Giấy pop-up" step shows and asks for.
 * The server writes each scene as a three.js program, films it, and lays the voice, effects and subtitles on it.
 */

/** One shot of a scene as the storyboard planned it. */
export interface PaperShot {
  /** 1-based in its scene. */
  order: number;
  /** What the viewer sees happen. */
  what: string;
  /** How the camera frames and moves. */
  camera: string;
  startMs: number;
  durationMs: number;
}

export type PaperSceneStatus = "none" | "planned" | "built";

export interface PaperScene {
  index: number;
  place: string;
  narration: string;
  status: PaperSceneStatus;
  shots: PaperShot[];
  durationMs: number;
  /** What the last look at the frames still found wrong (empty = passed). */
  problems: string[];
  /** The skill's honest report of a filmed scene: what was verified and what was not. */
  checks?: { done: string[]; skipped: string[] };
  /** When the clip was filmed (changes its URL). */
  builtAt: string | null;
}

/** The kind of work a scene is in the middle of while the film is made (the cursors' jobs; a scene not in the list is waiting or done). */
export type PaperStage = "plan" | "voice" | "write" | "check" | "look" | "film";

export interface PaperBuildStatus {
  running: boolean;
  /** What is being done now, in words. */
  step: string;
  /** The scenes being worked on right now and what is being done to each (the agent cursors stand on them). */
  stages: Record<number, PaperStage>;
  done: number;
  total: number;
  startedAt?: string;
  error?: string;
  /** Things the person should know after a run (a scene that still has problems, a missing sound). */
  notes: string[];
}

export interface PaperFilmState {
  /** The video's frame shape: everything is planned and written for it (another shape = made again). */
  ratio: FrameRatio;
  scenes: PaperScene[];
  job: PaperBuildStatus;
  /** The film has been put together: "Dựng" opens it. Counts the scenes it holds. */
  filmScenes: number;
}

export interface PaperBuildRequest {
  videoId: string;
  /** Scene numbers to film; empty or left out = every scene not filmed yet. */
  scenes?: number[];
  /** Film them again even if they were filmed. */
  redo?: boolean;
  /** What to change, in the person's words (with `redo`). */
  note?: string;
}
