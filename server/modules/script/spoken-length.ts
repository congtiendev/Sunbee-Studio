import { SPOKEN_MAX_OVER, spokenCharsFor, spokenCharsOf } from "../../../shared/script-cost-estimate.js";
import { logger } from "../../services/logger.js";

/** Writing again costs a whole script each time: twice at most. */
const MAX_REWRITES = 2;

/**
 * A script's narration must land in the window the target length gives: at least the minimum ("set 10 minutes:
 * it must run over, never under") and not more than SPOKEN_MAX_OVER above it (13 minutes of voice for a 10-minute
 * target is too far over). One outside the window is written again, told how far off it was: a short one adds
 * material inside the sections (not padding), a long one drops its weakest parts. The one nearest the window is
 * returned.
 */
export async function writeLongEnough(
  targetDurationSec: number | undefined,
  write: (lengthNote?: string) => Promise<string>,
): Promise<string> {
  const first = await write();
  if (!targetDurationSec) return first;
  const min = spokenCharsFor(targetDurationSec);
  const max = Math.round((min * SPOKEN_MAX_OVER) / 100) * 100;
  const distance = (text: string) => {
    const n = spokenCharsOf(text);
    return n < min ? min - n : n > max ? n - max : 0;
  };
  let best = first;
  for (let attempt = 0; attempt < MAX_REWRITES && distance(best) > 0; attempt++) {
    const have = spokenCharsOf(best);
    logger.warn("script length outside its target", { have, min, max, attempt: attempt + 1 });
    const note =
      have < min
        ? `BẢN VIẾT TRƯỚC QUÁ NGẮN: chỉ ${have} ký tự lời đọc, thiếu ${min - have} so với mức tối thiểu ${min}. ` +
          `Lần này viết dài hơn: thêm ví dụ, tình huống và nhịp cười BÊN TRONG các đoạn, mở rộng phần kết; ` +
          `không lặp ý, không độn chữ. Mục tiêu ${min}–${max} ký tự lời đọc. Ghi chú hình [..] và tiêu đề không tính.`
        : `BẢN VIẾT TRƯỚC QUÁ DÀI: ${have} ký tự lời đọc, vượt ${have - max} so với mức tối đa ${max}. ` +
          `Lần này cắt bớt: bỏ đoạn hoặc ví dụ yếu nhất, gộp ý trùng, giữ các câu cười hay nhất và phần mở/kết. ` +
          `Mục tiêu ${min}–${max} ký tự lời đọc (không dưới ${min}). Ghi chú hình [..] và tiêu đề không tính.`;
    const next = await write(note);
    if (distance(next) < distance(best)) best = next;
  }
  return best;
}
