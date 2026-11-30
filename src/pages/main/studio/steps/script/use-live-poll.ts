import { useEffect, useState } from "react";

const POLL_MS = 450;

/**
 * Asks the server for a live state (`read`, which must be stable between renders) every moment while `enabled`, and keeps the answer. A run the server
 * still keeps for a few seconds after it ended is not this run's: answers are ignored until one says it is under way,
 * and the last answer stays when the run ends (the page swaps to the saved result by itself).
 */
export function useLivePoll<T extends { active: boolean }>(
  read: () => Promise<T>,
  enabled: boolean,
): T | null {
  const [live, setLive] = useState<T | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let seen = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const next = await read();
        seen ||= next.active;
        if (!stopped && seen) setLive(next);
      } catch {
        // A missed answer is asked again.
      }
      if (!stopped) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      setLive(null);
    };
  }, [read, enabled]);

  return live;
}
