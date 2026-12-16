import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import {
  MAX_PRODUCT_IMAGES,
  type ProductPhotoNeed,
} from "../../../../shared/product-images.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface ProductPhotoPlanInput {
  videoName: string;
  /** Every scene of the breakdown, in order (narration and what the picture shows, whole). */
  scenes: { index: number; narration: string; visualDescription: string }[];
  /** The recurring objects the script names (name — look): the product is one of them. */
  objects: string[];
  provider: ProviderKey;
}

const SCHEMA = {
  type: "object",
  properties: {
    photos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          scenes: { type: "array", items: { type: "integer" } },
          reason: { type: "string" },
        },
        required: ["label", "scenes", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["photos"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn đọc kịch bản đã chia cảnh của một video BÁN HÀNG và quyết định cần người dùng chụp/cung cấp bao nhiêu ẢNH THẬT của sản phẩm. Ảnh thật được chèn nguyên vẹn vào hình ở chỗ sản phẩm xuất hiện (AI không vẽ lại sản phẩm), nên số ảnh phụ thuộc vào những gì các phân cảnh đòi hỏi, không phải một số cố định.\n" +
  "Mỗi ảnh là MỘT góc nhìn hay trạng thái khác thật sự của sản phẩm mà cảnh cần cho người xem thấy chính món hàng: toàn thể món hàng, cận một bộ phận được nêu trong lời đọc (đầu cáp, mặt sau, nút bấm…), món hàng đã mở nắp/xé miệng, bộ sản phẩm đủ phụ kiện…\n" +
  '- Ảnh nào cũng là SẢN PHẨM ĐỨNG MỘT MÌNH, tách nền (PNG nền trong): không người, không bàn tay cầm hay giữ, không đổ ra tay, không đang đeo hay đang dùng, không đặt trên bàn hay cạnh vật khác. Nhân vật trong video được vẽ bằng code và sẽ tự cầm, đổ, dùng sản phẩm — nên cảnh có tay cầm hay người dùng vẫn chỉ đòi ảnh sản phẩm một mình, và `label` không được nhắc tay, người, hay hành động (không viết "tay cầm gói", "đổ viên ra lòng bàn tay", "đang dùng").\n' +
  "- Chỉ tính cảnh mà SẢN PHẨM thật sự hiện trên hình như vật được bán. Không tính cảnh chỉ có người, đồ vật khác (điện thoại, laptop của người dùng…), cảnh mô tả hậu quả khi chưa dùng sản phẩm, hay sơ đồ/hình cắt bên trong được vẽ để giải thích.\n" +
  "- Hai cảnh cần cùng một góc nhìn thì dùng chung MỘT ảnh: ghi cả hai số cảnh vào `scenes` của ảnh đó, không đòi ảnh thứ hai.\n" +
  "- Không đòi ảnh thừa cho đủ số: kịch bản chỉ cho thấy món hàng một lần thì chỉ cần một ảnh. Ít nhất 1 ảnh, nhiều nhất " +
  MAX_PRODUCT_IMAGES +
  " ảnh.\n" +
  '- `label`: tên ảnh cần, ngắn gọn, nói rõ góc nhìn để người dùng biết chụp gì (ví dụ "Cả sợi cáp, thấy hai đầu", "Cận đầu cáp có đèn LED", "Gói đã xé miệng, thấy viên bên trong"). `scenes`: số thứ tự (index) các cảnh dùng ảnh đó, đúng số trong danh sách. `reason`: một câu ngắn vì sao cảnh cần ảnh này.\n' +
  "- Đặt ảnh toàn thể trước, rồi các ảnh cận/tình huống theo thứ tự cảnh đầu tiên dùng chúng.\n" +
  "- Không bịa sản phẩm hay tính năng ngoài kịch bản. Trả lời bằng tiếng Việt.";

export const productPhotoPlanTask = defineTask<
  ProductPhotoPlanInput,
  ProductPhotoNeed[]
>({
  key: "asset.productPhotoPlan",
  module: "assets",
  label: { en: "Product photos needed", vi: "Ảnh sản phẩm cần có" },
  description: {
    en: "Reads a sales video's scenes and lists the real product photos it needs (one per distinct view the scenes show), with the scenes that use each.",
    vi: "Đọc các phân cảnh của video bán hàng và liệt kê những ảnh thật của sản phẩm cần có (mỗi góc nhìn khác nhau một ảnh), kèm các cảnh dùng ảnh đó.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const known = new Set(input.scenes.map((s) => s.index));
    const result = await providerFor(ctx, input.provider).generateStructured<{
      photos: ProductPhotoNeed[];
    }>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: [
        `Video: ${input.videoName}`,
        input.objects.length
          ? `Vật phẩm đặc thù trong kịch bản:\n${input.objects.join("\n")}`
          : null,
        "Các cảnh:",
        ...input.scenes.map(
          (s) =>
            `Cảnh ${s.index}\n  Lời đọc: ${s.narration || "(không lời)"}\n  Hình: ${s.visualDescription}`,
        ),
      ]
        .filter(Boolean)
        .join("\n"),
      effort: "low",
      schema: SCHEMA,
      schemaName: "product_photo_plan",
    });
    const photos = (result?.photos ?? [])
      .map((p) => ({
        label: p.label.trim(),
        scenes: [...new Set(p.scenes.filter((n) => known.has(n)))].sort(
          (a, b) => a - b,
        ),
        reason: p.reason.trim(),
      }))
      .filter((p) => p.label)
      .slice(0, MAX_PRODUCT_IMAGES);
    if (photos.length === 0)
      throw new Error("AI chưa chỉ ra ảnh sản phẩm nào cần có — thử lại.");
    return photos;
  },
});
