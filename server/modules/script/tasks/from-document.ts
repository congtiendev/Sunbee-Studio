import { SCRIPT_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { targetLengthLine, writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type { DocumentRecord } from "../../../../shared/types.js";
import {
  buildContext,
  truncateToBudget,
  type ContextInput,
} from "../../../services/ai/context.js";
import type {
  AiEffort,
  ProviderKey,
} from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { GENRE_WRITING_RULE, MUSIC_NOTE_RULE, OPENING_RULE, REAL_PHOTO_NOTE_RULE } from "../schema.js";

export interface ScriptFromDocumentInput {
  /** The source material the script is written from. */
  documents: DocumentRecord[];
  brief?: string;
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

/** Total characters of source material sent to the model. */
const SOURCE_BUDGET = 60_000;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là biên kịch video. Từ (các) tài liệu nguồn người dùng cung cấp, hãy viết MỘT kịch bản video hoàn chỉnh, sẵn sàng để đọc lời/quay dựng.\n" +
  "- Chỉ dùng thông tin có trong tài liệu nguồn (và kiến thức nền chung khi thật cần để câu văn trôi chảy); không bịa số liệu, tên riêng, trích dẫn.\n" +
  "- Chọn lọc ý quan trọng và hấp dẫn nhất phù hợp với thời lượng mục tiêu; không cố nhồi hết tài liệu.\n" +
  "- Cấu trúc rõ: mở đầu bằng một tình huống giữ chân người xem trong vài giây đầu (xem MỞ BẰNG MỘT TÌNH HUỐNG), phần thân triển khai ý chính theo mạch logic, kết thúc có điểm nhấn hoặc lời kêu gọi hành động.\n" +
  OPENING_RULE +
  "- Viết theo văn nói, câu ngắn, dễ đọc thành lời. Có thể ghi chú hình ảnh gợi ý trong ngoặc vuông, ví dụ [cận cảnh sản phẩm], ngay trước câu thoại tương ứng.\n" +
  GENRE_WRITING_RULE +
  MUSIC_NOTE_RULE +
  REAL_PHOTO_NOTE_RULE +
  "- Độ dài: thời lượng nêu ở yêu cầu là mức TỐI THIỂU — kịch bản dài hơn hoặc bằng, không bao giờ ngắn hơn; đo theo số ký tự LỜI ĐỌC nêu ở yêu cầu (giọng đọc tiếng Việt ~1.060 ký tự/phút, chưa tính chỗ nghỉ); ghi chú hình [..] và tiêu đề không được đọc nên không tính. Không cho thời lượng thì ~150 từ/phút (tiếng Anh) hoặc ~250 từ/phút (tiếng Việt).\n" +
  "Chỉ trả về nội dung kịch bản, không thêm lời mở đầu hay giải thích.";

function sourceBlock(documents: DocumentRecord[]): string {
  const perDocument = Math.floor(SOURCE_BUDGET / Math.max(1, documents.length));
  return documents
    .map(
      (doc) =>
        `### Tài liệu nguồn: ${doc.title}\n${truncateToBudget(doc.textContent.trim(), perDocument)}`,
    )
    .join("\n\n");
}

export const scriptFromDocumentTask = defineTask<
  ScriptFromDocumentInput,
  string
>({
  key: "script.fromDocument",
  module: "script",
  group: "document",
  label: {
    en: "Write a script from documents",
    vi: "Viết kịch bản từ tài liệu",
  },
  description: {
    en: "Writes a ready-to-record video script from uploaded reference documents, an optional brief and a target duration.",
    vi: "Viết kịch bản video hoàn chỉnh từ tài liệu đã tải lên, kèm yêu cầu (tuỳ chọn) và thời lượng mục tiêu.",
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
      input.brief?.trim()
        ? `Yêu cầu/góc nhìn của người dùng: ${input.brief.trim()}`
        : null,
      input.lengthNote ?? null,
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      input.visualStyle ? `Phong cách hình của video: ${input.visualStyle}` : null,
    ].filter(Boolean);

    const text = await providerFor(ctx, input.provider).generateText({
      model: input.model ?? writingModelFor(input.provider),
      system: promptOf(ctx, this, "system") + buildContext(input.context ?? {}),
      text: `${requirements.join("\n")}\n\n${sourceBlock(input.documents)}`,
      effort: input.effort ?? "medium",
      maxTokens: SCRIPT_OUTPUT_TOKENS,
    });
    const script = text.trim();
    if (!script) throw new Error("AI không trả về kịch bản.");
    return script;
  },
});
