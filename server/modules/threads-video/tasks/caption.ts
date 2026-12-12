import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface CaptionInput {
  /** The post the video is made from (its words whole), its topic, and the comments the video reads. */
  post: string;
  topic?: string;
  comments: string[];
  /** The video's genre (comedy, storytelling…): the caption speaks in its tone. */
  videoGenre?: string;
  provider: ProviderKey;
}

export interface CaptionResult {
  /** The words under the video, without the hashtags. */
  caption: string;
  /** Hashtags, each one word with its "#". */
  hashtags: string[];
}

/** How many hashtags a caption carries. */
export const CAPTION_TAGS_MIN = 3;
export const CAPTION_TAGS_MAX = 8;
/** The longest the caption's words may be (TikTok shows about this much before "more"). */
export const CAPTION_MAX_CHARS = 220;

registerAnswerCheck("threadsVideo.caption", (_data, value) => {
  const answer = value as CaptionResult | null;
  const out: string[] = [];
  const text = String(answer?.caption ?? "").trim();
  const tags = answer?.hashtags ?? [];
  if (!text) out.push("Thiếu caption.");
  if (text.length > CAPTION_MAX_CHARS)
    out.push(
      `Caption dài ${text.length} ký tự, tối đa ${CAPTION_MAX_CHARS} (không tính hashtag).`,
    );
  if (/#\S/.test(text))
    out.push("Hashtag để riêng trong `hashtags`, không viết trong caption.");
  if (tags.length < CAPTION_TAGS_MIN || tags.length > CAPTION_TAGS_MAX)
    out.push(
      `Cần ${CAPTION_TAGS_MIN}–${CAPTION_TAGS_MAX} hashtag, đang có ${tags.length}.`,
    );
  if (tags.some((t) => /\s/.test(String(t).trim())))
    out.push("Mỗi hashtag là một từ liền, không có dấu cách.");
  return out;
});

const SCHEMA = {
  type: "object",
  properties: {
    caption: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
  },
  required: ["caption", "hashtags"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn viết caption đăng TikTok cho một video dọc làm từ một bài Threads (ảnh chụp bài và các bình luận, có giọng đọc). Viết bằng tiếng Việt, giọng người Việt trẻ lướt mạng.\n" +
  '1. `caption` — 1–2 câu ngắn (tối đa 220 ký tự), câu đầu là móc câu khiến người ta dừng lại xem: hỏi lại người xem, gợi tò mò hay tóm cái hài/drama của bài, KHÔNG kể hết nội dung. Câu sau rủ bình luận ("bạn thuộc phe nào?", "cmt xác nhận"…). Đúng giọng thể loại: hài thì lầy, kể chuyện thì gần gũi. Tối đa 2 emoji. Không bịa chuyện bài không nói, không nhắc chính trị, nhà nước, không câu giật tít sai sự thật.\n' +
  "2. `hashtags` — 3–8 hashtag, mỗi cái một từ liền có dấu # (tiếng Việt không dấu hoặc tiếng Anh): 2–3 hashtag rộng (#threads, #fyp, #xuhuong…) và còn lại đúng chủ đề của bài (#tinhyeu, #congso, #sinhvien…). Không lặp, không hashtag vô nghĩa, không để hashtag trong caption.";

/** Writes the caption (and hashtags) to post a Threads video with. */
export const captionTask = defineTask<CaptionInput, CaptionResult>({
  key: "threadsVideo.caption",
  module: "threads-video",
  label: {
    en: "Write a Threads video's post caption",
    vi: "Viết caption đăng bài cho video Threads",
  },
  description: {
    en: "Reads the post and the comments the video reads, and writes a short TikTok caption with a hook, a call to comment and hashtags.",
    vi: "Đọc bài và các bình luận trong video, viết caption TikTok ngắn có câu móc, lời rủ bình luận và hashtag.",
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
    ).generateStructured<CaptionResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        (input.videoGenre ? `THỂ LOẠI VIDEO: ${input.videoGenre}\n` : "") +
        `BÀI${input.topic ? ` (chủ đề: ${input.topic})` : ""}:\n${input.post}\n\n` +
        `BÌNH LUẬN TRONG VIDEO:\n${input.comments.length > 0 ? input.comments.map((c) => `- ${c}`).join("\n") : "(không có)"}`,
      check: { kind: "threadsVideo.caption", data: null },
      effort: "low",
      schema: SCHEMA,
      schemaName: "post_caption",
    });
    if (!result) throw new Error("AI không trả về caption.");
    // Every tag one word with its "#", once.
    const hashtags = [
      ...new Set(
        (result.hashtags ?? [])
          .map((t) => String(t).trim().replace(/^#+/, "").replace(/\s+/g, ""))
          .filter(Boolean)
          .map((t) => `#${t}`),
      ),
    ].slice(0, CAPTION_TAGS_MAX);
    return {
      caption: String(result.caption ?? "")
        .replace(/#\S+/g, "")
        .trim(),
      hashtags,
    };
  },
});
