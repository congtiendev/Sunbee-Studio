import type { EditApplyReport } from "./edit-overrides.js";
import type { EditRecipe } from "./edit-recipe.js";
import type { Timeline } from "./timeline.js";
import type { StyleTemplate } from "./types.js";

/**
 * Something the edit plan couldn't do as the script asked — shown in step 3
 * so the user knows what to fix (pick an image, extract narration...) before
 * exporting. `code` picks the message; the rest fills it in.
 */
/**
 * One finding of the builder's checks: a rule (e.g. "GEO_FACE_CLIPPED"), where it
 * is, and who has to act — the builder fixed it (`autoFixed`), or it needs a new
 * asset or a better scene breakdown / image prompt.
 */
export interface EditPlanDiagnostic {
  ruleId: string;
  severity: "error" | "warning" | "info";
  sceneIndex?: number;
  shotOrder?: number;
  layerIds?: string[];
  atMs?: number;
  message: string;
  owner: "builder" | "scene-prompt" | "image-prompt" | "asset";
  autoFixed: boolean;
}

export interface EditPlanWarning {
  code:
    | "missingPick"
    | "noBackground"
    | "skippedMedia"
    | "noNarration"
    | "downloadFailed"
    | "spriteGrid"
    /** A picture written as a single one came as a sprite sheet: cut into its frames by the grid seen in it. */
    | "spriteFromImage"
    | "realItemOpaque"
    | "sfxMissing";
  sceneIndex?: number;
  shotOrder?: number;
  /** The asset's description, or a count / detail depending on `code`. */
  detail?: string;
}

/** One scene as laid out on the timeline (for step 3's overview). */
export interface EditPlanScene {
  sceneIndex: number;
  startMs: number;
  durationMs: number;
  shots: number;
  /** Images placed / images the scene asks for. */
  images: number;
  imagesWanted: number;
  subtitles: number;
  /** It has narration but no voice yet (its timing is estimated; it can't be exported). */
  unvoiced?: true;
}

export interface EditPlanResponse {
  timeline: Timeline;
  scenes: EditPlanScene[];
  warnings: EditPlanWarning[];
  /** What the builder checked, fixed on its own, or leaves for a person (see `EditPlanDiagnostic`). */
  diagnostics: EditPlanDiagnostic[];
  /** Timing comes from the script's estimates (no voiceover yet), not from real audio. */
  estimatedTiming: boolean;
  /** The editing skill whose recipe the plan followed (null: the default recipe). */
  editSkill: { id: string; name: string } | null;
  recipe: EditRecipe;
  /** The video's saved hand edits and what putting them on this timeline did (absent: there are none). */
  edits?: EditApplyReport & { total: number };
  /** The video is made in order: the plan covers scenes up to `toScene`, the end of the unbroken run of scenes with all their pictures; `nextScene` is the first one still missing pictures (null: none). */
  pictureGate?: { toScene: number; nextScene: number | null };
  /** When this plan was built (ISO): a saved plan shown without building again. */
  builtAt?: string;
  /** What the AI's look at this build found (absent: it didn't look). */
  review?: EditReviewState;
}

/** One fix the AI proposes after looking at a build, waiting for the user's yes (the switch "AI tự sửa" is off). */
export interface EditReviewProposal {
  id: string;
  /** "s3/2": scene 3, shot 2. */
  shot: string;
  sceneIndex?: number;
  shotOrder?: number;
  problem: string;
  severity: "high" | "low";
  /** The fix in words ("dời hình", "bỏ âm …"). */
  fix: string;
}

/** A problem only a new picture can fix, kept until that picture changes. */
export interface EditReviewPictureNote {
  id: string;
  sceneIndex: number;
  shotOrder: number;
  problem: string;
  severity: "high" | "low";
  /** The picture to make again (absent: the reviewer didn't say which of the shot's pictures). */
  assetId?: string;
  /** Its description, shortened. */
  asset?: string;
  /** Sent to step 2: its prompt is written again with this problem to fix, and it goes into the next ChatGPT pack. */
  redo: boolean;
  /** The user chose `redo` themselves (else it's the default: the serious ones are offered ticked). */
  answered?: boolean;
  /** When it was noted (ISO): a prompt written after it already has the fix. */
  notedAt: string;
}

export interface EditReviewState {
  /** The video's switch: on = fixed on its own; off = `proposals` wait for the user. */
  auto: boolean;
  /** The round the proposals come from (1..maxRounds). */
  round: number;
  maxRounds: number;
  /** Fixes waiting for the user's yes (empty: none, or the switch is on). */
  proposals: EditReviewProposal[];
  pictures: EditReviewPictureNote[];
}

