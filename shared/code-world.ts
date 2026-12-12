/**
 * A code video's worlds (plan 2026-12-08-code-video-d): every place of the scene breakdown painted once in the video's
 * drawing style — a plate and the layers the camera moves apart — and every scene at that place filmed in it.
 */

import type { FrameBox } from "./code-video.js";

export type { FrameBox };

/** What the painter made of a world's script (files under the video's worlds folder). */
export interface PaintedWorld {
  /** The folder the files are in. */
  dir: string;
  /** The whole picture (PNG). */
  full: string;
  /** The picture with every layer left out: the plate the layers sit on. */
  base: string;
  /** Each layer cut out (RGBA PNG), by its id. */
  layers: Record<string, string>;
  /** Each layer's opaque area on the frame. */
  boxes: Record<string, FrameBox>;
  /** Every word painted with a painter text method, in call order, and where. */
  texts: { words: string; box: FrameBox }[];
  /** The heads of each layer's people as the figures drew them (absent: painted before heads were recorded). */
  heads?: Record<string, { x: number; y: number; h: number }[]>;
  /** A hand-drawn style's other drawings of the picture, the plate and each layer (its lines boil, code-video §2). */
  boil?: { full: string[]; base: string[]; layers: Record<string, string[]> };
}

export type CodeWorldStatus =
  "new" | "painting" | "painted" | "failed" | "stale";

/** A thing of the world the camera can move apart from the plate. */
export interface CodeWorldLayer {
  /** Its name in the script's `draw(skip)`. */
  id: string;
  /** What it is, in words. */
  what: string;
  /** How fast it moves when the camera pans: 1 = with the plate, more = nearer the camera. */
  par: number;
  /** Stands on the ground: moves with the ground line rather than float. */
  groundPar: boolean;
  /** A person or an animal (its shot sizes are measured on its body's parts); false: a thing (by its whole box). Absent: painted before it was asked. */
  person?: boolean;
  /** A layer of an insert's picture (the storyboard shot's id, `sceneWorld`): shown only during that shot. */
  insert?: string;
}

/**
 * One round of the drawing skill's step 3 on a painting (render, look, fix — "一般改 2–4 轮"): what the AI saw wrong in
 * that round's picture, whether it was done, and why its fixed script could not be painted (the round before is kept).
 */
export interface DrawingRound {
  round: number;
  problems: string[];
  done: boolean;
  error?: string | null;
}

/** The most fixing rounds after the first painting (the skill: 2–4 rounds). */
export const DRAWING_ROUNDS_MAX = 4;

export interface CodeWorld {
  id: string;
  videoId: string;
  /** The place, normalised (`placeKey`): scenes with the same key share the world. */
  key: string;
  /** The place as the breakdown first wrote it ("" for a scene without one). */
  place: string;
  /** The 1-based indexes of the scenes at this place. */
  scenes: number[];
  codeStyle: string;
  status: CodeWorldStatus;
  /** The painter script the AI wrote (Python), null until written. */
  script: string | null;
  layers: CodeWorldLayer[];
  /** The last picture painted; kept when the world goes stale until it is painted again. */
  painted: PaintedWorld | null;
  /** Why the last painting failed. */
  error: string | null;
  /** The user's note for the next painting ("cửa sổ to hơn"). */
  note: string | null;
  /** The AI's look at the painted picture against the scenes' words (`asset.checkPictures`); absent: not checked. */
  check?: CodeWorldCheck | null;
  /** The approved storyboards (`boardKey`) it was painted for. */
  boards?: string[];
  /** The look-and-fix rounds of its last painting (absent: painted before the loop existed). */
  review?: DrawingRound[];
  /** A storyboard of its scenes was approved after it was painted (listed only; never painted again by itself). */
  newBoards?: boolean;
  /**
   * An insert (plan 2026-12-11-code-video-insert-shots): the close picture of one storyboard shot — a small thing
   * filling the frame — painted apart from the place and filmed in its place during that shot.
   */
  insert?: { shot: string; scene: number; what: string };
  updatedAt: string;
}

/** What the picture check saw in a world's picture, for the painting it looked at (`key`: its file's hash). */
export interface CodeWorldCheck {
  key: string;
  /** What the picture shows, in the AI's words. */
  seen: string;
  /** What a viewer would notice as wrong (empty: it works). */
  problems: string[];
  minor: string[];
}

/** GET /api/world?videoId= — the video's worlds in its style (places never painted listed as `new`). */
export interface CodeWorldList {
  worlds: CodeWorld[];
  /** The figures module of the video's style is written. */
  figures: boolean;
  /** The look-and-fix rounds of the figures on their cast sheet (absent: not looked at). */
  figuresReview?: DrawingRound[];
  /** The video's drawing style. */
  codeStyle: string;
  /** The picture check is looking at the worlds now. */
  checking: boolean;
}

/** POST /api/world/paint */
export interface CodeWorldPaintRequest {
  videoId: string;
  /** The worlds to paint (their keys); absent: every world not painted yet. */
  keys?: string[];
  /** The user's note for this painting. */
  note?: string;
  /** Paint the video's figures (its cast) again first — alone when no world is asked or none can be painted yet. */
  figures?: boolean;
}

/** How many worlds the AI writes at once (the painter runs a few at a time, `PAINTER_CONCURRENCY`). 10 since 12/12/2026: a
 * 10-minute video in an hour needs about a dozen requests answered at once. */
export const WORLD_CONCURRENCY = 10;

/** GET /api/world/status?videoId= — the painting job of a video. */
export interface CodeWorldJobStatus {
  running: boolean;
  done: number;
  total: number;
  /** What is being done now ("Vẽ nhân vật", "Quán cà phê"…). */
  step?: string;
  /** For the page's live view: the AI is writing the characters (the worlds wait for them). */
  figures?: boolean;
  /** The worlds under way now (`WORLD_CONCURRENCY` at a time): the AI writing a world's script, or the painter running it (a few at a time). */
  working?: { key: string; stage: "writing" | "painting" | "looking" }[];
  /** The worlds of this job still waiting their turn, in order. */
  queue?: string[];
  /** Worlds left out, and why (none of their scenes has an approved storyboard). */
  skipped?: { key: string; reason: string }[];
  error?: string;
}
