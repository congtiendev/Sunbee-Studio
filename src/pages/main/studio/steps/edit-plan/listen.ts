/** 83500 → "1:23". */
export const clock = (ms: number) => {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** The one sound listened to on its own (not the video playing): module state, touched only by handlers. */
let listening: HTMLAudioElement | null = null;

export function stopListening() {
  listening?.pause();
  listening = null;
}

/**
 * Plays one sound alone from `startMs` into the file, at most `maxMs`, at a clear level; `onEnd` when it stops by
 * itself, `onFail` when it can't be played. Anything listened to before stops.
 */
export function listenTo(url: string, startMs: number, maxMs: number, volume: number, onEnd: () => void, onFail: (reason: string) => void) {
  stopListening();
  const el = new Audio(url);
  el.volume = Math.min(1, Math.max(volume, 0.6));
  el.addEventListener(
    "loadedmetadata",
    () => {
      if (startMs > 0) el.currentTime = startMs / 1000;
    },
    { once: true },
  );
  const timer = window.setTimeout(() => {
    if (listening !== el) return;
    stopListening();
    onEnd();
  }, maxMs);
  el.onended = () => {
    window.clearTimeout(timer);
    if (listening === el) {
      listening = null;
      onEnd();
    }
  };
  // Paused by another sound starting (`lib/sound-focus.ts`): as if it had ended.
  el.onpause = () => {
    if (listening !== el || el.ended) return;
    window.clearTimeout(timer);
    listening = null;
    onEnd();
  };
  listening = el;
  el.play().catch((err: unknown) => {
    window.clearTimeout(timer);
    onFail(err instanceof Error ? err.message : String(err));
  });
}
