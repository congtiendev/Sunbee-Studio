import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { normalizeMark } from "./marks.js";

export interface BoxPartsInput {
  /** One frame of the picture on white with a 0.1 coordinate grid, as a data URL, and that grid picture's size. */
  image: string;
  imageSize: { width: number; height: number };
  /** What the picture is meant to show (empty when unknown). */
  description: string;
  /** What to take out ("mẩu bàn dưới tay", the user's words). */
  instruction: string;
  /** Frames in the picture (a sprite sheet: the same parts go from every frame). */
  frames: number;
  provider: ProviderKey;
}

export interface BoxedPart {
  /** The part, in a few words. */
  what: string;
  /** Where it is in the frame: left, top, width, height as parts of the frame (0–1). */
  box: [number, number, number, number];
  /** A spot clearly ON the part (x, y, 0–1): its colour is the part's — the box alone can be mostly something else. */
  point: [number, number];
}

export interface BoxPartsResult {
  parts: BoxedPart[];
  /** What was asked but can't be taken out without drawing again (it lies over the subject), and why. */
  cannot: string[];
}

const SCHEMA = {
  type: "object",
  properties: {
    parts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          what: { type: "string" },
          box: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 },
          point: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
        },
        required: ["what", "box", "point"],
        additionalProperties: false,
      },
    },
    cannot: { type: "array", items: { type: "string" } },
  },
  required: ["parts", "cannot"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn chỉ chỗ cho \"bút xoá\" của app: ảnh là MỘT khung của một hình vẽ trên nền trắng (nền trắng là chỗ trong suốt), có lưới toạ độ 0,1 — số trên mép trên là trục ngang (trái → phải), số ở mép trái là trục dọc (trên → dưới). Người dùng nói cần bỏ phần nào. Với mỗi phần, trả `box` = [trái, trên, rộng, cao] theo phần của khung (0–1), ôm SÁT phần đó (đọc số trên lưới, không ôm rộng sang thứ khác), và `point` = [x, y] là MỘT điểm nằm chắc chắn TRÊN phần đó (mọi số là phần của khung 0–1 theo lưới, không pixel): giữa một mảng màu của nó, xa mép, không trên tay, giấy hay đồ đặt trên nó (vd. dải bàn: điểm giữa dải gỗ ở chỗ trống). Code lấy màu tại điểm đó làm màu của phần, rồi chọn các mảng cùng màu trong box — nên điểm sai chỗ (rơi vào tay, áo) sẽ chọn nhầm cả tay, áo. Phần được chọn được tô sáng cho người dùng xem trước khi xoá.\n" +
  "Dùng cho: dải bàn/mặt bàn/mép bàn ở ĐÁY sprite dưới tay người (tấm gỗ dài, mỏng nằm ngang; xoá đi người còn lại cắt thẳng ở mép bàn — đúng ý), vật thừa bên cạnh, bong bóng, biển, mảnh nền sót lại.\n" +
  "Dải bàn: CHỈ khi thấy rõ một dải gỗ dài, mỏng trong khung; điểm đặt giữa tấm gỗ, KHÔNG trên áo, tay hay chân micro. Không thấy dải bàn nào (đã xoá rồi, hoặc chỉ là mép áo) thì KHÔNG chọn gì — ghi vào `cannot` (26/11/2026: bàn đã xoá rồi, AI chấm vào vạt áo hoodie và xoá mất nửa áo). Code chỉ nhận dải dài, mỏng làm bàn.\n" +
  "KHÔNG làm được: phần nằm ĐÈ LÊN nhân vật hay chủ thể (micro trước ngực, cốc trong tay, đồ che mặt) — chỗ sau nó chưa từng được vẽ, xoá đi sẽ lủng lỗ hay lem. Ghi nó vào `cannot` kèm lý do ngắn và KHÔNG đưa vào `parts`.\n" +
  "Sprite sheet: mọi khung cùng bố cục, box áp cho khung đang xem; app tự tìm cùng phần ở các khung khác.";

/**
 * Boxes the parts of a drawn picture to take out ("bút xoá", 25/11/2026). The AI only says WHERE: the eraser
 * (`image-tools/eraser.py`, OpenCV) turns each box into the drawn patches of that part, shown to the user to check
 * before anything is erased.
 */
export const boxPartsTask = defineTask<BoxPartsInput, BoxPartsResult>({
  key: "imageTools.boxParts",
  module: "image-tools",
  label: { en: "Box the parts to erase", vi: "Khoanh phần cần xoá (bút xoá)" },
  description: {
    en: "Looks at one frame of a drawn picture with a coordinate grid and boxes the parts to take out — a desk strip under the hands, a stray item — for the eraser to pick by their own outlines.",
    vi: "Nhìn một khung của hình vẽ có lưới toạ độ và khoanh phần cần bỏ — dải bàn dưới tay, vật thừa — để bút xoá chọn đúng theo đường viền của chúng.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const result = await providerFor(ctx, input.provider).generateStructured<BoxPartsResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        (input.description ? `Hình này vẽ: ${input.description}\n` : "") +
        (input.frames > 1 ? `Đây là một khung của sprite sheet ${input.frames} khung.\n` : "") +
        `Cần bỏ: ${input.instruction}`,
      images: [input.image],
      effort: "low",
      schema: SCHEMA,
      schemaName: "erase_parts",
    });
    if (!result) throw new Error("AI không trả về chỗ cần xoá.");
    const parts = (result.parts ?? []).flatMap((p) => {
      const mark = normalizeMark(p, input.imageSize);
      return mark ? [{ what: String(p.what ?? "").trim(), box: mark.box, point: mark.point }] : [];
    });
    return { parts, cannot: (result.cannot ?? []).map((c) => c.trim()).filter(Boolean) };
  },
});
