import type { PackageResult } from "./types.js";

/**
 * The hard rules of "Đóng gói" (title + thumbnail packaging, step 1), checked in code: by the queue when a worker
 * submits (`AiStructuredRequest.check`), by the task on an API answer, and by the page to show a title's length.
 */

export const PACKAGE_TITLE_COUNT = 10;
export const PACKAGE_PICKED_COUNT = 3;
/** A title longer than this is refused. */
export const PACKAGE_TITLE_MAX_CHARS = 60;
/** The mobile home feed cuts a title around here: the page warns above it. */
export const PACKAGE_TITLE_AIM_CHARS = 40;
export const PACKAGE_MAX_CAPS_WORDS = 2;
export const PACKAGE_THUMB_MAX_WORDS = 3;

/** A title's length as a person counts it (one letter with its marks = one). */
export function titleLength(title: string): number {
  return Array.from(
    new Intl.Segmenter("vi", { granularity: "grapheme" }).segment(
      title.trim().normalize("NFC"),
    ),
  ).length;
}

/** Words written ALL CAPS (two letters or more, numbers aside). */
export function capsWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((w) => {
      const letters = w.replace(/[^\p{L}]/gu, "");
      return (
        letters.length >= 2 &&
        letters === letters.toUpperCase() &&
        letters !== letters.toLowerCase()
      );
    });
}

/** A word folded for comparing: lower case, no marks, đ → d. */
function fold(word: string): string {
  return word
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

/** The words of a text folded, one-letter words left out. */
export function foldedWords(text: string): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .map(fold)
    .filter((w) => w.length > 1);
}

/**
 * Small words a thumbnail may share with its title: they carry no promise ("khác chữ, cùng lời hứa" is about the
 * words that do). Without them nearly every answer was refused (1/12/2026).
 */
const FUNCTION_WORDS = new Set(
  "là và của thì mà có không được với cho các những một này đó ấy ơi à ạ nè đi rồi vẫn đã sẽ đang cũng như nếu khi ai gì sao bạn tôi mình em anh chị".split(
    " ",
  ),
);

/** The words of a text in lower case with their marks kept (Vietnamese marks tell words apart: "mà" ≠ "ma"). */
function markedWords(text: string): string[] {
  return text
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length > 1 && !FUNCTION_WORDS.has(w));
}

/** The words a thumbnail shares with its title (case ignored, marks kept, small words skipped): "khác chữ, cùng lời hứa" wants none. */
export function sharedWords(thumbnailWords: string, title: string): string[] {
  const inTitle = new Set(markedWords(title));
  return [
    ...new Set(markedWords(thumbnailWords).filter((w) => inTitle.has(w))),
  ];
}

export function thumbnailWordCount(words: string): number {
  return words.trim().split(/\s+/).filter(Boolean).length;
}

/** Why an answer can't be taken (empty: it can). */
export function packageProblems(
  value: PackageResult | null | undefined,
): string[] {
  if (!value || !Array.isArray(value.titles))
    return ["Thiếu danh sách `titles`."];
  const problems: string[] = [];
  const titles = value.titles;
  if (titles.length !== PACKAGE_TITLE_COUNT)
    problems.push(
      `Cần đúng ${PACKAGE_TITLE_COUNT} tiêu đề, đang có ${titles.length}.`,
    );
  titles.forEach((t, i) => {
    const length = titleLength(t.title ?? "");
    if (!t.title?.trim()) problems.push(`Tiêu đề [${i}] trống.`);
    else if (length > PACKAGE_TITLE_MAX_CHARS)
      problems.push(
        `Tiêu đề [${i}] dài ${length} ký tự (tối đa ${PACKAGE_TITLE_MAX_CHARS}): "${t.title}".`,
      );
    const caps = capsWords(t.title ?? "");
    if (caps.length > PACKAGE_MAX_CAPS_WORDS)
      problems.push(
        `Tiêu đề [${i}] có ${caps.length} chữ VIẾT HOA (tối đa ${PACKAGE_MAX_CAPS_WORDS}): ${caps.join(", ")}.`,
      );
  });
  const picked = Array.isArray(value.picked) ? value.picked : [];
  const validPick = (i: number) =>
    Number.isInteger(i) && i >= 0 && i < titles.length;
  if (
    picked.length !== PACKAGE_PICKED_COUNT ||
    new Set(picked).size !== picked.length ||
    !picked.every(validPick)
  )
    problems.push(
      `\`picked\` phải là ${PACKAGE_PICKED_COUNT} số thứ tự khác nhau trong 0–${titles.length - 1}, đang là [${picked.join(", ")}].`,
    );
  const thumbnails = Array.isArray(value.thumbnails) ? value.thumbnails : [];
  const thumbFor = new Set(thumbnails.map((th) => th.titleIndex));
  if (
    thumbnails.length !== picked.length ||
    picked.some((i) => !thumbFor.has(i))
  )
    problems.push(
      "Mỗi tiêu đề được chọn cần đúng một thumbnail (`titleIndex` là số của tiêu đề đó).",
    );
  for (const th of thumbnails) {
    const count = thumbnailWordCount(th.words ?? "");
    if (count === 0)
      problems.push(`Thumbnail của tiêu đề [${th.titleIndex}] không có chữ.`);
    else if (count > PACKAGE_THUMB_MAX_WORDS)
      problems.push(
        `Chữ thumbnail của tiêu đề [${th.titleIndex}] có ${count} từ (tối đa ${PACKAGE_THUMB_MAX_WORDS}): "${th.words}".`,
      );
    const title = titles[th.titleIndex]?.title;
    if (title) {
      const shared = sharedWords(th.words ?? "", title);
      if (shared.length > 0)
        problems.push(
          `Chữ thumbnail "${th.words}" lặp chữ của tiêu đề [${th.titleIndex}] (${shared.join(", ")}): khác chữ, cùng lời hứa.`,
        );
    }
  }
  if (!value.hookCheck?.firstLine?.trim())
    problems.push(
      "`hookCheck.firstLine` phải chép câu nói đầu tiên của kịch bản.",
    );
  return problems;
}
