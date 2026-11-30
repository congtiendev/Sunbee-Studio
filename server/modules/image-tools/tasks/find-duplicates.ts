import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { normalizeMark } from "./marks.js";

export interface FindDuplicatesInput {
  /** The shot's background with a 0.1 coordinate grid, as a data URL, and that grid picture's size. */
  background: string;
  backgroundSize: { width: number; height: number };
  /** Each picture laid over it (frame 1 of a sprite sheet), with a grid, its size and its words. */
  layers: { image: string; size: { width: number; height: number }; description: string }[];
  /** What the shot shows (its background's words). */
  shot: string;
  provider: ProviderKey;
}

export interface FoundDuplicate {
  what: string;
  why: string;
  /** "background", or the layer's number (1, 2…) whose copy goes. */
  remove: string;
  box: [number, number, number, number];
  point: [number, number];
  /** Points on neighbours inside or next to the box that must stay (a chair beside the mic). */
  keep: [number, number][];
}

const SCHEMA = {
  type: "object",
  properties: {
    duplicates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          what: { type: "string" },
          why: { type: "string" },
          remove: { type: "string" },
          box: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 },
          point: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
          keep: {
            type: "array",
            items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
          },
        },
        required: ["what", "why", "remove", "box", "point", "keep"],
        additionalProperties: false,
      },
    },
  },
  required: ["duplicates"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn soát MỘT shot của video dựng từ ảnh trước khi dựng: ảnh NỀN (ảnh 1) và các LỚP ghép đè lên nó (ảnh 2, 3…: nhân vật, đồ vật; nền trắng là chỗ trong suốt). Mỗi ảnh có lưới toạ độ 0,1 (số mép trên = trục ngang, số mép trái = trục dọc). Khi dựng, các lớp nằm đè lên nền, nên một thứ có trong cả nền lẫn một lớp sẽ hiện HAI LẦN.\n" +
  "Tìm các phần tử TRÙNG VÔ LÝ: cùng một đồ vật mà ngoài đời chỉ có một (micro thu âm của người dẫn, chiếc điện thoại đang cầm, quyển sổ, cốc…) nhưng có ở cả nền và một lớp, hoặc ở hai lớp. KHÔNG tính: đồ vốn có nhiều cái (sách trên kệ, ghế trong quán, cây cảnh), đồ khác loại trông hơi giống, nhân vật, và MẶT BÀN / MÉP BÀN / SÀN / TƯỜNG / GHẾ LỚN — mép bàn vẽ kèm người trong lớp được bộ dựng đặt khít mép bàn của nền nên thành một; dải bàn trong lớp nằm TRƯỚC thân người, xoá đi thân bị lủng (26/11/2026: AI xoá dải bàn ở 7 sprite người dẫn, áo thủng lỗ).\n" +
  "Với mỗi phần tử trùng, chọn bản cần XOÁ theo thứ tự: (1) bản đứng RIÊNG, không nằm đè hay dính vào nhân vật — thường là bản trong NỀN (đứng trên bàn, treo trên tường): xoá trong nền thì app vẽ lại tường/bàn phía sau; (2) KHÔNG BAO GIỜ chọn bản người đang cầm, đeo hay nằm đè lên người trong lớp (micro trước ngực, điện thoại trong tay) — xoá đi sẽ thủng người. `remove` = \"background\" hoặc số thứ tự của lớp (\"1\", \"2\"…). `box` = [trái, trên, rộng, cao] ôm trọn bản cần xoá TRONG ảnh chứa nó (cả chân đế, dây cáp, bóng đổ ngay dưới nó), `point` = [x, y] một điểm nằm chắc chắn TRÊN bản đó (giữa thân, không trên viền) và nằm trong box. `keep` = các điểm [x, y] trên những thứ ĐỨNG SÁT hay lọt vào box mà phải GIỮ (ghế cạnh micro, sách dưới dây cáp, chậu cây) — app tránh chúng; không có thì để rỗng. Box ôm SÁT bản cần xoá, không ôm rộng sang thứ khác. Mọi số là PHẦN CỦA KHUNG từ 0 đến 1, đọc theo số trên lưới (vd. 0.31), KHÔNG dùng pixel hay phần trăm. `why` = một câu: trùng cái gì với cái gì và vì sao xoá bản này.\n" +
  "Không có gì trùng thì trả danh sách rỗng. Không đoán: chỉ báo thứ thấy rõ trong ảnh.";

/**
 * Looks at one shot's layers for a thing shown twice — in the background and in a sprite (V4 s14/2: the background's
 * mic and the narrator sprite's mic, 25/11/2026) — and says which copy to take out, with a box and a point for SAM.
 * Reading words could not tell (user: "AI cần phân biệt được phần tử trùng lặp vô lý").
 */
export const findDuplicatesTask = defineTask<FindDuplicatesInput, FoundDuplicate[]>({
  key: "imageTools.findDuplicates",
  module: "image-tools",
  label: { en: "Find things shown twice", vi: "Tìm phần tử trùng lặp vô lý" },
  description: {
    en: "Looks at a shot's background and the pictures laid over it, finds a thing shown twice (two mics, two phones) and proposes which copy to erase.",
    vi: "Nhìn ảnh nền và các lớp ghép đè của một shot, tìm thứ hiện hai lần (hai micro, hai điện thoại) và đề xuất xoá bản nào.",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const result = await providerFor(ctx, input.provider).generateStructured<{ duplicates: FoundDuplicate[] }>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        `Shot: ${input.shot}\n` +
        input.layers.map((l, i) => `Lớp ${i + 1} (ảnh ${i + 2}): ${l.description}`).join("\n"),
      images: [input.background, ...input.layers.map((l) => l.image)],
      effort: "low",
      schema: SCHEMA,
      schemaName: "duplicates",
    });
    if (!result) throw new Error("AI không trả về kết quả soát trùng.");
    const out: FoundDuplicate[] = [];
    for (const d of result.duplicates ?? []) {
      const remove = String(d.remove ?? "").trim();
      const layer = remove === "background" ? null : input.layers[Number(remove) - 1];
      if (remove !== "background" && !layer) continue;
      const size = layer ? layer.size : input.backgroundSize;
      const mark = normalizeMark(d, size);
      if (!mark) continue;
      const keep = (Array.isArray(d.keep) ? d.keep : [])
        .filter((k) => Array.isArray(k) && k.length === 2 && k.every((n) => Number.isFinite(Number(n))))
        .map((k) => [mark.scale(Number(k[0]), "x"), mark.scale(Number(k[1]), "y")] as [number, number]);
      out.push({ what: String(d.what ?? "").trim(), why: String(d.why ?? "").trim(), remove, box: mark.box, point: mark.point, keep });
    }
    return out;
  },
});
