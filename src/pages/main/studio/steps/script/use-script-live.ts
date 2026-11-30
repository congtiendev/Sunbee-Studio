import { apiClient } from "@/lib/api-client";
import type { ScriptAnalysisLive, ScriptLive } from "@shared/types";
import { useCallback } from "react";
import { useLivePoll } from "./use-live-poll";

/** The script the AI is writing for this video, as it is written. Null until the run is under way. */
export function useScriptLive(
  videoId: string,
  enabled: boolean,
): ScriptLive | null {
  const read = useCallback(() => apiClient.script.live(videoId), [videoId]);
  return useLivePoll(read, enabled);
}

/** The analysis of this video's script into scenes, as the AI answers. Null until the run is under way. */
export function useAnalysisLive(
  videoId: string,
  enabled: boolean,
): ScriptAnalysisLive | null {
  const read = useCallback(
    () => apiClient.script.analysisLive(videoId),
    [videoId],
  );
  return useLivePoll(read, enabled);
}
