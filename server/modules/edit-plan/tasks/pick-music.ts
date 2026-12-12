import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface PickMusicCuesInput {
  /** The video's scenes in order: when, what's said, what's on screen, and whether a tension bed already plays under it. */
  scenes: { index: number; startSec: number; durationSec: number; said: string; setting: string; drone: boolean }[];
  /** The tracks to choose from (system library, "music" category). */
  tracks: { id: string; name: string; durationSec: number; use?: string }[];
  /** The stretches the script already marks for music: kept as they are, only a track is chosen for each. */
  planned?: { fromScene: number; toScene: number; mood: string; reason: string }[];
  /** The video's genre in words ("hài hước"…). */
  videoGenre?: string;
  /** The editing skill's rules for music (`audio-mix` + the shared numbers of `video-craft` §2 and the format's own §2), read whole. */
  skillRules?: string;
  provider: ProviderKey;
}

export interface MusicCuePick {
  /** Why this stretch needs music: the feeling words alone don't carry. */
  need: string;
  fromScene: number;
  toScene: number;
  /** The music's mood, in a few words. */
  mood: string;
  track: string;
}

export interface PickMusicCuesOutput {
  /** Usually 0–3; empty when nothing needs music. */
  cues: MusicCuePick[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn quyết định ĐOẠN NÀO của một video có giọng đọc CẦN nhạc nền, và chọn bản nhạc cho đoạn đó. Nhạc nền KHÔNG phủ cả video: chỉ vào khi tình huống cần, rồi rút ra.\n" +
  "Đoạn CẦN nhạc (nhạc gánh cảm xúc mà lời không nói hết):\n" +
  "- cảnh cảm xúc kéo dài: xúc động, buồn, ấm áp, hy vọng, day dứt;\n" +
  "- đoạn hình chạy ít lời hoặc không lời (montage, chuỗi hình minh hoạ liền nhau);\n" +
  "- lời kết lắng đọng / kêu gọi cuối video;\n" +
  "- mở đầu đặt không khí, chỉ khi đoạn mở đầu thật sự là một khung cảnh cần không khí (không phải một câu hook).\n" +
  "Đoạn KHÔNG cần nhạc: giải thích thông tin bình thường; đoạn hài, câu đùa, đối đáp (nhạc làm loãng nhịp hài, tiếng hiệu ứng đã đủ); cảnh đã có nền căng (drone = có) — chồng nhạc lên drone là đục.\n" +
  "Cách làm, với mỗi đoạn: viết `need` trước (vì sao đoạn này cần nhạc, người xem cần cảm thấy gì), rồi chọn các cảnh liền nhau `fromScene`..`toScene` (trọn cảnh, tổng ít nhất ~8 giây), rồi `mood` của nhạc, rồi `track` có tính chất khớp mood (đoán từ tên file; không lời; không remix, ringtone, meme).\n" +
  "Phần lớn video chỉ cần 0–2 đoạn nhạc, tổng thời lượng nhạc thường dưới 40% video — trừ khi thể loại (\"Thể loại video\" nếu được cho) hay skill của video cần khác. Không có đoạn nào thật sự cần → trả về danh sách rỗng. Hai đoạn nhạc không chồng lên nhau; mỗi đoạn một bản.";

export const pickMusicCuesTask = defineTask<PickMusicCuesInput, PickMusicCuesOutput>({
  key: "editPlan.pickMusicCues",
  module: "editPlan",
  label: { en: "Choose where music is needed", vi: "Chọn đoạn cần nhạc nền" },
  description: {
    en: "Edit plan: decides which stretches of the video need background music (an emotional scene, a montage, the closing) and picks a track for each from the system music library — never a bed under the whole video.",
    vi: "Dựng: quyết định đoạn nào của video cần nhạc nền (cảnh cảm xúc, chuỗi hình ít lời, lời kết) và chọn bản nhạc cho từng đoạn trong thư viện hệ thống — không phủ nhạc cả video.",
  },
  prompts: [{ key: "system", label: { en: "When music is needed", vi: "Khi nào cần nhạc" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        cues: {
          type: "array",
          items: {
            type: "object",
            properties: {
              need: { type: "string" },
              fromScene: { type: "integer", enum: input.scenes.map((s) => s.index) },
              toScene: { type: "integer", enum: input.scenes.map((s) => s.index) },
              mood: { type: "string" },
              track: { type: "string", enum: input.tracks.map((t) => t.id) },
            },
            required: ["need", "fromScene", "toScene", "mood", "track"],
            additionalProperties: false,
          },
        },
      },
      required: ["cues"],
      additionalProperties: false,
    } as const;
    const planned = input.planned ?? [];
    const text = [
      ...(input.videoGenre ? [`Thể loại video: ${input.videoGenre}.`, ""] : []),
      ...(input.skillRules
        ? [`LUẬT CỦA SKILL audio-mix (và số chung video-craft §2) về ÂM THANH VÀ NHẠC NỀN — đọc kỹ rồi áp dụng; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`, ""]
        : []),
      ...(planned.length
        ? [
            "CÁC ĐOẠN NHẠC ĐÃ CHỐT TRONG KỊCH BẢN — trả về ĐÚNG các đoạn này (cùng fromScene/toScene, need = lý do đã ghi, mood theo ghi chú), mỗi đoạn một cue, KHÔNG thêm đoạn nào khác; việc của bạn chỉ là chọn `track` hợp mood:",
            ...planned.map((p) => `- cảnh ${p.fromScene}–${p.toScene}: ${p.mood} — ${p.reason}`),
            "",
          ]
        : []),
      "CÁC BẢN NHẠC (id | tên | độ dài | dùng khi) — chọn theo \"dùng khi\" của từng bản, không theo tên:",
      ...input.tracks.map((t) => `- ${t.id} | ${t.name} | ${Math.round(t.durationSec)}s${t.use ? ` | ${t.use}` : ""}`),
      "",
      "CÁC CẢNH:",
      ...input.scenes.map(
        (s) =>
          `- cảnh ${s.index} (${Math.round(s.startSec)}s, dài ${Math.round(s.durationSec)}s${s.drone ? ", drone = có" : ""})\n  lời đọc: ${JSON.stringify(s.said)}\n  trên hình: ${JSON.stringify(s.setting)}`,
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PickMusicCuesOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "music_cues",
    });
    if (!result || !Array.isArray(result.cues)) throw new Error("AI không chọn được đoạn nhạc nền.");
    return result;
  },
});
