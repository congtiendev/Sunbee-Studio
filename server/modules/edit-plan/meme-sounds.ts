import type { PlannedSound } from "../../../shared/types.js";
import type { SoundMeaning } from "./sound-library.js";

/**
 * In a COMEDY video a character's reaction is a comic beat, and its sound is a meme first (user, 22/11/2026: "video hài
 * thì sound nên ưu tiên dùng sound meme"). The planned sound's feeling (and what it is) names which meme: an awkward
 * moment → awkward, sweating/fear/gulping → nervous, confusion → confused, a letdown → fail, a suspicious glance → alert,
 * shock → shock, a joke landing → gag. A sound with no feeling to it (a phone buzzing, a page turning) stays a real one:
 * null. Pure, so it can be tested.
 */
/** Whole words only ("lo" is worry, not the start of "loé"). */
const words = (alternatives: string) => new RegExp(`(?<![\\p{L}])(?:${alternatives})(?![\\p{L}])`, "iu");
const RULES: [RegExp, SoundMeaning][] = [
  [words("sốc|choáng|sững|há hốc"), "shock"],
  [words("bối rối|ngơ ngác|khó hiểu|\\?\\?\\?"), "confused"],
  [words("thất vọng|thất bại|xịt|tụt"), "fail"],
  [words("nghi|liếc|nhướng|để ý|phát hiện"), "alert"],
  [words("mồ hôi|nuốt|run|sợ|lo|hoảng|căng thẳng"), "nervous"],
  [words("ngượng|khó xử|gượng|im lặng|thở phào|đơ"), "awkward"],
  [words("tức|giận|gân"), "angry"],
  [words("wow|trầm trồ|ngưỡng mộ"), "amazed"],
  [words("hài|meme|đùa|chốt|ngớ ngẩn|buồn cười"), "gag"],
];

/** The meme a planned reaction takes in a comedy video, or null when it isn't a feeling (keep the real sound). */
export function memeMeaningFor(sound: Pick<PlannedSound, "what" | "fn" | "emotion">): SoundMeaning | null {
  const feeling = `${sound.emotion ?? ""} ${sound.fn ?? ""}`;
  const neutral = /^\s*(trung tính|tích cực|nghiêm túc)?\s*$/i.test(sound.emotion ?? "") && !/hài|meme|phản ứng/i.test(sound.fn ?? "");
  if (neutral) return null;
  const text = `${feeling} ${sound.what ?? ""}`;
  for (const [re, meaning] of RULES) if (re.test(text)) return meaning;
  return /phản ứng|hài|meme/i.test(sound.fn ?? "") ? "gag" : null;
}
