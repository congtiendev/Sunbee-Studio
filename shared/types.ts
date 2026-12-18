import type { EditRecipe } from "./edit-recipe.js";
import type { SceneTime, VideoFormat, VideoGenre } from "./video-format.js";
import type { SceneVoice, VoiceMood } from "./voice-delivery.js";
import type { CharacterStyle, PuppetFace } from "./puppet.js";

export interface NamedApiKey {
  id: string;
  name: string;
  apiKey: string;
}

export interface UiPreferences {
  themeMode?: "light" | "dark" | "auto";
  uiStyle?: "classic" | "liquid";
  glassOpacity?: number;
  glassRadius?: number;
  scaleMode?: "auto" | "medium" | "off";
  /** Target length (seconds) last used writing a script from an idea/documents — a page setting, not tied to any video. */
  scriptIdeaDurationSec?: number | null;
  scriptDocumentDurationSec?: number | null;
  /** The in-progress idea/brief text itself — same reasoning: not tied to any video, so it needs its own persistence to survive a reload. */
  scriptIdeaText?: string;
  scriptDocumentBrief?: string;
  /** The Assets step's graphics skill ("" = none), saved with its Save button. */
  assetsGraphicsSkillId?: string;
  /** Hand-edited replacement for the generated ChatGPT-pack instructions (`huong-dan.md`) — shared by every pack, not tied to any video. */
  assetsPackInstructions?: string;
  /** Ready-made cover text styles the user removed from the "Ảnh bìa" tab (ids of `COVER_STYLES`). */
  coverStylesHidden?: string[];
  /** Ready-made voices the user hid from the voice library's "Giọng có sẵn" tab (preset ids; they stay in the model). */
  voicePresetsHidden?: string[];
}

/**
 * Who answers the AI calls: the vendors' APIs (costs credit), Claude Desktop / Claude Code through the MCP queue (no API
 * call), or "mixed": the tasks Sunbee sets to Opus go to the queue and the rest call the API.
 */
export type AiSource = "api" | "desktop" | "mixed";

export interface AppSettings extends UiPreferences {
  /** Default "desktop": the API runs only when this is switched to "api". */
  aiSource?: AiSource;
  openaiApiKey?: string;
  /** The active Anthropic key's value, derived from `anthropicApiKeys`/`activeAnthropicApiKeyId`. */
  anthropicApiKey?: string;
  anthropicApiKeys?: NamedApiKey[];
  activeAnthropicApiKeyId?: string;
  encryptionAvailable: boolean;
  mcpEnabled?: boolean;
  mcpToken?: string;
  /** Keys of research sources that need one (cloudflare-image, ...), by source key. */
  researchApiKeys?: Record<string, string>;
}

/** "script": voice/style for writing (instructions, examples, pacing). "image": graphics methodology for the Assets step (graphicsStyle). "editing": shot/cut/pacing methodology for the scene-breakdown step (editingStyle). Each skill is exactly one. */
export type SkillType = "script" | "image" | "editing";

export interface StyleTemplate {
  id: string;
  name: string;
  createdAt: string;
  /** Which step this skill applies to; governs which of instructions/graphicsStyle/editingStyle is used. */
  type: SkillType;
  genre: string;
  styleTags: string[];
  pacing: { avgShotLengthSec: number; cutsPerMinute: number };
  toneDescription: string;
  resourceInventory: Record<string, unknown>;
  /** What the skill is for (shown in the library). */
  description?: string;
  /** type "script": free-form instructions added to every AI call that uses the skill. */
  instructions?: string;
  /** type "image": graphics/art-style methodology, folded into every image-gen prompt in the Assets step so a video's generated art stays visually consistent. */
  graphicsStyle?: string;
  /** type "editing": shot size, camera movement, cut rhythm and scene-transition methodology, folded into the scene-breakdown (analyze) step so a video's editing stays consistent regardless of who wrote the script. */
  editingStyle?: string;
  /** type "editing": the numeric recipe the edit plan builds the timeline with (camera, reveals, subtitles, music level). Absent: the default recipe. */
  editRecipe?: EditRecipe;
  /** type "image": up to 10 reference illustrations (their *style* only, never copied content) described into every image-gen prompt alongside graphicsStyle. Set only via the dedicated upload/remove endpoints. */
  referenceImageFileIds: string[];
  /** "anthropic" when imported from an Agent Skill (SKILL.md). */
  origin?: SkillOrigin;
  /** The original SKILL.md, kept for Agent Skills so they can be re-exported. */
  skillMd?: string;
  /** A genre skill: used automatically for videos of this genre. Absent: not tied to a genre. */
  videoGenre?: VideoGenre;
  /** …made for videos of this format. Absent: any format. */
  videoFormat?: VideoFormat;
  /** Where a synced skill comes from (e.g. "genre-comedy#script"): re-syncing updates it instead of adding a copy. */
  sourceKey?: string;
  updatedAt?: string;
  userId?: string;
  ownerEmail?: string;
}

export type SkillOrigin = "app" | "anthropic";

/** A skill with the approved examples and documents attached to it. */
export interface SkillDetail extends StyleTemplate {
  examples: ScriptAnalysisSummary[];
  documents: DocumentSummary[];
}

export type SkillInput = Omit<
  StyleTemplate,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "userId"
  | "ownerEmail"
  | "referenceImageFileIds"
>;

/** A skill's editable fields; `null` takes a skill off a genre/format. `sourceKey` is set only by a sync. */
export interface SkillUpdateRequest extends Partial<
  Omit<SkillInput, "videoGenre" | "videoFormat" | "sourceKey">
> {
  videoGenre?: VideoGenre | null;
  videoFormat?: VideoFormat | null;
  exampleIds?: string[];
  documentIds?: string[];
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  userId?: string;
  ownerEmail?: string;
  /** Live (not soft-deleted) categories and videos — filled by list/get endpoints. */
  categoryCount?: number;
  videoCount?: number;
  /** The setting of the project's last new video: the New video dialog offers it first (`Video.settingDocumentId`). */
  settingDocumentId?: string;
}

export interface Category {
  id: string;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  userId?: string;
  ownerEmail?: string;
}

/** A video's frame shape (see `shared/frame-ratio.ts`). */
export type FrameRatio = "1:1" | "9:16" | "16:9" | "4:3";

/**
 * What one required-asset image is: a whole frame of its scene ("scene"), or
 * just its subject on a transparent background ("cutout") to be composited
 * onto the frame and animated in editing — anything that moves or changes on
 * its own (a phone lighting up, a character waving) is a cutout.
 */
export type ImageLayer = "scene" | "cutout";

export interface Video {
  id: string;
  categoryId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  userId?: string;
  ownerEmail?: string;
  /** Unset until picked; treat as `DEFAULT_FRAME_RATIO`. */
  frameRatio?: FrameRatio;
  /**
   * The analyzed script version every later step (assets, edit plan, render)
   * works from. Set when a version is analyzed/approved, or picked by hand;
   * editing the script text afterwards doesn't move it. Unset: none yet.
   */
  scriptVersionId?: string;
  /** Target length of the finished video, in seconds. */
  targetDurationSec?: number;
  /** The narration voice (`VoiceProfile.id`), picked in the edit-plan step. */
  voiceProfileId?: string;
  /** The type "image" skill its pictures are drawn in: absent = the user's default, "" = none. */
  graphicsSkillId?: string;
  /** Steps the user finished (`VideoStudioStepKey`s). */
  completedSteps?: string[];
  /** The type "editing" skill the edit plan follows (its recipe); absent = the one the script was analyzed with. */
  editSkillId?: string;
  /** What it's built from (decides its pipeline); fixed once created. */
  videoFormat: VideoFormat;
  /** A code video's drawing style (`shared/code-styles.ts`); null for every other format. */
  codeStyle: string | null;
  /** Its kind of video (picks the genre's skills); absent: not chosen yet. */
  videoGenre?: VideoGenre;
  /**
   * Its setting: a document of things typical of where it happens ("Đặc trưng Việt Nam"), read whole when the script is
   * written and broken into scenes; shot planning picks a few for each place (`VisualPlan.setting`). Absent: none.
   */
  settingDocumentId?: string;
  /** On: part of the backgrounds are real photos (places seen wide/medium), found by search or bulk import. */
  realBackgrounds?: boolean;
  /** How much of the backgrounds the switch aims at, 0–100 (default 50). */
  realBackgroundPercent?: number;
  /** On: part of the small items (props) are real photos of objects with the background removed (PNG). */
  realItems?: boolean;
  /** How much of the items the switch aims at, 0–100 (default 50). */
  realItemPercent?: number;
  /** On: the AI's look at each build fixes what it finds on its own; off: the user confirms each fix first. */
  reviewAutoFix?: boolean;
  /** Leave the narration's subtitles out of the preview and every export (on-screen words stay). */
  subtitlesOff?: boolean;
  /** Step 3's "Bầy con trỏ": scenes where a flock of cursors flies over the picture at the start (absent: off). */
  swarmScenes?: number[];
  /** What the user picked in step 1 for this video's script (the AI vendor, model, effort, language); absent: the defaults. */
  scriptChoices?: ScriptChoices;
}

