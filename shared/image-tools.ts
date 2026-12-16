/**
 * Image tools ("Công cụ ảnh"): an element eraser ("bút xoá") and a background remover for drawn pictures and sprite
 * sheets. One page in the library, and the same editor opened from the studio on a picked picture.
 */

/** Where the picture comes from: a stored file, and (from the studio) the video picture it is picked for. */
export interface ImageToolsTarget {
  /** The file (`/api/files/:id`). */
  fileId: string;
  /** From the studio: the video and the picture (`RequiredAsset.id`) — the saved result is picked for it. */
  videoId?: string;
  assetId?: string;
}

/** A sprite sheet's grid (1×1 for a single picture). */
export interface ImageToolsGrid {
  cols: number;
  rows: number;
}

/** GET /api/image-tools/info — the picture's size and grid. */
export interface ImageToolsInfo {
  width: number;
  height: number;
  grid: ImageToolsGrid;
  /** Frames in use (a sheet's last row may be partly empty). */
  frames: number;
  /** What the picture is meant to show (from the studio). */
  description?: string;
  /**
   * A whole picture (no transparency: a background, a photo): parts are found by SAM from clicks and painted over by
   * LaMa with what is behind. Otherwise (a cutout, a sprite sheet) parts are areas inside outlines, made transparent.
   */
  whole: boolean;
}

/** A spot on a part (and, from the AI, a box around it), in parts of the picture/frame (0–1). */
export interface ImageToolsMark {
  point: [number, number];
  box?: [number, number, number, number];
  /** Spots on neighbours that must stay (SAM steers away from them): a chair beside the mic. */
  keep?: [number, number][];
}

/** POST /api/image-tools/mask — a whole picture: what SAM takes for the marks (lit for the user before erasing). */
export interface ImageToolsMaskRequest extends ImageToolsTarget {
  marks: ImageToolsMark[];
}
export interface ImageToolsMaskResponse {
  /** A PNG the size of the picture, white where the parts are. */
  mask: string;
}

/** POST /api/image-tools/fill — a whole picture: the marked parts removed, what was behind painted in (LaMa). */
export interface ImageToolsFillRequest extends ImageToolsTarget {
  marks: ImageToolsMark[];
}

/** One illogical duplicate the AI found in a shot (the same thing in the background and in a sprite). */
export interface ImageToolsDuplicate {
  sceneIndex: number;
  shotOrder: number;
  /** The thing, in a few words ("micro thu âm"). */
  what: string;
  /** Why it is wrong and why that copy goes. */
  why: string;
  /** Which copy to take out. */
  remove: "background" | "sprite";
  /** The picture to fix (its file) and the slot it is picked for. */
  fileId: string;
  assetId: string;
  imageUrl: string;
  grid: ImageToolsGrid;
  mark: ImageToolsMark;
}

/** POST /api/image-tools/duplicates — the AI looks at each shot's layers for things shown twice. */
export interface ImageToolsDuplicatesRequest {
  videoId: string;
  fromScene?: number;
  toScene?: number;
}
/**
 * GET /api/image-tools/duplicates/live — the duplicates look under way for a video, shot by shot as the server goes
 * (`active: false` when nothing runs). A shot read back from an earlier look is `cached` (no AI call).
 */
export interface ImageToolsDuplicatesLive {
  active: boolean;
  shots: {
    sceneIndex: number;
    shotOrder: number;
    state: "waiting" | "working" | "done";
    cached?: boolean;
    backgroundUrl: string;
    layerUrls: string[];
    /** What was found shown twice in it ("micro"). */
    found: string[];
  }[];
  elapsedMs: number;
}

export interface ImageToolsDuplicatesResponse {
  duplicates: ImageToolsDuplicate[];
  /** Shots looked at (each pair of pictures once, results kept for the same pictures). */
  checked: number;
}

/**
 * POST /api/image-tools/apply — removes the marked parts of one picture (all the proposals for it at once: a background
 * shared by four shots may have a mic and a mouse to go) and saves the result, picked for every slot showing it.
 */
