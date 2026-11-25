/** Words that describe the medium, not the subject — noise for an image search. */
const LEADING_FILLER =
  /^(?:một\s+)?(?:bức\s+ảnh|tấm\s+ảnh|ảnh\s+chụp|hình\s+ảnh|ảnh|hình|tranh\s+minh\s+hoạ|tranh\s+minh\s+họa|(?:a\s+)?(?:photo|image|picture)\s+of)\s+/i;

/**
 * A short image-search query from a long picture description, without AI:
 * the first clause (before a comma, colon, "hoặc"/"or"...), minus words like
 * "Ảnh chụp", capped at 10 words. Used until (or instead of) the AI keywords.
 */
export function plainImageQuery(description: string): string {
  const firstClause =
    description.split(/[,;:.()[\]]|\s+(?:hoặc|hay|or)\s+/i)[0] ?? "";
  const query = firstClause
    .replace(LEADING_FILLER, "")
    .replace(/["“”]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
    .join(" ");
  return query || description.trim();
}
