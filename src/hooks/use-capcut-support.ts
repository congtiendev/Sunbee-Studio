import { apiClient } from "@/lib/api-client";
import { useSyncExternalStore } from "react";

/**
 * Whether the server can drive CapCut (it runs on Windows): asked once, kept for the page's life. `null` until the
 * answer is in — show CapCut's controls only on `true`.
 */
let supported: boolean | null = null;
let asking = false;
const listeners = new Set<() => void>();

function ask() {
  if (supported !== null || asking) return;
  asking = true;
  apiClient
    .health()
    .then((health) => {
      supported = health.capcut;
      asking = false;
      listeners.forEach((notify) => notify());
    })
    // The server not up yet (a restart): asked again, so nothing stays hidden until a reload.
    .catch(() => {
      setTimeout(() => {
        asking = false;
        ask();
      }, 3000);
    });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ask();
  return () => {
    listeners.delete(listener);
  };
}

export function useCapcutSupport(): boolean | null {
  return useSyncExternalStore(subscribe, () => supported);
}
