import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ResearchMediaType } from "../../../../shared/types.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface SearchQueryInput {
  description: string;
  sceneContext?: string;
  mediaType: ResearchMediaType;
  provider: ProviderKey;
}

const QUERY_SCHEMA = {
  type: "object",
  properties: { queries: { type: "array", items: { type: "string" } } },
  required: ["queries"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn viết từ khoá để tìm ảnh trên Google Ảnh. Từ mô tả bức ảnh một cảnh video cần (thường dài, có thể bằng tiếng Việt), hãy tạo 3 truy vấn ngắn, mỗi truy vấn 2–6 từ, xếp từ chính xác nhất đến rộng hơn — truy vấn sau là phương án dự phòng khác hướng, không lặp lại truy vấn trước.\n" +
  "- Giữ chủ thể chính và TÊN RIÊNG (địa danh, người, tổ chức, sự kiện, sản phẩm) — đó là thứ giúp Google trả đúng ảnh.\n" +
  "- Bỏ mọi chữ thừa: \"ảnh chụp\", \"hình ảnh\", \"độ phân giải cao\", \"đẹp\", tính từ ánh sáng/màu/góc máy, câu giải thích. Chỉ giữ một từ chỉ loại ảnh khi nó quyết định kết quả (bản đồ, sơ đồ, flycam, bên trong, map, diagram).\n" +
  "- Mô tả có nhiều phương án (\"... hoặc ...\") thì mỗi phương án thành một truy vấn riêng.\n" +
  "- Viết bằng ngôn ngữ mà chủ thể được đăng ảnh nhiều nhất: chủ thể Việt Nam dùng tên tiếng Việt có dấu, chủ thể quốc tế hoặc khái niệm khoa học dùng tiếng Anh.\n" +
  "- Không dùng dấu ngoặc kép, toán tử tìm kiếm hay dấu câu thừa.";

export const searchQueryTask = defineTask<SearchQueryInput, string[]>({
  key: "asset.searchQuery",
  module: "assets",
  label: { en: "Image search keywords", vi: "Từ khoá tìm ảnh" },
  description: {
    en: "Turns a scene's long picture description into a few short, precise queries for Google Images (subject and proper names, no filler).",
    vi: "Rút mô tả ảnh dài của cảnh thành vài truy vấn ngắn, chính xác để tìm trên Google Ảnh (giữ chủ thể và tên riêng, bỏ chữ thừa).",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const result = await providerFor(ctx, input.provider).generateStructured<{ queries: string[] }>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: [
        `Loại tài nguyên: ${input.mediaType}`,
        `Mô tả tài nguyên: ${input.description}`,
        input.sceneContext ? `Bối cảnh cảnh quay: ${input.sceneContext}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      effort: "low",
      schema: QUERY_SCHEMA,
      schemaName: "image_queries",
    });
    return (result?.queries ?? []).map((q) => q.trim()).filter(Boolean).slice(0, 5);
  },
});
