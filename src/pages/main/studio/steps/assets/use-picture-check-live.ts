import { apiClient } from "@/lib/api-client";
import type { PictureCheckLive } from "@shared/types";
import { useCallback } from "react";
import { useLivePoll } from "../script/use-live-poll";

/** The picture check under way for this video, as the server works. Null until the run is under way. */
export function usePictureCheckLive(videoId: string, enabled: boolean): PictureCheckLive | null {
  const read = useCallback(() => apiClient.assets.pictureCheckLive(videoId), [videoId]);
  return useLivePoll(read, enabled);
}

