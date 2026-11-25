import { SCRIPT_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { targetLengthLine, writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { buildContext, type ContextInput } from "../../../services/ai/context.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { GENRE_WRITING_RULE, MUSIC_NOTE_RULE, OPENING_RULE, REAL_PHOTO_NOTE_RULE } from "../schema.js";

export interface ScriptFromIdeaInput {
  /** The user's idea, in their own words — the only source material there is. */
  idea: string;
  targetDurationSec?: number;
  language: "vi" | "en";
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
  /** Skill style/instructions/examples (its own reference documents included). */
  context?: ContextInput;
  /** The video's genre in words ("hài hước"…): the script is written in that genre's voice. */
  videoGenre?: string;
  /** How the video's pictures look (its image skill's style). */
  visualStyle?: string;
  /** Set when the last script was too short for the target length: how short, and what to do (`writeLongEnough`). */
  lengthNote?: string;
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là biên kịch video. Người dùng chỉ đưa ra MỘT Ý TƯỞNG ngắn (không có tài liệu nguồn) — hãy tự phát triển thành MỘT kịch bản video hoàn chỉnh, sẵn sàng để đọc lời/quay dựng.\n" +
  "- Được phép bổ sung chi tiết, ví dụ, lập luận dựa trên kiến thức nền chung để ý tưởng trở nên đầy đủ và hấp dẫn; nhưng TUYỆT ĐỐI không bịa số liệu cụ thể, trích dẫn, tên riêng hay sự kiện có thật mà bạn không chắc chắn — nếu cần một con số/dẫn chứng cụ thể mà không chắc, hãy viết chung chung thay vì bịa.\n" +
  "- Cấu trúc rõ: mở đầu bằng một tình huống giữ chân người xem trong vài giây đầu (xem MỞ BẰNG MỘT TÌNH HUỐNG), phần thân triển khai ý chính theo mạch logic, kết thúc có điểm nhấn hoặc lời kêu gọi hành động.\n" +
  OPENING_RULE +
  "- Viết theo văn nói, câu ngắn, dễ đọc thành lời. Có thể ghi chú hình ảnh gợi ý trong ngoặc vuông, ví dụ [cận cảnh sản phẩm], ngay trước câu thoại tương ứng.\n" +
  GENRE_WRITING_RULE +
  MUSIC_NOTE_RULE +
  REAL_PHOTO_NOTE_RULE +
  "- Độ dài: thời lượng nêu ở yêu cầu là mức TỐI THIỂU — kịch bản dài hơn hoặc bằng, không bao giờ ngắn hơn; đo theo số ký tự LỜI ĐỌC nêu ở yêu cầu (giọng đọc tiếng Việt ~1.060 ký tự/phút, chưa tính chỗ nghỉ); ghi chú hình [..] và tiêu đề không được đọc nên không tính. Không cho thời lượng thì ~150 từ/phút (tiếng Anh) hoặc ~250 từ/phút (tiếng Việt).\n" +
  "Chỉ trả về nội dung kịch bản, không thêm lời mở đầu hay giải thích.";

export const scriptFromIdeaTask = defineTask<ScriptFromIdeaInput, string>({
  key: "script.fromIdea",
  module: "script",
  group: "idea",
  label: {
    en: "Write a script from an idea",
    vi: "Viết kịch bản từ ý tưởng",
  },
  description: {
    en: "Writes a ready-to-record video script straight from a short idea, with no source documents.",
    vi: "Viết kịch bản video hoàn chỉnh thẳng từ một ý tưởng ngắn, không cần tài liệu nguồn.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Main instructions", vi: "Hướng dẫn chính" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const requirements = [
      `Ngôn ngữ kịch bản: ${input.language === "en" ? "tiếng Anh" : "tiếng Việt"}.`,
      input.targetDurationSec
        ? targetLengthLine(input.targetDurationSec)
        : "Thời lượng: tự chọn hợp lý cho thể loại và nội dung (video ngắn thường 30–90 giây; phim tài liệu/kể chuyện có thể dài hơn).",
      input.lengthNote ?? null,
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      input.visualStyle ? `Phong cách hình của video: ${input.visualStyle}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const text = await providerFor(ctx, input.provider).generateText({
      model: input.model ?? writingModelFor(input.provider),
      system: promptOf(ctx, this, "system") + buildContext(input.context ?? {}),
      text: `${requirements}\n\nÝ tưởng: ${input.idea.trim()}`,
      effort: input.effort ?? "medium",
      maxTokens: SCRIPT_OUTPUT_TOKENS,
    });
    const script = text.trim();
    if (!script) throw new Error("AI không trả về kịch bản.");
    return script;
  },
});