/** Step 1's picks for one video, kept with it so a reload shows the same model it was written with. Each part is optional. */
export interface ScriptChoices {
  /** The AI that writes the script (idea, documents, template). */
  writeProvider?: "openai" | "claude";
  writeModel?: string;
  /** The AI that analyses it into scenes. */
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  language?: "vi" | "en";
}

/** GET /api/code-video/status: whether this machine can make code videos, and what it lacks. */
export interface CodeVideoEngineStatus {
  ready: boolean;
  missing: ("hyperframes" | "chrome" | "aligner" | "previews")[];
}

/** POST /api/videos */
export interface VideoCreateRequest {
  categoryId: string;
  name: string;
  /** Only formats enabled today (`ENABLED_VIDEO_FORMATS`); absent = image. */
  videoFormat?: VideoFormat;
  /** A code video's drawing style (enabled ones only); absent = the default. Ignored for other formats. */
  codeStyle?: string;
  videoGenre?: VideoGenre;
  settingDocumentId?: string;
}

/** PATCH /api/videos/:id — any subset; `null` clears a field. */
export interface VideoUpdateRequest {
  name?: string;
  frameRatio?: FrameRatio;
  scriptVersionId?: string | null;
  targetDurationSec?: number | null;
  voiceProfileId?: string | null;
  graphicsSkillId?: string | null;
  completedSteps?: string[];
  editSkillId?: string | null;
  /** The format can't change after creation; the genre can. */
  videoGenre?: VideoGenre | null;
  /** A code video's drawing style; its worlds go stale and are painted again. */
  codeStyle?: string;
  settingDocumentId?: string | null;
  realBackgrounds?: boolean;
  /** Integer 0–100. */
  realBackgroundPercent?: number;
  realItems?: boolean;
  /** Integer 0–100. */
  realItemPercent?: number;
  reviewAutoFix?: boolean;
  /** Leave the narration's subtitles out of the preview and every export (on-screen words stay). */
  subtitlesOff?: boolean;
  /** Scene numbers; [] turns it off. */
  swarmScenes?: number[];
  scriptChoices?: ScriptChoices;
}

/** A video with the project/category it lives in — what the studio and "recent" lists need. */
export interface VideoSummary extends Video {
  categoryName: string;
  projectId: string;
  projectName: string;
}

export interface FetchTranscriptRequest {
  url: string;
  videoId?: string;
  /** Default true: clean captions with AI; transcribe the audio when there are none. */
  useAi?: boolean;
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  language?: "vi" | "en";
}

/** How a link's script was obtained. */
export type LinkScriptOrigin =
  | "captions"
  | "captionsCleaned"
  | "transcribed"
  | "transcribedReviewed"
  | "framesDescribed";

export interface FetchTranscriptResult {
  scriptText: string;
  /** Source "link" only. */
  origin?: LinkScriptOrigin;
  frames?: string[];
  versionId?: string;
  noSpeechDetected?: boolean;
  aiDescribed?: boolean;
}

export type SceneNarrativeRole =
  | "hook"
  | "context"
  | "buildup"
  | "keyPoint"
  | "emotionalBeat"
  | "proof"
  | "transition"
  | "callToAction"
  | "outro";

export type ShotSize =
  "extremeCloseUp" | "closeUp" | "medium" | "wide" | "extremeWide";

export type CameraMovement =
  "static" | "pan" | "tilt" | "zoom" | "handheld" | "tracking";

/** Camera angle of one shot (see `shared/shots.ts` for how it's described to an AI). */
export type ShotAngle =
  | "eyeLevel"
  | "highAngle"
  | "lowAngle"
  | "topDown"
  | "overShoulder"
  | "pov"
  | "dutch";

/**
 * One shot of a scene, planned the way a film director breaks a moment into
 * coverage (establishing, insert, reaction, over-the-shoulder...). Each shot
 * has its own framing, so its images are drawn for that framing.
 */
export interface SceneShot {
  /** 1-based, in screen order. */
  order: number;
  shotSize: ShotSize;
  angle: ShotAngle;
  cameraMovement: CameraMovement;
  /** What's in frame and what happens in it. */
  subject: string;
  /** Why the shot is there (the story beat it carries). */
  purpose: string;
  durationSec: number;
  /**
   * The camera/transition technique of this shot, if any — the kind that
   * decides what gets drawn ("POV qua màn hình", "match cut từ mặt đồng hồ
   * sang mặt trăng", "parallax 3 lớp", "whip pan sang cảnh sau"...); empty for
   * a plain cut. Pure editing effects (crash zoom, freeze frame, speed ramp,
   * J/L-cut, pop-up text) are left to the edit plan step.
   */
  technique?: string;
  /** How it joins the shot before it — planned at the scene step ("lên kế hoạch dựng"); absent: not planned (the edit decides as before). */
  transitionIn?: ShotTransition;
  /**
   * The sounds of what happens in it — planned at the scene step; the edit only picks each one's file and
   * times it. `[]`: nothing to hear. Absent: not planned (the edit infers moments as before).
   */
  sounds?: PlannedSound[];
  /**
   * Icons/stickers that pop in beside the speaker while this shot holds (so a
   * talking head is never alone on a plain backdrop) — each one cell of a
   * sticker-sheet asset. Added by "enrich shots"; the edit plan places them.
   */
  stickers?: ShotSticker[];
  /** Key words (a few words each, from the narration) shown as pop-up text in this shot. */
  callouts?: string[];
  /**
   * The scene's held reaction after a punchline/shock (`shared/hold-reaction.ts`): the last shot, played after the words
   * for `HOLD_REACTION_MS` — not counted in the shots the voice carries, never dropped by the builder.
   */
  holdReaction?: boolean;
}

/** One icon of a sticker sheet, shown in a shot. */
export interface ShotSticker {
  /** The sticker-sheet asset (a grid of icons in one image). */
  sheetAssetId: string;
  /** 1-based cell of the sheet, row by row. */
  cell: number;
  /** What the icon is (for people reading the plan). */
  label: string;
  /**
   * Where it goes, when not just beside the speaker: e.g. "bên phải dòng “Ai từng
   * quen ai”" — next to that line of text, coming on with it.
   */
  placement?: string;
}

export type RequiredAssetType = "image" | "video" | "audio" | "graphic";

/** A rectangle on screen as shares of the frame (0–1, from the top-left corner). */
export interface AssetBox {
  left: number;
  top: number;
  width: number;
  height: number;
}
export type RequiredAssetSource = "generate" | "stock" | "provided";

export interface RequiredAsset {
  /** Permanent id (assigned by the server when the scenes are saved); picks refer to the asset by it, never by position. */
  id: string;
  type: RequiredAssetType;
  description: string;
  source: RequiredAssetSource;
  /**
   * Images only: a whole frame of the scene, or one subject (in one visual
   * state) for a transparent PNG composited and animated in editing. A
   * subject that changes during the scene is split by the analysis into a
   * background frame plus one cutout per state. Absent on older analyses.
   */
  layer?: ImageLayer;
  /**
   * Images only: how this image sits in its scene's frame. A background: the
   * camera angle/perspective and the spots left empty for what's composited.
   * A cutout: where it goes, what it rests on, its angle in that perspective,
   * facing and size in the frame — so it's drawn to fit, not flat-on.
   */
  placement?: string;
  /**
   * Cutouts and editor text: the rectangle the subject takes on screen, as shares of the frame (0–1, from the
   * top-left corner). Its bottom is where the subject rests (a desk top, the floor) — 1 when cut off at the
   * frame's bottom edge. The builder fits the picture into it (bottom-centred) instead of reading `placement`'s
   * words; absent on older plans.
   */
  box?: AssetBox;
  /** Images only: the `SceneShot.order` this image is for (drawn in that shot's framing). */
  shot?: number;
  /**
   * Images only: the recurring sets this picture shows (a place, a table laid for a meal, a recurring prop) — the
   * same name on every picture of that set, whatever the angle. The ChatGPT pack makes the set's first picture
   * the reference of the others ("same set, only the camera moved"), so a close-up never redesigns it.
   */
  sets?: string[];
  /**
   * A background made a real photo by the "nền ảnh thật" switch: the drawn picture's description it had before, so
   * switching off (or planning again) gets it back and a re-plan still finds its pick (see `isRealBackground`).
   */
  drawnDescription?: string;
  /**
   * The user's own choice of source for this picture, made with its swap button: "real" (a photo is found or
   * imported) or "drawn" (made with AI). The "nền/item ảnh thật" switches and planning again never override it.
   */
  sourceLock?: "real" | "drawn";
  /**
   * An ambient sprite (13/12/2026, the user: "bg tạo ra các thành phần trong đó vẫn đứng đơ"): the id of the background
   * this looping sprite brings to life — one thing of it that moves in life (a ceiling fan, a curtain, leaves, ripples on
   * a river, smoke), drawn alone and laid exactly over its own spot on that background, under every other layer, looped.
   * Its `box` is only the planner's guess (often made before the background is drawn): the build reads the real spot off
   * the picked background (`edit-plan/ambient-boxes.ts`). Not a picture of the shot's thumbnail; no layout rule moves it.
   */
  ambientOf?: string;
  /**
   * A body picture of the "puppet" character style (`shared/puppet.ts`): one fixed pose whose mouth and eyes the app
   * pastes from its face sheet. `face`: the person says the words now, or only reacts; `eyes`: the sheet's sixth cell.
   */
  puppet?: PuppetFace;
  /**
   * The face sheet of a puppet body: the id of that body picture. Not a layer of the frame — it is only cut into the
   * body's mouth and eyes.
   */
  faceOf?: string;
  /**
   * Graphics only: on-screen words (a title, a label, a list, a number) that the
   * editor writes with its own text tool — no image to generate. The exact words,
   * lines split by "\n"; `description` says the look (colour, emphasis).
   */
  text?: string;
}

