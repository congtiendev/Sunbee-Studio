import { apiClient } from "@/lib/api-client";
import type { EditBuildProgress } from "@shared/edit-plan";
import { useEffect, useState } from "react";

const NONE: EditBuildProgress = { running: false, percent: 0, label: "" };
/** How often the page asks the server where the build is. */
const POLL_MS = 800;

/** Where the build running now is, asked every moment while `active` (the page is waiting for a build). */
export function useBuildProgress(videoId: string, active: boolean): EditBuildProgress {
  const [progress, setProgress] = useState<EditBuildProgress>(NONE);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const ask = () =>
      apiClient.editPlan
        .buildProgress(videoId)
        .then((next) => {
          // Before the server has started (or after it finished) it answers "not running": keep the last number.
          if (alive && next.running) setProgress((prev) => ({ ...next, percent: Math.max(prev.percent, next.percent) }));
        })
        .catch(() => undefined);
    void ask();
    const timer = window.setInterval(() => void ask(), POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
      // The next build starts from nothing.
      setProgress(NONE);
    };
  }, [videoId, active]);
  return active ? progress : NONE;
}
