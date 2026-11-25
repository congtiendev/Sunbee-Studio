import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { CHARACTER_ROSTER_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type {
  AiEffort,
  ProviderKey,
} from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface DescribeCharactersInput {
  scriptText: string;
  /** Characters the scenes use that the roster has no look for yet: their exact names, scenes and what they do. */
  needed: { name: string; scenes: number[]; actions: string[] }[];
  /** The roster as it stands (name — look), so the new people fit it and don't repeat it. */
  existing: { name: string; appearance: string }[];
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface DescribeCharactersOutput {
  characters: { name: string; appearance: string }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    characters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          appearance: { type: "string" },
        },
        required: ["name", "appearance"],
        additionalProperties: false,
      },
    },
  },
  required: ["characters"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn chốt NGOẠI HÌNH cho các nhân vật còn thiếu của một video. Bạn được cho kịch bản, danh sách nhân vật ĐÃ CÓ (kèm ngoại hình) và danh sách nhân vật CẦN BỔ SUNG (tên, các cảnh họ xuất hiện, việc họ làm).\n" +
  "- Với MỖI nhân vật cần bổ sung, dùng ĐÚNG tên đã cho (không đổi, không thêm, không bớt), viết `appearance` NGẮN GỌN để nhận ra đúng người đó ở mọi cảnh. BẮT BUỘC nêu NGẮN GỌN (tối đa ~40 từ), chỉ những gì quyết định AI là ai: giới tính; nhóm tuổi bằng chữ (trẻ, trung niên, lớn tuổi — KHÔNG ghi số tuổi); kiểu tóc và màu tóc; kính hoặc phụ kiện nhận diện nổi bật nhất; trang phục chính và màu (kiểu dáng đơn giản); tối đa MỘT đặc điểm nhận diện riêng khác. KHÔNG tả khuôn mặt (hình dáng mặt, màu da, lông mày, mắt, mũi, miệng), chiều cao, nếp nhăn: nhân vật được vẽ theo tỉ lệ và gương mặt đơn giản của skill ảnh, tả chi tiết mặt làm ảnh bị tả thực.\n" +
  "- Chi tiết kịch bản không nói thì TỰ CHỌN một lựa chọn cụ thể, hợp vai (nghề, hoàn cảnh, tuổi). Quan hệ phải hợp lý (bố/mẹ của nhân vật chính thì lớn tuổi hơn và có nét gợi người con; người cùng công ty ăn mặc theo môi trường làm việc).\n" +
  "- Mỗi người một nét nhận diện RÕ và KHÁC nhau, không trùng nhân vật đã có hay nhau (khác dáng mặt, kiểu tóc, màu áo hoặc phụ kiện).\n" +
  "- KHÔNG ghi phong cách hình (hoạt hình, ảnh thật, 3D, nét vẽ…) — phong cách do skill ảnh của video quyết định. Người Việt trừ khi kịch bản nói khác. Trả lời cùng ngôn ngữ với kịch bản.";

/**
 * The roster comes from one early pass that keeps only the people present throughout; the scenes then use many more
 * (a girlfriend, colleagues, an expert). This writes the look of those, in the roster's own voice, so every scene can
 * draw them the same and the character sheet has them all.
 */
export const describeCharactersTask = defineTask<
  DescribeCharactersInput,
  DescribeCharactersOutput
>({
  key: "script.describeCharacters",
  module: "script",
  label: {
    en: "Describe the missing characters",
    vi: "Bổ sung ngoại hình nhân vật còn thiếu",
  },
  description: {
    en: "After the scene breakdown: writes the look of every character the scenes use (in 2+ scenes) that the roster lacks, consistent with the roster, so the character sheet and every image draw them the same.",
    vi: "Sau khi phân cảnh: viết ngoại hình cho mọi nhân vật các cảnh dùng (từ 2 cảnh) mà danh sách chưa có, hợp với danh sách hiện có, để bảng nhân vật và mọi ảnh vẽ họ giống nhau.",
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
      "NHÂN VẬT ĐÃ CÓ:",
      ...(input.existing.length
        ? input.existing.map((c) => `- ${c.name}: ${c.appearance}`)
        : ["(chưa có)"]),
      "",
      "NHÂN VẬT CẦN BỔ SUNG:",
      ...input.needed.map(
        (n) =>
          `- ${n.name} — cảnh ${n.scenes.join(", ")}${n.actions.length ? ` — việc họ làm: ${n.actions.join("; ")}` : ""}`,
      ),
      "",
      "KỊCH BẢN:",
      input.scriptText,
    ].join("\n");
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<DescribeCharactersOutput>({
      maxTokens: CHARACTER_ROSTER_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text,
      effort: input.effort ?? "low",
      schema: SCHEMA,
      schemaName: "describe_characters",
    });
    return result ?? { characters: [] };
  },
});
