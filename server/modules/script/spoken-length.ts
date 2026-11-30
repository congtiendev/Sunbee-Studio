import {
  spokenCharsOf,
  spokenWindowFor,
} from "../../../shared/script-cost-estimate.js";
import { liveCheck } from "../../services/live-writing.js";
import { logger } from "../../services/logger.js";

/** Writing again costs a whole script each time: twice at most. */
const MAX_REWRITES = 2;

/**
 * A script's narration must land in the window the target length gives: at least the minimum ("set 10 minutes: it must
 * run over, never under") and not more than the maximum. A script a little over the maximum is kept (the tolerance in
 * `spokenWindowFor`); one outside that is written again, told how far off it was: a short one adds material inside the
 * sections (not padding), a long one drops its weakest parts. Writing again stops as soon as a new draft is no nearer
 * the window than the best one so far — asking again is unlikely to help and costs a whole script. The draft nearest
 * the window is returned.
 */
export async function writeLongEnough(
  targetDurationSec: number | undefined,
  write: (lengthNote?: string) => Promise<string>,
): Promise<string> {
  const first = await write();
  if (!targetDurationSec) return first;
  const { min, max, limit, aim } = spokenWindowFor(targetDurationSec);
  // How far a draft is from what is kept: 0 inside [min, limit]; a short one by what it lacks, a long one by what is over.
  const distance = (text: string) => {
    const n = spokenCharsOf(text);
    return n < min ? min - n : n > limit ? n - limit : 0;
  };
  let best = first;
  let bestNumber = 1;
  liveCheck({
    have: spokenCharsOf(first),
    min,
    max,
    limit,
    ...(distance(first) === 0 ? { keep: 1 } : {}),
  });
  for (
    let attempt = 0;
    attempt < MAX_REWRITES && distance(best) > 0;
    attempt++
  ) {
    const have = spokenCharsOf(best);
    logger.warn("script length outside its target", {
      have,
      min,
      max,
      limit,
      attempt: attempt + 1,
    });
    const note =
      have < min
        ? `BẢN VIẾT TRƯỚC QUÁ NGẮN: chỉ ${have} ký tự lời đọc, thiếu ${min - have} so với mức tối thiểu ${min}. ` +
          `Lần này viết dài hơn: thêm ví dụ, tình huống và nhịp cười BÊN TRONG các đoạn, mở rộng phần kết; ` +
          `không lặp ý, không độn chữ. Mục tiêu khoảng ${aim}, trong khoảng ${min}–${max} ký tự lời đọc. Ghi chú hình [..] và tiêu đề không tính.`
        : `BẢN VIẾT TRƯỚC QUÁ DÀI: ${have} ký tự lời đọc, vượt ${have - max} so với mức tối đa ${max}. ` +
          `Lần này cắt bớt: bỏ đoạn hoặc ví dụ yếu nhất, gộp ý trùng, giữ các câu cười hay nhất và phần mở/kết. ` +
          `Mục tiêu khoảng ${aim} ký tự lời đọc (trong khoảng ${min}–${max}, không dưới ${min}) — nhắm vào ${aim}, đừng nhắm vào ${max}. Ghi chú hình [..] và tiêu đề không tính.`;
    const next = await write(note);
    const better = distance(next) < distance(best);
    if (better) {
      best = next;
      bestNumber = attempt + 2;
    }
    // The run ends after this check when the best draft fits, the last rewrite is used, or this one did no better.
    const ends =
      distance(best) === 0 || !better || attempt === MAX_REWRITES - 1;
    liveCheck({
      have: spokenCharsOf(next),
      min,
      max,
      limit,
      ...(ends ? { keep: bestNumber } : {}),
    });
    if (!better) {
      logger.warn("rewrite no nearer the target, stopped", {
        have: spokenCharsOf(next),
        best: spokenCharsOf(best),
      });
      break;
    }
  }
  return best;
}
