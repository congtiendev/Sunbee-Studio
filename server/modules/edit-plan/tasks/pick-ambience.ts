import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface PickAmbienceInput {
  /** Each scene: where it happens (what's on screen) and what's said. */
  scenes: { index: number; setting: string; said: string }[];
  /** Long ambience recordings of the system library. */
  options: { id: string; name: string; durationSec: number; use?: string }[];
  /** The editing skill's rules for the sound of a place (`audio-mix` + the shared numbers of `video-craft` §2 and the format's own §2), read whole. */
  skillRules?: string;
  provider: ProviderKey;
}

export interface PickAmbienceOutput {
  /** Each scene's ambience id, or "none". */
  picks: { sceneIndex: number; place: string; sound: string; need: string }[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn chọn ÂM NỀN NƠI CHỐN (ambience) cho từng cảnh của một video có giọng đọc. Âm nền rất nhỏ, chạy suốt cảnh: người xem không nhận ra nó, nhưng tắt đi là video mất chất (tiếng phố đêm cho cảnh thành phố về đêm, tiếng văn phòng cho cảnh công sở).\n" +
  "Với mỗi cảnh: trước hết viết `place` — cảnh này diễn ra Ở ĐÂU và nơi đó NGHE như thế nào (vài chữ, ví dụ \"văn phòng, máy lạnh, gõ phím xa\", \"ngoài trời buổi sáng, chim hót\"). Rồi chọn bản âm nền trong danh sách có đúng tiếng của nơi đó.\n" +
  "Chỉ chọn khi tên bản âm khớp RÕ nơi chốn của cảnh. Cảnh trừu tượng (sơ đồ, biểu đồ, nền trơn, chữ), cảnh không rõ nơi chốn, hoặc không có bản khớp → \"none\". Không ép một bản cho mọi cảnh; không dùng tiếng phố cho cảnh phòng ngủ. Cảnh BUỔI SÁNG ở nhà (kể cả phòng ngủ, phòng khách vừa rạng có cửa sổ), ngõ, sân vườn lấy tiếng chim/gà buổi sáng — đó là tiếng ngoài cửa sổ của nơi đó; giờ khác không dùng tiếng chim cho cảnh trong nhà; phố đông, quán, văn phòng không lấy tiếng chim. Cảnh sáng, ban ngày không lấy bản đêm hay tối.\n" +
  "Các cảnh liền nhau cùng một nơi thì chọn cùng một bản (âm nền nối liền, không đổi qua lại).\n" +
  "`need`: khi cảnh có nơi chốn THẬT mà danh sách không có bản nào khớp (sound = \"none\" vì thiếu, không phải vì cảnh trừu tượng), ghi ngắn bản âm cần THÊM vào thư viện để người dùng tự tải về: tiếng gì, ở đâu, kể cả nhạc đang phát trong cảnh nếu nơi đó tự nhiên có (vd. \"đám cưới ngoài trời: nhạc cưới qua loa, khách xôn xao, tiếng bát đũa\", \"quán cà phê vỉa hè: nhạc quán nhỏ, xe máy qua lại\"). Các cảnh cùng một nơi ghi cùng một câu. Có bản khớp, hoặc cảnh trừu tượng → \"\".";

export const pickAmbienceTask = defineTask<PickAmbienceInput, PickAmbienceOutput>({
  key: "editPlan.pickAmbience",
  module: "editPlan",
  label: { en: "Choose each scene's ambience", vi: "Chọn âm nền nơi chốn cho từng cảnh" },
  description: {
    en: "Edit plan: names where each scene happens and what that place sounds like, then picks a matching ambience recording from the system library (played very quietly under the whole scene) — or none.",
    vi: "Dựng: nêu cảnh diễn ra ở đâu và nơi đó nghe như thế nào, rồi chọn bản âm nền khớp trong thư viện hệ thống (rất nhỏ, chạy suốt cảnh) — hoặc không dùng.",
  },
  prompts: [{ key: "system", label: { en: "Ambience choice", vi: "Cách chọn âm nền" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        picks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              sceneIndex: { type: "integer", enum: input.scenes.map((s) => s.index) },
              place: { type: "string" },
              sound: { type: "string", enum: ["none", ...input.options.map((o) => o.id)] },
              need: { type: "string" },
            },
            required: ["sceneIndex", "place", "sound", "need"],
            additionalProperties: false,
          },
        },
      },
      required: ["picks"],
      additionalProperties: false,
    } as const;
    const text = [
      ...(input.skillRules
        ? [`LUẬT CỦA SKILL audio-mix (và số chung video-craft §2) về ÂM NỀN NƠI CHỐN — đọc kỹ rồi áp dụng; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`, ""]
        : []),
      "CÁC BẢN ÂM NỀN (id | tên | độ dài | dùng khi):",
      ...input.options.map((o) => `- ${o.id} | ${o.name} | ${Math.round(o.durationSec)}s${o.use ? ` | ${o.use}` : ""}`),
      "",
      "CÁC CẢNH:",
      ...input.scenes.map((s) => `- cảnh ${s.index}\n  trên hình: ${JSON.stringify(s.setting)}\n  lời đọc: ${JSON.stringify(s.said)}`),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PickAmbienceOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "ambience_picks",
    });
    if (!result?.picks) throw new Error("AI không chọn được âm nền.");
    return result;
  },
});