/** A looping sprite of a thing that moves in a background (`RequiredAsset.ambientOf`). */
export function isAmbient(asset: Pick<RequiredAsset, "ambientOf">): boolean {
  return Boolean(asset.ambientOf);
}

/** A drawn background of a shot that can carry ambient sprites (not a real photo, not a card of words). */
export function livingCandidate(asset: RequiredAsset): boolean {
  return asset.type === "image" && asset.layer === "scene" && needsImage(asset) && !isRealBackground(asset) && !isAmbient(asset);
}

/** Words the editor writes itself (CapCut text), not a picture. */
export function isEditorText(
  asset: Pick<RequiredAsset, "type" | "text">,
): boolean {
  return asset.type === "graphic" && Boolean(asset.text?.trim());
}

/**
 * A real photo to find with research, never generated: its description starts
 * with "Ảnh thật" (the analysis marks it so). Plain backgrounds marked "stock"
 * aren't — they're still drawn.
 */
export function isRealPhoto(
  asset: Pick<RequiredAsset, "type" | "description">,
): boolean {
  return asset.type === "image" && /^ảnh thật/i.test(asset.description.trim());
}

/**
 * A real photo that is a whole-frame BACKGROUND ("Ảnh thật (nền): <place>, góc máy: <angle>"): made so by the
 * "nền ảnh thật" switch. Never a print on the frame: the edit covers the frame with it like any background.
 */
export function isRealBackground(
  asset: Pick<RequiredAsset, "type" | "description"> &
    Partial<Pick<RequiredAsset, "layer">>,
): boolean {
  return (
    asset.layer === "scene" &&
    isRealPhoto(asset) &&
    /^ảnh thật\s*\(nền\)/i.test(asset.description.trim())
  );
}

/**
 * A real OBJECT, background removed ("Ảnh thật (tách nền): …"): a real photo
 * that's placed like any drawn item (a banknote, a product, a dish) — not a print.
 */
export function isRealPhotoItem(
  asset: Pick<RequiredAsset, "type" | "description">,
): boolean {
  return (
    isRealPhoto(asset) &&
    /^ảnh thật\s*\(tách nền\)/i.test(asset.description.trim())
  );
}

const SOLID_COLOURS: Record<string, string> = {
  đen: "#000000",
  trắng: "#ffffff",
  xám: "#808080",
  be: "#efe3cf",
  kem: "#f7efdc",
  đỏ: "#c62828",
  xanh: "#1e3a8a",
  vàng: "#f5c518",
  hồng: "#f4b6c8",
};

/**
 * The colour of a plain-colour background ("Nền đen tuyệt đối phủ kín khung…", "Nền màu: #1b1b1b"), or null:
 * no picture to make — the edit fills the frame with that colour itself.
 */
export function solidBackdropColor(
  asset: Pick<RequiredAsset, "type" | "layer" | "description">,
): string | null {
  if (
    (asset.type !== "image" && asset.type !== "graphic") ||
    asset.layer !== "scene"
  )
    return null;
  const description = asset.description.trim();
  const named =
    /^nền\s+(?:màu\s*:?\s*)?(?:trơn\s+)?(?:màu\s+)?(đen|trắng|xám|be|kem|đỏ|xanh|vàng|hồng)(?=[\s,.;:]|$)/i.exec(
      description,
    );
  // "Nền màu: …" is always a plain colour: its hex if given ("Nền màu: đen #000000"), else the named colour.
  if (/^nền\s+màu\s*:/i.test(description)) {
    const hex = /#[0-9a-f]{6}\b/i.exec(description);
    if (hex) return hex[0].toLowerCase();
    return named ? (SOLID_COLOURS[named[1]!.toLowerCase()] ?? null) : null;
  }
  if (!named) return null;
  // Only a plain field of colour — not "nền đen đầy sao" or a backdrop with things drawn on it.
  const rest = description.slice(named[0].length);
  if (
    !/^\s*(?:(?:tuyệt đối|thuần|trơn|phẳng|đặc|phủ kín(?: toàn)? khung|toàn khung)[\s,.;:]*)*(?:,?\s*(?:không (?:có )?(?:chi tiết|người|chữ|vật)[^,.;]*[,.;]?\s*)*)*$/i.test(
      rest,
    )
  )
    return null;
  return SOLID_COLOURS[named[1]!.toLowerCase()] ?? null;
}

/** An asset that needs a picture found or generated (images and drawn graphics — not editor text, audio, video or a plain-colour background). */
export function needsImage(
  asset: Pick<RequiredAsset, "type" | "text"> &
    Partial<Pick<RequiredAsset, "layer" | "description">>,
): boolean {
  if (
    asset.layer !== undefined &&
    asset.description !== undefined &&
    solidBackdropColor({
      type: asset.type,
      layer: asset.layer,
      description: asset.description,
    })
  )
    return false;
  return (
    (asset.type === "image" || asset.type === "graphic") && !isEditorText(asset)
  );
}

/** One character appearing in a scene: who (consistent across scenes) and what they're doing here. */
export interface SceneCharacter {
  name: string;
  action: string;
}

export interface ScriptScene {
  /** Permanent id (assigned by the server when the scenes are saved); stays the same when scenes are renumbered. */
  id: string;
  /** 1-based screen order. */
  index: number;
  content: string;
  /**
   * The exact words spoken aloud in this scene (narration/dialogue, no visual
   * notes) — the voiceover is synthesized from it word for word. Consecutive
   * scenes' narration joined in order reproduces the script's spoken text.
   * Absent on versions analyzed before this field existed (see "extract narration").
   */
  narration?: string;
  /** How this scene's shots were planned to animate people (`shared/puppet.ts`); absent: "frames". */
  characterStyle?: CharacterStyle;
  visualDescription: string;
  estimatedDurationSec: number;
  narrativeRole: SceneNarrativeRole;
  /** The image video's suggested framing. A code video's scene has none: its shots are framed at the storyboard (cinecode). */
  shotSize?: ShotSize;
  cameraMovement?: CameraMovement;
  /** A code video's time of day (cinecode's eight), the light its place is painted in. */
  time?: SceneTime;
  heroMoment: boolean;
  /**
   * Background music under this scene, as the script plans it (most scenes have none; consecutive scenes
   * with music are one stretch). Absent on versions analyzed before this field existed — the edit then
   * lets AI decide where music is needed.
   */
  music?: SceneMusic;
  /** Where it happens and how that place sounds ("văn phòng, máy lạnh, gõ phím xa"); "" = abstract, no ambience. Planned at the scene step. */
  place?: string;
  /** A bed under the whole scene: a tension drone, ticking for a deadline, or none (most scenes). Planned at the scene step. */
  bed?: SceneBed;
  /** How to read it: pauses before the punchline, deadpan, slower for a disclaimer, words to stress. "" = nothing special. */
  voiceDirection?: string;
  /**
   * How the voice reads it: mood (→ the voice's mood variant and its liveliness), pace, and laugh/sigh/throat-clear cues
   * placed in the words (`shared/voice-delivery.ts`). Planned when the scene is first read aloud (`voiceover.planDelivery`);
   * absent before.
   */
  voice?: SceneVoice;
  /** Absent on versions analyzed before this field existed. */
  characters?: SceneCharacter[];
  /** The scene broken into shots like film coverage; absent on older analyses (one shot = the scene's own framing). */
  shots?: SceneShot[];
  requiredAssets: RequiredAsset[];
}

/** How a shot joins the one before it (the transitions guide, `.claude/skills/capcut-editing/transitions.md`). */
export type ShotTransitionType =
  | "cut"
  | "jumpCut"
  | "cutaway"
  | "matchCut"
  | "cutOnAction"
  | "smashCut"
  | "pushIn"
  | "crashZoom"
  | "whipPan"
  | "dissolve"
  | "morph"
  | "fadeBlack"
  | "maskWipe"
  | "paperWipe";

export interface ShotTransition {
  type: ShotTransitionType;
  /** What matches across the cut (shape and place, direction of movement, camera speed); "" when none is needed. */
  link: string;
  /** What the transition says (time passing, a comparison, a new chapter…). */
  reason: string;
}

/** One sound of a shot: what makes it, what it's for, its material, size and feeling, and the words it lands on. */
export interface PlannedSound {
  /** The words of the narration it lands on (2–5, verbatim); "" = the shot's start. */
  cue: string;
  /** What makes the sound ("điện thoại rung trên bàn", "tờ giấy lật"). */
  what: string;
  /** Its job: thông báo, chạm UI, xuất hiện, di chuyển, va chạm, vẽ, chuyển cảnh, phản ứng, kết luận, hài. */
  fn: string;
  /** giấy, bút chì, kỹ thuật số, vải, gỗ, thuỷ tinh, không khí… */
  material: string;
  size: "small" | "medium" | "big";
  /** tích cực, trung tính, cảnh báo, tiêu cực, ngượng, hài, nghiêm túc… */
  emotion: string;
}

