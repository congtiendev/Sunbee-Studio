/**
 * The two ways a character is animated, chosen each time shots are planned (14/12/2026, the user: "chia thành 2 style
 * riêng luôn khi làm shot và prompt, được phép đổi mỗi lần lên shot và prompt"):
 *
 * - "frames" — every move is drawn frame by frame (sprite sheets). The pipeline as it was.
 * - "puppet" — one fixed body picture per person per shot plus a face sheet (mouths and eyes); the app pastes only the
 *   mouth and eyes onto the body (`server/modules/edit-plan/puppet.py`), so nothing else in the drawing can jump. Real
 *   actions (walking, clapping, counting fingers) stay sprite sheets.
 *
 * Kept on each scene (`ScriptScene.characterStyle`: what its shots were planned with) and, in puppet style, on each
 * body picture (`RequiredAsset.puppet`) with a face-sheet asset beside it (`RequiredAsset.faceOf`).
 *
 * How expressions are used (skill shot-design §12, learned from the reference puppet film the user set): one mood per
 * person per shot, drawn on the whole face (brows, eyes, mouth); the talking mouths keep that mood; bared teeth only
 * with wide staring eyes, held, never mixed into talking; a change of face is one held switch.
 */
import type { RequiredAsset } from "./types.js";

export type CharacterStyle = "frames" | "puppet";
export const CHARACTER_STYLES: CharacterStyle[] = ["frames", "puppet"];

/** "talk": the person in the picture says the words now (mouth moves); "react": listening or reacting (mouth shut). */
export type FaceMode = "talk" | "react";

/** The mood of a shot: the body is drawn in it, and so are the talking mouths. */
export const MOODS = ["neutral", "happy", "sad", "worried", "annoyed", "surprised", "smug"] as const;
export type Mood = (typeof MOODS)[number];

/** Each mood as the body picture shows it (brows, eyes, resting mouth). */
export const MOOD_WORDS: Record<Mood, string> = {
  neutral: "bình thường — lông mày ngang, mắt mở vừa, miệng khép phẳng",
  happy: "vui — lông mày nhướng nhẹ, mắt mở sáng, khóe miệng cong lên",
  sad: "buồn — đầu trong lông mày nhướng lên, mí hơi sụp, khóe miệng trễ xuống",
  worried: "lo ngại — lông mày nhíu và nhướng đầu trong, mắt hơi liếc, miệng nhỏ méo một bên",
  annoyed: "bực, nghi — lông mày hạ thấp chụm vào giữa, mắt nheo, môi mím lệch",
  surprised: "ngạc nhiên — lông mày nhướng cao, mắt mở to, miệng khép nhỏ hơi chúm",
  smug: "tự đắc, mỉa — một bên lông mày nhướng, mí nửa, khóe miệng nhếch một bên",
};

/** The shape the talking mouths keep in each mood. */
export const MOOD_MOUTHS: Record<Mood, string> = {
  neutral: "miệng nói nhỏ, cân đối",
  happy: "miệng nói cong lên như đang cười",
  sad: "miệng nói nhỏ, khóe trễ xuống",
  worried: "miệng nói nhỏ, hơi méo một bên",
  annoyed: "miệng nói dẹt, lệch một bên, khóe đè xuống",
  surprised: "miệng nói tròn, nhỏ",
  smug: "miệng nói nhếch một bên",
};

const MOOD_MOUTHS_ENGLISH: Record<Mood, string> = {
  neutral: "small and even",
  happy: "curved upward like a smile",
  sad: "small with the corners turned down",
  worried: "small and slightly crooked to one side",
  annoyed: "flat, pushed to one side, corners pressed down",
  surprised: "small and round",
  smug: "lifted at one corner in a smirk",
};

/**
 * What the sixth cell of the face sheet shows. "blink" is used now and then; the others are a change of face made once
 * in the shot and held. "grimace" is eyes AND mouth: bared teeth only ever come with wide staring eyes (the user,
 * 14/12/2026: "nhe răng phải kèm trố mắt nhìn").
 */
export const EYE_KINDS = ["blink", "shock", "grimace", "side", "closed"] as const;
export type EyeKind = (typeof EYE_KINDS)[number];

