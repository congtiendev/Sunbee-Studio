/**
 * A code video's scene plan (plan 2026-12-08-code-video-format, B4): what the AI fills and code turns into one seekable
 * HyperFrames page. Times are WORD INDEXES into the scene's narration ("the sign lands on word 7"); code turns them into
 * frames from the scene's word times, so a re-read narration moves the motion with it.
 */

/** How a shot is framed and moved (kept here when the storyboard step was removed, 12/12/2026). */
export type ShotSize = "establishing" | "wide" | "full" | "medium" | "close" | "extreme-close";
export type ShotAngle = "eye" | "low" | "high";
export type CameraMove = "static" | "push-in" | "pull-out" | "pan" | "track" | "tilt-up" | "tilt-down" | "handheld";

/** A box on the frame, in fractions of its width/height (0–1). */
export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One painted layer (RGBA picture) of the scene's world. */
export interface SceneLayer {
  id: string;
  /** The picture, as the page reaches it (a file beside the page). */
  file: string;
  /**
   * How much the layer follows the camera: background 0.8, characters 1.0, foreground 1.1–1.25 (the house rule, kept to
   * `PARALLAX_MIN`–`PARALLAX_MAX`). Depth comes from this, never from moving the camera more. Anything standing on a
   * painted ground keeps that ground's par, or it slides. 0 = stuck to the screen (a card, a phone held up to us).
   */
  par: number;
  box: FrameBox;
  /** The layer's painted (opaque) area on the picture, which the camera frames; absent: `box`. */
  area?: FrameBox;
  /** A person or an animal (cinecode's camera keeps its head in frame); absent/false with no heads: a thing. */
  person?: boolean;
  /** Its people's heads as the figures drew them (centre and height, fractions of the picture). */
  heads?: { x: number; y: number; h: number }[];
  /**
   * The same layer traced again (a hand-drawn style's "boiling line", code-video §2): the other drawings, shown in turn
   * with `file` at `BOIL_PER_SECOND`. Absent: drawn once, never boils.
   */
  boil?: string[];
  /**
   * A layer of a storyboard insert's picture (the shot's id; plan 2026-12-11-code-video-insert-shots): shown only during
   * that shot, when the world's own layers are hidden.
   */
  insert?: string;
}

/** Where the camera is: the frame point (0–1) put at the centre, and how close (1 = the whole frame). */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface CameraKey {
  atWord: number;
  to: CameraState;
  /** A cut: the camera is at `to` at once (one frame), not moving there — the hard cut between two shots of a scene. */
  cut?: boolean;
  /** The layer the shot is about (a cut's key, by the storyboard's subject): its size is measured on this layer's box. */
  subject?: string;
  /**
   * The layers a storyboard shot films (its cut key; cinecode's `on`): cinecode's camera frames them. A plan written
   * before it names one layer by `subject`.
   */
  on?: string[];
  /** The only ease a camera move has: no bounce, no elastic. */
  ease: "power2.inOut";
}

/**
 * pop: comes in; swap: changes in place; move: leaves its place; blink: stressed once; light: a screen or lamp switched on
 * brightens in; buzz: a phone vibrating (a notification, a call) — code-video §4.
 */
export type SceneActKind = "pop" | "swap" | "move" | "blink" | "light" | "buzz";

/** A screen or lamp switched on brightens in this long (the house's change of state, as a swap: code-video §4). */
export const LIGHT_MS = 500;
/**
 * A phone's vibration (code-video §4), the house's numbers (no measured source: notes.md): two bursts of frame-by-frame
 * shakes, each `BUZZ_BURST_MS`, `BUZZ_GAP_MS` apart, at most `BUZZ_SHIFT_PX` sideways and `BUZZ_LIFT_PX` up or down (no turning: a layer turns about the frame's centre, not the phone's).
 */
export const BUZZ_BURST_MS = 200;
export const BUZZ_GAP_MS = 100;
export const BUZZ_SHIFT_PX = 4;
export const BUZZ_LIFT_PX = 1;

export interface SceneAct {
  atWord: number;
  /** The layer it acts on. */
  layer: string;
  do: SceneActKind;
  /** swap: `{ to: <layer id> }`; move: `{ dx, dy }` in fractions of the frame. */
  args?: { to?: string; dx?: number; dy?: number };
}

export interface SceneText {
  atWord: number;
  /** The word it leaves on (absent: it stays to the scene's end). Words about one place leave before the camera goes. */
  untilWord?: number;
  words: string;
  box: FrameBox;
  /** light (default): white with a dark outline, over a picture; dark: plain dark letters, on a light screen or card. */
  ink?: "light" | "dark";
}

/** A storyboard shot as the camera films it (cinecode's Camera fields; `on` names layer ids). */
export interface SceneShotCamera {
  /** The storyboard's shot id (`<scene>.<shot>`), named by the checks. */
  id?: string;
  atWord: number;
  size: ShotSize;
  move: CameraMove;
  angle: ShotAngle;
  on: string[];
  to?: ShotSize;
  zoom?: number;
  /** cinecode's lint block: warnings the plan keeps on purpose on this shot, and why. */
  allow?: { rules: string[]; note: string };
}

