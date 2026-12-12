import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

/** One post as the AI reads it: its words and its most liked comments. */
export interface RateVideoPost {
  index: number;
  text: string;
  likes: number;
  replies: number;
  /** The most liked comments (words and hearts). */
  comments: { text: string; likes: number }[];
}

export interface RateVideoInput {
  posts: RateVideoPost[];
  provider: ProviderKey;
}

export interface RateVideoResult {
  items: {
    index: number;
    fun: number;
    hook: number;
    fit: "good" | "ok" | "hard";
    style: "fast" | "story";
    reason: string;
  }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          fun: { type: "integer" },
          hook: { type: "integer" },
          fit: { type: "string", enum: ["good", "ok", "hard"] },
          style: { type: "string", enum: ["fast", "story"] },
          reason: { type: "string" },
        },
        required: ["index", "fun", "hook", "fit", "style", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người chọn bài Threads để làm video TikTok ngắn: video đọc bài gốc rồi đọc các bình luận hay (chụp màn hình thẻ bình luận đè lên clip nền, chèn meme ở câu chốt).\n" +
  "Cho vài bài, mỗi bài có nội dung, số tim, số bình luận và các bình luận nhiều tim nhất. Chấm TỪNG bài:\n" +
  "- fun (0–10): bình luận có buồn cười, có câu chốt, cà khịa, chuyện bất ngờ không — đọc lên có làm người xem cười không.\n" +
  "- hook (0–10): bài gốc có khiến người xem muốn xem tiếp không (câu hỏi gợi tò mò, tình huống lạ, chủ đề ai cũng có chuyện để kể).\n" +
  "- fit: good = làm video được ngay, nhiều bình luận hay đủ cho một video; ok = làm được nhưng bình thường; hard = khó (bình luận nhạt, lặp, ít chữ, chủ yếu là ảnh, quảng cáo, chính trị, chuyện buồn/nặng không hợp video vui).\n" +
  "- style: fast = bài gom nhiều câu trả lời ngắn (mỗi người kể một ý: quy tắc, mẹo, trải nghiệm); story = một câu chuyện kể liền mạch (tác giả kể nhiều phần, hoặc một chuỗi bình luận kể tiếp nhau).\n" +
  "- reason: MỘT câu tiếng Việt ngắn nói vì sao (vd. 'Nhiều câu trả lời tự giễu rất hài, hợp video tổng hợp nhanh').\n" +
  "Trả {items: [{index, fun, hook, fit, style, reason}]} cho mọi bài, không giải thích thêm.";

/**
 * Tier 2 of "can this post become a video": the AI reads a few posts with their best comments and says how funny they
 * are, how strong the opening is, whether they make a video, in which style, and why.
 */
export const rateVideoTask = defineTask<RateVideoInput, RateVideoResult>({
  key: "threadsVideo.rateVideo",
  module: "threads-video",
  label: {
    en: "Rate posts as videos",
    vi: "Chấm bài làm được video",
  },
  description: {
    en: "Reads posts with their most liked comments and rates how funny and gripping a video of each would be, whether it is worth making, and in which edit style.",
    vi: "Đọc bài cùng các bình luận nhiều tim nhất và chấm độ hài, độ cuốn, bài có đáng làm video không và nên dựng kiểu nào.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<RateVideoResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: input.posts
        .map(
          (p) =>
            `[${p.index}] (${p.likes.toLocaleString("vi-VN")} tim, ${p.replies.toLocaleString("vi-VN")} bình luận)\n${p.text}\n` +
            p.comments
              .map(
                (c) =>
                  `  - (${c.likes.toLocaleString("vi-VN")} tim) ${c.text || "(chỉ có ảnh)"}`,
              )
              .join("\n"),
        )
        .join("\n\n"),
      effort: "low",
      schema: SCHEMA,
      schemaName: "video_ratings",
    });
    if (!result) throw new Error("AI không chấm được các bài.");
    const clamp = (v: unknown) =>
      Math.max(0, Math.min(10, Math.round(Number(v) || 0)));
    return {
      items: (result.items ?? []).map((i) => ({
        index: Number(i.index),
        fun: clamp(i.fun),
        hook: clamp(i.hook),
        fit: i.fit === "good" || i.fit === "hard" ? i.fit : "ok",
        style: i.style === "story" ? "story" : "fast",
        reason: String(i.reason ?? "").trim(),
      })),
    };
  },
});
