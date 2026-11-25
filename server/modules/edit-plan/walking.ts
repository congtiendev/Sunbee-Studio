/**
 * A figure walking into or out of the frame (skill `shot-design` §8: "toàn mở đầu, nhân vật bước vào", "rời khung, khung
 * trống"). When the shot plan says so is read from its words, because the plan has no field for it.
 */

/** The framings where a whole figure is small enough to be seen walking across the frame. */
const WALKABLE = new Set(["wide", "extremeWide", "medium"]);

const ENTERS = /bước vào|đi vào|chạy vào|tiến vào|lê vào|vào khung|bước tới khung|xuất hiện từ/iu;
/** "Rời khung", "đi ra khỏi phòng", "bước ra cửa" — a figure leaving, not just a door that opens. */
const LEAVES = /rời khung|rời khỏi|ra khỏi (?:khung|phòng|bếp|cửa|nhà)|(?:bước|đi|chạy|lê|lững thững) ra (?:khỏi |cửa|ngoài)|khung (?:còn )?trống/iu;

/** Whether the figure steps into the frame in this shot: the element's own tag when the AI gave one, else its words. */
export function walksIn(shotSize: string | undefined, words: string, tagged?: boolean): boolean {
  if (!WALKABLE.has(shotSize ?? "")) return false;
  return tagged ?? ENTERS.test(words);
}

/** Whether the figure leaves the frame as the shot ends. */
export function exitsFrame(shotSize: string | undefined, words: string): boolean {
  return WALKABLE.has(shotSize ?? "") && LEAVES.test(words);
}

/**
 * How far to the side (canvas units: the frame is −1…1) a figure must be moved to stand just beyond the edge it comes from
 * or goes to — from where it stands: on the nearer edge of its side, alternating by `order` when it stands in the middle.
 * Positive: to the right.
 */
export function walkDistance(x: number, halfWidth: number, order: number): number {
  const side = Math.abs(x) < 0.12 ? (order % 2 === 0 ? 1 : -1) : x > 0 ? 1 : -1;
  return Math.round((side * (1 + halfWidth + 0.04) - x) * 10000) / 10000;
}
