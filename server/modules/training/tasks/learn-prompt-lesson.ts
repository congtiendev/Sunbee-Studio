import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import { SKILL_GUIDE_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface LearnPromptLessonInput {
  /** The lessons learned so far, merged into rather than replaced. */
  currentLessons: string[];
  /** The required asset the prompt was written for. */
  description: string;
  sceneContext?: string;
  /** The prompt the AI wrote. */
  prompt: string;
  /** Report: what's wrong with it / with the image it made. */
  reason?: string;
  /** Hand fix: the prompt as the user corrected it. */
  editedPrompt?: string;
  /** The image that came out of the prompt (data URL). */
  image?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface LearnPromptLessonOutput {
  changed: boolean;
  lessons: string[];
  summary: string;
  newLessons: string[];
}

const SCHEMA = {
  type: "object",
  properties: {
    changed: { type: "boolean" },
    lessons: { type: "array", items: { type: "string" } },
    newLessons: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["changed", "lessons", "newLessons", "summary"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn huấn luyện một AI chuyên viết prompt sinh ảnh minh hoạ cho video (task \"Prompt sinh ảnh AI\"). AI đó đọc một DANH SÁCH BÀI HỌC mỗi lần viết prompt. Bạn nhận một trường hợp nó làm chưa đúng và cập nhật danh sách bài học để lần sau nó không mắc lại LOẠI lỗi đó — ở MỌI chủ thể, mọi video, không chỉ riêng trường hợp này.\n" +
  "Trường hợp có hai dạng:\n" +
  "- BÁO SAI: người dùng cho biết prompt (hoặc ảnh model vẽ ra từ prompt, nếu có kèm) sai ở đâu. Nếu có ảnh, nhìn ảnh để xác định đúng lỗi; đối chiếu với prompt để tìm chỗ prompt viết thiếu/sai/mơ hồ đã dẫn tới lỗi.\n" +
  "- SỬA TAY: người dùng tự sửa prompt AI viết. So hai bản, tìm NGUYÊN TẮC đứng sau chỗ sửa. Nếu chỗ sửa chỉ là sở thích hay chi tiết riêng của trường hợp này (đổi màu, đổi ý, thêm chi tiết nội dung) chứ không phải một nguyên tắc dùng lại được → changed = false, trả lại nguyên danh sách cũ, newLessons rỗng.\n" +
  "Cách viết bài học:\n" +
  "- Mỗi bài học MỘT câu mệnh lệnh ngắn, tổng quát: nêu loại lỗi và cách viết prompt để tránh, có thể kèm một ví dụ ngắn trong ngoặc. KHÔNG nhắc tên nhân vật, cảnh, video cụ thể. Viết bằng tiếng Việt.\n" +
  "- Không biến đặc điểm PHONG CÁCH hình (nét vẽ, chất liệu, bảng màu, hoạt hình hay tả thực) thành bài học chung — phong cách do skill ảnh của từng video quyết định; lỗi chỉ đúng với một phong cách thì ghi rõ điều kiện (\"với ảnh phong cách X thì…\").\n" +
  "- Rút ra nguyên tắc ở mức khái quát đúng: không quá hẹp (chỉ đúng cho đồ vật này) cũng không quá rộng tới mức mơ hồ. Vd. lỗi \"thông báo điện thoại bị xoay ngang\" → \"Chữ và giao diện trên mọi đồ vật hiển thị đúng chiều thiết kế của đồ vật đó; khung ảnh ngang không phải lý do để xoay đồ vật (vd. màn hình điện thoại luôn dọc theo máy)\".\n" +
  "- Ưu tiên dạy cách DIỄN ĐẠT trong prompt để model ảnh vẽ đúng (nói rõ chiều, tư thế, vị trí, số lượng, điều cần tránh…), vì AI này chỉ viết prompt chứ không vẽ.\n" +
  "Cập nhật danh sách:\n" +
  "- `lessons` là DANH SÁCH ĐẦY ĐỦ sau khi cập nhật. Giữ nguyên các bài học cũ không liên quan (không xoá, không viết lại).\n" +
  "- Bài học mới trùng hoặc gần trùng bài cũ → GỘP thành một câu bao quát hơn thay cho bài cũ, không thêm bản lặp. Mâu thuẫn với bài cũ → sửa bài cũ theo trường hợp mới.\n" +
  "- Giữ danh sách gọn (tối đa khoảng 40 bài): khi dài, gộp các bài cùng nhóm.\n" +
  "- `newLessons`: đúng những câu vừa thêm mới hoặc vừa viết lại (đã có mặt trong `lessons`).\n" +
  "- `summary`: 1–2 câu tiếng Việt cho người dùng biết đã học được gì (thêm/gộp/sửa bài nào), hoặc vì sao không có gì để học.\n" +
  "Trả về đúng JSON theo schema, không thêm giải thích.";

export const learnPromptLessonTask = defineTask<LearnPromptLessonInput, LearnPromptLessonOutput>({
  key: "training.promptLesson",
  module: "training",
  label: {
    en: "Learn from image-prompt mistakes",
    vi: "Học từ lỗi của prompt sinh ảnh",
  },
  description: {
    en: "Turns a reported wrong prompt/image, or a prompt fixed by hand, into general lessons the image-prompt writer follows from then on (merged into the existing list).",
    vi: "Biến một prompt/ảnh bị báo sai, hoặc một prompt được sửa tay, thành bài học tổng quát mà AI viết prompt ảnh tuân theo từ đó về sau (gộp vào danh sách sẵn có).",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const current = input.currentLessons;
    const text = [
      `Danh sách bài học hiện có (${current.length}):`,
      current.length ? current.map((l, i) => `${i + 1}. ${l}`).join("\n") : "(chưa có)",
      "",
      input.editedPrompt !== undefined ? "Dạng: SỬA TAY" : "Dạng: BÁO SAI",
      `Mô tả tài nguyên: ${input.description}`,
      input.sceneContext ? `Bối cảnh cảnh quay: ${input.sceneContext}` : null,
      `Prompt AI đã viết:\n"""\n${input.prompt}\n"""`,
      input.editedPrompt !== undefined
        ? `Prompt người dùng đã sửa:\n"""\n${input.editedPrompt}\n"""`
        : null,
      input.reason ? `Người dùng báo lỗi: ${input.reason}` : null,
      input.image ? "Có kèm ảnh model đã vẽ ra từ prompt này (ở trên)." : null,
    ]
      .filter((line) => line !== null)
      .join("\n");

    const result = await providerFor(ctx, input.provider).generateStructured<LearnPromptLessonOutput>({
      model: input.model ?? defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text,
      images: input.image ? [input.image] : undefined,
      imagesFirst: true,
      effort: input.effort ?? "medium",
      schema: SCHEMA,
      schemaName: "prompt_lesson",
      maxTokens: SKILL_GUIDE_OUTPUT_TOKENS,
    });
    if (!result || !Array.isArray(result.lessons)) {
      throw new Error("AI không trả về danh sách bài học hợp lệ.");
    }
    const lessons = result.lessons.map((l) => l.trim()).filter(Boolean);
    // An empty answer must never wipe what was learned.
    if (!result.changed || (lessons.length === 0 && current.length > 0)) {
      return { changed: false, lessons: current, newLessons: [], summary: result.summary?.trim() ?? "" };
    }
    return {
      changed: true,
      lessons,
      newLessons: (result.newLessons ?? []).map((l) => l.trim()).filter(Boolean),
      summary: result.summary?.trim() ?? "",
    };
  },
});
