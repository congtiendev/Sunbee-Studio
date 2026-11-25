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
  return out;
}
