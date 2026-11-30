import { apiClient } from "@/lib/api-client";
import type { EditBuildEvent, EditBuildProgress } from "@shared/edit-plan";
import { useEffect, useRef, useState } from "react";

const NONE: EditBuildProgress = { running: false, percent: 0, label: "" };
/** How often the page asks the server where the build is. */
const POLL_MS = 800;

/**
 * Where the build running now is, asked every moment while `active` (the page is waiting for a build) — with every
 * event the build has reported so far (what it did, for the editor view to replay), gathered across the asks.
 */
export function useBuildProgress(videoId: string, active: boolean): EditBuildProgress & { allEvents: EditBuildEvent[] } {
  const [progress, setProgress] = useState<EditBuildProgress>(NONE);
  const [events, setEvents] = useState<EditBuildEvent[]>([]);
  const lastSeq = useRef(0);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    lastSeq.current = 0;
    const ask = () =>
      apiClient.editPlan
        .buildProgress(videoId, lastSeq.current)
        .then((next) => {
          if (!alive) return;
          // Before the server has started (or after it finished) it answers "not running": keep the last number.
          if (next.running) setProgress((prev) => ({ ...next, percent: Math.max(prev.percent, next.percent) }));
          // (Its last events still come after it has finished.)
          const fresh = (next.events ?? []).filter((e) => e.seq > lastSeq.current);
          if (fresh.length) {
            lastSeq.current = fresh.at(-1)!.seq;
            setEvents((prev) => [...prev, ...fresh]);
          }
        })
        .catch(() => undefined);
    void ask();
    const timer = window.setInterval(() => void ask(), POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
      // The next build starts from nothing.
      setProgress(NONE);
      setEvents([]);
    };
  }, [videoId, active]);
  return active ? { ...progress, allEvents: events } : { ...NONE, allEvents: [] };
}
