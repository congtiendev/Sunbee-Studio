import type { StudioStepKey } from "@shared/video-format";

/** A Video Studio step; each format lists its own (`STUDIO_STEP_KEYS`). */
export type VideoStudioStepKey = StudioStepKey;

export interface VideoStudioStep {
  key: VideoStudioStepKey;
  label: string;
}
