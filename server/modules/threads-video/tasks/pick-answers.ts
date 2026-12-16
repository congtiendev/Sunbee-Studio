import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { skillBlock } from "../../script/edit-skill-rules.js";

/** One comment as the AI reads it: its code, who wrote it, its words, its hearts, whether it shows a picture. */
export interface PickAnswersComment {
  code: string;
  username: string;
  text: string;
  likes: number;
  picture: boolean;
}

export interface PickAnswersInput {
  /** The post the comments are under, its words whole. */
  post: string;
  /** The threads that could become cards: the comment that opens each, and the answers after it in page order. */
  threads: { head: PickAnswersComment; answers: PickAnswersComment[] }[];
  provider: ProviderKey;
}

export interface PickAnswersResult {
  /** For each thread (by its head's code), the answers that join its card (0–3 codes, in page order). */
  picks: { head: string; answers: string[] }[];
}

/** At most this many answers on one card (`MAX_THREAD_POSTS`): past that the picture is too tall to read. */
const MAX_ANSWERS = 3;

registerAnswerCheck("threadsVideo.pickAnswers", (data, value) => {
  const known = data as Record<string, string[]>;
  const reasons: string[] = [];
  for (const pick of (value as PickAnswersResult | null)?.picks ?? []) {
    const answers = known[pick.head];
    if (!answers) {
      reasons.push(`Không có chuỗi nào mở bằng mã "${pick.head}".`);
      continue;
    }
    const wrong = pick.answers.filter((a) => !answers.includes(a));
    if (wrong.length > 0)
      reasons.push(
        `Chuỗi "${pick.head}" không có câu trả lời mã ${wrong.map((w) => `"${w}"`).join(", ")}.`,
      );
    if (pick.answers.length > MAX_ANSWERS)
      reasons.push(
        `Chuỗi "${pick.head}" chọn ${pick.answers.length} câu trả lời: tối đa ${MAX_ANSWERS}.`,
      );
  }
  return reasons;
});

const SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          head: { type: "string" },
          answers: { type: "array", items: { type: "string" } },
        },
        required: ["head", "answers"],
        additionalProperties: false,
      },
    },
  },
  required: ["picks"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người dựng video TikTok hài đọc bài Threads. Mỗi bình luận được nhiều người trả lời thành một CHUỖI; video chụp bình luận mở chuỗi cùng vài câu trả lời thành MỘT thẻ, đọc lần lượt từ trên xuống. Các câu trả lời không được chọn bị ẩn khỏi ảnh.\n" +
  "Cho bài gốc và các chuỗi (bình luận mở + các câu trả lời theo thứ tự trên trang, mỗi câu có mã, tên người viết, số tim, có ảnh hay không). Với MỖI chuỗi, chọn 0–3 câu trả lời đưa vào thẻ:\n" +
  "- Chọn câu BUỒN CƯỜI nhất, câu CHỐT (lật ngược, cà khịa, đáp trả gắt, chơi chữ), hoặc câu làm câu chuyện đi tiếp (người trong cuộc kể thêm, tiết lộ bất ngờ). Đọc cùng bình luận mở và bài gốc: câu trả lời phải hiểu được khi đọc ngay sau câu trên.\n" +
  '- BỎ câu nhạt ("đúng", "haha", tag bạn bè, một biểu tượng), câu lặp lại ý/câu đùa đã có ở câu khác, câu lạc đề, quảng cáo. Số tim chỉ là gợi ý: câu ít tim mà là câu chốt vẫn nên chọn; câu nhiều tim mà nhạt thì bỏ.\n' +
  "- Câu chỉ có ảnh chỉ chọn khi ảnh đó là câu đáp (meme đáp trả) — đoán qua ngữ cảnh.\n" +
  "- Giữ thứ tự trên trang. Câu chốt hay nhất nên là câu CUỐI của thẻ: nếu sau nó chỉ còn câu nhạt thì dừng ở nó.\n" +
  "- Chuỗi không có câu trả lời nào đáng thì trả danh sách rỗng (thẻ chỉ có bình luận mở).\n" +
  "Trả {picks: [{head: mã bình luận mở, answers: [mã…]}]} cho mọi chuỗi, không giải thích.";

/**
 * Picks the answers that join each thread's card: the funny ones, the punchlines, the ones that move the story on —
 * dull or repeated answers left out, however many hearts they have.
 */
export const pickAnswersTask = defineTask<PickAnswersInput, PickAnswersResult>({
  key: "threadsVideo.pickAnswers",
  module: "threads-video",
  label: {
    en: "Pick the funny answers of each thread",
    vi: "Chọn câu trả lời buồn cười trong mỗi chuỗi",
  },
  description: {
    en: "Reads each comment thread under the post and chooses up to three answers for its card: punchlines and the answers that carry the story, not the dull or repeated ones.",
    vi: "Đọc từng chuỗi bình luận dưới bài và chọn tối đa ba câu trả lời đưa vào thẻ: câu chốt, câu buồn cười, câu kể tiếp — bỏ câu nhạt hay lặp lại.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const line = (c: PickAnswersComment) =>
      `<${c.code}> @${c.username} (${c.likes.toLocaleString("vi-VN")} tim${c.picture ? ", có ảnh" : ""}): ${c.text || "(chỉ có ảnh)"}`;
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<PickAnswersResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        `BÀI GỐC:\n${input.post}\n\nCÁC CHUỖI:\n` +
        input.threads
          .map(
            (t, i) =>
              `Chuỗi ${i + 1} — mở: ${line(t.head)}\n` +
              t.answers.map((a) => `  ↳ ${line(a)}`).join("\n"),
          )
          .join("\n\n") +
        skillBlock("threads"),
      // Only codes of the thread's own answers, at most three: a wrong answer is sent back with the reasons.
      check: {
        kind: "threadsVideo.pickAnswers",
        data: Object.fromEntries(
          input.threads.map((t) => [t.head.code, t.answers.map((a) => a.code)]),
        ),
      },
      effort: "low",
      schema: SCHEMA,
      schemaName: "answer_picks",
    });
    if (!result) throw new Error("AI không trả về câu trả lời cho các chuỗi.");
    // What the threads really have, in page order, at most three: an unknown code is dropped, never kept.
    return {
      picks: input.threads.flatMap((t) => {
        const pick = result.picks?.find((p) => p.head === t.head.code);
        if (!pick) return [];
        const chosen = new Set(pick.answers ?? []);
        return [
          {
            head: t.head.code,
            answers: t.answers
              .filter((a) => chosen.has(a.code))
              .slice(0, MAX_ANSWERS)
              .map((a) => a.code),
          },
        ];
      }),
    };
  },
});