export type SceneBed = "none" | "tension" | "ticking";

/** Whether background music plays under a scene, and what it's for. */
export interface SceneMusic {
  use: boolean;
  /** The music's mood in a few words ("buồn, trầm lắng"); empty when none. */
  mood: string;
  /** Why the stretch needs music: what the viewer should feel. Empty when none. */
  reason: string;
}

export interface ScriptResources {
  shotCount: number;
  voiceover: string;
  music: string;
  images: string[];
  notes: string;
}

/** Where a script version came from. */
export type ScriptSourceType =
  "youtube" | "import" | "document" | "template" | "idea";

/**
 * Saves hand-edited script text outside of fetch/write/analyze (auto-save, or
 * the manual save). Updates `versionId` in place if it's still a "draft";
 * otherwise (no id, or the version is already "analyzed") a new draft is
 * created instead, so an edit never rewrites an analyzed version's text out
 * from under its scenes.
 */
export interface ScriptSaveTextRequest {
  videoId: string;
  scriptText: string;
  versionId?: string;
}

export interface ScriptAnalyzeRequest {
  scriptText: string;
  sourceType?: ScriptSourceType;
  sourceUrl?: string;
  styleTemplateId?: string;
  /** A type "editing" skill applied to this analysis, independent of styleTemplateId. */
  editingStyleTemplateId?: string;
  frames?: string[];
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  videoId?: string;
  /** Recorded on the saved version for comparison; analyze itself infers output language from scriptText. */
  language?: "vi" | "en";
}

export interface ScriptStyle {
  genre: string;
  styleTags: string[];
  toneDescription: string;
}

/** A character of the script, with a locked appearance reused in every scene's image-gen prompt where they appear — even one that only appears once, so its one image still gets a specific, consistent look instead of an unguided guess. */
export interface RecurringCharacter {
  name: string;
  appearance: string;
  /** A user-uploaded reference photo/drawing of this character (own file, kind "character-reference"); its look is described into that character's image prompts, taking priority over `appearance` text. */
  appearanceImageFileId?: string;
}

/** A recurring object/prop (weapon, brand logo, vehicle, signature item...) with a locked look, same idea as `RecurringCharacter` but for things instead of people. */
export interface RecurringObject {
  name: string;
  appearance: string;
  /** A user-uploaded reference photo/drawing of this object (own file, kind "character-reference"); its look is described into that object's image prompts, taking priority over `appearance` text. */
  appearanceImageFileId?: string;
}

export interface ScriptAnalyzeResult {
  scenes: ScriptScene[];
  resources: ScriptResources;
  style: ScriptStyle;
}

export interface ScriptAnalyzeResponse extends ScriptAnalyzeResult {
  versionId: string;
  /** Absent for responses that don't compute a roster (e.g. "write from template"). */
  characterRoster?: RecurringCharacter[];
  objectRoster?: RecurringObject[];
}

/**
 * What a script's pictures can share, read once from the whole breakdown before its shots are planned: each
 * place's background (drawn once, without people, from a few camera angles) and each character's repeatable
 * sprites (talking, blinking, looking at a phone…) with the scenes they serve. Reuse saves image generations;
 * the limits keep it from turning into the same picture over and over.
 */
export interface VisualPlan {
  locations: {
    name: string;
    /** The background without people: fixed objects, light, time of day — reused word for word. */
    description: string;
    /** Camera angles to alternate between (2–3 for a place seen often). */
    angles: string[];
    scenes: number[];
  }[];
  sprites: {
    character: string;
    /** Pose, framing and angle ("ngồi trên giường, trung cảnh, ngang tầm mắt"). */
    pose: string;
    /** The repeatable motion ("nói", "chớp mắt", "nhìn điện thoại"). */
    motion: string;
    scenes: number[];
  }[];
  notes: string;
  /** Places whose wide/medium backgrounds are real photos (the "nền ảnh thật" switch); kept across planning batches. */
  realPlaces?: string[];
  /** Small items (description keys of their drawn pictures) that are real photos (the "item ảnh thật" switch). */
  realItems?: string[];
  /** Details of the project's setting document picked for each place (`script.pickSettingDetails`), once per breakdown. */
  setting?: {
    /** The document id + a hash of its text: another document or an edited one is picked again. */
    key: string;
    title: string;
    places: SettingPlace[];
  };
}

/** One place of a video and what its setting brings to it ("quán lẩu": ghế nhựa lùn, giấy ăn trong cốc…). */
export interface SettingPlace {
  place: string;
  scenes: number[];
  /** Things to draw in its backgrounds, words of the setting document. */
  details: string[];
  /** What the place sounds like, for its ambience. */
  sounds: string[];
}

/** Plans the shots and pictures of a few scenes (the prompt step does this before writing their prompts). */
/** POST /api/script/plan-ambience: ambient sprites for the backgrounds of a range of scenes (shots kept). */
export interface ScriptPlanAmbienceRequest {
  videoId: string;
  versionId: string;
  fromScene: number;
  toScene: number;
}

export interface ScriptPlanAmbienceResponse {
  version: ScriptAnalysisRecord | null;
  added: number;
}

export interface ScriptPlanShotsRequest {
  videoId: string;
  versionId: string;
  fromScene: number;
  toScene: number;
  /** Plan again from scratch, ignoring the scenes' current shots and pictures ("Lên shot lại theo luật mới"). */
  fresh?: boolean;
  /** Read the whole breakdown again for the shared pictures (the first batch of a re-plan). */
  rebuildShared?: boolean;
  /** A redo asked from the box of problems: planned on Sonnet (cheaper) instead of Opus. */
  lightModel?: boolean;
  /** How people are animated in the shots of this call; absent: what each scene already has ("frames" for a new one). */
  characterStyle?: CharacterStyle;
}

/** POST /api/script/plan-shared: the pictures shared across a breakdown + the setting details, made before its ranges. */
export interface ScriptPlanSharedRequest {
  videoId: string;
  versionId: string;
  /** Read the whole breakdown again (a re-plan from scratch). */
  rebuild?: boolean;
}

export interface ScriptPlanShotsResponse {
  version: ScriptAnalysisRecord;
  /** Scenes planned in this call. */
  planned: number[];
  /** Scenes planned a second time because a check failed (a sprite sheet drew the whole background). */
  redone: number[];
}

/** POST /api/assets/real-background/find: finds (and picks) a real photo for one real background. */
export interface RealBackgroundFindRequest {
  videoId: string;
  /** Any asset of the background (it is found for every scene that shows it). */
  assetId: string;
}

export interface RealBackgroundFindResponse {
  found: boolean;
  /** Candidates downloaded and checked. */
  tried: number;
  width?: number;
  height?: number;
  /** The photo picked (a library item). */
  candidate?: AssetCandidate;
  /** Why none passed (not found, too small, wrong shape…). */
  reason?: string;
}

/** Applies the video's "nền ảnh thật" switch (already saved on the video) to the scenes planned so far. */
export interface RealBackgroundsApplyRequest {
  videoId: string;
  versionId: string;
}

export interface RealBackgroundsApplyResponse {
  version: ScriptAnalysisRecord;
  enabled: boolean;
  /** The share aimed at, in percent. */
  percent: number;
  /** The places whose wide/medium backgrounds are real photos now. */
  places: string[];
  /** Distinct backgrounds that are real photos, and all distinct backgrounds planned. */
  realPictures: number;
  totalPictures: number;
  /** Places that qualify but stay drawn because a drawn picture of theirs is already made. */
  skippedWithPictures: string[];
  /** Picked photos dropped because their background or item is drawn again (switch off). */
  clearedPicks: number;
  /** The "item ảnh thật" switch: on or off, its percentage, items that are real photos now, all items planned. */
  itemsEnabled: boolean;
  itemPercent: number;
  realItems: number;
  totalItems: number;
  /** Items that qualify but stay drawn because a drawn picture of theirs is already made. */
  itemsSkippedWithPictures: number;
}

/** Turns one picture (and every slot that reuses the same one) into a real photo or an AI-made picture, by the user's hand. */
export interface AssetSourceSwapRequest {
  videoId: string;
  versionId: string;
  assetId: string;
  to: "real" | "drawn";
}

export interface AssetSourceSwapResponse {
  version: ScriptAnalysisRecord;
  /** The assets whose source changed (their picked picture was dropped: a drawn one isn't a real photo's pick). */
  changedIds: string[];
}

export interface ScriptAnalysisRecord {
  id: string;
  createdAt: string;
  sourceType: ScriptSourceType;
  sourceUrl?: string;
  scriptText: string;
  frames: string[];
  kind: "draft" | "analyzed";
  scenes: ScriptScene[];
  resources: ScriptResources;
  style?: ScriptStyle;
  /** Absent on versions saved before this field existed. */
  characterRoster?: RecurringCharacter[];
  /** Absent on versions saved before this field existed. */
  objectRoster?: RecurringObject[];
  /** Shared backgrounds and sprites for the shot planning (absent until the first shots are planned). */
  visualPlan?: VisualPlan;
  videoId?: string;
  /** Reviewed (and possibly edited) by the user; usable as a few-shot example. */
  approved?: boolean;
  /** Source "template": the analyzed version this script was modelled on. */
  templateSourceId?: string;
  /** The skill selected when writing/analyzing this version, if any — restored on reload. */
  styleTemplateId?: string;
  /** The type "editing" skill selected when analyzing this version, if any — restored on reload. */
  editingStyleTemplateId?: string;
  /** The AI provider/model/script language used to produce this version — recorded for comparing versions, not read back into any form. */
  provider?: "openai" | "claude";
  model?: string;
  language?: "vi" | "en";
  userId?: string;
  ownerEmail?: string;
}

