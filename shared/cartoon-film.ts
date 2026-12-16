/**
 * A code video in the drawing style "Hoạt hình": step 2 picks a stretch of scenes and the server draws them (the AI
 * writes each scene as Python on the drawing kit, the app checks, looks at and films it). What the step shows and asks for.
 */

export type CartoonSceneStatus = "none" | "drawn" | "built";

/** Where a scene is in its work while a run is going (drives the live cursors and the scene's badge). */
export type CartoonStage = "plan" | "voice" | "write" | "check" | "look" | "film" | "done" | "failed";

/** What a thing to draw is: the place, a thing in it, or someone (product photos are not listed here: they are placed, not drawn). */
export type CartoonItemKind = "bg" | "prop" | "person";

/** One thing the scene needs drawn, listed before anything is drawn (as step "Tài nguyên" lists its pictures). */
export interface CartoonItem {
  kind: CartoonItemKind;
  /** A short stable name: the same name in several scenes is the same drawing, made once. */
  name: string;
  /** What it looks like and does in the scene. */
  description: string;
  /** The shot it is for (`CartoonShotPlan.order`). */
  shot: number;
}

export interface CartoonShotPlan {
  order: number;
  /** Shot size and angle, in words ("toàn cảnh · góc cao"). */
  framing: string;
  /** What is seen and what happens, in a line. */
  what: string;
}

/** A scene's list of what is to be drawn, made by the AI from the scene's words and kept until the scene is planned again. */
export interface CartoonScenePlan {
  shots: CartoonShotPlan[];
  items: CartoonItem[];
}

export interface CartoonScene {
  index: number;
  place: string;
  narration: string;
  status: CartoonSceneStatus;
  durationMs: number;
  /** What the last look at the frames still found wrong (empty = passed). */
  problems: string[];
  /** When the clip was filmed (changes its URL). */
  builtAt: string | null;
  /** Shots of the scene's program, 0 before it is written. */
  shots: number;
  /** What the scene needs drawn, listed in advance; null before the list is made. */
  plan: CartoonScenePlan | null;
}

export interface CartoonBuildStatus {
  running: boolean;
  /** What is being done now, in words. */
  step: string;
  done: number;
  total: number;
  startedAt?: string;
  error?: string;
  /** Each asked scene's stage in this run. */
  stages: Record<number, CartoonStage>;
  /** Things the person should know after a run. */
  notes: string[];
}

import type { FrameRatio } from "./types.js";

export interface CartoonFilmState {
  scenes: CartoonScene[];
  /** The video's frame shape: the clips are shown in it (the kit draws 16:9; other shapes sit on a blurred copy). */
  ratio: FrameRatio;
  job: CartoonBuildStatus;
  /** Whether this machine can draw (Python, the kit and the painter are there). */
  ready: boolean;
}

export interface CartoonBuildRequest {
  videoId: string;
  /** Scene numbers to draw; empty or left out = every scene not drawn yet. */
  scenes?: number[];
  /** Draw them again even if they were drawn. */
  redo?: boolean;
  /** What to change, in the person's words (with `redo`). */
  note?: string;
  /** Only list what the scenes need drawn (nothing is drawn). */
  planOnly?: boolean;
}
