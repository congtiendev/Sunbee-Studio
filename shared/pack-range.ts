/**
 * The scene range a ChatGPT pack was made for, from its name ("papermotion-canh-6-10-5-anh.zip",
 * "chatgpt-papermotion-canh-6-10.zip"): the image codes (p1, p2…) count within that range, so a pack only fits the
 * prompt dialog when it is set to the same one.
 */
export function packRangeOf(name: string): { from: number; to: number } | null {
  // A pack of some scenes names them first ("canh-1-3-5-tao-lai-5-anh_ma-1-11"): the range the codes count in is the
  // "ma-" part (user 24/11/2026: a pack of 5 pictures was named "canh-1-100").
  const match = /ma-(\d+)-(\d+)/i.exec(name) ?? /canh-(\d+)-(\d+)/i.exec(name);
  if (!match) return null;
  const from = Number(match[1]);
  const to = Number(match[2]);
  return to >= from ? { from, to } : null;
}
