import type { FilmCriterionScore } from "./film-standard.js";
import type { EditApplyReport } from "./edit-overrides.js";
import type { EditRecipe } from "./edit-recipe.js";
import type { Timeline } from "./timeline.js";
import type { AssetBox, StyleTemplate } from "./types.js";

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
  /** `world` / `film`: a code video's painted world (step 2) / film plan (step 3). */
  owner: "builder" | "scene-prompt" | "image-prompt" | "asset" | "script" | "world" | "film";
  autoFixed: boolean;
}

/**
 * The step a fault is fixed in (plan "tối ưu quy trình", giai đoạn 5, 29/11/2026): the script (step 1), the shots or the
 * pictures (step 2), or the edit (step 3). Only an edit fault may be fixed by the builder or its AI review; the others go
 * back to their step — a month of covering picture faults with moves and flips did not make the video better.
 */
export type FixStep = "script" | "shots" | "picture" | "edit";

/** An export stopped by the handover gate: the error starts with this, then says why (plan giai đoạn 6). */
export const HANDOVER_BLOCKED = "Chưa nên giao bản này: ";

export function fixStepOf(owner: EditPlanDiagnostic["owner"]): FixStep {
  switch (owner) {
    case "script":
      return "script";
    case "scene-prompt":
      return "shots";
    case "image-prompt":
    case "asset":
    case "world":
      return "picture";
    default:
      return "edit";
  }
}

/** The order faults are shown in: upstream first (fixing a picture can make an edit fault go away, not the other way). */
export const FIX_STEP_ORDER: readonly FixStep[] = [
  "script",
  "shots",
  "picture",
  "edit",
];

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
    | "sfxMissing"
    /** A code video: the film stops before this scene (not made yet, made from other words, or its take is gone). */
    | "notRendered";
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
  /** Who decided each picture's place and which rules moved it after (the reviewer reads it; absent: older plans). */
  layoutTrace?: EditLayoutTrace[];
  /** A code video's film: the picture is one finished video, so only its sounds and words are edited here. */
  codeFilm?: { pictureHasWords: boolean };
}

/**
 * Where a picture of a shot got its place (plan "tối ưu quy trình", giai đoạn 7): the source of its box — a hand or
 * review edit, the scene thumbnail, the layout AI, the shot planner — the house rules the layout AI cited, and the
 * builder's rules that moved it afterwards (from the layout ledger).
 */
export interface EditLayoutTrace {
  /** The layer ("s3-2-c1"); its clips are "s3-2-c1-…". */
  layerId: string;
  source: "edit" | "thumbnail" | "ai" | "planner" | "none";
  /** Rule codes the layout AI cited (`editPlan.composeShot`). */
  aiRules?: string[];
  /** Builder rules that changed it after its box was decided. */
  moves: string[];
  /**
   * Measured on the shot's scene thumbnail by its pixels (2/12/2026): its first frame's drawing there (shares of the frame),
   * mirrored or not, and the match's score — the drawing the layer is laid to.
   */
  drawing?: { box: AssetBox; flipped: boolean; score: number };
  /** Where that drawing ended in the build (shares of the frame), mirrored or not, and the largest edge gap to `drawing`. */
  laid?: AssetBox;
  laidFlipped?: boolean;
  offBy?: number;
  /** A picture of a thumbnail shot that could not be measured on it: why (laid by the AI's eye instead). */
  notMeasured?: string;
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
  /** The line's key for marking it done or skipped (it holds the picture picked now: a new one brings the line back). */
  key: string;
  /** Marked by the user: done ("đã xử lý") or skipped ("bỏ qua"); listed only when the marked ones are asked for. */
  mark?: "done" | "skipped";
  /** The picture shown is an edit made in the image tools (put back with POST /api/image-tools/revert): what it took
   *  out, and whether that was a surface (a desk strip — it tears the person in front). */
  edit?: { note: string; surface: boolean };
}

