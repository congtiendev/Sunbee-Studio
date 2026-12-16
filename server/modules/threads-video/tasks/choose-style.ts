import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import {
  VIDEO_GENRES,
  type VideoGenre,
} from "../../../../shared/video-format.js";
import {
  THREADS_EDIT_STYLES,
  type ThreadsEditStyle,
} from "../../../../shared/threads-video.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { skillBlock } from "../../script/edit-skill-rules.js";

export interface ChooseStyleInput {
  /** The post the video is made from (its words whole), its topic, and a few of its most liked comments. */
  post: string;
  topic?: string;
  comments: string[];
  /** The voices that can read it: `index` is how the answer points back at one. */
  voices: { index: number; name: string; about?: string }[];
  /** The tracks of the "Nhạc nền" folder, each with when to use it. */
  tracks: { index: number; name: string; about?: string }[];
  provider: ProviderKey;
}

export interface ChooseStyleResult {
  videoGenre: VideoGenre;
  /** How the video is cut: "fast" for a post that collects many short items, "story" for one story. */
  editStyle?: ThreadsEditStyle;
  /** The voice's and the track's `index`; absent when none fits. */
  voice?: number;
  track?: number;
  /** One short sentence: why this genre, voice and music. */
  reason: string;
}

/** A Threads video is never a film: its genres are the ones it was made with, "drama" left out; a post that sells is "ad" ("sales" is a studio genre with its own script shape). */
const THREADS_GENRES = VIDEO_GENRES.filter((g) => g !== "drama" && g !== "sales");

const SCHEMA = {
  type: "object",
  properties: {
    videoGenre: { type: "string", enum: [...THREADS_GENRES] },
    editStyle: { type: "string", enum: [...THREADS_EDIT_STYLES] },
    voice: { type: "integer" },
    track: { type: "integer" },
    reason: { type: "string" },
  },
  required: ["videoGenre", "editStyle", "reason"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Một bài Threads (kèm vài bình luận nhiều like) sẽ được làm thành video dọc: ảnh chụp bài và bình luận hiện lần lượt, có giọng đọc và nhạc nền. Đọc bài rồi chọn:\n" +
  "1. `videoGenre` — thể loại theo CÁCH bài được kể và người đọc phản ứng, không theo chủ đề:\n" +
  "   - comedy: bài và bình luận để cười (đùa, cà khịa, tình huống hài, meme). CHỈ video hài mới được chèn meme, nên đừng chọn comedy cho bài nghiêm túc, buồn, tâm sự, xin lời khuyên hay tin tức chỉ vì chủ đề là tình cảm hay đời sống.\n" +
  "   - storytelling: kể chuyện, tâm sự, chuyện đời, xin lời khuyên, chuyện cảm động hay drama kể nghiêm túc.\n" +
  "   - documentary: tin tức, kiến thức, sự việc xã hội, thông tin.\n" +
  "   - ad: giới thiệu, review, mua bán một sản phẩm hay dịch vụ.\n" +
  "   - vlog: chuyện thường ngày, khoe một ngày, outfit, ăn uống, du lịch kể nhẹ nhàng.\n" +
  "2. `voice` — số thứ tự giọng đọc hợp nhất với giọng kể của bài (giới tính người kể, chất giọng vui hay trầm). Video hài luôn đọc bằng giọng hài nếu có trong danh sách.\n" +
  '3. `track` — số thứ tự bản nhạc nền hợp nhất, theo phần "dùng khi" của từng bản và cảm xúc của bài. Không bản nào hợp thì bỏ trống.\n' +
  "4. `editStyle` — cách dựng: fast khi bài GOM NHIỀU Ý NGẮN do nhiều người góp (quy tắc ngầm, mẹo, điều ai cũng biết, kể tên, xếp hạng, câu hỏi \"kể về…\" để mọi người trả lời mỗi người một ý): thẻ nối nhau không nghỉ, meme dày; story khi bài là MỘT câu chuyện kể theo mạch (tâm sự, drama, chuyện đời, xin lời khuyên): nhịp chậm có khoảng thở.\n" +
  "5. `reason` — một câu ngắn tiếng Việt: vì sao chọn vậy.\n" +
  "Chỉ dùng số thứ tự có trong danh sách.";

/** Picks the genre, the voice and the music of a Threads video from its post, when the video is made. */
export const chooseStyleTask = defineTask<ChooseStyleInput, ChooseStyleResult>({
  key: "threadsVideo.chooseStyle",
  module: "threads-video",
  label: {
    en: "Choose a Threads video's genre, voice and music",
    vi: "Chọn thể loại, giọng đọc, nhạc nền cho video Threads",
  },
  description: {
    en: "Reads the post (and a few comments) and picks the video's genre (only comedy gets memes), the voice, the background track and the edit style (story / fast).",
    vi: "Đọc bài (và vài bình luận) rồi chọn thể loại video (chỉ hài mới chèn meme), giọng đọc, nhạc nền và kiểu dựng (kể chuyện / nhanh).",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const list = (rows: { index: number; name: string; about?: string }[]) =>
      rows.length > 0
        ? rows
            .map(
              (r) => `${r.index} | ${r.name}${r.about ? ` | ${r.about}` : ""}`,
            )
            .join("\n")
        : "(không có)";
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<ChooseStyleResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        `BÀI${input.topic ? ` (chủ đề: ${input.topic})` : ""}:\n${input.post}\n\n` +
        `BÌNH LUẬN NHIỀU LIKE:\n${input.comments.length > 0 ? input.comments.map((c) => `- ${c}`).join("\n") : "(chưa có)"}\n\n` +
        `GIỌNG ĐỌC (số | tên | mô tả):\n${list(input.voices)}\n\n` +
        `NHẠC NỀN (số | tên | dùng khi):\n${list(input.tracks)}` +
        skillBlock("threads"),
      effort: "low",
      schema: SCHEMA,
      schemaName: "threads_video_style",
    });
    if (!result) throw new Error("AI không trả về thể loại của video.");
    const index = (value: unknown, size: number) =>
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value < size
        ? value
        : undefined;
    const voice = index(result.voice, input.voices.length);
    const track = index(result.track, input.tracks.length);
    return {
      videoGenre: (THREADS_GENRES as readonly string[]).includes(
        result.videoGenre,
      )
        ? result.videoGenre
        : "storytelling",
      ...(voice !== undefined ? { voice } : {}),
      ...(track !== undefined ? { track } : {}),
      ...((THREADS_EDIT_STYLES as readonly string[]).includes(
        String(result.editStyle),
      )
        ? { editStyle: result.editStyle }
        : {}),
      reason: String(result.reason ?? "").trim(),
    };
  },
});
