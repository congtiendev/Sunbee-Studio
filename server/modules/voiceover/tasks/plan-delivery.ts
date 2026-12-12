import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import { VOICE_CUES, VOICE_MOOD_WORDS, VOICE_MOODS, VOICE_PACES, type SceneVoice } from "../../../../shared/voice-delivery.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/**
 * How each scene's narration is read aloud (`ScriptScene.voice`): its mood, its pace, and where a laugh, a sigh or a
 * throat-clear goes. Asked when a scene is first read aloud; the rules come from audio-mix `rules.md` §13 and the
 * cues are then kept to the genre's budget and placed by `shared/voice-delivery.ts` — the AI only proposes.
 */

export interface PlanDeliveryInput {
  scenes: { index: number; role: string; hero: boolean; narration: string; direction: string }[];
  /** The scene just before these (for continuity: no laugh twice in a row, a mood that carries on). */
  before?: string;
  /** The video's genre in words ("hài hước"…). */
  videoGenre?: string;
  /** `video-craft` §2 + `audio-mix` §13, read whole. */
  skillRules?: string;
  provider: ProviderKey;
  model?: string;
}

export interface PlanDeliveryOutput {
  scenes: ({ index: number } & SceneVoice)[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là đạo diễn lồng tiếng: quyết định mỗi lời cảnh được GIỌNG MÁY đọc thế nào để nghe có cảm xúc như người thật.\n" +
  "Với mỗi cảnh trả về:\n" +
  `- mood: một trong ${VOICE_MOODS.map((m) => `${m} (${VOICE_MOOD_WORDS[m]})`).join(", ")}.\n` +
  `- pace: ${VOICE_PACES.join(" hoặc ")}.\n` +
  `- cues: các thẻ ${VOICE_CUES.map((c) => `[${c}]`).join(", ")} đặt trong lời, mỗi thẻ {cue, after}: after là 2–5 chữ CHÉP NGUYÊN VĂN trong lời mà thẻ đứng sau ("" = đầu lời). Phần lớn cảnh KHÔNG có thẻ nào ([]).\n` +
  "Làm đúng luật giọng đọc của skill (mục 13) và thể loại video. Không đổi chữ của lời. Trả về đủ mọi cảnh được cho, đúng index.";

export const planDeliveryTask = defineTask<PlanDeliveryInput, PlanDeliveryOutput>({
  key: "voiceover.planDelivery",
  module: "voiceover",
  label: { en: "Plan how each scene is read (feeling)", vi: "Lên cách đọc cho từng cảnh (cảm xúc)" },
  description: {
    en: "Before a scene is read aloud: its mood (picks the voice recorded in that mood, how lively it reads), its pace, and where the voice laughs, sighs or clears its throat.",
    vi: "Trước khi đọc lời cảnh: cảm xúc (chọn giọng thu theo cảm xúc đó, đọc sôi nổi hay đều), nhịp, và chỗ giọng cười, thở dài, hắng giọng.",
  },
  prompts: [{ key: "system", label: { en: "Reading rules", vi: "Cách lên cách đọc" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        scenes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              index: { type: "integer", enum: input.scenes.map((s) => s.index) },
              mood: { type: "string", enum: VOICE_MOODS },
              pace: { type: "string", enum: VOICE_PACES },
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
            required: ["index", "mood", "pace", "cues"],
            additionalProperties: false,
          },
        },
      },
      required: ["scenes"],
      additionalProperties: false,
    } as const;
    const text = [
      ...(input.videoGenre ? [`Thể loại video: ${input.videoGenre}.`, ""] : []),
      ...(input.skillRules ? [`LUẬT CỦA SKILL audio-mix (giọng đọc) và số chung video-craft §2:\n${input.skillRules}`, ""] : []),
      ...(input.before ? [`NGAY TRƯỚC CÁC CẢNH NÀY: ${input.before}`, ""] : []),
      "CÁC CẢNH:",
      ...input.scenes.map((s) =>
        [
          `- cảnh ${s.index} | vai trò: ${s.role}${s.hero ? " | cao trào" : ""}`,
          `  lời đọc: ${JSON.stringify(s.narration)}`,
          ...(s.direction ? [`  chỉ dẫn đọc: ${s.direction}`] : []),
        ].join("\n"),
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PlanDeliveryOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? defaultModelFor(input.provider),
      effort: "low",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "voice_delivery",
    });
    if (!result?.scenes) throw new Error("AI không lên được cách đọc.");
    return result;
  },
});