/**
 * Something the AI's look at a build found (or tried to fix) that the app could not put right on its own: kept in a box
 * for the user — and for whoever fixes the builder's rules — with the evidence.
 */
export interface EditReviewIssue {
  id: string;
  /** fix-ignored: the AI's fix was applied but the build did not keep it (a rule moved things back);
   *  not-applied: the AI chose a fix the build could not apply; persists: the AI fixed it and still saw it wrong;
   *  unfixed: the AI saw the error (by what it observed) but proposed no fix. */
  kind: "fix-ignored" | "not-applied" | "persists" | "unfixed" | "export";
  sceneIndex?: number;
  shotOrder?: number;
  /** What was wrong, as the AI said it (or what the check found). */
  problem: string;
  /** A new picture can put it right (the picture or how it is laid out is the cause) — not sound, timing or a builder rule. */
  picture: boolean;
  /** What was tried, and what came out. */
  tried: string;
  /** The builder's rules that touched this shot (their diagnostic ids) — where to look. */
  rules: string[];
  /** The shot's frame when it was noted (a file the app serves through its media route). */
  framePath?: string;
  status: "open" | "resolved";
  /** How many builds found it. */
  occurrences: number;
  createdAt: string;
  updatedAt: string;
}

/** A picture that needs making (again), found by looking at the video's pictures (not by the AI). */
export interface EditPictureToRedo {
  sceneIndex: number;
  shotOrder?: number;
  /** What it is, short (the picture's description, or what the review said was wrong). */
  description: string;
  /**
   * missing: no image picked yet; review: the AI's look at a build sent it back; check: the AI's check of the picture
   * against its words, the roster and the character's other pictures found it wrong; seated: a hint (a seated sprite
   * on a furnished room's background); hands: a person drawn into the background from behind whose own hands are a
   * separate sprite (read from the words — the shot is planned again).
   */
  reason: "missing" | "review" | "check" | "seated" | "hands";
  /** The picture as it is now (its picked image), when there is one: for review and seated — a missing one has none. */
  imageUrl?: string;
  /** Which picture (to leave it out). */
  assetId?: string;
  /** Pictures made for it so far, the one picked now included. */
  tries?: number;
  /** Made that many times and still wrong: offer leaving the item out (`layer.drop`) instead of making it again. */
  dropAdvised?: true;
  /** A review note's id (reason "review"): the user can delete a note that is wrong. */
  noteId?: string;
  /** Reason "seated": the furniture the sprite carries ("bàn", "micro"); reason "hands": whose hands. */
  things?: string[];
}

/** GET /api/edit-plan/review/pictures-to-redo */
export interface EditPicturesToRedoResponse {
  items: EditPictureToRedo[];
}

/** A video exported from CapCut for this studio video (the AI can look at it). */
export interface EditReviewExport {
  name: string;
  size: number;
  modifiedAt: string;
  /** The V<n> of the CapCut project it came from. */
  version: number;
}

/** GET /api/edit-plan/review/exports — the exports found, newest first; `planBuiltAt`: when the saved build was made. */
export interface EditReviewExportsResponse {
  exports: EditReviewExport[];
  planBuiltAt?: string;
}

/** POST /api/edit-plan/review/exports — the AI looks at one export (by name from the list above). */
export interface EditReviewExportRequest {
  videoId: string;
  name: string;
}

/** What the AI's look at an exported video found; the problems are in `box` (the box of problems, open ones). */
export interface EditReviewExportResponse {
  name: string;
  durationSec: number;
  /** Frames looked at. */
  framesRead: number;
  /** Problems found this time (written to the box). */
  found: number;
  loudnessLufs?: number;
  silences: { fromSec: number; toSec: number }[];
  /** The saved build is newer than the export: it may not be what was exported (the shots are matched by time). */
  planNewer: boolean;
  box: EditReviewIssuesResponse;
}

/** GET /api/edit-plan/review/issues — the box, and the same as a report to paste (markdown). */
export interface EditReviewIssuesResponse {
  issues: EditReviewIssue[];
  markdown: string;
}

/** POST /api/edit-plan/review/issues/resolve */
export interface EditReviewIssuesResolveRequest {
  videoId: string;
  ids: string[];
  /** true: done; false: open it again. */
  resolved: boolean;
}

