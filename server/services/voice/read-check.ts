/**
 * A read that went wrong (8/12/2026, the user: "the voice repeats words when I switch voices"): the engine samples,
 * and now and then it loops — a phrase said twice ("mình tự đi, mình tự đi"), a word stuttered ("còn, còn"), even
 * made-up words — and the take is kept, so every switch back to that voice played the broken read again. Such a read
 * holds far more speech than its words need: measured on 80 good reads of one line by the 10 voices, speech (the
 * read's 10 ms windows above −38 dB, `speechSeconds`) took 0.145–0.228 s per syllable; the three looping ones
 * 0.260–0.385. A read over `LOOP_SECONDS_PER_SYLLABLE` is read again (`local-engine.ts`); the cost of a false alarm is
 * one more read.
 */

/** Speech seconds per syllable above which a read is taken for a loop. */
export const LOOP_SECONDS_PER_SYLLABLE = 0.245;

/** Lines shorter than this are not judged (a word or two: their length says nothing). */
const MIN_SYLLABLES = 6;

/** How many syllables the words take to say: one per Vietnamese word, a number by its digits, a sound cue two. */
export function syllablesOf(text: string): number {
  let n = 0;
  for (const word of text.replace(/\[[^\]]*\]/g, " xx xx ").split(/\s+/)) {
    if (!/[\p{L}\p{N}]/u.test(word)) continue;
    const digits = word.replace(/\D/g, "").length;
    n += digits ? Math.max(1, Math.ceil(digits * 1.5)) : 1;
  }
  return n;
}

/** The samples of a WAV file (PCM 16/24/32-bit or float 32), mixed to one channel, and its rate; null if unreadable. */
function samplesOf(wav: Buffer): { rate: number; data: Float32Array } | null {
  if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF") return null;
  let at = 12;
  let format = 0;
  let channels = 1;
  let rate = 0;
  let bits = 16;
  while (at + 8 <= wav.length) {
    const id = wav.toString("ascii", at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt ") {
      format = wav.readUInt16LE(body);
      channels = wav.readUInt16LE(body + 2);
      rate = wav.readUInt32LE(body + 4);
      bits = wav.readUInt16LE(body + 14);
      // WAVE_FORMAT_EXTENSIBLE: the real format is the sub-format's first two bytes.
      if (format === 0xfffe && size >= 26) format = wav.readUInt16LE(body + 24);
    } else if (id === "data" && rate) {
      const bytes = bits / 8;
      const frames = Math.floor(
        Math.min(size, wav.length - body) / (bytes * channels),
      );
      const data = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const p = body + (i * channels + c) * bytes;
          sum +=
            format === 3 && bits === 32
              ? wav.readFloatLE(p)
              : bits === 16
                ? wav.readInt16LE(p) / 32768
                : bits === 24
                  ? wav.readIntLE(p, 3) / 8388608
                  : bits === 32
                    ? wav.readInt32LE(p) / 2147483648
                    : 0;
        }
        data[i] = sum / channels;
      }
      return { rate, data };
    }
    at = body + size + (size % 2);
  }
  return null;
}

/** Seconds of a read that are speech: 10 ms windows louder than −38 dB (as `silencedetect` hears it). */
export function speechSeconds(wav: Buffer): number | null {
  const read = samplesOf(wav);
  if (!read) return null;
  const win = Math.max(1, Math.round(read.rate / 100));
  const floor = 10 ** (-38 / 20);
  let loud = 0;
  for (let i = 0; i + win <= read.data.length; i += win) {
    let sq = 0;
    for (let j = i; j < i + win; j++) sq += read.data[j]! * read.data[j]!;
    if (Math.sqrt(sq / win) > floor) loud++;
  }
  return (loud * win) / read.rate;
}

/** Speech seconds per syllable of a read, or null when the line is too short to judge or the file unreadable. */
export function secondsPerSyllable(wav: Buffer, text: string): number | null {
  const syllables = syllablesOf(text);
  if (syllables < MIN_SYLLABLES) return null;
  const speech = speechSeconds(wav);
  return speech === null ? null : speech / syllables;
}
