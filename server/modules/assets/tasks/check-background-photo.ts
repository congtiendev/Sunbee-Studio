import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface CheckBackgroundPhotoInput {
  /** The photo, as a data URL. */
  image: string;
  /** The place it is wanted for. */
  place: string;
  provider: ProviderKey;
}

export interface BackgroundPhotoVerdict {
  /** Nothing in the photo rules it out as a background. */
  clean: boolean;
  /** What rules it out, each in a few words (empty when clean). */
  problems: string[];
}

const SCHEMA = {
  type: "object",
  properties: {
    clean: { type: "boolean" },
    problems: { type: "array", items: { type: "string" } },
  },
  required: ["clean", "problems"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn kiểm một ảnh chụp thật trước khi nó được dùng làm NỀN cho video (nhân vật hoạt hình sẽ được ghép lên trên). Nhìn kỹ cả ảnh, kể cả các góc và mép ảnh, rồi trả `clean: true` CHỈ KHI không có điều nào dưới đây; nếu có, `clean: false` và ghi từng điều trong `problems` bằng vài từ.\n" +
  "KHÔNG DÙNG ĐƯỢC nếu ảnh có:\n" +
  "- LOGO hoặc TÊN THƯƠNG HIỆU của một bên khác (trang ảnh, hãng, cửa hàng, báo, kênh), kể cả logo mờ hay chìm, ở góc hay giữa ảnh;\n" +
  "- WATERMARK, dấu bản quyền, đường dẫn trang web, chữ chồng lên ảnh, chữ quảng cáo, tên người chụp;\n" +
  "- khung viền, nhãn giá, nút bấm, thanh công cụ hay ảnh chụp màn hình;\n" +
  "- NGƯỜI nhìn rõ trong ảnh (nơi cần là nơi trống) — người rất nhỏ ở xa, không thấy mặt, thì được;\n" +
  "- ảnh ghép nhiều ảnh, ảnh chia đôi, ảnh minh hoạ/vẽ/3D dựng (cần ảnh CHỤP thật), ảnh bị lọc màu hay làm mờ mạnh;\n" +
  "- không phải nơi chốn được yêu cầu (ảnh sản phẩm, ảnh studio nền trắng, nơi khác hẳn loại đã nêu).\n" +
  "Chữ nằm tự nhiên trong cảnh (biển hiệu trên phố xa, gáy sách) không đọc rõ được thì KHÔNG tính là lỗi; một logo hoặc tên hãng đọc được thì tính. Khi không chắc về logo hay watermark, coi là CÓ.";

/**
 * Looks at a candidate background photo and says whether it is clean — no logo, watermark, overlaid words, readable
 * people, collage, drawing — so a real background never carries someone else's mark (22/11/2026: a living-room photo
 * came with another site's logo).
 */
export const checkBackgroundPhotoTask = defineTask<CheckBackgroundPhotoInput, BackgroundPhotoVerdict>({
  key: "asset.checkBackgroundPhoto",
  module: "assets",
  label: { en: "Check a background photo", vi: "Kiểm ảnh nền thật" },
  description: {
    en: "Looks at a found photo and rejects one with a logo, a watermark, words over it, people, a collage or a drawing, so a real background is always clean.",
    vi: "Nhìn ảnh tìm được và loại ảnh có logo, watermark, chữ chồng lên, người, ảnh ghép hay tranh vẽ, để nền ảnh thật luôn sạch.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const result = await providerFor(ctx, input.provider).generateStructured<BackgroundPhotoVerdict>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: `Nơi cần cho video: ${input.place}`,
      images: [input.image],
      effort: "low",
      schema: SCHEMA,
      schemaName: "background_photo_check",
    });
    if (!result) throw new Error("AI không trả về kết quả kiểm ảnh.");
    const problems = (result.problems ?? []).map((p) => p.trim()).filter(Boolean);
    // A "clean" that still lists a problem is not clean.
    return { clean: result.clean === true && problems.length === 0, problems };
  },
});