/** POST /api/edit-plan/review/apply — the user's answer to the proposals: the ids to fix (empty: fix none). */
export interface EditReviewApplyRequest {
  videoId: string;
  accept: string[];
}

/** The answer: the plan built again after the fixes (null: nothing was fixed, nothing built). */
export interface EditReviewApplyResponse {
  plan: EditPlanResponse | null;
}

/** POST /api/edit-plan/review/pictures — sends picture notes to step 2 to be made again (or takes them back). */
export interface EditReviewPicturesRequest {
  videoId: string;
  ids: string[];
  redo: boolean;
}

/** The plan last built for a video, shown when the page opens (nothing is built until asked). */
export interface SavedEditPlanResponse {
  plan: EditPlanResponse | null;
  /** The last scene a build would reach now (null: no scene has all its pictures yet). */
  readyTo: number | null;
  /** Something it was built from changed since (a picture, the script, the narration, a hand edit…): build again. */
  stale: boolean;
  /** Scenes up to `readyTo` whose narration has no audio yet: an image video's build reads them aloud first. */
  voiceMissing: number[];
  /** The saved build is already written to a CapCut draft (nothing it was made from changed since): opening the step exports nothing new. */
  exported: boolean;
  /** Per scene up to `readyTo`: kept as built before (nothing asked again) or to build now, and whether its voice is missing. */
  scenes: EditBuildSceneStatus[];
}

export interface EditBuildSceneStatus {
  index: number;
  state: "reuse" | "build";
  voiceMissing: boolean;
  /** The user approved this scene and nothing it is made from changed since: the AI doesn't look at it again. */
  approved: boolean;
}

/** POST /api/edit-plan/approve — the scenes the user has approved (all the others are not). */
export interface EditApproveRequest {
  videoId: string;
  scenes: number[];
}

/** GET /api/edit-plan/build/progress: where the build running now is. */
export interface EditBuildProgress {
  running: boolean;
  /** 0–100. */
  percent: number;
  /** What it is doing now, in a few words. */
  label: string;
}

/** POST /api/edit-plan/build: reads missing narration aloud (image videos), builds the whole video, saves it. */
export interface EditPlanBuildRequest {
  videoId: string;
  /** Only these scenes (else every scene that is ready); never past the last scene with all its pictures. */
  fromScene?: number;
  toScene?: number;
  /** Ask the AI again for every scene of the range, ignoring the answers kept from earlier builds. */
  fresh?: boolean;
}

export interface CapcutExportRequest {
  videoId: string;
  /** Close CapCut and open it again after the draft is written, so the new draft is at the top of its list. */
  restartCapcut?: boolean;
  /** Only scenes fromScene..toScene (by index, inclusive) — e.g. to preview the part that has its pictures. */
  fromScene?: number;
  toScene?: number;
}

export interface CapcutExportResponse {
  /** The project's folder name — what CapCut lists it as. */
  folderName: string;
  folderPath: string;
  durationMs: number;
  warnings: EditPlanWarning[];
  /** Scenes left out because they weren't ready (no voice / a shot without a picture); empty when none. */
  note?: string;
}

/** What a recipe can pick from: CapCut built-ins (by catalog key) and the library's sound-effect categories. */
export interface EditRecipeChoices {
  intros: { key: string; name: string; durationMs?: number }[];
  transitions: { key: string; name: string; durationMs?: number }[];
  effects: { key: string; name: string }[];
  /** Sound-effect pack categories; `installed` = its sounds are in the user's library (usable now). */
  sfxCategories: { id: string; title: string; installed: boolean }[];
}

/** What was measured on a sample video without AI (see `server/modules/edit-plan/learn/measure.ts`). */
export interface EditStyleMeasurements {
  durationSec: number;
  shots: number;
  shotSec: { mean: number; median: number; p10: number; p90: number };
  cutsPerMinute: number;
  revealsPerMinute: number;
  revealsPerShotP90: number;
  cutInPausePct: number;
  pauseBaselinePct: number;
  speechDb: number;
  floorDb: number;
  musicLikely: boolean;
}

/** Learn an editing skill from a sample video (any link yt-dlp can download). */
export interface EditStyleLearnRequest {
  url: string;
  /** Name of the new skill (ignored when `skillId` refines an existing one). */
  name?: string;
  /** An existing type "editing" skill to refine instead of creating a new one. */
  skillId?: string;
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
}

export interface EditStyleLearnResponse {
  skill: StyleTemplate;
  summary: string;
  effects: string[];
  measurements: EditStyleMeasurements;
}
