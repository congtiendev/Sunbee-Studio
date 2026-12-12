import type { SceneNarrativeRole } from "./types.js";
import type { VideoGenre } from "./video-format.js";
import {
  stripVoiceCues,
  voiceText,
  type PlannedVoiceCue,
  type SceneVoice,
  type VoiceMood,
} from "./voice-delivery.js";

/**
 * How a line is read, worked out from its words alone — no AI: the script never carries cues, so every line read aloud
 * gets its feeling from here (and from the AI's plan on top of it when one answers, `mergeVoices`). Rules:
 *  - the mood is the one whose words the line uses most (a strong word counts 2, "!" counts 1 for excited), when it
 *    reaches 2; else a scene of feeling (`emotionalBeat`) reads calm, the rest neutral;
 *  - slow for a sad line and for a warning ("lưu ý", "cảnh báo"…);
 *  - a laugh after a sentence that jokes ("đùa thôi", "cạn lời", "ủa…", "?!") or, in comedy, after the last sentence of
 *    the scene's big moment; a sigh before a sentence that gives up ("biết làm sao", "đành", "chán thật"…); a
 *    throat-clear before a sentence that turns serious ("nói thật", "quay lại", "được rồi"…).
 * The cues then go through the same budget and placing as the AI's (`cuesWithinBudget`, `voiceText`).
 */

/** Words of each mood: [phrase, weight]. Matched as whole words, case and tone marks as written (NFC). */
const MOOD_WORDS: Record<
  Exclude<VoiceMood, "neutral" | "calm">,
  [string, number][]
> = {
  excited: [
    ["trời ơi", 2],
    ["ối dồi ôi", 2],
    ["không thể tin", 2],
    ["quá đỉnh", 2],
    ["đỉnh", 1],
    ["tuyệt vời", 2],
    ["tuyệt", 1],
    ["siêu", 1],
    ["wow", 2],
    ["quá trời", 1],
    ["bất ngờ", 1],
    ["thắng", 1],
    ["vui quá", 2],
    ["sướng", 1],
    ["hết sảy", 2],
    ["xịn", 1],
    ["phát hiện", 1],
  ],
  sad: [
    ["buồn", 2],
    ["tiếc", 2],
    ["khóc", 2],
    ["đau lòng", 2],
    ["mất hết", 2],
    ["mất", 1],
    ["tội nghiệp", 2],
    ["thương", 1],
    ["cô đơn", 2],
    ["chia tay", 2],
    ["không còn", 1],
    ["thất bại", 1],
    ["nợ nần", 2],
    ["tuyệt vọng", 2],
  ],
  tense: [
    ["nguy hiểm", 2],
    ["cẩn thận", 2],
    ["coi chừng", 2],
    ["bí mật", 1],
    ["hết giờ", 2],
    ["hạn chót", 2],
    ["lừa đảo", 2],
    ["bị lừa", 2],
    ["sợ", 1],
    ["hoảng", 2],
    ["chết rồi", 2],
    ["toang", 2],
    ["cảnh báo", 1],
    ["rủi ro", 1],
    ["đe doạ", 2],
  ],
  angry: [
    ["bực", 2],
    ["tức", 2],
    ["điên", 1],
    ["phát cáu", 2],
    ["vô lý", 2],
    ["quá đáng", 2],
    ["láo", 2],
    ["cay", 1],
    ["ức chế", 2],
    ["chịu hết nổi", 2],
    ["phát điên", 2],
  ],
};

/** A sentence that jokes: a laugh after it. */
const JOKE = [
  "đùa thôi",
  "giỡn thôi",
  "nói chơi",
  "buồn cười",
  "hài thật",
  "hài vãi",
  "ngớ ngẩn",
  "cạn lời",
  "bó tay",
  "hết nói nổi",
  "hả trời",
  "trời đất",
  "vậy cũng được",
  "thua luôn",
  "chịu luôn",
];
/** A sentence that gives up: a sigh before it. */
const GIVE_UP = [
  "biết làm sao",
  "đành",
  "chán thật",
  "chán ghê",
  "mệt mỏi",
  "mệt ghê",
  "lại nữa rồi",
  "thôi thì",
  "tiếc thật",
  "đâu còn cách nào",
  "số khổ",
  "khổ ghê",
];
/** A sentence that turns serious or comes back: a throat-clear before it (only at its start). */
const TURN = [
  "nói nghiêm túc",
  "nghiêm túc mà nói",
  "nói thật",
  "quay lại",
  "trở lại",
  "được rồi",
  "thôi được rồi",
  "giờ thì",
  "nhưng mà nè",
  "vấn đề là",
  "còn bây giờ",
  "nói tóm lại",
  "tóm lại",
];
/** A warning: read slower. */
const CAREFUL = [
  "lưu ý",
  "chú ý",
  "cảnh báo",
  "quan trọng là",
  "nhớ kỹ",
  "đừng bao giờ",
];

