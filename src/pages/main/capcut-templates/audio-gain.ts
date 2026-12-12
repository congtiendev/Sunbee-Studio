// Sounds played on the page at a level above 100% (4/12/2026, the user: "200% and the voice is still quiet"): an
// <audio> element's own volume stops at 1, so each one goes through a Web Audio gain that can go to 2 (as CapCut's
// segment volume does).

/** The template's preview (its video, music and voice lines) plays as one sound (`lib/sound-focus.ts`). */
export const TEMPLATE_SOUND_GROUP = "capcut-template";

let context: AudioContext | null = null;
/** A soft limiter before the speakers: a level past 100% gets louder without clipping. */
let limiter: DynamicsCompressorNode | null = null;
const gains = new WeakMap<HTMLAudioElement, GainNode>();

/** An audio element whose level can go past 100% (`setLevel`). */
export function audioWithGain(url: string): HTMLAudioElement {
  const audio = new Audio(url);
  try {
    context ??= new AudioContext();
    if (!limiter) {
      limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 3;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      limiter.connect(context.destination);
    }
    const gain = context.createGain();
    context.createMediaElementSource(audio).connect(gain).connect(limiter);
    gains.set(audio, gain);
  } catch {
    // No Web Audio: the element's own volume (up to 100%).
  }
  return audio;
}

/** Sets the level (0–2, 1 = as recorded). */
export function setLevel(audio: HTMLAudioElement, level: number) {
  const gain = gains.get(audio);
  if (!gain) {
    audio.volume = Math.min(1, Math.max(0, level));
    return;
  }
  if (gain.gain.value !== level) gain.gain.value = level;
  if (context?.state === "suspended") void context.resume();
}