/** A light row for list/dashboard views: no script text, frames, scenes or resources. */
export interface ScriptAnalysisListItem {
  id: string;
  createdAt: string;
  sourceType: ScriptSourceType;
  sourceUrl?: string;
  kind: "draft" | "analyzed";
  sceneCount: number;
  videoId?: string;
  ownerEmail?: string;
}

/** A light view of a version, for pickers (no frames). */
export interface ScriptAnalysisSummary {
  id: string;
  createdAt: string;
  sourceType: ScriptSourceType;
  sourceUrl?: string;
  scriptExcerpt: string;
  sceneCount: number;
  genre?: string;
  videoId?: string;
  videoName?: string;
  approved: boolean;
}

/** Save the (possibly edited) scenes of a version as a new approved version. */
export interface ScriptApproveRequest {
  versionId: string;
  scenes: ScriptScene[];
  resources: ScriptResources;
  style: ScriptStyle;
  /** Hand-edited roster (e.g. filled-in appearance detail); omitted keeps the base version's roster as-is. */
  characterRoster?: RecurringCharacter[];
  objectRoster?: RecurringObject[];
}

/**
 * Fills in `narration` for an analyzed version's scenes from its script text,
 * in place — same scenes, ids and picks (for versions analyzed before
 * narration existed, or after the narration drifted from the script).
 */
export interface ScriptNarrationRequest {
  versionId: string;
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
}

export type DocumentTargetType = "skill" | "project";

export interface DocumentLink {
  targetType: DocumentTargetType;
  targetId: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  mime: string;
  charCount: number;
  fileId?: string;
  createdAt: string;
  ownerEmail?: string;
  /** Skills/projects the document is attached to (only on list responses). */
  links?: DocumentLink[];
}

/** Replace the documents attached to a skill or project. */
export interface DocumentLinksRequest extends DocumentLink {
  documentIds: string[];
}

/** Script source "template": a new script + scenes modelled on an analyzed version. */
export interface ScriptFromTemplateRequest {
  /** The analyzed version whose structure, pacing and voice to reuse. */
  templateVersionId: string;
  /** The new video's topic. */
  topic: string;
  /** Optional facts to draw the new content from. */
  documentIds?: string[];
  /** Defaults to the template's total duration. */
  targetDurationSec?: number;
  language?: "vi" | "en";
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  styleTemplateId?: string;
  videoId?: string;
}

export interface ScriptFromTemplateResponse extends ScriptAnalyzeResponse {
  scriptText: string;
}

/** Script source "document": AI writes a script from reference documents. */
export interface ScriptFromDocumentRequest {
  documentIds: string[];
  /** What the video should be about / the angle to take (optional). */
  brief?: string;
  targetDurationSec?: number;
  language?: "vi" | "en";
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  /** Skill whose style and instructions the script should follow. */
  styleTemplateId?: string;
  videoId?: string;
}

/** Script source "idea": AI writes a script straight from a free-text idea, no source material. */
export interface ScriptFromIdeaRequest {
  idea: string;
  targetDurationSec?: number;
  language?: "vi" | "en";
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  /** Skill whose style and instructions the script should follow. */
  styleTemplateId?: string;
  videoId?: string;
}

// ---------- AI training (skills learned from videos, documents, …) ----------

/**
 * Kinds of material a skill can be trained on — the same three ways the Script
 * step gets a script: from a video link, an uploaded video, or documents. Each
 * kind is one training source on the server (`server/modules/training/sources/`);
 * adding a kind adds a value here.
 */
export type TrainingSourceKind = "link" | "upload" | "document" | "image";

/** A piece of material picked for training, by kind and id (a video id, a document id…). */
export interface TrainingSourceRef {
  kind: TrainingSourceKind;
  id: string;
}

/** Something the user can pick to train on, as listed by its source. */
export interface TrainingCandidate extends TrainingSourceRef {
  title: string;
  /** Where it lives, used to group the list (e.g. "Project › Category"). */
  group: string;
  excerpt: string;
  charCount: number;
  /** Extra state worth showing, e.g. "approved" / "analyzed" for a script. */
  badges: string[];
  /** The project video this belongs to, if any (lets the studio pre-pick it). */
  videoId?: string;
  /** Image sources only: a thumbnail, shown instead of a text excerpt. */
  previewUrl?: string;
}

/** Every source kind with its candidates and how many one run may use. */
export interface TrainingSourceList {
  kind: TrainingSourceKind;
  max: number;
  candidates: TrainingCandidate[];
}

/**
 * One run of the AI-training page: learn into a new skill, or refine an existing
 * one. Training is cumulative: refining re-reads everything the skill learned
 * before plus `sources`, and merges it with the current guide.
 */
export interface SkillTrainingRequest {
  /** Refine this skill; omitted → create a new one. */
  skillId?: string;
  /** New skill's name (the AI suggests one when empty). Ignored when refining. */
  name?: string;
  /** New skill only: "script" or "image" (an existing skill's own type always wins). Omitted → "script". */
  type?: SkillType;
  /** Material added in this run (on top of what the skill already learned from). */
  sources: TrainingSourceRef[];
  /** Previously learned sources to drop from the skill from now on. */
  removeSources?: TrainingSourceRef[];
  /** Also attach attachable sources (documents) to the skill, for script writing to consult. */
  attachToSkill?: boolean;
  provider?: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  /** Saved with the version, e.g. "added the March videos". */
  note?: string;
}

/** The skill fields a version captures (enough to restore it). */
export interface SkillSnapshot {
  name: string;
  description: string;
  type: SkillType;
  genre: string;
  styleTags: string[];
  toneDescription: string;
  instructions: string;
  graphicsStyle: string;
  editingStyle: string;
  pacing: { avgShotLengthSec: number; cutsPerMinute: number };
  resourceInventory: Record<string, unknown>;
  /** Absent on snapshots taken before skills had a genre/format. */
  videoGenre?: VideoGenre;
  videoFormat?: VideoFormat;
}

/** "train": a training run; "restore": an older version brought back; "snapshot": the skill before its first training. */
export type SkillVersionKind = "train" | "restore" | "snapshot";

export interface SkillVersion {
  id: string;
  skillId: string;
  /** 1, 2, 3… per skill. */
  version: number;
  kind: SkillVersionKind;
  note: string;
  createdAt: string;
  snapshot: SkillSnapshot;
  /**
   * Everything the skill had learned from after this run (cumulative); `added`
   * marks what this run added. `label` is null when the item was deleted since.
   */
  sources: SkillVersionSource[];
  provider?: string;
  model?: string;
}

export interface SkillVersionSource extends TrainingSourceRef {
  label: string | null;
  added?: boolean;
}

export interface SkillTrainingResult {
  skill: SkillDetail;
  version: SkillVersion;
}

/**
 * What a change to the image-prompt lessons came from: a wrong image/prompt
 * the user reported, a prompt they fixed by hand, or an older version restored.
 */
export type PromptLessonSource =
  | {
      kind: "report";
      description: string;
      prompt: string;
      reason: string;
      withImage: boolean;
    }
  | { kind: "edit"; description: string; prompt: string; editedPrompt: string }
  | { kind: "restore"; fromVersionId: string };

/** One state of the lessons the image-prompt writer follows (full snapshot; newest = current). */
export interface PromptLessonVersion {
  id: string;
  /** 1, 2, 3… */
  version: number;
  lessons: string[];
  /** What this change did, in the AI's words. */
  summary: string;
  source: PromptLessonSource;
  createdAt: string;
}

/** Teach the image-prompt writer from one case: a reported mistake (`reason`) or a hand fix (`editedPrompt`). */
export interface PromptLessonLearnRequest {
  description: string;
  sceneContext?: string;
  /** The prompt the AI wrote. */
  prompt: string;
  /** Report: what's wrong with it / the image it made. */
  reason?: string;
  /** Edit: the prompt as the user fixed it. */
  editedPrompt?: string;
  /** The image that came out wrong (a stored file), for the AI to look at. */
  imageFileId?: string;
  /** Save straight away (a report) instead of only proposing (a hand edit, confirmed by the user). */
  apply: boolean;
  provider: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
}

export interface PromptLessonLearnResponse {
  /** False when the case teaches nothing general — the lessons stay as they were. */
  changed: boolean;
  /** The full updated list. */
  lessons: string[];
  summary: string;
  /** The rules this case added or rewrote. */
  newLessons: string[];
  /** Set when `apply` saved it. */
  version?: PromptLessonVersion;
}

export interface PromptLessonSaveRequest {
  lessons: string[];
  summary: string;
  source: PromptLessonSource;
}

/** A prompt written or fixed by hand for one required asset of a video. */
export interface AssetPromptSaveRequest {
  videoId: string;
  description: string;
  prompt: string;
  frameRatio?: FrameRatio;
  layer?: ImageLayer;
}

