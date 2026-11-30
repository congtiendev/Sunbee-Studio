import { MP4_RESOLUTIONS, type Mp4Resolution } from "@shared/edit-plan";

const KEY = "sunbee.mp4Resolution";
const DEFAULT: Mp4Resolution = "1080P";

/** The quality last picked for exporting MP4s with CapCut (this browser's choice; 1080P when none). */
export function loadMp4Resolution(): Mp4Resolution {
  try {
    const saved = localStorage.getItem(KEY);
    return (MP4_RESOLUTIONS as readonly string[]).includes(saved ?? "") ? (saved as Mp4Resolution) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function saveMp4Resolution(value: Mp4Resolution): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Remembering it is a convenience only.
  }
}

const REVIEW_KEY = "sunbee.mp4AutoReview";

/** Whether the AI looks at an MP4 as soon as it is exported (this browser's choice; on when none). */
export function loadMp4AutoReview(): boolean {
  try {
    return localStorage.getItem(REVIEW_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveMp4AutoReview(on: boolean): void {
  try {
    localStorage.setItem(REVIEW_KEY, on ? "on" : "off");
  } catch {
    // Remembering it is a convenience only.
  }
}
