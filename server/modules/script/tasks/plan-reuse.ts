import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ScriptScene, VisualPlan } from "../../../../shared/types.js";
import { VISUAL_PLAN_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface PlanReuseInput {
  /** The whole breakdown (only what's needed to tell places and poses apart). */
  scenes: ScriptScene[];
  /** Recurring characters and objects, with the names the scenes use. */
  rosterNames?: string[];
  videoGenre?: string;
  visualStyle?: string;
  frameRatio?: string;
  /** Skill shot-design's rules on angles and the cost of pictures (§3, §5, §8), read whole. */
  skillRules?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

const SCHEMA = {
  type: "object",
  properties: {
    locations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          angles: { type: "array", items: { type: "string" } },
          scenes: { type: "array", items: { type: "integer" } },
        },
        required: ["name", "description", "angles", "scenes"],
        additionalProperties: false,
      },
    },
    sprites: {
      type: "array",
      items: {
        type: "object",
        properties: {
          character: { type: "string" },
          pose: { type: "string" },
          motion: { type: "string" },
          scenes: { type: "array", items: { type: "integer" } },
        },
        required: ["character", "pose", "motion", "scenes"],
        additionalProperties: false,
      },
    },
    notes: { type: "string" },
  },
  required: ["locations", "sprites", "notes"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người chuẩn bị tư liệu hình cho một video dựng từ ảnh. Đọc MỘT LƯỢT toàn bộ bản phân cảnh và lập BẢNG DÙNG CHUNG: ảnh nào tạo một lần rồi dùng lại được ở nhiều cảnh, để đỡ lượt tạo ảnh — nhưng không lạm dụng tới mức người xem thấy một hình lặp đi lặp lại.\n" +
  "NGUYÊN LÝ: nền đứng yên, nhân vật chuyển động. Nền là bối cảnh KHÔNG có người (đồ vật đứng yên vẽ sẵn); nhân vật là sprite tách nền đặt lên nền.\n" +
  "- `locations`: mỗi NƠI CHỐN cụ thể xuất hiện ở từ 2 cảnh trở lên (phòng ngủ của nhân vật, văn phòng, quán cà phê…). `description` chỉ là PHẦN CỐ ĐỊNH của nơi đó, dùng nguyên văn mỗi lần: kiến trúc, đồ đạc và vị trí, màu, ánh sáng, thời điểm — KHÔNG ghi trạng thái thay đổi theo shot (chăn phẳng/nhàu, người nằm/ngồi, đồ vật đang cầm, \"để trống\"), không nhắc nhân vật hay hành động; trạng thái đó mỗi shot tự ghi thêm. `angles`: các góc máy sẽ dùng cho nơi đó (vd. \"toàn cảnh chính diện\", \"trung cảnh đầu giường\", \"cận tủ đầu giường\"); nơi xuất hiện ≥ 3 cảnh thì 2–3 góc để đổi. `scenes`: các cảnh dùng nơi đó. Ánh sáng/thời điểm đổi hẳn (sáng ↔ đêm) là nền khác.\n" +
  "- `sprites`: mỗi CHUYỂN ĐỘNG LẶP LẠI ĐƯỢC của một nhân vật ở cùng tư thế, cùng cỡ cảnh và góc máy, xuất hiện ở từ 2 cảnh trở lên (nói, chớp mắt, thở, gật, nhìn điện thoại). `pose` ghi tư thế + cỡ cảnh + góc (vd. \"ngồi trên giường, trung cảnh, ngang tầm mắt\"); `motion` ghi chuyển động; KHÔNG gắn đồ vật riêng của một cảnh vào sprite (đồ cầm tay đổi theo cảnh thì là cutout riêng). Hành động chỉ xảy ra một lần (ngủ dậy, ngã) không đưa vào bảng.\n" +
  "- GIỚI HẠN CHỐNG LẶP: một góc của một nơi không dùng cho quá 3–4 cảnh liền nhau — đổi góc; một sprite dùng tối đa khoảng 4 lần trong cả video và không ở hai shot liền nhau; cảnh cao trào, câu chốt, cảnh mở đầu nên có hình riêng. Chỉ gộp khi đúng là CÙNG nơi, CÙNG nhân vật — không ép hai nơi giống nhau thành một.\n" +
  "- Vật ĐI THEO NGƯỜI (micro thu âm, tai nghe, laptop của người dẫn — thứ sprite của họ vẽ kèm) chỉ vẽ ở MỘT chỗ: sprite có thì nền KHÔNG vẽ (ghi rõ \"bàn trống, không micro\"); vẽ cả hai chỗ là mỗi shot hiện hai cái (V4 27/11/2026: phòng podcast có micro trên bàn, người dẫn lại cầm micro trước ngực).\n" +
  "- Cảnh trừu tượng (sơ đồ, chữ, nền trơn) không cần nơi chốn.\n" +
  "- `notes`: 1–3 câu lưu ý cho người lên shot (vd. nơi nào nên đổi ánh sáng theo thời gian trong ngày).\n" +
  "Dùng đúng tên nhân vật/vật phẩm đã cho; viết bằng cùng ngôn ngữ với kịch bản.";

/**
 * Reads the whole breakdown once, before any shot is planned, for the pictures its scenes can share: each place's
 * background (without people, a few camera angles) and each character's repeatable sprites — with limits so
 * reuse saves image generations without the same picture coming back again and again.
 */
export const planReuseTask = defineTask<PlanReuseInput, VisualPlan>({
  key: "script.planReuse",
  module: "script",
  label: { en: "Plan shared pictures", vi: "Lập bảng ảnh dùng chung" },
  description: {
    en: "Reads the whole scene breakdown once and lists what its pictures can share — each place's background (no people, its camera angles, the scenes it serves) and each character's repeatable sprites — with limits against repetition. Shot planning then reuses them word for word.",
    vi: "Đọc một lượt toàn bộ bản phân cảnh và liệt kê ảnh dùng chung được — nền của từng nơi chốn (không người, các góc máy, cảnh nào dùng) và sprite lặp lại được của từng nhân vật — kèm giới hạn chống lặp. Bước lên shot dùng lại đúng các mô tả đó.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const scenes = input.scenes.map((s) => ({
      index: s.index,
      content: s.narration ?? s.content,
      visual: s.visualDescription,
      characters: (s.characters ?? []).map((c) => `${c.name}: ${c.action}`),
    }));
    const text = [
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      input.frameRatio ? `Khung hình: ${input.frameRatio}.` : null,
      input.visualStyle ? `Phong cách hình của video:\n${input.visualStyle}` : null,
      input.skillRules
        ? `LUẬT CỦA SKILL CHIA CẢNH shot-design về GÓC MÁY và CHI PHÍ ẢNH — dùng để chọn các góc của mỗi nơi (đổi góc là đổi chỗ đứng của người xem; cùng nơi, cùng góc thì dùng lại nền) và để KHÔNG gộp vào bảng dùng chung những ảnh vốn là ảnh riêng (góc lạ, khung tiền cảnh):
${input.skillRules}`
        : null,
      input.rosterNames?.length ? `Nhân vật/vật phẩm cố định: ${input.rosterNames.join(", ")}` : null,
      `Bản phân cảnh (${scenes.length} cảnh):\n${JSON.stringify(scenes)}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const result = await providerFor(ctx, input.provider).generateStructured<VisualPlan>({
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema: SCHEMA,
      schemaName: "visual_plan",
      maxTokens: VISUAL_PLAN_OUTPUT_TOKENS,
    });
    if (!result) throw new Error("AI không trả về bảng ảnh dùng chung.");
    const known = new Set(input.scenes.map((s) => s.index));
    const inScenes = (list: number[]) => [...new Set(list)].filter((i) => known.has(i)).sort((a, b) => a - b);
    return {
      locations: result.locations
        .map((l) => ({ ...l, name: l.name.trim(), description: l.description.trim(), scenes: inScenes(l.scenes) }))
        .filter((l) => l.name && l.description && l.scenes.length > 0),
      sprites: result.sprites
        .map((s) => ({ ...s, character: s.character.trim(), scenes: inScenes(s.scenes) }))
        .filter((s) => s.character && s.scenes.length > 0),
      notes: result.notes.trim(),
    };
  },
});
