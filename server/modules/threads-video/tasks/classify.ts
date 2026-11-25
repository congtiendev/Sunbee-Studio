import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface ClassifyPostsInput {
  /** The posts to file: `index` is how the answer points back at one. The text goes in whole. */
  posts: { index: number; text: string }[];
  /** Names of the topics that exist already. */
  topics: string[];
  provider: ProviderKey;
}

export interface ClassifyPostsResult {
  /** The topic of each post, by `index`; "" when the post says too little to file. */
  items: { index: number; topic: string }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, topic: { type: "string" } },
        required: ["index", "topic"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn xếp các bài đăng Threads vào chủ đề. Mỗi bài có số thứ tự (`index`) và nội dung. Với MỌI bài, trả `topic`:\n" +
  "- Hợp với một chủ đề đã có thì dùng ĐÚNG tên chủ đề đó (giữ nguyên chữ).\n" +
  '- Không hợp chủ đề nào thì đặt chủ đề mới: ngắn (1–4 từ), là một lĩnh vực rộng chứ không phải chuyện riêng của bài (ví dụ: "Làm đẹp – da liễu", "Tình cảm – gia đình", "Giải trí", "Tin tức – xã hội", "Công nghệ", "Tiền bạc – công việc", "Ẩm thực", "Du lịch", "Thể thao", "Thời trang", "Sức khoẻ", "Hài hước – meme"). Viết cùng ngôn ngữ với bài.\n' +
  "- Các bài cùng lĩnh vực phải dùng CÙNG MỘT tên (đừng mỗi bài một tên khác nhau). Tên người, tên chương trình hay sự kiện cụ thể không làm chủ đề — gom về lĩnh vực của nó.\n" +
  "- Bài trống, chỉ có hình, hoặc không hiểu được nội dung: để `topic` là chuỗi rỗng.\n" +
  "Chỉ trả tên chủ đề, không giải thích.";

/**
 * Files Threads posts that carry no topic tag of their own under a topic ("Tải thêm" in "Threads → Video"): an
 * existing one when it fits, a short new one when not.
 */
export const classifyPostsTask = defineTask<
  ClassifyPostsInput,
  ClassifyPostsResult
>({
  key: "threadsVideo.classify",
  module: "threads-video",
  label: {
    en: "File Threads posts under topics",
    vi: "Chia bài Threads vào chủ đề",
  },
  description: {
    en: "Reads the posts Threads gave no topic tag and files each under a topic that exists, or a short new one.",
    vi: "Đọc các bài Threads không gắn chủ đề và xếp từng bài vào chủ đề đã có, hoặc đặt một chủ đề mới ngắn.",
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
    ).generateStructured<ClassifyPostsResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        `Chủ đề đã có: ${input.topics.length > 0 ? input.topics.map((t) => `"${t}"`).join(", ") : "(chưa có)"}\n\n` +
        input.posts.map((p) => `[${p.index}]\n${p.text}`).join("\n\n---\n\n"),
      effort: "low",
      schema: SCHEMA,
      schemaName: "post_topics",
    });
    if (!result) throw new Error("AI không trả về chủ đề của các bài.");
    return {
      items: (result.items ?? []).map((i) => ({
        index: Number(i.index),
        topic: String(i.topic ?? "").trim(),
      })),
    };
  },
});
