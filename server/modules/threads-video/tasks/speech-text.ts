import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import {
  VOICE_CUES,
  VOICE_MOOD_WORDS,
  VOICE_MOODS,
  sceneVoiceOf,
  type PlannedVoiceCue,
  type VoiceMood,
} from "../../../../shared/voice-delivery.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface SpeechTextInput {
  /** Each line as written, and the dictionary's reading of it (`normalizeSpeech`) to start from. */
  lines: { index: number; text: string; draft: string }[];
  /** `video-craft` §2 + `audio-mix` §13 (how a line is read, the cues), read whole. */
  skillRules?: string;
  provider: ProviderKey;
}

export interface SpeechTextResult {
  /** The words to read, how the line feels, and the laugh/sigh/throat-clear cue after its words (at most one). */
  items: { index: number; spoken: string; mood: VoiceMood; cues: PlannedVoiceCue[] }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          spoken: { type: "string" },
          mood: { type: "string", enum: VOICE_MOODS },
          cues: {
            type: "array",
            items: {
              type: "object",
              properties: {
                cue: { type: "string", enum: VOICE_CUES },
                after: { type: "string" },
              },
              required: ["cue", "after"],
              additionalProperties: false,
            },
          },
        },
        required: ["index", "spoken", "mood", "cues"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn chuẩn bị lời cho giọng đọc máy (tiếng Việt) đọc các bình luận mạng xã hội trong video hài.\n" +
  "Mỗi dòng có chữ gốc và bản nháp đã thay sẵn một số từ viết tắt. Viết lại thành câu để giọng đọc đọc tự nhiên:\n" +
  "- Đọc viết tắt và teencode theo NGỮ CẢNH của câu: 'k/ko/kh' là 'không'; 'bt' là 'biết' hay 'bình thường' tuỳ câu; 't' là 'tao' hay 'tôi' tuỳ giọng câu; 'm' là 'mày' hay 'mình'; 'cm' có thể là 'cảm', 'chứ mày'…; 'ny' là 'người yêu'; 'v' là 'vậy'; 'r' là 'rồi'; 'j' là 'gì'.\n" +
  "- Số và đơn vị đọc thành chữ dễ nghe: '5k' là 'năm nghìn', '2tr' là 'hai triệu', '24/7' là 'hai bốn trên bảy', '3h' là 'ba giờ'.\n" +
  "- Bỏ biểu tượng cảm xúc, ký hiệu mặt cười (=)), :v), dấu câu lặp; giữ dấu chấm, phẩy để giọng ngắt hơi.\n" +
  "- Từ tục viết tắt thì đọc giảm nhẹ ('vl' → 'vãi', 'đ' → 'đếch', 'đm' → 'đậu má').\n" +
  "- Sửa lỗi gõ rõ ràng (thiếu dấu, gõ nhầm, dính chữ như 'mộtcái') nếu chắc chắn; tên riêng giữ nguyên.\n" +
  "- Từ tiếng Anh thông dụng: bản nháp đã phiên âm kiểu Việt cho giọng đọc (giốc, cờ rớt, đét lai…) thì giữ phiên âm đó; từ tiếng Anh khác cũng viết theo cách người Việt đọc.\n" +
  "- Từ địa phương và khẩu ngữ (dị, mần, chi, răng, rứa, hông, nha, nhen…) giữ nguyên: đó là giọng của người viết.\n" +
  "- Tiếng cười, tiếng thở người viết gõ ra (haha, hihi, haizz, e hèm) giữ nguyên trong spoken: giọng đọc tự đọc thành tiếng cười/thở.\n" +
  "- KHÔNG thêm, bớt hay đổi ý câu; giữ giọng văn và từ ngữ của người viết.\n" +
  `CÁCH ĐỌC mỗi dòng (theo luật giọng đọc của skill, mục 13, nếu được cho) — mood là một trong ${VOICE_MOODS.map((m) => `${m} (${VOICE_MOOD_WORDS[m]})`).join(", ")}: cảm xúc của người viết dòng đó (cà khịa, khoe, hào hứng → excited; than thở, tiếc → sad; bực, chửi → angry; còn lại neutral). ` +
  `cues: tối đa MỘT thẻ ${VOICE_CUES.map((c) => `[${c}]`).join(", ")} cho dòng thật sự cần (câu đùa, câu tự giễu → cười; than chán, bất lực → thở dài), dạng {cue, after}: after là 2–5 chữ chép nguyên văn trong spoken mà thẻ đứng sau; phần lớn dòng là [].\n` +
  "Trả về đúng mỗi dòng một mục {index, spoken, mood, cues}.";

/**
 * Turns the written lines of a Threads video into what its voice reads: abbreviations and teencode read by their
 * meaning in the sentence ("k" → "không", "bt" → "biết"/"bình thường"), amounts, marks — the words and meaning kept —
 * and how each line is read (its mood, a laugh or a sigh where the writer jokes or complains; placed and kept to the
 * budget by `shared/voice-delivery.ts`).
 */
export const speechTextTask = defineTask<SpeechTextInput, SpeechTextResult>({
  key: "threadsVideo.speechText",
  module: "threads-video",
  label: {
    en: "Words for the voice (abbreviations, feeling)",
    vi: "Lời cho giọng đọc (viết tắt, cảm xúc)",
  },
  description: {
    en: "Rewrites each line of a Threads video so the voice reads it right — abbreviations and teencode by their meaning in the sentence, amounts, faces and marks left out — and says how it is read: its mood, and where the voice laughs or sighs.",
    vi: "Viết lại từng dòng của video Threads để giọng đọc đọc đúng — viết tắt, teencode theo nghĩa trong câu, số tiền, bỏ ký hiệu mặt cười — và cách đọc: cảm xúc, chỗ giọng cười hay thở dài.",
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
    ).generateStructured<SpeechTextResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text: [
        ...(input.skillRules
          ? [`LUẬT GIỌNG ĐỌC CỦA SKILL audio-mix (và số chung video-craft §2):\n${input.skillRules}`, ""]
          : []),
        input.lines
          .map((l) => `[${l.index}]\nGốc: ${l.text}\nNháp: ${l.draft}`)
          .join("\n\n"),
      ].join("\n"),
      effort: "low",
      schema: SCHEMA,
      schemaName: "speech_text",
    });
    if (!result) throw new Error("AI không trả về lời đọc.");
    return {
      items: (result.items ?? []).map((i) => {
        const voice = sceneVoiceOf(i);
        return {
          index: Number(i.index),
          spoken: String(i.spoken ?? ""),
          mood: voice?.mood ?? "neutral",
          cues: (voice?.cues ?? []).slice(0, 1),
        };
      }),
    };
  },
});
