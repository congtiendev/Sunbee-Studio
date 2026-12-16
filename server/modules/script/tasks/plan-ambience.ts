import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { AssetBox } from "../../../../shared/types.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/** One background to bring to life: its words, and its picture when one is picked (a JPEG data URL). */
export interface AmbienceBackground {
  key: string;
  description: string;
  placement?: string;
  /** What the shot shows (so a thing hidden behind the people is not chosen). */
  shot?: string;
  image?: string;
}

export interface AmbienceThing {
  /** What moves, in a few words ("quạt trần ba cánh"). */
  what: string;
  /** How it moves in a loop ("cánh quạt quay chậm một vòng"). */
  motion: string;
  /** Where it is in the background picture (shares, 0–1 from the top-left). */
  box: AssetBox;
}

export interface PlanAmbienceInput {
  backgrounds: AmbienceBackground[];
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface PlanAmbienceOutput {
  backgrounds: { key: string; things: AmbienceThing[] }[];
}

const BOX = {
  type: "object",
  properties: { left: { type: "number" }, top: { type: "number" }, width: { type: "number" }, height: { type: "number" } },
  required: ["left", "top", "width", "height"],
  additionalProperties: false,
} as const;

const SCHEMA = {
  type: "object",
  properties: {
    backgrounds: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          things: {
            type: "array",
            items: {
              type: "object",
              properties: { what: { type: "string" }, motion: { type: "string" }, box: BOX },
              required: ["what", "motion", "box"],
              additionalProperties: false,
            },
          },
        },
        required: ["key", "things"],
        additionalProperties: false,
      },
    },
  },
  required: ["backgrounds"],
  additionalProperties: false,
} as const;

/** At most this many moving things per background: each is a picture to draw. */
export const AMBIENCE_PER_BACKGROUND = 2;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là hoạ sĩ hoạt hình làm cho NỀN của một video hoạt hình 2D dựng từ ảnh có sự sống. Nền là một ảnh vẽ tĩnh; người và vật chính được ghép lên trên và đã chuyển động. Nền đứng im hoàn toàn trông như ảnh dán — việc của bạn: với MỖI nền, chỉ ra những thứ TRONG NỀN mà ngoài đời luôn chuyển động, để mỗi thứ được vẽ thành một sprite lặp nhỏ đặt đè đúng chỗ của nó trên nền.\n" +
  "- Chọn thứ ngoài đời tự chuyển động liên tục: nước (sông, hồ, biển, suối: gợn sóng lăn tăn; thác: nước chảy), lá và cây (lá rung, cành đung đưa), rèm/cờ/vải phơi (lay nhẹ trong gió), quạt (cánh quay), khói/hơi nước (bốc lên từ nồi, cốc, ống khói), lửa/nến (lửa lay), màn hình TV/máy tính đang bật (hình đổi), mây (trôi), mưa/tuyết, đèn nhấp nháy, kim đồng hồ, xe cộ/người rất xa (đi qua nhỏ xíu).\n" +
  "- Chỉ chọn thứ NHÌN THẤY RÕ trong nền (có ảnh thì theo ảnh, không có ảnh thì theo mô tả) và không bị người ghép đè che. Mỗi nền tối đa 2 thứ, thứ to và dễ thấy nhất trước. Nền không có gì tự chuyển động (tường trơn, phòng kín không quạt, nền giấy, nền màu, nền xoá phông chỉ còn mảng mờ không nhận ra vật) thì `things` rỗng.\n" +
  "- KHÔNG chọn: người, tay, con vật chính của câu chuyện, đồ vật mà nhân vật cầm/dùng (chúng đã là lớp riêng), chữ, thứ đứng yên ngoài đời (bàn ghế, tường, tủ, đồng hồ không kim).\n" +
  "- `what`: thứ đó, ngắn gọn, đủ để vẽ lại đúng như trong nền (màu, hình dạng; vd. \"lồng và cánh quạt trần màu kem\", \"mặt sông nâu đục ở dải giữa khung\"). CHỈ PHẦN THẬT SỰ CHUYỂN ĐỘNG, phần đứng yên để nguyên trên nền: quạt = lồng và cánh (không cột, đế, hộp nút); rèm = tấm vải (không thanh treo); cây trong chậu = tán lá (không chậu, thân); khói = làn khói (không nồi, cốc); nến = ngọn lửa (không thân nến). `box` bao đúng phần đó.\n" +
  "- `motion`: chuyển động LẶP nhỏ, đều, khung cuối nối liền khung đầu (vd. \"cánh quạt quay chậm một vòng\", \"gợn sóng lăn tăn trôi sang phải rồi lặp\", \"rèm phồng nhẹ rồi xẹp\"). Không làm vật đổi chỗ hay rời khung.\n" +
  "- `box`: khung bao sát thứ đó TRONG ẢNH NỀN, theo tỉ lệ 0–1 từ góc trên-trái (có ảnh thì đo trên ảnh; không ảnh thì ước theo vị trí trong mô tả). Mặt nước rộng thì bao cả dải nước nhìn thấy.\n" +
  "Trả đúng `key` của từng nền. Viết bằng tiếng Việt.";

