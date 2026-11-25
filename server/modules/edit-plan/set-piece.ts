/**
 * Whether a picture's placement sets it IN the place — resting on a surface or held in a hand — so it is part of the
 * scene (a fruit basket on the coffee table, a phone in a hand), not an icon illustrating an idea beside the speaker.
 * (V4 scene 10, 24/11/2026: "Nằm phẳng trên nửa phải mặt bàn nước" — the plate of peels — was dropped as a second icon.)
 */
const ON_SURFACE =
  /(?:^|[\s,;(])(?:trên|lên)\s+(?:nửa\s+(?:trái|phải)\s+)?(?:mặt\s+)?(?:bàn|kệ|tủ|giường|sàn|khay|nệm|chăn)/i;
const HELD = /cầm\s+(?:trên|trong)\s+(?:bàn\s+)?tay|trong\s+(?:bàn\s+)?tay/i;

export function isSetPieceText(placement: string): boolean {
  return ON_SURFACE.test(placement) || HELD.test(placement);
}