export interface ScenePlan {
  sceneId: string;
  durationMs: number;
  layers: SceneLayer[];
  /** The plan's own camera keys: used only when the scene has no `shots`. */
  camera: CameraKey[];
  /**
   * The approved storyboard's shots (plan 2026-12-11 Task 5): when present, cinecode's camera frames each one over its
   * words (`film/cine-camera`) and `camera` is not used.
   */
  shots?: SceneShotCamera[];
  acts: SceneAct[];
  texts: SceneText[];
  /**
   * The scene comes in from black (`in`) and/or goes out to black (`out`) over `SCENE_FADE_FRAMES`, baked into its clip so
   * the picture never slides off the voice. Only for the genres of `SCENE_FADE_GENRES` (a time jump, a new chapter).
   */
  fade?: { in?: boolean; out?: boolean };
  /** The font file the scene's words on screen are written in: the drawing style's sign font (absent = the house font). */
  textFont?: string;
}

/**
 * A hand-drawn style's line boil (code-video §2): every picture traced this many times in all, shown in turn this many
 * times a second (no canonical number; animators loop 3–5 drawings changing 4–12 times a second — notes.md).
 */
export const BOIL_DRAWINGS = 3;
export const BOIL_PER_SECOND = 8;
/** code-video §2: how far a boiling line moves on screen, at most — the sources' 1–2 px — even at `CAMERA_ZOOM_MAX`. */
export const BOIL_SCREEN_PX = 2;

/** How long a fade from/to black lasts (video-craft §6: 15–30 frames for a fade from/to black). */
export const SCENE_FADE_FRAMES = 15;
/** The genres whose scenes may fade through black (their genre skill says when); every other genre cuts. */
export const SCENE_FADE_GENRES: readonly string[] = ["drama", "documentary"];

/** House camera numbers (spec "Máy quay đẩy vào rồi giữ yên"): a move lasts 0.6–0.9 s and then holds. */
export const CAMERA_MOVE_MIN_MS = 600;
export const CAMERA_MOVE_MAX_MS = 900;
export const CAMERA_MOVE_MS = 800;
export const CAMERA_ZOOM_MIN = 1;
/**
 * The closest the camera goes into a world painted at the frame's size (code-video rules §2, the override of video-craft
 * §6's push): measured on three painted worlds, the outlines at 1.8× keep 67–75% of their steepness at 1.0× (plan E1).
 */
export const CAMERA_ZOOM_MAX = 1.8;
/** Every camera move is over this long before the scene ends: the last shot holds its frame to the end (code-video §2). */
export const CAMERA_STILL_BEFORE_END_MS = 500;
/**
 * While it holds, the camera drifts in slowly (code-video §2): its zoom grows this much a second, at most `CAMERA_DRIFT_MAX`
 * over one hold, about the same centre — a held painting never stands dead. No drift while words are on screen, in a hold
 * shorter than `CAMERA_DRIFT_MIN_HOLD_MS`, or once the camera is on its way home at the scene's end.
 */
export const CAMERA_DRIFT_PER_S = 0.015;
export const CAMERA_DRIFT_MAX = 0.05;
export const CAMERA_DRIFT_MIN_HOLD_MS = 1000;
export const PARALLAX_MIN = 0.4;
/** The camera holds where it went at least this long before going on or home (code-video §3). */
export const HOLD_MIN_MS = 1500;
export const PARALLAX_MAX = 1.25;

/** A scene without narration (video-craft §2): 1.5 s, plus 0.32 s for each word on screen, at most 6 s. */
export const SILENT_SCENE_MS = 1500;
export const SILENT_SCENE_MS_PER_WORD = 320;
export const SILENT_SCENE_MAX_MS = 6000;

/** How long a scene without narration lasts, from the words it shows. */
export function silentSceneMs(texts: Pick<SceneText, "words">[]): number {
  const words = texts.reduce((n, t) => n + t.words.split(/\s+/).filter(Boolean).length, 0);
  return Math.min(SILENT_SCENE_MAX_MS, SILENT_SCENE_MS + SILENT_SCENE_MS_PER_WORD * words);
}

/** When a word of a scene's narration is said in its take (code-video word times, B3). */
export interface WordTime {
  /** The word's index in the scene's words (`narrationWords`). */
  i: number;
  word: string;
  startMs: number;
  endMs: number;
}

/**
 * How long the picture holds after a scene's voice (video-craft §2, [PACE_SCENE_HOLD]): 0.5 s, 1 s when the last line ends
 * on a feeling (`endsOnFeeling`). The image builder keeps its own copy of these numbers (build-timeline.ts).
 */
export const SCENE_VOICE_TAIL_MS = 500;
export const SCENE_FEELING_TAIL_MS = 1000;