/** An uploaded training image, saved to the library of a user's image-skill training material. */
export interface TrainingImageSummary {
  id: string;
  title: string;
  fileId: string;
}

export interface DocumentRecord extends DocumentSummary {
  textContent: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  createdAt: string;
}

export interface AuthRegisterRequest {
  email: string;
  name: string;
  password: string;
}

export interface AuthLoginRequest {
  email: string;
  password: string;
  remember: boolean;
}

export interface LogEntry {
  time: string;
  level: "info" | "warn" | "error";
  message: string;
  [key: string]: unknown;
}

export interface LogsResult {
  dates: string[];
  entries: LogEntry[];
}

/** A portable snapshot of one account's own data, for moving between machines. */
export interface DataExportBundle {
  version: 1;
  exportedAt: string;
  projects: Project[];
  categories: Category[];
  videos: Video[];
  scriptAnalyses: ScriptAnalysisRecord[];
  styleTemplates: StyleTemplate[];
  /** Step 2 picks (which candidate was chosen for each scene's required asset). Image files themselves aren't backed up. */
  sceneResources: SceneResource[];
  /** Step 2's cached written prompts, with the video they belong to (not on `AssetPromptRecord` itself). */
  assetPrompts: (AssetPromptRecord & { videoId: string })[];
  settings: {
    openaiApiKey?: string;
    anthropicApiKeys?: NamedApiKey[];
    mcpEnabled?: boolean;
  };
}

export interface DataImportResult {
  projects: number;
  categories: number;
  videos: number;
  scriptAnalyses: number;
  styleTemplates: number;
  sceneResources: number;
  assetPrompts: number;
  anthropicKeys: number;
  openaiKeyImported: boolean;
  /** Categories whose project wasn't in the backup, put into a recovery project. */
  recoveredCategories?: number;
  /** Videos whose category wasn't in the backup, put into the recovery project. */
  recoveredVideos?: number;
  /** Skill reference images the backup only names (image files aren't backed up). */
  missingReferenceImages?: number;
  /** Bundle records already imported in an earlier run (matched by their original id) — skipped instead of creating a duplicate. */
  skippedDuplicates?: number;
}

export type TrashItemType = "project" | "category" | "video";

/** A soft-deleted project, category or video, as the Trash page lists it. */
export interface TrashItem {
  type: TrashItemType;
  id: string;
  name: string;
  deletedAt: string;
  ownerEmail?: string;
  /** Breadcrumb for context: the project's name for a category, "project / category" for a video. */
  parentLabel?: string;
}

/** What a trash purge actually removed — a project/category cascades into everything under it. */
export interface TrashPurgeResult {
  projects: number;
  categories: number;
  videos: number;
  scriptAnalyses: number;
  sceneResources: number;
  assetPrompts: number;
}

/** UI text in every supported locale (keep in sync with src/i18n/routing.ts). */
export interface LocalizedText {
  en: string;
  vi: string;
}

export type PromptScope = "global" | "user";

export interface PromptOverride {
  scope: PromptScope;
  taskKey: string;
  slot: string;
  content: string;
  updatedAt: string;
}

/** One editable prompt of an AI task, as listed in Settings → Prompts. */
export interface PromptSlotInfo {
  key: string;
  label: LocalizedText;
  description?: LocalizedText;
  defaultContent: string;
  userOverride?: string;
  globalOverride?: string;
}

/** An AI task (one model call in a Video Studio step) and its editable prompts. */
export interface PromptTaskInfo {
  key: string;
  module: string;
  /** Sub-section of the step that runs the task (script source key, "analyze"...). */
  group?: string;
  label: LocalizedText;
  description: LocalizedText;
  prompts: PromptSlotInfo[];
}

export type StoredFileKind =
  | "document"
  | "asset"
  | "skill-attachment"
  | "character-reference"
  | "voice-sample"
  | "voiceover"
  | "threads-image"
  | "threads-card"
  | "product-image"
  | "threads-video";

export interface StoredFile {
  id: string;
  userId: string;
  kind: StoredFileKind;
  originalName: string;
  mime: string;
  size: number;
  sha256: string;
  createdAt: string;
}

/** Only one local engine (VieNeu-TTS) today; the field exists so a profile keeps working if another is added later. */
export type VoiceEngine = "local";

/** A reusable voice for the TTS sidecar — either cloned from a sample, or one of VieNeu-TTS's built-in voices. */
export interface VoiceProfile {
  id: string;
  name: string;
  engine: VoiceEngine;
  /** Cloned from this sample. Exactly one of this or `presetVoiceId` is set. */
  sampleFileId?: string;
  /** One of VieNeu-TTS's 25 built-in voices (see `vieneu-presets.ts`) — no sample, ready instantly. */
  presetVoiceId?: string;
  createdAt: string;
  /** The catalog preset (see `VoicePreset`) this was installed from, if any. */
  presetId?: string;
  /** Starred by the user: listed first. */
  favorite?: boolean;
  /** Another of the user's voices to read lines of a mood with (a sample recorded in that mood); absent = this voice. */
  moodVoices?: Partial<Record<VoiceMood, string>>;
}

export interface VoicePreviewRequest {
  /** The line; `[cười]`, `[thở dài]`, `[hắng giọng]` written in it are heard as the sound. */
  text: string;
  /** Read as a line of this mood (the voice set for it, its liveliness). */
  mood?: VoiceMood;
}

/** One scene of a video's narration, read aloud (Voiceover). */
export interface VoiceoverLine {
  sceneIndex: number;
  voiceProfileId: string;
  /** Hash of the narration text it was read from — a changed text means it's stale. */
  textHash: string;
  fileId: string;
  durationMs: number;
}

/** Read a video's narration aloud in a voice — all scenes, or a range. */
export interface NarrationRequest {
  voiceProfileId: string;
  fromScene?: number;
  toScene?: number;
  /** Read every scene again, even unchanged ones (e.g. after the audio processing changed). */
  force?: boolean;
}

export interface NarrationResult {
  /** Scenes read aloud now. */
  generated: number[];
  /** Scenes whose text and voice hadn't changed (audio kept). */
  kept: number[];
  /** Scenes with no narration text. */
  silent: number[];
  totalMs: number;
}

/**
 * A ready-made voice listed in the catalog (`server/services/voice/presets.ts`,
 * merging VieNeu-TTS's 25 built-in voices with a user-filled manifest of their
 * own sample-based voices) that the user can add to their library with one
 * click — no sample of their own to record.
 */
export interface VoicePreset {
  id: string;
  name: string;
  language: string;
  gender: "male" | "female" | "other";
  description?: string;
  /** Shown so a legally murky voice (most community checkpoints) isn't installed blindly. */
  license?: string;
  /** true = license allows commercial use; false = no; undefined = unclear — verify yourself. */
  commercialOk?: boolean;
  /** Whether the caller already installed this preset (as a `VoiceProfile`). */
  installed: boolean;
  /** Starred by the caller: listed first. */
  favorite?: boolean;
}

/** "link": a web page found by AI research (reference material, not a media file). */
export type ResearchMediaType = "image" | "video" | "audio" | "link";

export type ResearchSourceKind = "stock" | "library" | "ai";

/** A research source as shown in the UI (Settings → API Keys, the research panel). */
export interface ResearchSourceInfo {
  key: string;
  label: string;
  kind: ResearchSourceKind;
  mediaTypes: ResearchMediaType[];
  requiresKey: boolean;
  /** Where to get an API key, when one is required. */
  keyUrl?: string;
  /** Whether the current user has what the source needs (key set, provider key...). */
  available: boolean;
  /** AI sources only: creates new media, vs. finding existing media (web search, stock). */
  generates?: boolean;
}

/** One search hit from a research source. */
export interface AssetCandidate {
  sourceKey: string;
  externalId: string;
  mediaType: ResearchMediaType;
  title: string;
  /** Small image to show in a results grid. */
  previewUrl?: string;
  /** The media itself (full image, playable video file). */
  url: string;
  /** Page on the source site, for attribution / licence details. */
  pageUrl?: string;
  /** Credit line required by the source's licence. */
  attribution?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  /** Extra text (library description, why a web page is relevant...). */
  description?: string;
}

export type LibraryMediaType = "image" | "video" | "audio";

/** A file in the user's internal asset library. */
export interface LibraryAsset {
  id: string;
  fileId: string;
  mediaType: LibraryMediaType;
  name: string;
  /** Folder-like grouping, mainly used for sound effects (e.g. "whooshes"); free-form, unset for most assets. */
  category?: string;
  tags: string[];
  description: string;
  mime: string;
  size: number;
  createdAt: string;
  ownerEmail?: string;
  /** The catalog pack (see `SoundEffectPack`) this was installed from, if any. */
  sourcePackId?: string;
}

/** One category of the system sound library (`<dataDir>/system-sounds`). */
export interface SystemSoundCategory {
  id: string;
  title: string;
  description: string;
  count: number;
}

/** One sound of the system library, previewed via `GET /api/assets/system-sounds/audio?id=`. */
export interface SystemSound {
  /** `<category>:<slug>`; saving it stores a library asset with `sourcePackId` = `system:<id>`. */
  id: string;
  name: string;
  category: string;
  /** Seconds. */
  duration: number;
  tags: string[];
  /** When to use it ("Dùng khi …"): mainly for the AI that picks sounds, music and ambience. */
  use?: string;
  /**
   * What an audio tagger heard in the recording, in words ("chim", "quạt", "xe máy"…), measured, not taken from its
   * name (`scripts/tag-sounds.py`). A place recording plays only where everything heard in it belongs.
   */
  heard?: string[];
}

