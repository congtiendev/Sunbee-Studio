/**
 * Rules of the post text ("Caption + hashtag") written under a video, checked in code: by the queue when a worker
 * submits (`AiStructuredRequest.check`), by the task on an API answer.
 */

export const CAPTION_MAX_CHARS = 120;
export const HASHTAG_MIN = 4;
export const HASHTAG_MAX = 6;

/** One hashtag as it is pasted: one "#", Vietnamese without marks (đ → d), no space, no punctuation inside. */
export function cleanHashtag(tag: string): string {
  const word = tag
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[#\s]+/g, "")
    .replace(/[^A-Za-z0-9_]/g, "");
  return word ? `#${word}` : "";
}

/** The hashtags cleaned, each once (case ignored), empty ones dropped. */
export function cleanHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const clean = cleanHashtag(tag);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/** What is wrong with a caption answer (empty: fine). */
export function captionProblems(value: {
  caption?: string;
  hashtags?: string[];
}): string[] {
  const problems: string[] = [];
  const caption = (value.caption ?? "").trim();
  if (!caption) problems.push("caption trống");
  else if (Array.from(caption).length > CAPTION_MAX_CHARS)
    problems.push(
      `caption dài quá ${CAPTION_MAX_CHARS} ký tự (đang ${Array.from(caption).length})`,
    );
  if (/#\p{L}/u.test(caption))
    problems.push("caption không chứa hashtag: để hashtag ở mục riêng");
  const tags = cleanHashtags(value.hashtags ?? []).filter(
    (t) => t.toLowerCase() !== DEFAULT_HASHTAG,
  );
  if (tags.length < HASHTAG_MIN || tags.length > HASHTAG_MAX)
    problems.push(
      `cần ${HASHTAG_MIN}–${HASHTAG_MAX} hashtag khác nhau (đang ${tags.length})`,
    );
  return problems;
}

/** Added to every caption (the user, 18/12/2026: "mặc định thêm #xuhuong"); the AI is told not to write it. */
export const DEFAULT_HASHTAG = "#xuhuong";

/** The hashtags with the default one last, once. */
export function withDefaultHashtag(tags: string[]): string[] {
  return [
    ...cleanHashtags(tags).filter((t) => t.toLowerCase() !== DEFAULT_HASHTAG),
    DEFAULT_HASHTAG,
  ];
}