/** Each kind in the words the face sheet is drawn from. */
export const EYE_WORDS: Record<EyeKind, string> = {
  blink: "hai mắt nhắm lại (mí khép thành hai đường cong đơn giản)",
  shock: "hai mắt trợn, con ngươi co lại thành hai chấm nhỏ xíu, chết sững",
  grimace: "hai mắt trố to nhìn trân trân (con ngươi nhỏ) VÀ miệng nhe răng cứng đờ (hai hàm khít)",
  side: "hai con ngươi liếc hẳn sang một bên, mặt vẫn nhìn thẳng",
  closed: "hai mắt nhắm hẳn, lông mày giãn (thở dài, nhớ lại)",
};

const EYE_ENGLISH: Record<EyeKind, string> = {
  blink: "both eyes closed (each a simple curved lid line), eyebrows unchanged",
  shock: "eyes wide open with tiny pinpoint pupils, stunned",
  grimace: "eyes bulging wide in a frozen stare with tiny pupils AND the mouth in a stiff bared-teeth grimace, both rows of teeth clenched",
  side: "both pupils glancing far to one side while the face stays forward",
  closed: "both eyes closed softly, eyebrows relaxed, as in a sigh",
};

export interface PuppetFace {
  face: FaceMode;
  mood: Mood;
  eyes: EyeKind;
}

/**
 * The face sheet's grid: 1 shut as on the body, 2 "a", 3 "u", 4 "ê", 5 "p", 6 the eyes. Talking mouths are small, soft
 * openings in the shot's mood and NEVER show teeth (14/12/2026, the user: "sao nói chuyện lại nhe răng vầy").
 */
export const FACE_SHEET_GRID = { cols: 3, rows: 2 } as const;

/** How a face sheet's description opens: the image-prompt step knows it by these words and writes it in code. */
export const FACE_SHEET_MARK = "Tấm mặt rời (6 ô, lưới 3×2)";

/** What a body picture's description ends with: the face must be free for the mouth and eyes to be pasted on. */
export const PUPPET_BODY_MARK =
  "Ảnh thân cố định, MỘT ảnh đơn một tư thế: miệng khép, mắt mở, mặt nhìn thẳng hoặc 3/4, không gì che miệng và mắt.";

export function isFaceSheet(asset: Pick<RequiredAsset, "faceOf">): boolean {
  return Boolean(asset.faceOf);
}

export function isFaceSheetText(description: string): boolean {
  return description.normalize("NFC").startsWith(FACE_SHEET_MARK);
}

/** A body description without the lines added to it. */
function bodyWords(description: string): string {
  return description.split(PUPPET_BODY_MARK)[0]!.replace(/\s+/g, " ").trim();
}

/** The body's own words with the line that keeps its face free and the mood it is drawn in (once). */
export function puppetBodyDescription(description: string, mood: Mood): string {
  return `${bodyWords(description).replace(/[.;,]?$/, ".")} ${PUPPET_BODY_MARK} Nét mặt: ${MOOD_WORDS[mood]}.`;
}

export function faceSheetDescription(description: string, mood: Mood, eyes: EyeKind): string {
  const sixth = eyes === "grimace" ? `Ô 6: ${EYE_WORDS[eyes]}.` : `Ô 6: miệng khép như ô 1, ${EYE_WORDS[eyes]}.`;
  return (
    `${FACE_SHEET_MARK} của đúng người trong ảnh thân, chỉ đầu và vai, cùng góc mặt, cùng cỡ, cùng chỗ ở mọi ô. ` +
    `Ô 1: miệng khép y như ảnh thân. Ô 2: miệng mở vừa âm "a". Ô 3: miệng tròn nhỏ âm "u". Ô 4: miệng hé dẹt âm "ê". ` +
    `Ô 5: môi mím âm "p". Miệng ô 2–5 theo tâm trạng: ${MOOD_MOUTHS[mood]}; nhỏ, nét mềm, KHÔNG hở răng, không há to. ` +
    `${sixth} Ô 1–5 giữ mắt và lông mày như ảnh thân. Người trong ảnh thân: ${bodyWords(description).slice(0, 300)}`
  );
}

