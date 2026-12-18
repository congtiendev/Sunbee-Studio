import {
  CAPTION_MAX_CHARS,
  HASHTAG_MAX,
  HASHTAG_MIN,
  captionProblems,
  withDefaultHashtag,
} from "../../../../shared/caption.js";
import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { CaptionResult } from "../../../../shared/types.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type {
  AiEffort,
  ProviderKey,
} from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface CaptionScriptInput {
  /** The whole script of the version, never shortened. */
  scriptText: string;
  /** The video's genre in words ("bán hàng"…). */
  videoGenre?: string;
  language: "vi" | "en";
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

registerAnswerCheck("script.caption", (_data, value) =>
  captionProblems(value as CaptionResult),
);

const SCHEMA = {
  type: "object",
  properties: {
    caption: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
  },
  required: ["caption", "hashtags"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn viết CAPTION và HASHTAG đăng kèm một video bán hàng ngắn (TikTok, Reels, Shorts). Mục đích duy nhất: làm người lướt thấy MUỐN MUA / muốn bấm giỏ hàng. Caption KHÔNG phải tóm tắt video, không kể lại câu chuyện hay liệt kê thông số trong kịch bản — video đã làm việc đó.\n\n" +
  "CAPTION\n" +
  `- Ngắn: tối đa ${CAPTION_MAX_CHARS} ký tự, 1–2 dòng (xuống dòng bằng \\n).\n` +
  '- Một lợi ích hoặc một cảm giác người mua nhận được (hết nỗi đau, thơm tho, khỏi mất công, được người ta nhớ ơn…), nói thẳng với "bạn", kèm tên sản phẩm nếu vừa đủ chỗ.\n' +
  '- KHÔNG có lời rủ kiểu "bấm giỏ hàng nha", "chốt đơn", "mua ngay": caption chỉ nói lợi ích, để người xem tự muốn mua.\n' +
  "- Chỉ nói điều kịch bản có; không bịa số liệu, công dụng, giá, khuyến mãi.\n" +
  "- Giọng người thật, gần gũi, có thể hơi tò mò hay hài; tối đa 1–2 emoji; không CHỮ HOA cả câu; không sáo rỗng.\n" +
  "- KHÔNG đặt hashtag trong caption. Không nhắc nhà nước, chính phủ, quốc gia, chính trị.\n\n" +
  "HASHTAG\n" +
  `- ${HASHTAG_MIN}–${HASHTAG_MAX} hashtag NGẮN, khác nhau, mỗi cái bắt đầu bằng \"#\", viết liền, tiếng Việt KHÔNG DẤU (ví dụ #quanoel, #kemduongtay; tên thương hiệu giữ nguyên chữ), không dấu câu bên trong.\n` +
  "- Chọn thứ người MUỐN MUA đang tìm: loại sản phẩm, nhu cầu/dịp mua, tên thương hiệu nếu có. Không hashtag dài kể chuyện, không #fyp #viral. Đừng viết #xuhuong: app tự thêm.\n\n" +
  "Viết bằng ngôn ngữ của kịch bản. Câu trả lời sai luật (caption dài, có hashtag trong caption, số hashtag) sẽ bị trả lại.";

/** "Caption + hashtag": reads the whole script once and writes the post text to paste under the video. */
export const captionScriptTask = defineTask<CaptionScriptInput, CaptionResult>({
  key: "script.caption",
  module: "script",
  label: { en: "Caption + hashtags", vi: "Caption + hashtag" },
  description: {
    en: "Reads the whole script and writes a very short, buyer-pulling caption and 4–6 short hashtags to copy under the video (not a summary of the video).",
    vi: "Đọc toàn bộ kịch bản, viết caption rất ngắn đánh vào người mua và 4–6 hashtag ngắn để copy dán dưới video (không tóm tắt video).",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const text = [
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      `Ngôn ngữ: ${input.language === "en" ? "tiếng Anh" : "tiếng Việt"}.`,
      `KỊCH BẢN (toàn bộ, ${input.scriptText.length} ký tự):\n${input.scriptText}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<CaptionResult>({
      model: input.model ?? defaultModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema: SCHEMA,
      schemaName: "video_caption",
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      check: { kind: "script.caption", data: null },
    });
    if (!result) throw new Error("AI không trả về caption.");
    const problems = captionProblems(result);
    if (problems.length)
      throw new Error(`Caption AI trả chưa nhận được: ${problems.join("; ")}`);
    return {
      caption: result.caption.trim(),
      hashtags: withDefaultHashtag(result.hashtags),
    };
  },
});
