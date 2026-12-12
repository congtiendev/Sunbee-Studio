import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ScriptScene, SettingPlace } from "../../../../shared/types.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { NO_STATE_RULE } from "../schema.js";

export interface PickSettingDetailsInput {
  /** The whole breakdown (what each scene shows and says). */
  scenes: ScriptScene[];
  /** The places the shared-picture plan already named, so the details join the same names. */
  knownPlaces?: string[];
  /** The video's setting document (a list of things typical of a place or culture), read whole. */
  settingTitle: string;
  settingText: string;
  videoGenre?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

const SCHEMA = {
  type: "object",
  properties: {
    places: {
      type: "array",
      items: {
        type: "object",
        properties: {
          place: { type: "string" },
          scenes: { type: "array", items: { type: "integer" } },
          details: { type: "array", items: { type: "string" } },
          sounds: { type: "array", items: { type: "string" } },
        },
        required: ["place", "scenes", "details", "sounds"],
        additionalProperties: false,
      },
    },
  },
  required: ["places"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người làm bối cảnh (set dresser) cho một video dựng từ ảnh. Bạn được cho TƯ LIỆU BỐI CẢNH của video — danh sách những thứ đặc trưng của một vùng/nền văn hoá (đồ vật, kiến trúc, xe cộ, trang phục, món ăn, âm thanh) — và toàn bộ bản phân cảnh. Việc của bạn: với mỗi NƠI CHỐN trong video, chọn từ tư liệu vài chi tiết làm nơi đó ra đúng chất bối cảnh, để người lên shot vẽ vào nền.\n" +
  "- `places`: mỗi nơi chốn cụ thể có trong video (kể cả nơi chỉ xuất hiện một lần). Nơi đã có tên trong bảng ảnh dùng chung thì dùng ĐÚNG tên đó. Cảnh trừu tượng (sơ đồ, chữ, nền trơn, thẻ tiêu đề) không có nơi chốn — bỏ qua.\n" +
  "- `scenes`: các cảnh diễn ra ở nơi đó.\n" +
  "- `details`: 3–6 chi tiết NHÌN THẤY ĐƯỢC chọn từ tư liệu (giữ gần nguyên chữ của tư liệu), hợp với nơi đó, thời điểm và câu chuyện. Chọn thứ nhỏ, cụ thể, vẽ được trong nền (ghế nhựa lùn, giấy ăn đựng trong cốc, quạt treo tường) — không chọn thứ tranh vai với nhân vật hay đổi nghĩa cảnh. Không chọn người hay hoạt động đông người (nền không có người). Không chọn thứ không có trong tư liệu. Cùng một nơi thì luôn cùng các chi tiết đó.\n" +
  "- `sounds`: 0–3 âm thanh/không khí chọn từ tư liệu mà nơi đó nghe thấy (tiếng loa phường, mưa trên mái tôn); không có thì để trống.\n" +
  "- Chi tiết phải đúng với nơi trong câu chuyện: quán lẩu là quán lẩu, văn phòng là văn phòng — không rải đồ vỉa hè vào văn phòng chỉ vì có trong tư liệu.\n" +
  "- BỎ QUA mọi mục gắn với nhà nước, chính trị hay lực lượng công quyền trong tư liệu (cờ, ảnh lãnh tụ, khẩu hiệu, công an/cảnh sát, bộ đội, cột mốc biên giới, bảng tổ dân phố…), theo luật:\n" +
  NO_STATE_RULE +
  "Viết bằng tiếng Việt.";

/**
 * Picks, once per breakdown, the details of the video's setting document (things typical of Vietnam, of Seoul…)
 * that each place of the video should show, so every picture of one place carries the same few details and the later
 * steps get a handful of lines instead of the whole document.
 */
export const pickSettingDetailsTask = defineTask<PickSettingDetailsInput, { places: SettingPlace[] }>({
  key: "script.pickSettingDetails",
  module: "script",
  label: { en: "Choose setting details", vi: "Chọn chi tiết bối cảnh" },
  description: {
    en: "Reads the video's setting document (things typical of a place or culture) with the whole breakdown once, and picks for each place of the video a few details to draw and sounds to hear. Shot planning draws them into the backgrounds; the ambience choice hears them.",
    vi: "Đọc một lượt tư liệu bối cảnh của video (những thứ đặc trưng của một vùng/nền văn hoá) cùng toàn bộ bản phân cảnh, chọn cho mỗi nơi chốn vài chi tiết để vẽ và âm thanh để nghe. Bước lên shot vẽ chúng vào nền; bước chọn âm nền nghe theo.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const scenes = input.scenes.map((s) => ({
      index: s.index,
      content: s.narration ?? s.content,
      visual: s.visualDescription,
    }));
    const text = [
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      `TƯ LIỆU BỐI CẢNH "${input.settingTitle}":\n${input.settingText}`,
      input.knownPlaces?.length ? `Nơi chốn đã có tên trong bảng ảnh dùng chung: ${input.knownPlaces.join("; ")}` : null,
      `Bản phân cảnh (${scenes.length} cảnh):\n${JSON.stringify(scenes)}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const result = await providerFor(ctx, input.provider).generateStructured<{ places: SettingPlace[] }>({
      model: input.model ?? defaultModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema: SCHEMA,
      schemaName: "setting_details",
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
    });
    if (!result) throw new Error("AI không trả về chi tiết bối cảnh.");
    const known = new Set(input.scenes.map((s) => s.index));
    const clean = (list: string[]) => [...new Set(list.map((x) => x.trim()).filter(Boolean))];
    return {
      places: result.places
        .map((p) => ({
          place: p.place.trim(),
          scenes: [...new Set(p.scenes)].filter((i) => known.has(i)).sort((a, b) => a - b),
          details: clean(p.details),
          sounds: clean(p.sounds),
        }))
        .filter((p) => p.place && p.scenes.length > 0 && p.details.length + p.sounds.length > 0),
    };
  },
});
