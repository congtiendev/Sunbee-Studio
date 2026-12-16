import type { VoiceMood } from "./voice-delivery.js";

/**
 * Tones a voice-over can be read in (4/12/2026, the user: "Lang thang Hưng Yên giữa hư không, / Hương nhãn còn vương má
 * em hồng." needs a heroic, moving read). The expression has to come from the engine's own reading, so a tone works
 * around it, never on the words' sound:
 * - the words are read WHOLE in one go (the engine hears the whole text and links the phrases with its own melody;
 *   phrases read one by one each fell at their end like a list and sounded robotic, 4/12/2026), in the tone's mood
 *   (the voice's mood variant when it has one, Thư viện → Giọng nói) and with more variation (`temperature`);
 * - the rhythm: the pauses the engine made at line breaks, sentence ends and commas are lengthened to the tone's
 *   (a recital slows down by its pauses, not by stretched words). The engine runs over a comma without a silence, or
 *   pauses inside a phrase ("mình… tự kiếm", 8/12/2026: a pause laid there read as a stumble), so it is given the
 *   words with each comma written as "..." (`spokenText`): measured, it then leaves exactly one silence per comma and
 *   none inside the phrases, and reads them as a thought trailing on;
 * - a light touch on the sound: barely slower (`atempo` close to 1), warmth, presence, gentle compression, a smooth
 *   reverb (a decaying impulse, never `aecho`'s repeats), its amount the user's ("Độ vang", `TemplateVoice.reverb`).
 *   No pitch shift: lowering the pitch by resampling moved the voice's formants and sounded robotic (4/12/2026).
 */
export const VOICE_TONES = [
  "natural",
  "story",
  "epic",
  "poem",
  "lively",
  "sad",
] as const;
export type VoiceTone = (typeof VOICE_TONES)[number];

export interface VoiceToneSpec {
  /** The engine's mood (variant voice + liveliness); absent = the voice as it is. */
  mood?: VoiceMood;
  /** The engine's sampling temperature (how much the read varies), over the mood's; absent = the mood's. */
  temperature?: number;
  /** The pauses (ms) after a line/sentence and after a comma, the engine's own lengthened to these; absent = as read. */
  pauses?: { line: number; comma: number };
  /** Speed of the finished take (pitch kept), before the user's own speed; kept near 1 (stretched words sound robotic). */
  tempo: number;
  /** Low warmth / presence boosts (dB) and a gentle compressor (steadier, fuller words). */
  warmthDb: number;
  presenceDb: number;
  compress: boolean;
  /** The space its reverb is (a room's short tail or a hall's long one) and how much of it by default (0–1). */
  space: "room" | "hall";
  reverb: number;
}

export const VOICE_TONE_SPECS: Record<VoiceTone, VoiceToneSpec> = {
  natural: {
    // Short pauses at its marks too (8/12/2026, the user: "the voice doesn't pause at the punctuation").
    pauses: { line: 420, comma: 180 },
    tempo: 1,
    warmthDb: 0,
    presenceDb: 0,
    compress: false,
    space: "room",
    reverb: 0,
  },
  story: {
    mood: "calm",
    temperature: 0.85,
    pauses: { line: 450, comma: 200 },
    tempo: 1,
    warmthDb: 1.5,
    presenceDb: 1,
    compress: true,
    space: "room",
    reverb: 0.15,
  },
  epic: {
    mood: "tense",
    temperature: 0.9,
    pauses: { line: 750, comma: 330 },
    tempo: 0.97,
    warmthDb: 2.5,
    presenceDb: 1.5,
    compress: true,
    space: "hall",
    reverb: 0.3,
  },
  poem: {
    mood: "calm",
    temperature: 0.85,
    pauses: { line: 950, comma: 420 },
    tempo: 0.95,
    warmthDb: 2,
    presenceDb: 0.5,
    compress: true,
    space: "hall",
    reverb: 0.35,
  },
  lively: {
    mood: "excited",
    // Short ones: it stays brisk, but still breathes at its marks (8/12/2026, "every tone").
    pauses: { line: 300, comma: 120 },
    tempo: 1.03,
    warmthDb: 0,
    presenceDb: 1.5,
    compress: true,
    space: "room",
    reverb: 0,
  },
  sad: {
    mood: "sad",
    temperature: 0.8,
    pauses: { line: 650, comma: 280 },
    tempo: 0.96,
    warmthDb: 1.5,
    presenceDb: 0,
    compress: true,
    space: "room",
    reverb: 0.2,
  },
};

