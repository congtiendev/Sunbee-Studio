import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import {
  PUBLISH_DESCRIPTION_MAX,
  PUBLISH_NAME_MAX,
  publishProblems,
  type CapcutPublishInfo,
} from "../../../../shared/capcut-templates.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface PublishInfoInput {
  /** The template's name in Sunbee, CapCut's own title and description of the template it came from. */
  title: string;
  originalTitle: string;
  originalDescription: string;
  /** The cover's words, line by line. */
  coverWords: string[];
  /** The words the laid voice reads, line by line. */
  voiceLines: string[];
  durationMs: number;
  /** How many pictures the person puts in (the template's slots). */
  slots: number;
  provider: ProviderKey;
}

registerAnswerCheck("capcutTemplates.publishInfo", (_data, value) => {
  const answer = value as CapcutPublishInfo | null;
  return publishProblems({
    name: String(answer?.name ?? ""),
    description: String(answer?.description ?? ""),
  });
});

const SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    description: { type: "string" },
  },
  required: ["name", "description"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  'Bạn đặt tên và viết mô tả cho một mẫu video CapCut sắp được đăng ở mục "Đăng làm mẫu" (người khác thấy mẫu trong kho mẫu, bấm vào rồi thay ảnh của họ). Viết tiếng Việt có dấu.\n' +
  `1. \`name\` — tên mẫu, TỐI ĐA ${PUBLISH_NAME_MAX} ký tự khi tách dấu: mỗi dấu tiếng Việt tính thêm một ký tự (CapCut đếm như vậy: "Hưng Yên" = 10, "Đà Lạt" = 8, "Chill" = 5). Đếm kỹ trước khi trả lời. Một ý gọn, dễ nhớ, đúng chất mẫu (nơi chốn, cảm xúc hoặc kiểu video). Không emoji, không hashtag, không dấu chấm cuối.\n` +
  `2. \`description\` — mô tả, TỐI ĐA ${PUBLISH_DESCRIPTION_MAX} ký tự khi tách dấu (cùng cách đếm). Một câu nói mẫu hợp để làm gì và cần mấy ảnh (vd. "Vlog du lịch 2 ảnh, nhạc chill, chữ kiểu tạp chí"). Tối đa 1 emoji, không hashtag.\n` +
  "Dựa vào tên mẫu, chữ trên ảnh bìa, lời đọc và mô tả gốc của CapCut; không bịa điều không có. Không nhắc chính trị, nhà nước.";

/** Writes the name and description a CapCut template is published with. */
export const publishInfoTask = defineTask<PublishInfoInput, CapcutPublishInfo>({
  key: "capcutTemplates.publishInfo",
  module: "capcut-templates",
  label: {
    en: "Name and describe a CapCut template to publish",
    vi: "Đặt tên và mô tả mẫu CapCut để đăng",
  },
  description: {
    en: `Reads the template's name, cover words and voice, and writes the name (≤ ${PUBLISH_NAME_MAX} characters) and description (≤ ${PUBLISH_DESCRIPTION_MAX}) for CapCut's "Publish as template".`,
    vi: `Đọc tên mẫu, chữ bìa và lời đọc, viết tên (≤ ${PUBLISH_NAME_MAX} ký tự) và mô tả (≤ ${PUBLISH_DESCRIPTION_MAX}) cho "Đăng làm mẫu" của CapCut.`,
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const lines = (title: string, list: string[]) =>
      `${title}:\n${list.length > 0 ? list.map((l) => `- ${l}`).join("\n") : "(không có)"}`;
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<CapcutPublishInfo>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        `TÊN MẪU TRONG SUNBEE: ${input.title}\n` +
        (input.originalTitle && input.originalTitle !== input.title
          ? `TÊN GỐC TRÊN CAPCUT: ${input.originalTitle}\n`
          : "") +
        (input.originalDescription
          ? `MÔ TẢ GỐC TRÊN CAPCUT: ${input.originalDescription}\n`
          : "") +
        `ĐỘ DÀI: ${Math.round(input.durationMs / 1000)} giây · ${input.slots} ảnh cần thay\n\n` +
        `${lines("CHỮ TRÊN ẢNH BÌA", input.coverWords)}\n\n${lines("LỜI ĐỌC", input.voiceLines)}`,
      check: { kind: "capcutTemplates.publishInfo", data: null },
      effort: "low",
      schema: SCHEMA,
      schemaName: "template_publish_info",
    });
    if (!result) throw new Error("AI không trả về tên và mô tả.");
    return {
      name: String(result.name ?? "").trim(),
      description: String(result.description ?? "").trim(),
    };
  },
});
