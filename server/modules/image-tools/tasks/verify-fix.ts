import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface VerifyFixInput {
  /** The same frame before and after the fix (data URLs). */
  before: string;
  after: string;
  /** What was wrong with the picture. */
  problem: string;
  provider: ProviderKey;
}

export interface VerifyFixResult {
  /** The fault is gone from the picture after, and nothing that belonged is lost or torn. */
  fixed: boolean;
  /** What the AI sees after, in one line. */
  note: string;
}

const SCHEMA = {
  type: "object",
  properties: {
    fixed: { type: "boolean" },
    note: { type: "string" },
  },
  required: ["fixed", "note"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn kiểm một lần sửa ảnh bằng bút xoá. ẢNH 1 là TRƯỚC khi sửa, ẢNH 2 là SAU khi sửa (cùng một khung). Đọc LỖI cần sửa rồi nhìn ẢNH 2 như người xem lướt 2–3 giây.\n" +
  "`fixed` = true CHỈ KHI cả hai: (1) lỗi đó KHÔNG CÒN thấy được ở ảnh 2 (vật thừa đã mất hẳn, không còn nửa vật, không còn viền hay mảnh của nó); (2) ảnh 2 không hỏng thêm chỗ nào người xem nhận ra (không lủng lỗ trên người/vật, không mất tay, mặt, tóc, không vết lem). Chỉ xoá được vài mảnh nhỏ mà vật vẫn còn nhận ra → false.\n" +
  "Dải bàn ở ĐÁY sprite (người ngồi sau bàn): xoá dải gỗ đi, người còn lại cắt THẲNG, gọn ở mép bàn là ĐÚNG. Lỗi đã hết khi MẢNG GỖ (phần tô màu gỗ) không còn; những thứ sau vẫn ĐÚNG, không phải lỗi còn sót: một NÉT VIỀN MẢNH, thẳng dọc mép cắt dưới người (đó là viền đáy áo — mép bàn cũ — có thể dài hơn thân một chút), và đồ vốn ĐỨNG TRÊN bàn (đế micro, cốc, chân đèn) còn nguyên, lòi xuống dưới mép cắt — khi ghép, chúng đứng trên bàn của nền (26/11/2026: lần sửa đúng của cảnh 13/2 bị đánh trượt vì nét viền và đế micro). Nhưng áo, thân, tay của người phải còn NGUYÊN: vạt áo mất một mảng, áo khuyết hình lạ, một bên thân mất → false (26/11/2026: nửa áo hoodie bị xoá vì tưởng là mép bàn). Mặt bàn, sàn, tường của một ẢNH NỀN thì không phải xoá: còn nguyên là đúng.\n" +
  "`note`: một câu ngắn, thấy gì ở ảnh 2 (\"tai nghe trên đầu vẫn còn, chỉ mất hai mảnh đệm tai\"; \"micro trên bàn đã mất, bàn và tường liền mạch\").";

/**
 * Looks at a picture before and after an automatic fix (user 26/11/2026: the eraser took 0.5% of a sprite sheet — two
 * ear pads — and the fix was saved as done while the headphones were still on the head). A fix is saved only when the
 * fault is gone and nothing else was torn.
 */
export const verifyFixTask = defineTask<VerifyFixInput, VerifyFixResult>({
  key: "imageTools.verifyFix",
  module: "image-tools",
  label: { en: "Check an automatic fix", vi: "Kiểm lần sửa tự động" },
  description: {
    en: "Compares a picture before and after an automatic erase: saved only when the fault is gone and nothing else was torn.",
    vi: "So ảnh trước và sau một lần xoá tự động: chỉ lưu khi lỗi đã hết và không hỏng thêm chỗ nào.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const result = await providerFor(ctx, input.provider).generateStructured<VerifyFixResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: `LỖI cần sửa: ${input.problem}\nẢNH 1 = trước, ẢNH 2 = sau.`,
      images: [input.before, input.after],
      effort: "low",
      schema: SCHEMA,
      schemaName: "verify_fix",
    });
    if (!result) throw new Error("AI không trả lời lần kiểm.");
    return { fixed: Boolean(result.fixed), note: String(result.note ?? "").trim() };
  },
});