/** POST /api/edit-plan/review/pictures-to-redo/mark — lines marked done or skipped (null: unmarked again). */
export interface EditPicturesToRedoMarkRequest {
  videoId: string;
  keys: string[];
  status: "done" | "skipped" | null;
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
  /** The scenes it covers ("canh1-10" in its name); absent for an export of the whole video. */
  fromScene?: number;
  toScene?: number;
  /** The words of the film's `.srt` beside it: none of them is drawn in the picture, a player shows them. */
  captions?: { startMs: number; durationMs: number; text: string }[];
  /**
   * The newest export of a code video only: the film has changed since it was drawn (hand edits saved in "Dựng", the
   * film assembled again, the subtitle switch), so "Phim" draws it again.
   */
  outdated?: boolean;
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

/**
 * GET /api/edit-plan/review/exports/live — the AI's look at an exported video under way: the frame sheets cut from it
 * (4 frames each, served at `/review/exports/sheet`), the sound measured, each AI call, what was found so far.
 */
export interface EditReviewExportLive {
  active: boolean;
  name: string;
  phase: "frames" | "sound" | "looking" | "saving" | "done";
  /** The sheets cut so far, each with its frames' labels ("0:12 · s3/2"). */
  sheets: { index: number; labels: string[] }[];
  totalSheets: number;
  sound?: { loudnessLufs?: number; silences: number };
  /** The AI calls, each over a few sheets. */
  calls: {
    sheets: number[];
    state: "waiting" | "working" | "done";
    found: number;
  }[];
  found: number;
  elapsedMs: number;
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
  /** The "chuẩn phim" table (`shared/film-standard.ts`): the build's open faults and what the MP4 showed, per criterion. */
  standard?: FilmCriterionScore[];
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
  /** With `resolved`: "bỏ qua" rather than "đã xử lý" — closed the same way, and never raised again. */
  skipped?: boolean;
}

/** POST /api/edit-plan/review/issues/auto-fix — "AI tự sửa" the problems the AI saw in an exported video. */
export interface EditExportFixRequest {
  videoId: string;
  /** The problems (kind "export") to fix. */
  ids: string[];
}

/** What became of one problem: fixed by an edit (on the next build), sent to step 2 as a picture to make again, a fault
 *  of the builder's rules (kept open), not
 *  seen on the latest build (closed), not fixable, or not on a shot (the whole video's loudness). */
export interface EditExportFixOutcome {
  id: string;
  sceneIndex?: number;
  shotOrder?: number;
  problem: string;
  result: "fixed" | "picture" | "notThere" | "rule" | "failed" | "noShot";
  note: string;
}

export interface EditExportFixResponse {
  outcomes: EditExportFixOutcome[];
  /** Edits were saved: build again to see them (then export again). */
  rebuild: boolean;
  issues: EditReviewIssue[];
  markdown: string;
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
  /** What the build has done since the `after` the page asked with (newest last; see `EditBuildEvent`). */
  events?: EditBuildEvent[];
}

/** A box on the frame, 0..1 of its width and height. */
export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * One thing the build just did, as it does it — what step 3's editor view replays: a scene's narration read, a scene
 * laid on the timeline with its pictures (where each one sits), a sound, the music, the ambience, a text, a round of
 * the AI's look, the end. Times are the video's own (ms); pictures are named by their required asset id.
 */
export type EditBuildEvent =
  | { seq: number; kind: "voice"; scene: number }
  | {
      seq: number;
      kind: "scene";
      scene: number;
      startMs: number;
      durationMs: number;
    }
  | {
      seq: number;
      kind: "clip";
      scene: number;
      shot: number;
      layer: "background" | "cutout";
      assetId?: string;
      startMs: number;
      durationMs: number;
      box: FrameBox;
      /** A sprite frame: the part of the sheet's first cell it shows, in the cell's pixels (the box shows only that). */
      crop?: FrameBox;
    }
  | {
      seq: number;
      kind: "audio";
      role: "sfx" | "music" | "ambience";
      name: string;
      startMs: number;
      durationMs: number;
    }
  | {
      seq: number;
      kind: "text";
      text: string;
      startMs: number;
      durationMs: number;
      subtitle: boolean;
    }
  | { seq: number; kind: "review"; round: number }
  | { seq: number; kind: "done"; totalMs: number };

/** An event before the store numbers it. */
export type EditBuildEventInput = EditBuildEvent extends infer E
  ? E extends { seq: number }
    ? Omit<E, "seq">
    : never
  : never;

/** POST /api/edit-plan/build: reads missing narration aloud (image videos), builds the whole video, saves it. */
export interface EditPlanBuildRequest {
  videoId: string;
  /** Only these scenes (else every scene that is ready); never past the last scene with all its pictures. */
  fromScene?: number;
  toScene?: number;
  /** Ask the AI again for every scene of the range, ignoring the answers kept from earlier builds. */
  fresh?: boolean;
}

/** The qualities CapCut exports at (as CapCut names them: what its export dialog and settings hold). */
export const MP4_RESOLUTIONS = ["480P", "720P", "1080P", "2K", "4K"] as const;
export type Mp4Resolution = (typeof MP4_RESOLUTIONS)[number];
/** The quality an MP4 is exported at when none is chosen. */
export const DEFAULT_MP4_RESOLUTION: Mp4Resolution = "1080P";

export interface CapcutExportRequest {
  videoId: string;
  /** Open the new draft in CapCut after it is written — in the background: CapCut stays behind the window in use. */
  restartCapcut?: boolean;
  /** Then export it to MP4 with CapCut's own export (implies opening it). */
  renderMp4?: boolean;
  /** The MP4's quality (else `DEFAULT_MP4_RESOLUTION`, never CapCut's last one). */
  mp4Resolution?: Mp4Resolution;
  /** Hand it over though the gate stopped it (the person saw why: `HANDOVER_BLOCKED`). */
  force?: boolean;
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
  /** The MP4 CapCut exported (asked with `renderMp4`). */
  mp4?: { file: string; durationMs?: number };
}

/** "Xuất MP4" drawn by Sunbee's own renderer instead of CapCut (`POST /api/edit-plan/code-mp4`). */
export interface CodeMp4ExportRequest {
  videoId: string;
  mp4Resolution?: Mp4Resolution;
  /** Hand it over though the gate stopped it (`HANDOVER_BLOCKED`). */
  force?: boolean;
  fromScene?: number;
  toScene?: number;
  /** A code video's film: the subtitles drawn into the picture (else left out, with an .srt beside the MP4). */
  burnSubtitles?: boolean;
}

export interface CodeMp4ExportResponse {
  /** Where the MP4 is (the project's videos folder). */
  file: string;
  /** Its name, as step 3's list of exports shows it ("V7_canh1-5_<video>_code.mp4"). */
  name: string;
  durationMs: number;
  width: number;
  height: number;
  encoder: "nvenc" | "x264";
  /** Parts of the video: drawn now, or kept from an earlier render (unchanged shots). */
  parts: { total: number; drawn: number; kept: number };
  seconds: number;
  /** What only CapCut draws and this MP4 leaves out (empty: nothing). */
  capcutOnly: string[];
  warnings: EditPlanWarning[];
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

/** The made-up voice a sprite preview plays against: 2 s speaking / 1 s quiet, all speaking, or all quiet. */
export type SpritePreviewTalk = "pattern" | "always" | "never";

/**
 * GET /api/edit-plan/sprite-preview?videoId=&assetId=&person=&talk= — step 2's sprite preview: the picked sheet cut by
 * the builder's own code (frames at `…/sprite-preview/frame?…&i=`) and the order it would show them in a shot.
 */
export interface SpritePreviewResponse {
  assetId: string;
  sourceUrl: string;
  sourceWidth: number;
  sourceHeight: number;
  grid: { cols: number; rows: number; frames: number };
  /** Where the grid came from: the words, the clear gutters, the picture's own cells, or none (one picture). */
  gridFrom: "words" | "gutters" | "picture" | "none";
  /** Cut as a person (lined up on the body); `guessedPerson` is what the words say. */
  person: boolean;
  guessedPerson: boolean;
  hints: { bust: boolean; inPlace: boolean; limb: boolean };
  /** Every cut frame has this size (the frames share one box). */
  frameWidth: number;
  frameHeight: number;
  frames: number;
  /** Per frame: outline change against the first frame / against the frame before it (0–1). */
  frameShape?: number[];
  frameStep?: number[];
  /** Frames that differ visibly from the one kept before. */
  distinct?: number;
  /** How the builder plays it: a loop (talking/idle), once across the shot while talking, or an action once. */
  mode: "loop" | "spread" | "once";
  frameMs: number;
  /** A loop uses only the frames that keep the pose. */
  loopFrames?: number[];
  /** A person talking while acting: frames grouped in poses, each changed at a break of the voice. */
  poses?: number[][];
  talk: SpritePreviewTalk;
  talkPattern: { onMs: number; cycleMs: number };
  durationMs: number;
  /** Which frame shows when (ms from the shot's start), as `spriteSchedule` lays it. */
  schedule: { frame: number; from: number; to: number }[];
}

/** GET /api/edit-plan/build-preview?videoId=&fromScene=&toScene= — what step 3's "đội agent dựng" view shows while a build runs. */
export interface BuildPreviewResponse {
  videoName: string;
  /** The scenes the build covers, in order (the view shows the first few). */
  scenes: {
    index: number;
    seconds: number;
    narration: string;
    /** The picked background picture (a URL the page can load), if any. */
    backdropUrl?: string;
    /** A picked cut-out (a sprite sheet shows its first cell), if any. */
    sprite?: SpriteRef;
  }[];
  /** Every picked picture of those scenes by required asset id: what build events name (sheets with their grid). */
  pictures: Record<string, SpriteRef>;
  /**
   * The plan saved last time, as build events (no `seq`): the view starts laying the video from it at once, and the
   * new build's own events replace each scene as they come. Absent: never built.
   */
  prior?: EditBuildEventInput[];
}

/** A picture to show; a sprite sheet (`cols` × `rows` > 1) shows its first cell. */
export interface SpriteRef {
  src: string;
  cols: number;
  rows: number;
}
