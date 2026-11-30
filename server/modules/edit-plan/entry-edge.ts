/**
 * The frame edges a hand or an arm comes in from, as its words say ("vào từ mép phải", "cổ tay cắt ở mép dưới khung"):
 * that cut end is put ON the frame's edge even when the picture's pixels don't show the cut clearly (V4 scene 8,
 * 24/11/2026: the father's sleeve "vào từ mép phải" ended at 97% of the frame with wood showing after it — an arm cut off
 * in mid-air; the review moved it on every build and it came back).
 */
export interface EntryEdges {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

const SIDE: Record<string, keyof EntryEdges> = {
  phải: "right",
  trái: "left",
  dưới: "bottom",
  trên: "top",
};
const COMES_IN =
  /(?:vào|thò|đưa|chìa|vươn|với)\s+(?:vào\s+)?(?:từ\s+)?(?:phía\s+)?(?:cạnh|mép|bên)\s+(phải|trái|dưới|trên)/giu;
const CUT_AT =
  /cắt\s+(?:ở|tại|ngang|sát)\s+(?:mép|cạnh)\s+(phải|trái|dưới|trên)/giu;

/**
 * LIGHT that comes down from above the frame ("chùm tia sáng chiếu xiên từ trên xuống", "ánh nắng rọi từ trên") — not "a camera looking from above" or a line drawn downwards (V4 s8/1, s18/2 were wrongly flagged):
 * their top is cut by the frame's edge (V4 s21/2, 27/11/2026: a shaft of light floated with a gap above it).
 */
const FROM_ABOVE =
  /(?:chùm|tia|luồng|ánh)[^.;]{0,60}?(?:sáng|nắng)[^.;]{0,60}từ\s+(?:phía\s+)?(?:mép\s+)?trên|(?:nắng|sáng)\s+(?:chiếu|rọi)\s+(?:xiên\s+)?từ\s+(?:phía\s+)?trên/giu;

export function namedEntryEdges(text: string): EntryEdges {
  const out: EntryEdges = {
    top: false,
    bottom: false,
    left: false,
    right: false,
  };
  const normal = text.normalize("NFC");
  for (const re of [COMES_IN, CUT_AT])
    for (const m of normal.matchAll(re)) {
      const side = SIDE[m[1]!.toLowerCase()];
      if (side) out[side] = true;
    }
  if (FROM_ABOVE.test(normal)) out.top = true;
  FROM_ABOVE.lastIndex = 0;
  return out;
}
