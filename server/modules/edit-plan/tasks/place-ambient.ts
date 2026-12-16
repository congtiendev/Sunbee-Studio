import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { AssetBox } from "../../../../shared/types.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface PlaceAmbientInput {
  /** The things to find, in the order of their pictures (`images[1…]`). */
  things: { key: string; words: string }[];
  /** `images[0]` = the background as picked; then each thing's sprite (its first frame). Data URLs. */
  images: string[];
  provider: ProviderKey;
}

export interface PlaceAmbientOutput {
  /** `box` = shares of the background picture; null: the thing can't be told apart in it. */
  things: { key: string; box: AssetBox | null }[];
}

interface Answer {
  things: { key: string; found: boolean; left: number; top: number; width: number; height: number }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    things: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          found: { type: "boolean" },
          left: { type: "number" },
          top: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
        },
        required: ["key", "found", "left", "top", "width", "height"],
        additionalProperties: false,
      },
    },
  },
  required: ["things"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn đặt các VẬT CHUYỂN ĐỘNG lên đúng chỗ của chúng trên một ảnh nền. ẢNH 1 là nền (ảnh vẽ tĩnh). Mỗi ảnh sau là một sprite: vẽ RIÊNG một thứ CÓ SẴN trong ảnh nền (quạt, rèm, lá, khói…), sẽ được dán đè lên đúng thứ đó để nó cử động. Dán lệch thì người xem thấy HAI cái (hai cái quạt, một mảnh rèm lơ lửng) — tệ hơn là để nền đứng yên.\n" +
  "Với mỗi sprite: tìm trong ẢNH 1 đúng thứ sprite vẽ, rồi trả khung bao sát ĐÚNG PHẦN mà sprite vẽ (tỉ lệ 0–1 của ẢNH 1 từ góc trên-trái: left, top, width, height), để khi co sprite (chỉ tính nét vẽ, bỏ phần trong suốt quanh nó) vào khung đó thì nét trùng lên nét.\n" +
  "- Chỉ lấy phần sprite có vẽ: sprite quạt không vẽ đế thì khung dừng ở chỗ sprite kết thúc, không kéo xuống đế; sprite chỉ vẽ một tấm rèm thì khung bao đúng MỘT tấm giống nó nhất, không bao cả cửa sổ.\n" +
  "- Đo bằng MẮT trên ảnh nền, không đoán theo lời tả.\n" +
  "- `found` = false (bốn số 0) khi ảnh nền không có thứ đó, không chắc là thứ nào, hoặc sprite vẽ khác hẳn (hình dạng, góc nhìn) nên dán đè không thể trùng.\n" +
  "Trả đúng `key` của từng sprite.";

/**
 * Where each ambient sprite of a background goes, read off the background AS PICKED with the sprite beside it (the
 * scene plan's own box is a guess from words made before any picture exists — 14/12/2026: a fan beside the fan, a
 * curtain hanging in front of a bookshelf).
 */
export const placeAmbientTask = defineTask<PlaceAmbientInput, PlaceAmbientOutput>({
  key: "editPlan.placeAmbient",
  module: "editPlan",
  label: { en: "Place moving things on backgrounds", vi: "Đặt vật chuyển động lên nền" },
  description: {
    en: "Edit plan: looks at each picked background with its moving sprites (fan, curtain, smoke) and says exactly where each one goes; one that can't be told apart is left out.",
    vi: "Dựng: xem từng nền đã chọn cùng sprite chuyển động của nó (quạt, rèm, khói) và chỉ đúng chỗ đặt; thứ không xác định được thì không đặt.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const text = [
      "ẢNH 1: nền.",
      ...input.things.map((t, i) => `ẢNH ${i + 2}: sprite ${t.key} — ${t.words.replace(/\s+/g, " ").trim()}`),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<Answer>({
      model: defaultModelFor(input.provider),
      effort: "low",
      system: promptOf(ctx, this, "system"),
      text,
      images: input.images,
      schema: SCHEMA,
      schemaName: "ambient_places",
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
    });
    if (!result?.things) throw new Error("AI không trả về chỗ đặt vật chuyển động của nền.");
    return {
      things: input.things.map(({ key }) => {
        const t = result.things.find((x) => x.key === key);
        // Inside or a little past the picture's edges (a thing cut by the frame); anything else is no reading.
        const sane =
          t?.found &&
          [t.left, t.top, t.width, t.height].every(Number.isFinite) &&
          t.width > 0.02 &&
          t.height > 0.02 &&
          t.width <= 1.2 &&
          t.height <= 1.2 &&
          t.left < 1 &&
          t.top < 1 &&
          t.left + t.width > 0 &&
          t.top + t.height > 0;
        return { key, box: sane ? { left: t.left, top: t.top, width: t.width, height: t.height } : null };
      }),
    };
  },
});