export interface SystemSoundLibrary {
  license: string;
  categories: SystemSoundCategory[];
  sounds: SystemSound[];
}

/**
 * A ready-made sound-effect pack listed in the catalog
 * (`server/modules/assets/sound-effects/`) that the user can add to their
 * library with one click — a whole category's worth of sounds at once.
 */
export interface SoundEffectPack {
  /** `sfxkit:<category>` or `kenney:<slug>` — also what `POST /sound-packs/:id/install` takes. */
  id: string;
  title: string;
  description?: string;
  /** How many sounds this pack adds. */
  soundCount: number;
  source: "SFX Kit (Wyzowl)" | "Kenney.nl";
  license: string;
  /** Whether the caller already installed this pack (at least one asset with this `sourcePackId`). */
  installed: boolean;
}

/**
 * The asset picked for one required asset of a video, by the asset's id —
 * so a pick follows its asset through renumbering and re-planning, and a
 * version whose assets have other ids simply has no picks yet.
 */
export interface SceneResource {
  id: string;
  videoId: string;
  /** `RequiredAsset.id` */
  assetId: string;
  /** The required asset's description when it was picked (to spot outdated picks). */
  assetDescription: string;
  candidate: AssetCandidate;
  createdAt: string;
}

export interface SceneResourceSelectRequest {
  videoId: string;
  assetId: string;
  assetDescription: string;
  /** null clears the pick. */
  candidate: AssetCandidate | null;
  /** An import's batch: what it replaces is kept so the whole batch can be rolled back. */
  batchId?: string;
}

/** A backup of the picked pictures: made by the app ("picks", light) or a whole-database copy left from before ("full"). */
export interface PickBackupInfo {
  name: string;
  kind: "picks" | "full";
  createdAt: string;
  sizeBytes: number;
  label: string;
}

/** GET /api/assets/backups — the newest 3, and the old full copies a cleanup would delete. */
export interface PickBackupsResponse {
  backups: PickBackupInfo[];
  older: { count: number; sizeBytes: number };
}

/** A picture a backup picked differently from now. */
export interface PickRestoreItem {
  assetId: string;
  sceneIndex: number;
  shotOrder?: number;
  description: string;
  /** The picture now (none: it has no pick) and the one the backup had. */
  currentUrl?: string;
  backupUrl: string;
}

/** POST /api/assets/backups/restore */
export interface PickRestoreRequest {
  videoId: string;
  name: string;
  assetIds: string[];
}

/** One picked picture the AI found wrong against its words, the roster or the character's other pictures. */
export interface PictureCheckItem {
  assetId: string;
  sceneIndex: number;
  shotOrder?: number;
  /** The picture's description, short. */
  description: string;
  imageUrl: string;
  /** What a viewer would see as wrong, one line each. */
  problems: string[];
  /** What the AI saw in the picture. */
  seen?: string;
  /** Small differences from the words a viewer won't notice (not counted). */
  minor?: string[];
  /** When it was last checked (ISO): a prompt written after it already has the fix. */
  checkedAt: string;
  /** Pictures made for it so far, the one picked now included (counted from imports). */
  tries?: number;
  /**
   * Made `DROP_AFTER_TRIES` times or more (counted from imports) and still wrong: better left out (a `layer.drop` edit) than made again
   * (user 24/11/2026). Only for an item over a background — a background itself can't be left out.
   */
  dropAdvised?: true;
  /** The SCENE THUMBNAIL of a shot (`shared/shot-thumbnail.ts`) found wrong itself (its pick is under `assetId`). */
  thumbnail?: true;
}

/** Tries after which a picture still found wrong is offered to be left out instead of made again. */
// Two: made, made again, still wrong — a third try costs credits again for the same miss (user 24/11/2026).
export const DROP_AFTER_TRIES = 2;

/**
 * How many pictures a wrong one has had, and whether to offer leaving it out (user 24/11/2026: "chi tiết nào sửa quá
 * nhiều lần không được thì đề xuất loại bỏ luôn… bỏ item đó"): after `DROP_AFTER_TRIES` tries an item laid over a
 * background is better left out than made again. A background can't be (the shot would have no picture).
 */
export function dropAdvice(
  asset: { layer?: string },
  tries: number,
): { tries?: number; dropAdvised?: true } {
  return {
    ...(tries > 1 ? { tries } : {}),
    ...(tries >= DROP_AFTER_TRIES && asset.layer !== "scene"
      ? { dropAdvised: true as const }
      : {}),
  };
}

/** A character's look as most of their pictures draw it, and how it differs from the roster's words. */
export interface PictureCheckLook {
  name: string;
  reference: string;
  /** A person of the character roster (a prop's look is only noted, never written into the roster from here). */
  character: boolean;
  /** Empty: the roster agrees with the pictures. */
  rosterNote?: string;
  /** The pictures' look in the roster's words, ready to put in the roster (POST /api/assets/picture-check/roster). */
  rosterLook?: string;
  /** The character's reference picture (locked from an approved picture), attached to every prompt pack. */
  referenceUrl?: string;
}

/** POST /api/assets/picture-check/roster — puts the look the pictures draw into the roster. */
export interface PictureCheckRosterRequest {
  videoId: string;
  name: string;
}

/**
 * GET (read ones only) / POST (reads the thumbnails not read yet, AI) /api/assets/thumbnail-readings: each picked scene
 * thumbnail read like a drawing, as one line per layer of its shot — the "order sheet" the pack gives that picture.
 */
export interface ThumbnailReadingsResponse {
  /** Asset id → "Đo từ ảnh cảnh mẫu: …". */
  sheets: Record<string, string>;
}

/** POST /api/assets/thumbnail-readings */
export interface ThumbnailReadingsRequest {
  videoId: string;
  fromScene?: number;
  toScene?: number;
}

/** POST /api/assets/picture-check — checks the picked pictures of these scenes (all when absent). */
export interface PictureCheckRequest {
  videoId: string;
  fromScene?: number;
  toScene?: number;
}

/** GET (stored results) / POST (after checking) /api/assets/picture-check */
export interface PictureCheckResponse {
  items: PictureCheckItem[];
  /** Pictures looked at and found right. */
  okCount: number;
  /** Picked pictures not checked yet, or whose pick or words changed since. */
  unchecked: number;
  /** AI calls made this time (POST; 0 when every result came from an earlier check). */
  calls?: number;
  /** Each character's look across their pictures (from the last look check). */
  looks: PictureCheckLook[];
}

/** One picture in the live picture check. */
export interface PictureCheckLivePicture {
  assetId: string;
  imageUrl: string;
  /** Where it is ("cảnh 3 · shot 2 · nền"). */
  label: string;
  /** The AI's verdict once its scene (or look) is done: right or wrong. */
  ok?: boolean;
}

/**
 * GET /api/assets/picture-check/live — the picture check under way for a video, as the server works (only what it
 * really does: the scenes it sends to the AI, the characters it compares). `active: false` when nothing runs.
 */
export interface PictureCheckLive {
  active: boolean;
  phase: "scenes" | "looks" | "references" | "done";
  /** The scenes whose pictures are looked at this run (the ones already checked with the same words are not). */
  scenes: {
    index: number;
    state: "waiting" | "working" | "done";
    pictures: PictureCheckLivePicture[];
  }[];
  /** The characters whose pictures are laid side by side, as each comparison starts. */
  looks: {
    name: string;
    state: "working" | "done";
    pictures: PictureCheckLivePicture[];
    wrong: number;
  }[];
  wrong: number;
  ok: number;
  elapsedMs: number;
}

/** A batch of picks (one import) that can still be rolled back. */
export interface SelectionBatch {
  batchId: string;
  /** What made it: an import, a re-plan that dropped picks, or a restore from a backup. */
  kind: "import" | "replan" | "restore";
  /** When its first pick was made. */
  at: string;
  /** How many pictures it set. */
  count: number;
}

/** POST /api/assets/selection-batches/rollback */
export interface SelectionBatchRollbackRequest {
  videoId: string;
  batchId: string;
}

/** AI image sources: "square" for a general asset, "portrait"/"landscape" to match a vertical/horizontal video frame. */
export type ImageAspectRatio = "square" | "portrait" | "landscape";

export interface AssetResearchRequest {
  sourceKey: string;
  query: string;
  /** Omitted: any type the source has (the library). */
  mediaType?: ResearchMediaType;
  description?: string;
  sceneContext?: string;
  /** AI image sources: style references (data URLs, up to 10) to describe into the prompt. */
  referenceImages?: string[];
  /** AI image sources: output frame shape. Omitted: square. */
  aspectRatio?: ImageAspectRatio;
  /** AI image sources: the video's frame ratio — takes precedence over `aspectRatio`. */
  frameRatio?: FrameRatio;
  /** AI image sources: a type "image" skill's locked graphics methodology, applied to every scene's generation this session. */
  graphicsStyle?: string;
}

export interface AssetResearchResponse {
  candidates: AssetCandidate[];
  summary?: string;
}

export interface AssetQuerySuggestRequest {
  description: string;
  sceneContext?: string;
  mediaType: ResearchMediaType;
}

