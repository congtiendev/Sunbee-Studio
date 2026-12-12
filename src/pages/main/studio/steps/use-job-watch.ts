import { useEffect, useRef } from "react";

/** How often an idle step asks whether a job has started somewhere else (another tab, "Làm phim", the AI queue). */
const IDLE_POLL_MS = 5000;

/**
 * While a step's job is NOT running, asks its status every few seconds (only while the tab is shown): a job started
 * outside this page — another tab, another step, a script — then shows its progress here too. `ask` reads the status
 * and stores it; once it says running, the step's own fast polling takes over.
 */
export function useJobWatch(idle: boolean, ask: () => Promise<unknown>) {
  const asking = useRef(ask);
  useEffect(() => {
    asking.current = ask;
  });
  useEffect(() => {
    if (!idle) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      // A failed look is tried again at the next tick; the step shows its own errors.
      asking.current().catch(() => undefined);
    }, IDLE_POLL_MS);
    return () => clearInterval(timer);
  }, [idle]);
}
