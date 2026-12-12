import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/** How a text comes on screen (built by text-motion.ts) — all calm: no bounce, spin, fly-in or shaking. */
export const TEXT_ENTRANCES = ["settle", "fade", "typewriter"] as const;
export type TextEntrance = (typeof TEXT_ENTRANCES)[number];

export interface TextMotionItem {
  id: string;
  text: string;
  /** "heading" (a title), "label" (a caption next to a picture), "keyword" (a key word called out), "list" (a line of a list). */
  role: "heading" | "label" | "keyword" | "list";
  /** The voice says the text while it's on screen (its key word lights up as it's said). */
  spoken: boolean;
  /** What the voice says around it. */
  said: string;
  /** The scene's part in the story, and whether it's the video's big moment. */
  sceneRole: string;
  hero: boolean;
}

export interface TextMotionInput {
  styleName: string;
  styleSummary: string;
  items: TextMotionItem[];
  /** The editing skill's rules for words on screen (`video-craft` §2, §4, §5 + the format's own §2), read whole. */
  skillRules?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface TextMotionChoice {
  id: string;
  entrance: TextEntrance;
  /** The text's key word (an exact substring of it), at most one; empty: none stands out. */
  emphasis: string[];
  /** The text's number counts up to its value as it comes on (only a big figure or a result, never a date, an age or a list number). */
  counter: boolean;
}

export interface TextMotionOutput {
  items: TextMotionChoice[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là biên tập viên motion graphics dựng CHỮ TRÊN HÌNH cho video dựng trong CapCut. Chữ là để DẪN MẮT, không để trang trí: mỗi thời điểm chỉ MỘT điểm nhìn chính, chữ phải đọc được ngay, chuyển động ÊM (không nảy, không xoay, không bay vào từ nhiều hướng, không rung).\n" +
  "Với MỖI chữ, chọn theo TÌNH HUỐNG của nó (nội dung, câu lời đọc quanh nó, vai trò cảnh):\n" +
  "entrance (cách vào — đều dài 5–7 khung):\n" +
  "- settle: hiện dần và phóng 96% → 100% — mặc định cho tiêu đề, từ khoá, nhãn, dòng danh sách.\n" +
  "- fade: chỉ hiện mờ dần — cho cảnh trầm, nghiêm túc, lời cảnh báo/disclaimer, cảm xúc nhẹ nhàng.\n" +
  "- typewriter: hiện từng ký tự — CHỈ cho chữ đang được GÕ trên màn hình (ô tìm kiếm, tin nhắn đang soạn, đường link); không dùng cho tiêu đề hay nhãn.\n" +
  "emphasis: MỘT cụm là TỪ KHOÁ của chữ (copy NGUYÊN VĂN, đúng hoa/thường như trong chữ) — từ mang ý nghĩa nhất, sẽ to hơn một chút và đổi màu nhấn đúng lúc giọng đọc tới; chữ chỉ 1–2 từ, hoặc không có từ nổi bật, thì để rỗng. Không bao giờ chọn cả câu.\n" +
  "counter: true CHỈ khi chữ có một CON SỐ LỚN là kết quả/số tiền/số lượng/phần trăm mà người xem nên thấy nó tăng lên (vd. 3.000.000 đồng, 78%) — số chạy từ 0 lên giá trị thật trong ~2 giây. KHÔNG bao giờ true cho năm, ngày tháng, tuổi, số thứ tự, số điện thoại, số nhỏ dưới 10, dòng danh sách, hay chữ đang được gõ. Mặc định false; cả video thường chỉ có 0–2 chữ như vậy.\n" +
  "Không dùng cùng một cách nhấn cho mọi chữ chỉ vì thói quen: cảnh nghiêm túc thì fade, chữ gõ thì typewriter, còn lại settle. Trả về đúng JSON theo schema, đủ mọi id.";

export const textMotionTask = defineTask<TextMotionInput, TextMotionOutput>({
  key: "editPlan.textMotion",
  module: "editPlan",
  label: {
    en: "Choose each on-screen text's animation",
    vi: "Chọn hiệu ứng cho từng chữ trên hình",
  },
  description: {
    en: "Reads every on-screen text with what the voice says around it and picks how it comes on (settle in, fade, typewriter for typed words) and its one key word.",
    vi: "Đọc từng chữ trên hình cùng câu lời đọc quanh nó, rồi chọn cách chữ hiện (hiện dần phóng nhẹ, mờ dần, gõ máy cho chữ đang gõ) và một từ khoá của nó.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: input.items.map((i) => i.id) },
              entrance: { type: "string", enum: [...TEXT_ENTRANCES] },
              emphasis: { type: "array", items: { type: "string" } },
              counter: { type: "boolean" },
            },
            required: ["id", "entrance", "emphasis", "counter"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    } as const;
    const text = [
      `PHONG CÁCH ĐỒ HOẠ CỦA VIDEO: ${input.styleName}\n${input.styleSummary.trim() || "(không có mô tả)"}`,
      ...(input.skillRules
        ? [`LUẬT CỦA SKILL DỰNG video-craft về CHỮ VÀ CHUYỂN ĐỘNG — đọc kỹ rồi áp dụng cho từng chữ; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`]
        : []),
      "CÁC CHỮ TRÊN HÌNH (theo thứ tự xuất hiện):",
      ...input.items.map(
        (i) =>
          `- id=${i.id} | vai trò: ${i.role} | ${i.spoken ? "được đọc lên" : "không được đọc"} | cảnh: ${i.sceneRole}${i.hero ? " (khoảnh khắc đắt)" : ""}\n  chữ: ${JSON.stringify(i.text)}\n  lời đọc quanh đó: ${JSON.stringify(i.said)}`,
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<TextMotionOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "text_motion",
    });
    if (!result?.items) throw new Error("AI không trả về hiệu ứng chữ.");
    return result;
  },
});