/**
 * The words as the engine is given them (8/12/2026, the user: "every tone, the voice module and Threads"): no space
 * before a mark ("đi ." → "đi."), and each comma (semicolon, colon) inside a line written as "..." so the engine pauses
 * there itself and only there. Run on every read by the engine adapter (`local-engine.ts`, after `voiceText`); a mark
 * with no space after it is not a pause ("1,5 triệu", "10:30") and stays.
 */
export function spokenText(text: string, pauses = true): string {
  const tidy = spelledOut(unmarked(text)).replace(/[ \t]+([.,!?…;:])/g, "$1");
  // A mark with a space and more words after it on the same line (one ending a line pauses there anyway).
  return pauses ? tidy.replace(/[,;:](?=[ \t]+[^\s])/g, "...") : tidy;
}

/** Internet shorthand said as the words it stands for: the engine spelled it out letter by letter. */
const SAID_AS: Record<string, string> = { wtf: "what the fuck", wth: "what the hell", omg: "oh my god" };
const SHORTHAND = new RegExp(`(?<![\\p{L}\\p{N}])(${Object.keys(SAID_AS).join("|")})(?![\\p{L}\\p{N}])`, "giu");

/**
 * The words the voice says for what's written (14/12/2026, the user: "từ WTF nên đọc đúng, nó là viết tắt của What
 * the fuck"): only what is read changes — subtitles and on-screen words keep the shorthand.
 */
export function spelledOut(text: string): string {
  return text.replace(SHORTHAND, (word) => SAID_AS[word.toLowerCase()]!);
}

/**
 * The marks that say how a line is felt are not words to read (14/12/2026, the user: "đừng đọc cả dấu câu"): read by a
 * local speech-to-text, "WTF!!!!?" came out with an added "hả hả?". Quote marks go, a run of ?/! is one mark, and a
 * "..." stuck between two words gets its space (a hesitation the engine pauses at).
 */
export function unmarked(text: string): string {
  return text
    .replace(/["“”«»„‟‹›]/g, "")
    .replace(/(?<![\p{L}\p{N}])['‘’]|['‘’](?![\p{L}\p{N}])/gu, "")
    .replace(/[!?]{2,}/g, (run) => (run.includes("?") ? "?" : "!"))
    .replace(/…|\.{4,}/g, "...")
    .replace(/(\p{L})\.\.\.(?=\p{L})/gu, "$1... ");
}

/** A tone as sent by the page (`natural` when absent or unknown). */
export function voiceToneOf(value: unknown): VoiceTone {
  return VOICE_TONES.includes(value as VoiceTone)
    ? (value as VoiceTone)
    : "natural";
}

/** A reverb amount kept to 0–1 in steps of 0.05; absent = the tone's own. */
export function reverbOf(value: unknown, tone: VoiceToneSpec): number {
  const n = Number(value);
  if (value === undefined || value === null || !Number.isFinite(n))
    return tone.reverb;
  return Math.round(Math.min(1, Math.max(0, n)) * 20) / 20;
}

/** A pause scale kept to 0–2 in steps of 0.1 (1 when absent or wrong). */
export function pauseScaleOf(value: unknown): number {
  const n = Number(value);
  if (value === undefined || value === null || !Number.isFinite(n)) return 1;
  return Math.round(Math.min(2, Math.max(0, n)) * 10) / 10;
}

/** The phrases of a text, each with the pause wanted after it (ms; the last 0) — where the take's pauses are lengthened. */
export function tonePhrases(
  text: string,
  pauses: { line: number; comma: number },
): { text: string; pauseMs: number }[] {
  const out: { text: string; pauseMs: number }[] = [];
  // A line break or a sentence end closes a line; a comma/semicolon/colon/dash a shorter phrase.
  // Words, then every mark and space after them ("không,\n" = a comma AND a line end: the longer pause wins).
  const re = /([^\n.!?…,;:–—]+)([.!?…,;:–—\s]*)/g;
  for (const m of text.matchAll(re)) {
    const words = m[1].trim();
    const mark = m[2] ?? "";
    if (!words) continue;
    const long = !/[,;:–—]/.test(mark) || /[\n.!?…]/.test(mark);
    // The sentence mark stays with its words (the engine reads "?" and "!" as a rise); commas and breaks go.
    const end = /[.!?…]+/.exec(mark)?.[0] ?? "";
    out.push({
      text: `${words}${end}`,
      pauseMs: long ? pauses.line : pauses.comma,
    });
  }
  if (out.length) out[out.length - 1].pauseMs = 0;
  return out;
}
