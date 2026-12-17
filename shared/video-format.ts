/**
 * What a video is built from (its FORMAT) and what kind of video it is (its GENRE), both chosen when the
 * video is created. The format decides the pipeline (its studio steps, its scene rules, its edit builder);
 * the genre picks the genre's own skills for writing and editing. Distinct from the free-text `genre` an
 * analysis infers for a script's style.
 */

/**
 * "image": built from still images (drawn scenes, cutouts, sprites). "code": drawn by code in a drawing style
 * (`code-styles.ts`; the style "papercraft" is filmed as pop-up paper in Chrome). "clip": built from short video clips.
 */
export type VideoFormat = "image" | "code" | "clip";

export type VideoGenre =
  "comedy" | "drama" | "storytelling" | "documentary" | "ad" | "sales" | "vlog";

/** A genre in words, as prompts name it ("Thể loại video: hài hước"). */
export const VIDEO_GENRE_WORDS: Record<VideoGenre, string> = {
  comedy: "hài hước",
  drama: "phim truyện",
  storytelling: "kể chuyện",
  documentary: "phim tài liệu",
  ad: "quảng cáo",
  sales: "bán hàng",
  vlog: "vlog",
};

/** Order is the order the pickers show. */
export const VIDEO_FORMATS: readonly VideoFormat[] = ["image", "code", "clip"];

/** Formats a new video can be made in today ("clip" shows as coming soon; "code" needs Chrome on this machine). */
export const ENABLED_VIDEO_FORMATS: readonly VideoFormat[] = ["image", "code"];

export const VIDEO_GENRES: readonly VideoGenre[] = [
  "comedy",
  "drama",
  "storytelling",
  "documentary",
  "ad",
  "sales",
  "vlog",
];

/**
 * The voice a genre reads with by default (a voice-catalog preset id), when the video hasn't picked its own:
 * every comedy video is read by "Adam bựa" (the user's rule, 19/11/2026 — the voice of the original video).
 */
export const GENRE_DEFAULT_VOICE: Partial<Record<VideoGenre, string>> = {
  comedy: "Adam bựa",
};

/**
 * The frame shape a genre starts with, when the video hasn't picked its own: a sales video is a vertical, TikTok-shop
 * video (the user, 17/12/2026: "video bán hàng mặc định chọn 9:16"). Genres not listed keep the app's default.
 */
export const GENRE_DEFAULT_FRAME_RATIO: Partial<Record<VideoGenre, "9:16">> = {
  sales: "9:16",
};

/** A video made before formats existed is an image video. */
export const DEFAULT_VIDEO_FORMAT: VideoFormat = "image";

/**
 * A code video scene's time of day: cinecode's eight (MIT, "Locations and times": "kit + time of day per scene"), the
 * light its world is painted in.
 */
export const SCENE_TIMES = ["dawn", "morning", "noon", "afternoon", "golden", "sunset", "twilight", "night"] as const;
export type SceneTime = (typeof SCENE_TIMES)[number];

export function isVideoFormat(value: unknown): value is VideoFormat {
  return (
    typeof value === "string" &&
    (VIDEO_FORMATS as readonly string[]).includes(value)
  );
}

export function isVideoGenre(value: unknown): value is VideoGenre {
  return (
    typeof value === "string" &&
    (VIDEO_GENRES as readonly string[]).includes(value)
  );
}

/** A Video Studio step (its server module and its frontend folder share the key). */
export type StudioStepKey = "script" | "assets" | "storyboard" | "world" | "film" | "editPlan" | "render";

/**
 * Each format's steps, in order. A code video films its scenes ("world": storyboard, paper worlds, clips) in place of
 * the image video's pictures and edit; "editPlan" then edits the film's sounds and subtitles. Clip will get its own
 * footage step in place of the image assets step.
 */
export const STUDIO_STEP_KEYS: Record<VideoFormat, readonly StudioStepKey[]> = {
  image: ["script", "assets", "editPlan", "render"],
  // "world" shows the drawings, or films the scenes when the style is pop-up paper; "editPlan" ("Dựng") edits the
  // film's sounds and subtitles by hand and "film" shows the MP4.
  code: ["script", "world", "editPlan", "film"],
  clip: ["script", "assets", "editPlan", "render"],
};

/** Every step key of every format (for lists that aren't about one video, e.g. Settings → Prompts). */
export const ALL_STUDIO_STEP_KEYS: readonly StudioStepKey[] = [
  ...new Set(Object.values(STUDIO_STEP_KEYS).flat()),
];
