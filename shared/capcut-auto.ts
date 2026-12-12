/**
 * "Tự dựng mẫu" (7/12/2026, the user: "I upload media + music, you build a template from what has been learned,
 * pick a ratio, export the MP4 to the preview"): a CapCut project built from the user's pictures/clips and a song in
 * one of the styles learned from real CapCut templates (`.claude/skills/capcut-editing/template-*.md`).
 */

/** Frame shapes a build can take; the canvas is 1080 on the short side. */
export const AUTO_RATIOS = ["9:16", "16:9", "1:1", "4:5", "3:4"] as const;
export type AutoRatio = (typeof AUTO_RATIOS)[number];

export function canvasOf(ratio: AutoRatio): { width: number; height: number } {
  const [w, h] = ratio.split(":").map(Number) as [number, number];
  return w >= h
    ? { width: Math.round((1080 * w) / h), height: 1080 }
    : { width: 1080, height: Math.round((1080 * h) / w) };
}

/** Kinds of template, so the user can ask for a feel instead of a style. */
export const AUTO_CATEGORIES = ["dreamy", "vlog"] as const;
export type AutoCategory = (typeof AUTO_CATEGORIES)[number];

/** One learned style, as the page lists it. */
export interface AutoStyleInfo {
  id: string;
  category: AutoCategory;
  /** The CapCut template it was learned from. */
  learnedFrom: string;
  /** Pictures it lays well (it still takes any number ≥ 1). */
  photos: { min: number; max: number };
  /** Tempo it was made for (BPM), for the automatic pick. */
  bpm: { min: number; max: number };
}

/** `POST /api/capcut-templates/auto/builds`. */
export interface AutoBuildRequest {
  /** Library files (pictures or clips), in order. */
  mediaFileIds: string[];
  /** A library audio file. */
  musicFileId: string;
  ratio: AutoRatio;
  /** A style id, else the best style of this kind, else the best of all. */
  styleId?: string;
  category?: AutoCategory;
  /** The project's name in CapCut. */
  name?: string;
  /** Words on screen (a title); empty = none. */
  title?: string;
}

export interface AutoBuild {
  id: string;
  name: string;
  styleId: string;
  ratio: AutoRatio;
  mediaCount: number;
  durationMs: number;
  bpm: number;
  /** CapCut's project folder. */
  folderName: string;
  /** The MP4 CapCut exported is there (`GET …/builds/:id/video`). */
  hasVideo: boolean;
  note?: string;
  createdAt: string;
}

export const AUTO_MAX_MEDIA = 40;
export const AUTO_TITLE_MAX = 40;

export function isAutoRatio(value: unknown): value is AutoRatio {
  return typeof value === "string" && (AUTO_RATIOS as readonly string[]).includes(value);
}
export function isAutoCategory(value: unknown): value is AutoCategory {
  return typeof value === "string" && (AUTO_CATEGORIES as readonly string[]).includes(value);
}
