/** The plan's picture or sound as the editor can load it (served by `GET /api/edit-plan/media`). */
export const mediaUrl = (videoId: string, path: string) =>
  `/api/edit-plan/media?videoId=${encodeURIComponent(videoId)}&path=${encodeURIComponent(path)}`;

let context: AudioContext | null = null;
/** One audio engine for playback and for drawing waveforms (a suspended one can decode too). */
export function audioContext(): AudioContext {
  context ??= new AudioContext();
  return context;
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();
/** A sound of the plan, decoded once (null when it can't be loaded). */
export function loadBuffer(
  videoId: string,
  path: string,
): Promise<AudioBuffer | null> {
  return loadUrlBuffer(mediaUrl(videoId, path));
}

/** Any sound the app serves (a plan's file, a library sound), decoded once (null when it can't be loaded). */
export function loadUrlBuffer(url: string): Promise<AudioBuffer | null> {
  const key = url;
  let known = buffers.get(key);
  if (!known) {
    known = (async () => {
      try {
        const response = await fetch(url, {
          credentials: "include",
        });
        if (!response.ok) return null;
        return await audioContext().decodeAudioData(
          await response.arrayBuffer(),
        );
      } catch {
        return null;
      }
    })();
    buffers.set(key, known);
  }
  return known;
}

/** Waveform resolution: this many peaks per second of sound. */
export const PEAKS_PER_SEC = 100;

/** The loudest sample (0–1) in each 1/`PEAKS_PER_SEC` second of a sound. */
export function peaksOf(buffer: AudioBuffer): Float32Array {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(buffer.sampleRate / PEAKS_PER_SEC));
  const out = new Float32Array(Math.ceil(data.length / step));
  for (let i = 0; i < out.length; i++) {
    let peak = 0;
    const end = Math.min(data.length, (i + 1) * step);
    // (Every 4th sample is enough to see a peak and keeps long music cheap.)
    for (let j = i * step; j < end; j += 4) {
      const v = Math.abs(data[j]!);
      if (v > peak) peak = v;
    }
    out[i] = peak;
  }
  return out;
}
