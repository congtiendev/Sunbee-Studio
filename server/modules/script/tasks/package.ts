import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import {
  PACKAGE_MAX_CAPS_WORDS,
  PACKAGE_PICKED_COUNT,
  PACKAGE_THUMB_MAX_WORDS,
  PACKAGE_TITLE_AIM_CHARS,
  PACKAGE_TITLE_COUNT,
  PACKAGE_TITLE_MAX_CHARS,
  packageProblems,
} from "../../../../shared/packaging.js";
import type { PackageResult } from "../../../../shared/types.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import { buildContext, type ContextInput } from "../../../services/ai/context.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface PackageScriptInput {
  /** The whole script of the version, never shortened. */
  scriptText: string;
  /** The video's genre in words ("hài hước"…). */
  videoGenre?: string;
  /** The script skill (style + instructions) only: no sample scripts, no examples. */
  context?: ContextInput;
  language: "vi" | "en";
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

registerAnswerCheck("script.package", (_data, value) => packageProblems(value as PackageResult));

const SCHEMA = {
  type: "object",
  properties: {
    titles: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          promise: { type: "string" },
          score: { type: "integer" },
          why: { type: "string" },
        },
        required: ["title", "promise", "score", "why"],
        additionalProperties: false,
      },
    },
    picked: { type: "array", items: { type: "integer" } },
    thumbnails: {
      type: "array",
      items: {
        type: "object",
        properties: {
          titleIndex: { type: "integer" },
          words: { type: "string" },
          expression: { type: "string" },
          framing: { type: "string" },
          background: { type: "string" },
          contrast: { type: "string" },
        },
        required: ["titleIndex", "words", "expression", "framing", "background", "contrast"],
        additionalProperties: false,
      },
    },
    hookCheck: {
      type: "object",
      properties: {
        firstLine: { type: "string" },
        matchesTitle: { type: "boolean" },
        note: { type: "string" },
      },
      required: ["firstLine", "matchesTitle", "note"],
      additionalProperties: false,
    },
  },
  required: ["titles", "picked", "thumbnails", "hookCheck"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người ĐÓNG GÓI video YouTube: viết tiêu đề và lên ý thumbnail cho một kịch bản đã xong. Tiêu đề và thumbnail là MỘT khối: người xem lướt feed thấy cả hai cùng lúc, mỗi thứ gánh một nửa lời hứa.\n\n" +
  "TIÊU ĐỀ\n" +
  `- Viết đúng ${PACKAGE_TITLE_COUNT} tiêu đề khác hướng nhau (không phải 10 cách nói một câu).\n` +
  `- Tối đa ${PACKAGE_TITLE_MAX_CHARS} ký tự, cố gắng dưới ${PACKAGE_TITLE_AIM_CHARS}: feed trên điện thoại cắt tiêu đề quanh chỗ đó, phần quan trọng phải nằm ở đầu.\n` +
  "- Một con số, một cái tên, một mốc thời gian mạnh hơn mọi tính từ (\"7 ngày\", \"30 triệu\", \"năm 2019\" hơn \"cực sốc\", \"không tưởng\").\n" +
  `- Tối đa ${PACKAGE_MAX_CAPS_WORDS} chữ VIẾT HOA cả từ trong một tiêu đề.\n` +
  "- MỘT lời hứa cho một tiêu đề. Cụ thể hơn to tát: \"Tôi ăn mì gói 30 ngày\" hơn \"Thử thách điên rồ nhất\".\n" +
  "- Lời hứa phải là thứ kịch bản THẬT SỰ trả: không câu view bằng điều video không có. Đọc hết kịch bản trước khi viết.\n" +
  "- Kịch bản dạng \"Nếu… thì…\" (giả định) thì tiêu đề chính là câu hỏi mở đầu đó.\n" +
  "- `promise`: một dòng — bấm vào thì người xem được gì. `score` 1–10 (độ muốn bấm × độ đúng với video). `why`: một câu vì sao.\n\n" +
  "CHỌN\n" +
  `- \`picked\`: số thứ tự (bắt đầu từ 0) của ${PACKAGE_PICKED_COUNT} tiêu đề tốt nhất, tốt nhất trước.\n\n` +
  "THUMBNAIL (mỗi tiêu đề được chọn một cái, `titleIndex` = số của tiêu đề đó)\n" +
  `- \`words\`: tối đa ${PACKAGE_THUMB_MAX_WORDS} từ tiếng Việt — chữ thứ tư thành một vệt xám ở cỡ feed. Không có chữ cũng được nếu hình tự nói, nhưng ở đây hãy cho 1–3 từ.\n` +
  "- KHÁC CHỮ, CÙNG LỜI HỨA: chữ trên thumbnail KHÔNG lặp bất kỳ từ nào của tiêu đề (kể cả khác dấu, khác hoa thường) — nó nói nửa còn lại: cảm xúc, hậu quả, con số, câu phản ứng.\n" +
  "- `expression`: nét mặt/cảm xúc của nhân vật chính (cụ thể: \"mắt mở to, miệng há, tay ôm đầu\").\n" +
  "- `framing`: khung hình — ai/cái gì, cỡ cảnh, đặt ở đâu trong khung, chừa chỗ cho chữ.\n" +
  "- `background`: nền phía sau, đơn giản, không tranh với chủ thể.\n" +
  "- `contrast`: cách tách chủ thể và chữ khỏi nền (sáng/tối, màu đối nhau, viền) để đọc được ở cỡ nhỏ.\n\n" +
  "KIỂM TRA MỞ ĐẦU (`hookCheck`, cho tiêu đề tốt nhất)\n" +
  "- `firstLine`: chép nguyên văn câu NÓI đầu tiên của kịch bản.\n" +
  "- `matchesTitle`: câu đó có xác nhận ngay lời hứa của tiêu đề không (người bấm vào nghe câu đầu phải thấy mình đến đúng chỗ).\n" +
  "- `note`: nếu không khớp, nói ngắn nên sửa câu mở đầu thế nào (sửa kịch bản, không sửa tiêu đề cho dễ).\n\n" +
  "Viết bằng ngôn ngữ của kịch bản. Câu trả lời sai luật (độ dài, chữ hoa, chữ thumbnail lặp tiêu đề) sẽ bị trả lại.";

/**
 * "Đóng gói": reads the whole script once and writes 10 titles, picks the best 3 with a thumbnail brief each (words that
 * never repeat the title's), and checks that the script's first spoken sentence confirms the top title's promise.
 * Adapted from the yt-package skill of jakeschincariol/youtube-agent-skill (MIT).
 */
export const packageScriptTask = defineTask<PackageScriptInput, PackageResult>({
  key: "script.package",
  module: "script",
  label: { en: "Title + thumbnail packaging", vi: "Đóng gói (tiêu đề + thumbnail)" },
  description: {
    en: "Reads the whole script and writes 10 titles, picks the best 3 with a thumbnail brief each (≤ 3 words, never the title's words) and checks the script's first line keeps the title's promise.",
    vi: "Đọc toàn bộ kịch bản, viết 10 tiêu đề, chọn 3 cái tốt nhất kèm ý thumbnail (≤ 3 chữ, không lặp chữ tiêu đề) và kiểm câu mở đầu có giữ đúng lời hứa của tiêu đề không.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const text = [
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      `Ngôn ngữ: ${input.language === "en" ? "tiếng Anh" : "tiếng Việt"}.`,
      `KỊCH BẢN (toàn bộ, ${input.scriptText.length} ký tự):\n${input.scriptText}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PackageResult>({
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system") + buildContext(input.context ?? {}),
      text,
      schema: SCHEMA,
      schemaName: "video_packaging",
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      // A queue worker's answer is refused at submit with the reasons; an API answer is held to the same rules below.
      check: { kind: "script.package", data: null },
    });
    if (!result) throw new Error("AI không trả về tiêu đề và thumbnail.");
    const problems = packageProblems(result);
    if (problems.length) throw new Error(`Bản đóng gói AI trả chưa nhận được: ${problems.slice(0, 6).join("; ")}`);
    return {
      titles: result.titles.map((t) => ({
        title: t.title.trim(),
        promise: t.promise.trim(),
        score: Math.min(10, Math.max(1, Math.round(t.score))),
        why: t.why.trim(),
      })),
      picked: result.picked,
      thumbnails: result.picked.map((i) => {
        const th = result.thumbnails.find((x) => x.titleIndex === i)!;
        return { ...th, words: th.words.trim() };
      }),
      hookCheck: result.hookCheck,
    };
  },
});
