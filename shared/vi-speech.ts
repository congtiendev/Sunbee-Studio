import { VI_SPEECH_WORDS } from "./vi-speech-words.js";

/**
 * Written Vietnamese of the internet turned into words a voice reads well: abbreviations, teencode and slang
 * (`VI_SPEECH_WORDS`: "k" → "không", "dc" → "được", "ns" → "nói"…), teencode spelled letter by letter ("wá" → "quá",
 * "zui" → "vui", "jờ" → "giờ", "cườiii" → "cười"), amounts and units ("5k" → "5 nghìn", "2tr" → "2 triệu", "20t" →
 * "20 tuổi"), and the faces and marks a voice would read as noise ("=)))", ":))", "???"). Pure: it reads a word with its
 * neighbours only where that decides it; the AI step `threadsVideo.speechText` reads whole sentences on top of this for
 * what only the meaning decides.
 */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every written form → what is read; longer forms first, so "ng ta" is read before "ng". */
const FORMS: { re: RegExp; to: string }[] = VI_SPEECH_WORDS.flatMap((g) =>
  g.words.flatMap(([forms, to]) =>
    forms.split("|").map((form) => ({ form: form.trim(), to })),
  ),
)
  .filter((f) => f.form.length > 0)
  .sort((a, b) => b.form.length - a.form.length)
  .map(({ form, to }) => ({
    re: new RegExp(
      `(?<![\\p{L}\\p{N}])${escape(form).replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`,
      "giu",
    ),
    to,
  }));

/** The abbreviations the dictionary knows (for a list in the app): each written form and what it is read as. */
export const VI_ABBREVIATIONS: [string, string][] = VI_SPEECH_WORDS.flatMap(
  (g) => g.words,
);

const VOWEL =
  "aăâeêioôơuưyáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ";
/** A letter of teencode at the start of a word, before a vowel: what it stands for. */
const SPELLED: [RegExp, string][] = [
  [new RegExp(`(?<![\\p{L}])w(?=[${VOWEL}])`, "giu"), "qu"],
  [new RegExp(`(?<![\\p{L}])f(?=[${VOWEL}])`, "giu"), "ph"],
  [new RegExp(`(?<![\\p{L}])d?z(?=[${VOWEL}])`, "giu"), "v"],
  [new RegExp(`(?<![\\p{L}])j(?=[${VOWEL}])`, "giu"), "gi"],
];
const keepCase = (m: string, to: string) =>
  m[0] === m[0]!.toUpperCase() && m[0] !== m[0]!.toLowerCase()
    ? to[0]!.toUpperCase() + to.slice(1)
    : to;

/** The dictionary pass: marks and faces, amounts, then the words, then teencode spelled out. */
export function normalizeSpeech(text: string): string {
  let out = text
    // Faces, laughs written with marks, and runs of marks: nothing to read.
    .replace(/[=:;xX]-?[)(DPpv3]{1,}/g, " ")
    .replace(/[)(]{2,}/g, " ")
    .replace(/<3+/g, " ")
    .replace(/[!?]{2,}/g, (m) => m[0]!)
    .replace(/\.{3,}|…/g, ", ")
    .replace(/[“”"«»*_~^]/g, "")
    // Laughs typed as letters, before held letters are cut short ("kkkk" is a laugh, not "k" for "không").
    .replace(/(?<![\p{L}])k{3,}(?![\p{L}])/giu, " khà khà ")
    .replace(/(?<![\p{L}])(?:kh?a){2,}k?(?![\p{L}])/giu, " khà khà ")
    // A letter held long ("cườiii", "nhaaa", "đii"): once. No Vietnamese word has a letter three times in a row.
    .replace(/(\p{L})\1{2,}/gu, "$1")
    // A stammer written out ("t-tui", "k-không"): the word it gets to.
    .replace(/(?<![\p{L}\p{N}])(\p{L})-(\1\p{L}*)/giu, "$2")
    // Amounts and units after a number.
    .replace(/(\d+)k(\d)(?![\p{L}\p{N}])/giu, "$1 nghìn $2 trăm")
    .replace(/(\d+(?:[.,]\d+)?)\s?k(?![\p{L}\p{N}])/giu, "$1 nghìn")
    .replace(/(\d+(?:[.,]\d+)?)\s?(?:tr|củ)(?![\p{L}\p{N}])/giu, "$1 triệu")
    .replace(/(\d+(?:[.,]\d+)?)\s?(?:tỷ|tỉ)(?![\p{L}\p{N}])/giu, "$1 tỷ")
    .replace(/(\d+)\s?(?:đ|vnđ|vnd)(?![\p{L}\p{N}])/giu, "$1 đồng")
    .replace(
      /\$\s?(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s?\$/g,
      (_, a: string | undefined, b: string | undefined) => `${a ?? b} đô`,
    )
    .replace(/(\d+)\s?t(?![\p{L}\p{N}])/giu, "$1 tuổi")
    .replace(/(\d+)\s?h(\d{1,2})(?![\p{L}\p{N}])/giu, "$1 giờ $2")
    .replace(/(\d+)\s?h(?![\p{L}\p{N}])/giu, "$1 giờ")
    .replace(/(\d+)\s?(?:p|ph)(?![\p{L}\p{N}])/giu, "$1 phút")
    .replace(/(\d+)\s?s(?![\p{L}\p{N}])/giu, "$1 giây")
    .replace(/(\d+(?:[.,]\d+)?)\s?kg(?![\p{L}\p{N}])/giu, "$1 ký")
    .replace(/(\d+(?:[.,]\d+)?)\s?km(?![\p{L}\p{N}])/giu, "$1 cây số")
    .replace(/(\d+(?:[.,]\d+)?)\s?cm(?![\p{L}\p{N}])/giu, "$1 xăng ti mét")
    .replace(/(\d+)\s?%/g, "$1 phần trăm")
    // A number joined to the word after it ("1joker"): set apart.
    .replace(/(\d)(\p{L}{3,})/gu, "$1 $2");
  for (const { re, to } of FORMS) out = out.replace(re, to);
  // Teencode spelled letter by letter, on what the dictionary did not know: "wá" → "quá", "fải" → "phải",
  // "zui" / "dzui" → "vui", "jờ" → "giờ".
  for (const [re, to] of SPELLED) out = out.replace(re, (m) => keepCase(m, to));
  return out
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}