export interface ImageToolsApplyRequest {
  videoId: string;
  assetId: string;
  fileId: string;
  grid: ImageToolsGrid;
  marks: ImageToolsMark[];
  note?: string;
}

/** POST /api/image-tools/regions — one frame split into clickable areas (what one closed outline holds). */
export interface ImageToolsRegionsRequest extends ImageToolsTarget {
  grid: ImageToolsGrid;
  frame: number;
}
export interface ImageToolsRegionsResponse {
  /**
   * A PNG the size of the frame: each pixel's area number in blue (low byte) and green (high byte), alpha 255; a
   * drawn line has alpha 128 (it belongs to the areas on both sides); transparent has alpha 0.
   */
  map: string;
  width: number;
  height: number;
  /** How far (px) from a picked area the lines lit with it reach — its outline, shared with its neighbours. */
  lineReach: number;
  /** Area number → the much smaller areas lying wholly inside its outline (a book's worn corners), picked with it. */
  children: Record<string, number[]>;
}

/** POST /api/image-tools/propose — the AI picks the areas of the parts named. */
export interface ImageToolsProposeRequest extends ImageToolsTarget {
  grid: ImageToolsGrid;
  frame: number;
  /** What to take out ("mẩu bàn dưới tay"). */
  instruction: string;
}
export interface ImageToolsProposeResponse {
  ids: number[];
  /** A whole picture: the AI's marks (SAM finds the parts from them). */
  marks?: ImageToolsMark[];
  /** What it took the parts to be. */
  parts: string[];
  /** What was asked but can't be taken out without drawing again (it lies over the subject), and why. */
  cannot: string[];
}

/** POST /api/image-tools/erase — makes the picked areas transparent in every frame. */
export interface ImageToolsEraseRequest extends ImageToolsTarget {
  grid: ImageToolsGrid;
  frame: number;
  ids: number[];
}

/** POST /api/image-tools/background — makes the plain background transparent. */
export type ImageToolsBackgroundRequest = ImageToolsTarget & {
  /** A photo of a product (a lit, graded backdrop), not a drawing on a flat colour: the subject is cut out by SAM. */
  photo?: boolean;
};

/** A step's result: a new file (the original is never changed). */
export interface ImageToolsResult {
  fileId: string;
  url: string;
  /** Erase: the share of each frame taken out (a batch fix skips a picture where it is suspiciously big). */
  erased?: number[];
}

/** POST /api/image-tools/save — keeps the result in the library and (from the studio) picks it for the picture. */
export interface ImageToolsSaveRequest {
  /** The edited file. */
  fileId: string;
  /** The file it was made from (its name and, in the studio, every slot it is picked for). */
  sourceFileId: string;
  videoId?: string;
  assetId?: string;
  /** What was done, in a few words ("bỏ mẩu bàn"). */
  note?: string;
}
export interface ImageToolsSaveResponse {
  /** The library item. */
  libraryAssetId: string;
  url: string;
  /** Video pictures it is now picked for. */
  picked: number;
}

/**
 * A part named as a surface — a desk, its edge, the floor, a wall, a seat. Never erased by the AI on its own: in a sprite
 * it lies in front of the person (what was behind was never drawn — V4 26/11/2026: seven narrator sprites with their desk
 * strip erased, the hoodie torn), and a desk edge carried by a sprite is set flush on the background's by the builder.
 */
const SURFACE_PART =
  /^(?:(?:dải|mẩu|mảnh|phần|mảng|cạnh|viền)\s+)*(?:mặt bàn|mép bàn|bàn(?!\s+(?:tay|chân|phím|chải))|sàn|nền nhà|tường|ghế|sofa|giường|kệ)(?:\s|$|,)/i;
export const isSurfacePart = (part: string): boolean =>
  SURFACE_PART.test(part.trim());

/** A picked picture that is an AI edit which took out a surface (GET /api/image-tools/surface-edits). */
export interface ImageToolsSurfaceEdit {
  assetId: string;
  sceneIndex: number;
  shotOrder?: number;
  /** The edit picked now. */
  url: string;
  /** The picture it was made from (put back by POST /api/image-tools/revert). */
  sourceUrl: string;
  /** What the edit says it took out. */
  note: string;
}
