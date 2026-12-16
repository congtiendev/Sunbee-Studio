import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { FILM_REVIEW_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface CartoonReviewInput {
  /** The scene's work sheet (narration, what must be seen). */
  job: string;
  /** The contact sheet of the scene's moments (captions on), as a data URL. */
  sheet: string;
  /** What the app's own check printed (drawings count, warnings). */
  facts: string[];
}

export interface CartoonProblem {
  severity: "must" | "minor";
  problem: string;
  fix: string;
}

export interface CartoonReviewOutput {
  problems: CartoonProblem[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người soát khắt khe của một phim hoạt hình vẽ bằng code: xem tấm ảnh các thời điểm của một cảnh (phụ đề bật, số đỏ là giây) và chỉ ra lỗi THẤY ĐƯỢC.\n" +
  "Soát từng điều: (1) mỗi nhịp của tả cảnh có thấy trên hình không — thiếu nhịp là 'must'; (2) đúng người đang nói thì miệng mở; (3) tay đặt đúng chỗ, không che mặt người khác, chân chạm đất, không vật nào bị khung cắt; (4) mặt, chữ, vật quan trọng nằm trên 140 px dưới cùng (phụ đề ở đó); (5) hai thời điểm kề nhau phải khác nhau — đứng yên như ảnh tĩnh cả cảnh là 'must'; (6) ảnh sản phẩm (nếu phiếu việc có) phải thấy rõ, đúng sản phẩm, không bị vẽ lại méo; (7) chữ trên hình đủ dấu tiếng Việt; (8) không nhà nước, chính trị, thương hiệu thật.\n" +
  "Chỉ nêu tối đa ba lỗi nặng nhất là 'must', mỗi lỗi kèm cách sửa cụ thể bằng ngôn ngữ dựng cảnh (đổi hành động, đổi chỗ đặt, thêm emote…). Lỗi nhỏ ghi 'minor'. Đừng bịa lỗi không thấy trên hình; không có gì đáng sửa thì trả mảng rỗng.";

export const cartoonReviewTask = defineTask<CartoonReviewInput, CartoonReviewOutput>({
  key: "codeVideo.cartoonReview",
  module: "world",
  label: { en: "Cartoon film: look at a scene", vi: "Phim hoạt hình: soát khung hình một cảnh" },
  description: {
    en: "Looks at a drawn scene's contact sheet and names what must be mended.",
    vi: "Xem tấm ảnh các thời điểm của cảnh đã vẽ, chỉ ra lỗi phải sửa.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        problems: {
          type: "array",
          items: {
            type: "object",
            properties: { severity: { type: "string", enum: ["must", "minor"] }, problem: { type: "string" }, fix: { type: "string" } },
            required: ["severity", "problem", "fix"],
            additionalProperties: false,
          },
        },
      },
      required: ["problems"],
      additionalProperties: false,
    } as const;
    const text = [input.job, ...(input.facts.length ? ["", "App đã kiểm:", ...input.facts.map((f) => `- ${f}`)] : []), "", "Ảnh kèm theo: các thời điểm của cảnh."].join("\n");
    const result = await providerFor(ctx, "claude").generateStructured<CartoonReviewOutput>({
      maxTokens: FILM_REVIEW_OUTPUT_TOKENS,
      model: writingModelFor("claude"),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      images: [input.sheet],
      imageLabels: ["các thời điểm của cảnh"],
      schema,
      schemaName: "cartoon_review",
      cacheSystem: true,
    });
    if (!result?.problems) throw new Error("AI không trả về kết quả soát.");
    return result;
  },
});