const LETTER = "\\p{L}\\p{N}";
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phraseRe = (phrase: string, flags = "giu") =>
  new RegExp(`(?<![${LETTER}])${escapeRe(phrase)}(?![${LETTER}])`, flags);
const count = (text: string, phrase: string) =>
  text.match(phraseRe(phrase))?.length ?? 0;
const has = (text: string, phrases: readonly string[]) =>
  phrases.some((p) => phraseRe(p, "iu").test(text));
const startsWith = (sentence: string, phrases: readonly string[]) =>
  phrases.some((p) =>
    new RegExp(`^[^${LETTER}]*${escapeRe(p)}(?![${LETTER}])`, "iu").test(
      sentence,
    ),
  );

/** The last few words of a sentence (what a cue after it is anchored to). */
function tailOf(sentence: string, words = 4): string {
  const all = sentence.match(/[\p{L}\p{N}]+/gu) ?? [];
  return all.slice(-words).join(" ");
}

/** The mood a line's words carry, or null when none reaches 2. */
export function moodOfWords(text: string): VoiceMood | null {
  const lower = text.normalize("NFC").toLowerCase();
  const scores = Object.entries(MOOD_WORDS).map(([mood, words]) => ({
    mood: mood as VoiceMood,
    score:
      words.reduce(
        (n, [phrase, weight]) => n + count(lower, phrase) * weight,
        0,
      ) + (mood === "excited" ? (lower.match(/!/g)?.length ?? 0) : 0),
  }));
  // Ties: the heavier feeling wins (a "!" in an angry line is anger).
  const order: VoiceMood[] = ["angry", "tense", "sad", "excited"];
  const best = scores.sort(
    (a, b) =>
      b.score - a.score || order.indexOf(a.mood) - order.indexOf(b.mood),
  )[0]!;
  return best.score >= 2 ? best.mood : null;
}

export interface AutoVoiceOptions {
  genre?: VideoGenre;
  role?: SceneNarrativeRole;
  /** The scene is the video's big moment (a punchline, a reveal). */
  hero?: boolean;
}

/** How a line is read, from its words (see the file's comment). */
export function autoVoice(
  text: string,
  opts: AutoVoiceOptions = {},
): SceneVoice {
  const clean = text
    .normalize("NFC")
    .replace(/\[[^\]]*\]/g, " ")
    .trim();
  const mood =
    moodOfWords(clean) ?? (opts.role === "emotionalBeat" ? "calm" : "neutral");
  const pace = mood === "sad" || has(clean, CAREFUL) ? "slow" : "normal";
  const sentences = clean
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const cues: PlannedVoiceCue[] = [];
  sentences.forEach((sentence, i) => {
    const before = i > 0 ? tailOf(sentences[i - 1]!) : "";
    if (i > 0 && startsWith(sentence, TURN))
      cues.push({ cue: "hắng giọng", after: before });
    if (has(sentence, GIVE_UP)) cues.push({ cue: "thở dài", after: before });
    if (
      has(sentence, JOKE) ||
      /\?!|!\?/.test(sentence) ||
      /^ủa\b/iu.test(sentence)
    )
      cues.push({ cue: "cười", after: tailOf(sentence) });
  });
  // Comedy's big moment ends on a laugh.
  if (
    opts.genre === "comedy" &&
    opts.hero &&
    sentences.length > 0 &&
    !cues.some((c) => c.cue === "cười")
  )
    cues.push({ cue: "cười", after: tailOf(sentences.at(-1)!) });
  return { mood, pace, cues, by: "rules" };
}

/**
 * The AI's plan with the rules' cues it missed added (one of each kind at most; the budget trims the rest): the AI
 * reads the story, the rules never miss a joke the words spell out. No AI plan: the rules' alone.
 */
export function mergeVoices(
  ai: SceneVoice | undefined,
  rules: SceneVoice,
): SceneVoice {
  if (!ai) return rules;
  const kinds = new Set(ai.cues.map((c) => c.cue));
  return {
    ...ai,
    cues: [...ai.cues, ...rules.cues.filter((c) => !kinds.has(c.cue))],
    by: "ai",
  };
}

/**
 * The line ends on a feeling that needs a beat before the cut (capcut-editing rules.md §2, [PACE_SCENE_HOLD]): its last
 * sentence ends on a laugh or a sigh (planned, typed or worked out by the rules), an exclamation, a "?!" or a trailing
 * "…". Old scenes with no plan are judged by the rules from their words, so a rebuild holds them too.
 */
export function endsOnFeeling(
  narration: string,
  voice?: SceneVoice,
  opts: AutoVoiceOptions = {},
): boolean {
  const words = narration.trim();
  if (!words) return false;
  const plan = voice ?? autoVoice(words, opts);
  if (/\[(?:cười|thở dài)\][\s.!?…"”'»)]*$/u.test(voiceText(words, plan.cues)))
    return true;
  return /(?:!|\?!|!\?|…|\.\.\.)["”'»)]*$/u.test(stripVoiceCues(words));
}