/** The image prompt of a face sheet, in English, written by code (the same every time; only mood and eyes differ). */
export function faceSheetPrompt(description: string): string {
  const mood = MOODS.find((m) => description.includes(MOOD_MOUTHS[m])) ?? "neutral";
  const eyes = EYE_KINDS.find((kind) => description.includes(EYE_WORDS[kind])) ?? "blink";
  const sixth = eyes === "grimace" ? `Cell 6: ${EYE_ENGLISH[eyes]}.` : `Cell 6: mouth as in cell 1, ${EYE_ENGLISH[eyes]}.`;
  return (
    "Face sheet of the SAME person as in the attached body picture: ONE image laid out as a grid of 3 columns by 2 rows " +
    "(6 equal cells), no numbers, no cell borders, plain white background. Every cell is the identical head and shoulders, " +
    "copied from the body picture at the same angle, size and position in the cell — identical hair, glasses, ears, nose, " +
    "face outline, clothes and line weight; ONLY the mouth and, in cell 6, the eyes change. " +
    "Cell 1: mouth closed, exactly as in the body picture. Cell 2: mouth moderately open saying \"a\". Cell 3: small soft rounded mouth saying \"u\". " +
    "Cell 4: mouth only slightly open, a short flat shape, saying \"e\". Cell 5: lips pressed together saying \"p\". " +
    `The mouths of cells 2 to 5 are ${MOOD_MOUTHS_ENGLISH[mood]}, small and relaxed as in quiet everyday talking: each is one simple dark-pink shape inside its outline — NO teeth, no grin, no grimace, never wide open. ` +
    `${sixth} Cells 1 to 5 keep the eyes and eyebrows exactly as in the body picture.`
  );
}

/** The mouth drawings: 1 shut, 2 "a", 3 "u" (round), 4 "ê" (flat), 5 "p" (pressed). */
export type Mouth = 1 | 2 | 3 | 4 | 5;

const bare = (word: string) =>
  word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");

/** The mouth of a syllable's main vowel; digits and other symbols read as an open mouth. */
export function vowelMouth(syllable: string): Mouth {
  const s = bare(syllable);
  // "qu" and "gi" are consonants before another vowel.
  const rest = s.replace(/^qu(?=[aeiouy])/, "q").replace(/^gi(?=[aeouy])/, "j");
  if (/a/.test(rest)) return 2;
  if (/o/.test(rest)) return 3;
  if (/e/.test(rest)) return 4;
  if (/u/.test(rest)) return 3;
  if (/[iy]/.test(rest)) return 4;
  return 2;
}

/** One spoken word and when it sounds, ms from the voice's start. */
export interface SpokenSyllable {
  text: string;
  startMs: number;
  endMs: number;
}

/** Each word of each line, its share of the line's time by its length — Vietnamese words are one syllable each. */
export function syllablesOf(lines: readonly string[], times: readonly (readonly [number, number])[]): SpokenSyllable[] {
  const out: SpokenSyllable[] = [];
  lines.forEach((line, i) => {
    const span = times[i];
    if (!span) return;
    const words = line.split(/\s+/).filter((w) => bare(w));
    const total = words.reduce((n, w) => n + bare(w).length + 1, 0);
    let at = 0;
    for (const word of words) {
      const size = bare(word).length + 1;
      out.push({
        text: word,
        startMs: Math.round(span[0] + ((span[1] - span[0]) * at) / total),
        endMs: Math.round(span[0] + ((span[1] - span[0]) * (at + size)) / total),
      });
      at += size;
    }
  });
  return out;
}

/** Words this close are said in one breath: the mouth goes from one vowel to the next without closing. */
const LINKED_MS = 80;

/**
 * The mouth at a moment of the voice: shut outside words, then each word's vowel. It closes inside a run of words only
 * where it has to — pressed for m/b/p, shut for a moment when the same vowel comes twice (else the mouth looks stuck) —
 * so it doesn't chatter open–shut on every syllable.
 */
