import type { TextEntrance } from "./tasks/text-motion.js";
import { countableIn } from "./text-motion.js";

/**
 * The look-back after the motion of each on-screen text is chosen: the text skill's checklist (`text.md` §2, §3, §6)
 * applied to what the AI picked. What the edit cannot do, or the skill forbids, is corrected here:
 *  1. The key word must be an EXACT piece of the text (the edit lights it up by finding it): otherwise there is none.
 *  2. Only one key word, and none for a text of one or two words ("mỗi chữ chỉ MỘT từ khoá"; a one-word text is the key word).
 *  3. A typewriter only for words being typed on a screen: never a title, never words the voice says, nothing past 48 characters.
 *  4. A counter only for a text that has a number worth counting up to (10 or more), is not a list line, and is not being typed.
 * (The entrance is always one of settle, fade or typewriter: no bounce, spin or fly-in is even on offer.)
 */

/** Typed out letter by letter only when short enough to read as it types. */
export const TYPEWRITER_MAX_CHARS = 48;

export interface ReviewedText {
  id: string;
  text: string;
  role: "heading" | "label" | "keyword" | "list";
  spoken: boolean;
}

export interface ReviewedChoice {
  entrance: TextEntrance;
  emphasis: string[];
  counter?: boolean;
}

export interface TextReview {
  /** What was corrected, with why. */
  fixed: { id: string; why: string }[];
}

const wordsOf = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** One text's choice, corrected. Pure. */
export function reviewTextChoice(item: ReviewedText, choice: ReviewedChoice): { choice: ReviewedChoice; fixed: string[] } {
  const fixed: string[] = [];
  let entrance = choice.entrance;
  let emphasis = choice.emphasis.map((e) => e.trim()).filter(Boolean);
  if (entrance === "typewriter") {
    if (item.role === "heading") (entrance = "settle"), fixed.push("tiêu đề không gõ máy");
    else if (item.spoken) (entrance = "settle"), fixed.push("chữ được đọc lên không gõ máy");
    else if (item.text.length > TYPEWRITER_MAX_CHARS) (entrance = "settle"), fixed.push(`gõ máy quá ${TYPEWRITER_MAX_CHARS} ký tự`);
  }
  if (emphasis.length > 1) (emphasis = emphasis.slice(0, 1)), fixed.push("chỉ một từ khoá");
  if (emphasis[0] && !item.text.includes(emphasis[0])) (emphasis = []), fixed.push("từ khoá không phải một đoạn nguyên văn của chữ");
  if (emphasis[0] && wordsOf(item.text) <= 2) (emphasis = []), fixed.push("chữ một hai từ không cần từ khoá");
  let counter = choice.counter === true;
  if (counter && !countableIn(item.text)) (counter = false), fixed.push("bộ đếm cần một con số từ 10 trở lên trong chữ");
  else if (counter && item.role === "list") (counter = false), fixed.push("dòng danh sách không có bộ đếm");
  else if (counter && entrance === "typewriter") (counter = false), fixed.push("chữ đang gõ không có bộ đếm");
  return { choice: { entrance, emphasis, ...(counter ? { counter } : {}) }, fixed };
}