export interface AssetQuerySuggestResponse {
  queries: string[];
  /** False when no AI key is set and the description was used as-is. */
  aiUsed: boolean;
}

/**
 * Prepares ready-to-paste image prompts for many required assets at once —
 * deliberately without graphicsStyle/referenceImages, for a skill attached
 * directly in an external AI chat (so style doesn't need restating per item).
 * Dry-run: never generates an image, only rewrites the prompt text.
 */
export interface AssetPromptBatchRequest {
  items: {
    key: string;
    description: string;
    sceneContext?: string;
    /** The scenes the picture is used in: its place's setting details (`VisualPlan.setting`) go with a whole picture. */
    scenes?: number[];
    /** Reference photos (data URLs) of the characters in this request, named so the prompt keeps their actual look. */
    characterImages?: { name: string; image: string }[];
    /** Chosen by the user; omitted lets the AI decide from the description. */
    layer?: ImageLayer;
    /** Where/at what angle it sits in its scene (see `RequiredAsset.placement`). */
    placement?: string;
    /** The shot it's for, described (`describeShotForAi`). */
    shot?: string;
    /** For a background: what gets composited onto it in its shot(s) — never drawn into it. */
    overlays?: string[];
    /** For a cutout/sprite: the background of its shot (description, angle) it is laid onto — drawn to fit it, not by itself. */
    backdrop?: string;
    /** For a cutout/sprite: where it sits on that background's frame (`ngang 57–93%, dọc 30–90%`), so its size and proportion fit. */
    area?: string;
    /** The recurring sets the picture shows (`RequiredAsset.sets`): drawn identical to the set's reference picture. */
    sets?: string[];
    /** The fixed look of each roster character/prop named here: put at the head of the prompt verbatim, not reworded. */
    lockedCharacters?: { name: string; look: string }[];
    /** What was wrong with the last picture of it (the AI's look at the built video): the new prompt fixes it. */
    fixNotes?: string[];
    /** The scene thumbnail of a shot (`shared/shot-thumbnail.ts`): one whole picture of it, drawn before its pictures. */
    thumbnail?: boolean;
    /**
     * A picture of a shot whose scene thumbnail is picked: what the thumbnail shows of it, measured ("Đo từ ảnh cảnh mẫu:
     * cắt ngang hông; …" — `GET /api/assets/thumbnail-readings`): the prompt orders the picture to it.
     */
    orderSheet?: string;
  }[];
  /** The skill's own style paragraph (`styleAnchorOf`): opens every prompt of the batch verbatim. */
  styleAnchor?: string;
  provider: "openai" | "claude";
  model?: string;
  effort?: "low" | "medium" | "high";
  /** When set, each prompt is saved to this video as soon as it's written (see `AssetPromptRecord`). */
  videoId?: string;
  /** The frame the prompts compose for. */
  frameRatio?: FrameRatio;
}

export interface AssetPromptBatchResponse {
  results: { key: string; prompt: string; count: number; layer: ImageLayer }[];
}

/** A saved AI-written image prompt of one of a video's required assets, matched by its description. */
export interface AssetPromptRecord {
  description: string;
  prompt: string;
  /** The frame it was written for; a prompt for another ratio (or none, older ones) isn't reused. */
  frameRatio?: FrameRatio;
  layer?: ImageLayer;
  updatedAt: string;
}

/** Portable skill file (`.sunbee-skill.json`). */
export interface SunbeeSkillPackage {
  format: "sunbee-skill";
  version: 1;
  exportedAt: string;
  skill: SkillInput;
  examples: {
    scriptText: string;
    sourceType: ScriptSourceType;
    scenes: ScriptScene[];
    resources: ScriptResources;
    style?: ScriptStyle;
  }[];
  documents: { title: string; mime: string; textContent: string }[];
}

export interface SkillImportResult {
  skill: StyleTemplate;
  examples: number;
  documents: number;
  /** Files in an Agent Skill .zip that weren't text and so weren't imported. */
  skippedFiles: string[];
}

/** Where a script being written by the AI stands (`GET /api/script/live`). */
export type ScriptLivePhase =
  "reading" | "thinking" | "writing" | "measuring" | "done";

/** One thing the AI was given to write from (the idea, the skill it follows, documents…). */
export interface ScriptLiveSource {
  kind:
    "idea" | "brief" | "template" | "skill" | "documents" | "length" | "genre";
  /** What it is: the idea's or brief's own words, the skill's name, document titles, minutes asked, the genre's words. */
  detail: string;
}

/** What the length check found in a finished draft (only when a target length was asked for). */
export interface ScriptLiveCheck {
  /** Spoken characters in the draft, and the window the target allows. */
  have: number;
  min: number;
  max: number;
  /** The most that is still kept without writing again (a little over `max`). */
  limit: number;
  /** Set when the run ends after this check: which draft (1, 2, 3) is the one kept. Absent: the next draft is written. */
  keep?: number;
}

/** The live state of a script being written: the text exactly as far as the AI has written it. */
export interface ScriptLive {
  /** False when nothing is being written for this video. */
  active: boolean;
  phase: ScriptLivePhase;
  /** Which try this is: 1, then 2 or 3 when a draft was too short or too long and is written again. */
  attempt: number;
  /** The draft so far (the whole of the current try). */
  text: string;
  /** The draft the last length check turned down, kept on screen while the next try thinks; "" on the first try. */
  previous: string;
  sources: ScriptLiveSource[];
  /** The checks made on earlier tries of this run, in order (the last one is why the current try began). */
  checks: ScriptLiveCheck[];
  /** Milliseconds since the run began. */
  elapsedMs: number;
}

/** Where an analysis of a script into scenes stands (`GET /api/script/analysis-live`). */
export type ScriptAnalysisPhase =
  "reading" | "roster" | "scenes" | "saving" | "done";

/** One passage of the script (a long script is analysed in several, at the same time). */
export interface ScriptAnalysisPassage {
  chars: number;
  /** Its first words. */
  head: string;
  state: "waiting" | "working" | "done";
  /** Scenes seen in its answer so far. */
  sceneCount: number;
}

/** A scene as far as the AI's answer has got (every field is what it wrote; a missing one has not come yet). */
export interface ScriptAnalysisLiveScene {
  /** Which passage it belongs to. */
  passage: number;
  content?: string;
  narration?: string;
  visualDescription?: string;
  durationSec?: number;
  role?: string;
  shotSize?: string;
  characters?: string[];
  /** The AI has moved on to the next scene (or finished), so this one will not change. */
  done: boolean;
}

export interface ScriptAnalysisLiveLook {
  name: string;
  appearance: string;
}

export interface ScriptAnalysisLive {
  active: boolean;
  phase: ScriptAnalysisPhase;
  scriptChars: number;
  passages: ScriptAnalysisPassage[];
  /** The characters and recurring objects found when the whole script was read once; null until then. */
  roster: {
    characters: ScriptAnalysisLiveLook[];
    objects: ScriptAnalysisLiveLook[];
  } | null;
  scenes: ScriptAnalysisLiveScene[];
  elapsedMs: number;
}

/** One title idea of "Đóng gói" (step 1): the title, the click it promises, the AI's score and why. */
export interface PackageTitle {
  title: string;
  /** One line: what the viewer is promised by clicking. */
  promise: string;
  /** 1–10. */
  score: number;
  why: string;
}

/** The thumbnail brief of one picked title: ≤ 3 words never repeating the title's, and how the picture looks. */
export interface PackageThumbnail {
  /** Index into `titles`. */
  titleIndex: number;
  words: string;
  expression: string;
  framing: string;
  background: string;
  contrast: string;
}

/** Does the script's first spoken sentence confirm the top title's promise? */
export interface PackageHookCheck {
  firstLine: string;
  matchesTitle: boolean;
  note: string;
}

/** What `script.package` answers: 10 titles, the best 3, a thumbnail for each, the hook check of the top one. */
export interface PackageResult {
  titles: PackageTitle[];
  /** Indices into `titles`, best first. */
  picked: number[];
  thumbnails: PackageThumbnail[];
  hookCheck: PackageHookCheck;
}

/** The latest packaging of a video (a re-run replaces it). */
export interface VideoPackaging extends PackageResult {
  videoId: string;
  /** The script version it was made from. */
  versionId: string;
  createdAt: string;
}

/** What `script.caption` answers: the post text to copy under a video, and its hashtags (each starts with "#"). */
export interface CaptionResult {
  caption: string;
  hashtags: string[];
}

/** The latest caption + hashtags of a video (a re-run replaces it). */
export interface VideoCaption extends CaptionResult {
  videoId: string;
  /** The script version it was written from. */
  versionId: string;
  createdAt: string;
}

/** GET /api/script/captions?videoIds= — the saved captions, and the videos whose caption is being written. */
export interface VideoCaptionsResponse {
  captions: Record<string, VideoCaption>;
  /** Written in the background now (ask again in a few seconds). */
  pending: string[];
}

/** POST /api/script/caption — the live script of the video is read when no version is given. */
export interface ScriptCaptionRequest {
  videoId: string;
  versionId?: string;
  provider?: "openai" | "claude";
}

/** POST /api/script/package */
export interface ScriptPackageRequest {
  videoId: string;
  versionId: string;
  provider?: "openai" | "claude";
}