/**
 * Reads each background (its picture when picked, else its words) and names the things in it that move in life — the
 * user, 13/12/2026: "bg tạo ra các thành phần trong đó vẫn đứng đơ", "ví dụ sông thì cần có gợn sóng" — each becomes a
 * looping ambient sprite laid over its own spot (`RequiredAsset.ambientOf`).
 */
export const planAmbienceTask = defineTask<PlanAmbienceInput, PlanAmbienceOutput>({
  key: "script.planAmbience",
  module: "script",
  label: { en: "Living backgrounds", vi: "Nền có sự sống" },
  description: {
    en: "Looks at each background and names the things in it that move in life (water, leaves, curtains, a fan, smoke, a screen). Each becomes a small looping sprite drawn alone and laid exactly over its spot, so no background stands frozen.",
    vi: "Xem từng nền và chỉ ra những thứ trong đó ngoài đời luôn chuyển động (nước, lá, rèm, quạt, khói, màn hình). Mỗi thứ thành một sprite lặp nhỏ vẽ riêng, đặt đè đúng chỗ của nó, để không nền nào đứng im.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const withImage = input.backgrounds.filter((b) => b.image);
    let n = 0;
    const text = input.backgrounds
      .map((b) =>
        [
          `NỀN ${b.key}${b.image ? ` (ẢNH ${++n} đính kèm)` : " (chưa có ảnh — theo mô tả)"}:`,
          `Mô tả: ${b.description}`,
          b.placement ? `Vị trí & góc: ${b.placement}` : null,
          b.shot ? `Shot: ${b.shot}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PlanAmbienceOutput>({
      model: input.model ?? defaultModelFor(input.provider),
      effort: input.effort ?? "low",
      system: promptOf(ctx, this, "system"),
      text,
      ...(withImage.length ? { images: withImage.map((b) => b.image!) } : {}),
      schema: SCHEMA,
      schemaName: "ambience_plan",
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
    });
    if (!result) throw new Error("AI không trả về vật chuyển động của nền.");
    const keys = new Set(input.backgrounds.map((b) => b.key));
    const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
    return {
      backgrounds: result.backgrounds
        .filter((b) => keys.has(b.key))
        .map((b) => ({
          key: b.key,
          things: b.things
            .map((t) => {
              const left = clamp(t.box.left);
              const top = clamp(t.box.top);
              return {
                what: t.what.trim(),
                motion: t.motion.trim(),
                box: { left, top, width: Math.min(1 - left, clamp(t.box.width)), height: Math.min(1 - top, clamp(t.box.height)) },
              };
            })
            // A box that makes no sense is dropped, never guessed (`tasks/marks.ts`' way).
            .filter((t) => t.what && t.motion && t.box.width > 0.02 && t.box.height > 0.02)
            .slice(0, AMBIENCE_PER_BACKGROUND),
        })),
    };
  },
});