export function mouthAt(syllables: readonly SpokenSyllable[], voiceMs: number): Mouth {
  const i = syllables.findIndex((x) => voiceMs >= x.startMs && voiceMs < x.endMs);
  if (i < 0) return 1;
  const s = syllables[i]!;
  const letters = bare(s.text);
  const into = voiceMs - s.startMs;
  const onset = Math.min(70, (s.endMs - s.startMs) * 0.3);
  if (into < onset) {
    if (/^[mbp](?!h)/.test(letters)) return 5;
    const before = syllables[i - 1];
    if (before && s.startMs - before.endMs < LINKED_MS && vowelMouth(before.text) === vowelMouth(s.text)) return 1;
  }
  if (/[mp]$/.test(letters) && s.endMs - voiceMs <= onset) return 5;
  return vowelMouth(s.text);
}

export interface PuppetSlot {
  from: number;
  to: number;
  /** 6: the grimace's bared teeth (the sixth cell's own mouth), only with its wide eyes. */
  mouth: Mouth | 6;
  /** The sheet's sixth cell is on (a blink, or the changed face). */
  eyes: boolean;
}

/** A mouth drawing is held at least this long (four frames at 30 fps, as the reference film holds them). */
export const MOUTH_MIN_MS = 130;
const STEP_MS = 20;
/** The reference film's blink: two drawings at 8 a second, every 1–3 s. */
const BLINK_MS = 200;
const BLINK_FIRST_MS = 700;
const BLINK_EVERY_MS = 2400;
/** The change of face comes this long into the shot (a share of a short shot), so the face before it is read first. */
const SWITCH_AT_MS = 600;
const SWITCH_AT_SHARE = 0.3;
/** Eyes shut for a sigh stay this long. */
const CLOSED_MS = 1000;

export interface PuppetTiming {
  from: number;
  to: number;
  /** Lip-sync: the mouth at a moment of the shot (1 when nothing is said then). Absent: the mouth stays shut. */
  mouth?: (shotMs: number) => Mouth;
  /** What the sixth cell is; absent: the sheet changed nothing about the eyes. */
  eyes?: EyeKind;
  /** The same person carried on from the clip before with the changed face: it stays changed from the start. */
  held?: boolean;
  /** Any string: moves the blinks so two people don't blink together. */
  seed: string;
}

/** The clips of one puppet person over a shot: a run of the same mouth and eyes is one clip. */
export function puppetSlots({ from, to, mouth, eyes, held, seed }: PuppetTiming): PuppetSlot[] {
  if (to <= from) return [];
  let phase = 0;
  for (let k = 0; k < seed.length; k++) phase = (phase * 31 + seed.charCodeAt(k)) % 900;
  const carried = held && eyes !== "blink" && eyes !== "closed";
  const switchAt = carried ? from : from + Math.min(SWITCH_AT_MS, Math.round((to - from) * SWITCH_AT_SHARE));
  const eyesAt = (t: number): boolean => {
    if (!eyes) return false;
    if (eyes === "blink") {
      const since = t - from - BLINK_FIRST_MS - phase;
      return since >= 0 && since % BLINK_EVERY_MS < BLINK_MS;
    }
    return t >= switchAt && (eyes !== "closed" || t < switchAt + CLOSED_MS);
  };
  // The mouth, sampled and then held: a drawing shorter than MOUTH_MIN_MS stays until that time is up.
  const slots: PuppetSlot[] = [];
  let shown: Mouth = 1;
  let changedAt = -Infinity;
  for (let t = from; t < to; t += STEP_MS) {
    const wanted = mouth ? mouth(t) : 1;
    // (No new mouth just before the grimace takes the mouth over: it would flash for a frame or two.)
    const flash = eyes === "grimace" && t < switchAt && switchAt - t < MOUTH_MIN_MS;
    if (wanted !== shown && t - changedAt >= MOUTH_MIN_MS && !flash) {
      shown = wanted;
      changedAt = t;
    }
    const open = eyesAt(t);
    // The grimace is one held face: teeth and wide eyes together, whatever is being said.
    const drawn = eyes === "grimace" && open ? 6 : shown;
    const last = slots.at(-1);
    if (last && last.mouth === drawn && last.eyes === open) last.to = Math.min(to, t + STEP_MS);
    else slots.push({ from: t, to: Math.min(to, t + STEP_MS), mouth: drawn, eyes: open });
  }
  // A sliver at the shot's end joins the clip before it.
  const tail = slots.at(-1);
  if (slots.length > 1 && tail && tail.to - tail.from < 60) {
    slots.pop();
    slots.at(-1)!.to = to;
  }
  return slots;
}
