import type { AssetBox } from "../../../../shared/types.js";

/**
 * How big people are on screen — one owner (plan "tối ưu quy trình", giai đoạn 3c, 29/11/2026). Five rules sized people,
 * each with its own numbers (a lone person's minimum, the cap beside pictures, standing over sitting, the shrink under a
 * band of words, the height floor when placing). Their numbers and their arithmetic live here, so they can't drift apart;
 * the rules call these in a declared order (`rules/registry.ts`): LAY_PERSON_SIZE grows a lone person to its minimum,
 * GEO_PEOPLE_SCALE grows a standing person over the sitting ones, LAY_PRESENTER_CENTRE may then shrink the presenter
 * under the words it moved up — the last word: what's left is min(the minimum, the room under the words).
 */

/** Framing of a person picture (the element tags' `framing`). */
export type PersonFraming = "closeup" | "bust" | "full" | "none";

/** A person alone is at least this share of the frame's height, by framing ("nhân vật bị bé quá"). */
export const PERSON_MIN_HEIGHT = { bust: 0.72, closeup: 0.85, full: 0.62 } as const;
/**
 * …but beside illustrations a person is grown only to this share (V4 s14/3: a close-up grown to 85% lost its chin) — and
 * no less (V39 s14/3: at 60% the tight close-up sat so low its mouth was under the subtitles).
 */
export const PERSON_WITH_ITEMS_HEIGHT = 0.72;
/** A whole figure standing is at least this many times as tall on screen as the tallest one sitting in the same frame. */
export const STAND_OVER_SIT = 1.15;
/** Room kept between a person's head and the frame's top when grown (share of the frame). */
const HEAD_ROOM = 0.04;
/** …and between a standing person's head and the top. */
const STAND_HEAD_ROOM = 0.03;
/** A grown person stays this far inside the left/right edges (share of the frame). */
const SIDE_ROOM = 0.03;
/** The gap between a band of words and the head under it. */
export const WORDS_GAP = 0.02;

/** The least height a person alone may have, by framing and whether pictures share the frame. */
export function personMinHeight(framing: PersonFraming | undefined, withItems: boolean): number {
  const alone = framing === "closeup" ? PERSON_MIN_HEIGHT.closeup : framing === "bust" ? PERSON_MIN_HEIGHT.bust : PERSON_MIN_HEIGHT.full;
  return withItems ? Math.min(alone, PERSON_WITH_ITEMS_HEIGHT) : alone;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** A box grown (or shrunk) to `height` about its bottom, its middle kept unless that runs past the sides. */
function resized(box: AssetBox, height: number): AssetBox {
  const bottom = box.top + box.height;
  const width = (box.width * height) / box.height;
  const cx = Math.min(1 - SIDE_ROOM - width / 2, Math.max(SIDE_ROOM + width / 2, box.left + box.width / 2));
  return { left: r3(cx - width / 2), top: r3(bottom - height), width: r3(width), height: r3(height) };
}

/** A lone person grown to its least height (its feet or cut line kept, the head inside the frame); null: already tall enough. */
export function grownToMinimum(box: AssetBox, min: number): AssetBox | null {
  if (box.height >= min) return null;
  return resized(box, Math.min(min, box.top + box.height - HEAD_ROOM));
}

/** A standing person grown to STAND_OVER_SIT × the tallest sitter beside them; null: tall enough already (or no room). */
export function grownOverSitters(box: AssetBox, tallestSitter: number): AssetBox | null {
  const want = tallestSitter * STAND_OVER_SIT;
  if (box.height >= want - 0.005) return null;
  const height = Math.min(want, box.top + box.height - STAND_HEAD_ROOM);
  if (height <= box.height) return null;
  return resized(box, height);
}

/** The presenter shrunk to fit under a band of words ending at `wordsBottom`, kept centred; the box as it is when it fits. */
export function underWords(box: AssetBox, wordsBottom: number): AssetBox {
  if (wordsBottom <= 0 || box.top >= wordsBottom + WORDS_GAP) return box;
  const bottom = box.top + box.height;
  const height = bottom - (wordsBottom + WORDS_GAP);
  const width = (box.width * height) / box.height;
  return { left: r3(0.5 - width / 2), top: r3(wordsBottom + WORDS_GAP), width: r3(width), height: r3(height) };
}
