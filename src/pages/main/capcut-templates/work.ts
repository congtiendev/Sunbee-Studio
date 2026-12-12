import { apiClient } from "@/lib/api-client";
import type {
  CapcutTemplate,
  CapcutTemplateWork,
  TemplateVoice,
} from "@shared/capcut-templates";
import { useEffect, useRef, useSyncExternalStore } from "react";

/** The work saved on a template ("Lưu bản nháp"), or an empty one. */
export function savedWork(template: CapcutTemplate): CapcutTemplateWork {
  return {
    photoFileIds: template.draft?.photoFileIds ?? [],
    voice: template.draft?.voice ?? null,
    music: template.draft?.music ?? null,
    cover: template.draft?.cover ?? null,
    ...(template.draft?.texts ? { texts: template.draft.texts } : {}),
  };
}

/**
 * A value as text with its keys sorted and its numbers to whole milliseconds / hundredths: the server keeps a saved
 * work cleaned (its own key order, times rounded), so the same work must read the same however it was built
 * (4/12/2026: "Có thay đổi chưa lưu" stayed after "Lưu").
 */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${k}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  if (typeof value === "number") return String(Math.round(value * 100) / 100);
  return JSON.stringify(value ?? null);
}

/** Two works are the same once empty slots at the end and untouched fields are set aside. */
export function sameWork(a: CapcutTemplateWork, b: CapcutTemplateWork) {
  const ids = (w: CapcutTemplateWork) => {
    const list = [...w.photoFileIds];
    while (list.length && !list[list.length - 1]) list.pop();
    return list.join("|");
  };
  return (
    ids(a) === ids(b) &&
    stable(a.voice ?? null) === stable(b.voice ?? null) &&
    stable(a.music ?? null) === stable(b.music ?? null) &&
    stable(a.cover ?? null) === stable(b.cover ?? null) &&
    stable(a.texts ?? null) === stable(b.texts ?? null)
  );
}

// ---- voice takes for the preview: read once per voice + words, kept as blob URLs while the page is open ----

const takes = new Map<string, string>();
const reading = new Map<string, Promise<string>>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  for (const l of listeners) l();
};

/** How a take is made besides its voice and words: the voice's speed, tone, pauses and reverb. */
export type TakeStyle = Pick<
  TemplateVoice,
  "speed" | "tone" | "pause" | "reverb"
>;

const styleKey = (style: TakeStyle) =>
  `${style.speed ?? 1}|${style.tone ?? "natural"}|${style.pause ?? 1}|${style.reverb ?? ""}`;

export const takeKey = (profileId: string, text: string, style: TakeStyle) =>
  `${profileId}\n${styleKey(style)}\n${text.trim()}`;

/** The take of these words in this voice and style, if read already. */
export const takeUrl = (profileId: string, text: string, style: TakeStyle) =>
  takes.get(takeKey(profileId, text, style)) ?? null;

/**
 * Reads the words in the voice (once; the same words again give the same take): the very take the project gets —
 * in the voice's tone, at its speed, its loudness evened (`POST /api/capcut-templates/voice-take`).
 */
export function readTake(
  profileId: string,
  text: string,
  style: TakeStyle,
  /** "Đọc lại": the kept take is dropped (here and on the server) and the words read anew. */
  fresh = false,
): Promise<string> {
  const key = takeKey(profileId, text, style);
  failed.delete(key);
  const known = takes.get(key);
  if (known && !fresh) return Promise.resolve(known);
  const running = reading.get(key);
  if (running) return running;
  if (known) {
    takes.delete(key);
    URL.revokeObjectURL(known);
  }
  const job = apiClient.capcutTemplates
    .voiceTake(profileId, text.trim(), {
      speed: style.speed,
      tone: style.tone,
      pause: style.pause,
      reverb: style.reverb,
      ...(fresh ? { fresh: true } : {}),
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      takes.set(key, url);
      changed();
      return url;
    })
    .finally(() => {
      reading.delete(key);
      changed();
    });
  reading.set(key, job);
  changed();
  return job;
}

export const isReading = (profileId: string, text: string, style: TakeStyle) =>
  reading.has(takeKey(profileId, text, style));

/** Takes that failed: not asked again by themselves until the words, voice or style change (a new key). */
const failed = new Set<string>();

/**
 * Reads every line of the voice that has no take yet, one after another, a moment after the last change
 * (4/12/2026, the user: "there is a voice, why doesn't it play?"): takes lived only in the page's memory and were
 * read on "Nghe thử", so after a reload — or a new tone, speed, pause, reverb or voice — the lines stayed silent.
 * The server keeps every take, so a line read before comes back at once.
 */
export function useAutoTakes(voice: TemplateVoice | null | undefined) {
  const latest = useRef(voice);
  useEffect(() => {
    latest.current = voice;
  });
  const wanted = voice?.profileId
    ? voice.lines
        .map((l) => l.text.trim())
        .filter(Boolean)
        .map((text) => takeKey(voice.profileId, text, voice))
        .join("\u0000")
    : "";
  useEffect(() => {
    if (!wanted) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      const v = latest.current;
      if (!v?.profileId) return;
      for (const line of v.lines) {
        if (stopped) return;
        const text = line.text.trim();
        const key = text ? takeKey(v.profileId, text, v) : "";
        if (!key || takes.has(key) || failed.has(key)) continue;
        try {
          await readTake(v.profileId, text, v);
        } catch {
          failed.add(key);
          changed();
        }
      }
    }, 600);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [wanted]);
}

/** The take of these words could not be read (the line shows it; "Nghe thử" tries again). */
export const takeFailed = (profileId: string, text: string, style: TakeStyle) =>
  failed.has(takeKey(profileId, text, style));

/** Re-renders when a take is read or starts being read. */
export function useTakes(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
}
