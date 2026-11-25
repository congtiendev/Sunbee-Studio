/**
 * Things laid in a frame keep their real size against each other (V4 scene 8, 22/11/2026: a phone "lying face down beside
 * the plate of tangerines, about 0.8 of the plate's width" came out standing 87% of the frame tall, over the plate).
 * Pure functions over the shot's boxes (shares of the frame), so they can be tested.
 */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** No item (not a person, not words, not a picture filling the frame) stands taller than this share of the frame. */
export const ITEM_MAX_HEIGHT = 0.6;

/** The thing a picture shows, as its description names it first ("Item: Đĩa quýt (…)" → "đĩa quýt"). */
export function itemNoun(description: string): string {
  const head = description.replace(/^\s*(?:item|ảnh thật(?: \(tách nền\))?|sprite sheet[^:]*)\s*:\s*/i, "");
  return head.split(/[(,.;:]/)[0]!.trim().toLowerCase();
}

/**
 * "dài ~0,8 đường kính đĩa", "bằng 1,2 lần cái cốc": the size the words give this item against another one in the shot,
 * as a ratio and which one — or null.
 */
export function sizeAgainst(placement: string, others: { id: string; noun: string }[]): { id: string; ratio: number } | null {
  const text = placement.toLowerCase();
  for (const other of others) {
    const word = other.noun.split(/\s+/)[0];
    if (!word || word.length < 2) continue;
    const escaped = word.replace(/[.*+?^$|()[\]{}\\]/g, (c) => `\\${c}`);
    const re = new RegExp(`~?\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:lần\\s*)?(?:đường kính|chiều dài|chiều cao|bề ngang|bề rộng|cỡ)?\\s*(?:của\\s*)?(?:cái\\s*|chiếc\\s*)?${escaped}(?![\\p{L}])`, "iu");
    const m = re.exec(text);
    if (m) {
      const ratio = Number(m[1]!.replace(",", "."));
      if (ratio > 0.1 && ratio <= 3) return { id: other.id, ratio };
    }
  }
  return null;
}

/** The box scaled about its centre by `k` (kept inside the frame). */
export function scaleBox(box: Box, k: number): Box {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const width = box.width * k;
  const height = box.height * k;
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  return {
    left: r(Math.min(1 - width, Math.max(0, cx - width / 2))),
    top: r(Math.min(1 - height, Math.max(0, cy - height / 2))),
    width: r(width),
    height: r(height),
  };
}

/** An item's longest side on screen, in pixels of a `w`×`h` frame. */
export const longestSide = (box: Box, w: number, h: number) => Math.max(box.width * w, box.height * h);
