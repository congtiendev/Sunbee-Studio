import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { PAINTER_SCRIPT_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { KIT_DIR } from "../cartoon/kit.js";

export interface CartoonSceneInput {
  /** The scene's work sheet: narration, what happens, who, word times, what product photos there are. */
  job: string;
  /** The scene number (the file is `scene<N>.py`). */
  index: number;
  /** A scene of the same film already drawn: same people, same look. */
  reference?: string;
  /** The program to mend, and what is wrong with it (errors, or what was seen in its frames). */
  previous?: { code: string; problems: string[] };
  /** The frames of the previous program (a contact sheet), to look at while mending. */
  stills?: string[];
  /** What the person asked to change. */
  note?: string;
}

export interface CartoonSceneOutput {
  /** The whole file `scene<N>.py`. */
  code: string;
  /** The whole file `scene<N>_art.py` when something new is drawn, else "". */
  art: string;
  /** What was drawn and what could not be, briefly. */
  notes: string;
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn vẽ MỘT cảnh của phim hoạt hình vẽ hoàn toàn bằng mã Python (1920×1080, 30 fps), theo GUIDE.md bên dưới (là toàn bộ những gì bạn cần: không đọc mã bộ vẽ).\n" +
  "Trả về `code` = TOÀN BỘ file `sceneN.py` (N là số cảnh), `art` = TOÀN BỘ file `sceneN_art.py` chỉ khi cảnh có thứ vẽ mới mà đồ dùng chung không làm được (không thì chuỗi rỗng), `notes` = ngắn: cảnh có mấy shot, giờ nào, còn yếu chỗ nào, guide thiếu gì.\n" +
  "Phiếu việc có lời đọc (giọng đọc đúng câu này), tả cảnh, mốc từ và phụ đề, và ảnh sản phẩm nếu có. Theo từng nhịp của tả cảnh; mỗi 1–2 giây có gì đó đổi (hành động, nét mặt, emote, thẻ, nhấn máy); nhân vật cử động và khớp miệng, tuyệt đối không phải loạt ảnh tĩnh.\n" +
  "Ảnh sản phẩm trong phiếu là ảnh thật đã tách nền (`product-N.png` cạnh file cảnh): mở bằng `Image.open('product-N.png').convert('RGBA')` rồi đặt bằng `shot.stamp(...)` hoặc `shot.carry(...)`; KHÔNG vẽ lại sản phẩm bằng nét, vẽ phần còn lại của cảnh quanh nó. Ảnh phải thấy rõ, không bị che mặt, không nằm trong 140 px dưới cùng.\n" +
  "Luật nhà: không nhắc nhà nước, quốc gia, chính phủ, giấy tờ tuỳ thân, chính trị; không logo hay thương hiệu có thật; chữ trên hình bằng tiếng Việt có dấu; mặt, chữ, vật cầm nằm trên 140 px dưới cùng.\n" +
  "Viết cả file một lần, sửa nhiều chỗ mỗi lần. Nếu được cho bản mã trước và các lỗi: sửa đúng các lỗi đó (ba lỗi nặng nhất trước), giữ phần đã đúng, trả về TOÀN BỘ file.";

export const cartoonSceneTask = defineTask<CartoonSceneInput, CartoonSceneOutput>({
  key: "codeVideo.cartoonScene",
  module: "world",
  label: { en: "Cartoon film: write a scene", vi: "Phim hoạt hình: viết mã một cảnh" },
  description: {
    en: "Writes one scene of the code-drawn cartoon film on the drawing kit, or mends it from what was seen.",
    vi: "Viết mã một cảnh của phim hoạt hình vẽ bằng code trên bộ vẽ, hoặc sửa theo lỗi đã thấy.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: { code: { type: "string" }, art: { type: "string" }, notes: { type: "string" } },
      required: ["code", "art", "notes"],
      additionalProperties: false,
    } as const;
    const guide = readFileSync(join(KIT_DIR, "GUIDE.md"), "utf8");
    const shared = readFileSync(join(KIT_DIR, "SHARED.md"), "utf8");
    const text = [
      `Số cảnh: ${input.index} (file scene${input.index}.py, scene${input.index}_art.py).`,
      "",
      input.job,
      ...(input.reference ? ["", "CẢNH ĐÃ VẼ của cùng phim (cùng nhân vật, cùng nơi thì dùng lại):", input.reference] : []),
      ...(input.previous ? ["", "BẢN MÃ TRƯỚC:", input.previous.code, "", "LỖI CẦN SỬA:", ...input.previous.problems.map((p) => `- ${p}`)] : []),
      ...(input.note ? ["", `NGƯỜI DÙNG YÊU CẦU: ${input.note}`] : []),
    ].join("\n");
    const result = await providerFor(ctx, "claude").generateStructured<CartoonSceneOutput>({
      maxTokens: PAINTER_SCRIPT_OUTPUT_TOKENS,
      model: writingModelFor("claude"),
      effort: "high",
      system: `${promptOf(ctx, this, "system")}\n\n===== GUIDE.md =====\n${guide}\n\n===== SHARED.md (đồ dùng chung) =====\n${shared}`,
      text,
      ...(input.stills?.length ? { images: input.stills } : {}),
      schema,
      schemaName: "cartoon_scene",
      cacheSystem: true,
    });
    if (!result?.code) throw new Error("AI không trả về mã cảnh.");
    return { code: result.code, art: result.art ?? "", notes: result.notes ?? "" };
  },
});
