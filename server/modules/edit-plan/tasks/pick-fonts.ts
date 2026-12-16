import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/** A font the AI may pick: a free CapCut library font that writes Vietnamese, with its number on the specimen. */
export interface FontCandidate {
  n: number;
  key: string;
  name: string;
}

export interface PickFontsInput {
  /** The video's graphics skill: its name and how its pictures look, in words. */
  styleName: string;
  styleText: string;
  /** The skill's reference illustrations (data URLs), at most a few. */
  styleImages: string[];
  candidates: FontCandidate[];
  /** One picture: every candidate writing the same Vietnamese sample, numbered. */
  specimen: string;
  /** The editing skill's rules for words on screen (`video-craft` §2, §4, §5 + the format's own §2), read whole. */
  skillRules?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

/** How the on-screen words are drawn, besides their font. Colours are "#rrggbb". */
export interface TextLook {
  titleColor: string;
  bodyColor: string;
  /** A new word's glow and the primary words' colour: stands apart from the title colour. */
  accentColor: string;
  outline: "none" | "thin" | "thick";
  outlineColor: string;
  /** "soft": a blurred shadow; "sticker": a hard offset shadow, like a cut-out sticker. */
  shadow: "none" | "soft" | "sticker";
}

export interface PickFontsOutput {
  /** Catalog keys. */
  title: string;
  body: string;
  emphasis: string;
  look: TextLook;
  /** One or two sentences for the QA report: why these fit the style. */
  reason: string;
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là nhà thiết kế chữ (typography) cho video dựng trong CapCut. Nhiệm vụ: chọn PHÔNG CHỮ cho chữ trên hình của MỘT video sao cho hợp với phong cách hình ảnh của video đó.\n" +
  "Bạn được xem: (1) mô tả và ảnh mẫu phong cách đồ hoạ của video; (2) MỘT ảnh mẫu chữ — mỗi dòng là một phông ứng viên (đánh số) viết cùng một câu tiếng Việt có dấu. Chỉ được chọn trong danh sách ứng viên (đều là phông miễn phí của CapCut và viết đủ dấu tiếng Việt).\n" +
  "Chọn cho ba vai:\n" +
  "- title: tiêu đề và từ khoá lớn (thường IN HOA, ngắn) — phông có cá tính, hợp chất liệu của hình. Hình VẼ TAY (tranh minh hoạ, giấy cắt, cắt dán, nét sáp, hoạt hình phẳng) → phông CHỮ VIẾT TAY: nét như bút dạ/cọ, hơi lệch, vẫn đọc rõ dấu — để chữ như vẽ cùng tay với tranh, không như chữ máy dán lên (người dùng 13/12/2026); không có ứng viên viết tay nào đọc rõ dấu thì phông in hơi thô (sans đậm/slab). Ảnh chụp thật/3D → sans sạch, chắc; tài liệu/lịch sử → serif. Phông tròn phồng kiểu game/hoạt hình (Coiny, Bungee…) CHỈ khi phong cách ghi rõ là hoạt hình, game, đồ chơi — trên tranh giấy nó trông như dán từ ứng dụng khác (V4 27/11/2026: \"font không hợp với UI video\"), vẫn đọc rõ ở cỡ màn hình nhỏ nhất video sẽ được xem.\n" +
  "- body: nhãn, dòng giải thích, danh sách (chữ thường, có thể dài) — dễ đọc trước hết, cùng tinh thần với title nhưng tiết chế hơn.\n" +
  "- emphasis: từ chính trong tiêu đề (cụm trích dẫn, con số) — để mắt dừng ở đó; trên hình vẽ tay cũng là chữ viết tay (trùng title, hoặc một nét viết tay khác như cọ/script nếu vẫn đọc rõ).\n" +
  "Nguyên tắc: phông là để dẫn mắt, không để trang trí — cả video dùng tối đa 2–3 phông; không chọn phông viết tay/script cho body; không chọn phông mà nét quá mảnh hoặc dấu tiếng Việt bị chồng, khó đọc trong ảnh mẫu. Nhìn kỹ ảnh mẫu chữ: dấu phải rõ, không dính vào chữ.\n" +
  "look — cách VẼ chữ cho hợp hình (đây là thứ làm chữ trông 'thuộc về' video, không phải chữ dán lên): lấy màu từ chính ảnh mẫu (màu chủ đạo, màu nét viền nếu có, màu điểm nhấn của hình), không dùng màu mặc định. titleColor/bodyColor: màu chữ đọc rõ trên nền chính của hình; accentColor: màu nhấn khác hẳn titleColor (để từ chính và chữ mới hiện nổi lên); outline: viền chữ — mặc định thin (mảnh, cùng màu nét tranh) để chữ tách khỏi nền mà không thành vệt bẩn; thick chỉ khi chữ đặt trên nền rất rối và phông mảnh; hình không viền (ảnh chụp, 3D) thì none/thin; outlineColor phải tương phản với màu chữ; shadow: sticker khi hình kiểu cắt dán/nhãn dán, soft khi hình có bóng mềm hoặc là ảnh chụp/3D (để chữ tách khỏi nền), none khi hình phẳng.\n" +
  "reason: 1–2 câu tiếng Việt giải thích vì sao phông và cách vẽ chữ hợp phong cách. Trả về đúng JSON theo schema.";

export const pickFontsTask = defineTask<PickFontsInput, PickFontsOutput>({
  key: "editPlan.pickFonts",
  module: "editPlan",
  label: {
    en: "Pick the video's fonts and text look",
    vi: "Chọn phông và kiểu chữ cho video",
  },
  description: {
    en: "Looks at the video's graphics style and a specimen of the free CapCut fonts that write Vietnamese, and picks the fonts for titles, labels and key words, and how the words are drawn (colours, outline, shadow) to belong to the pictures.",
    vi: "Xem phong cách đồ hoạ của video và ảnh mẫu chữ của các phông CapCut miễn phí viết được tiếng Việt, rồi chọn phông cho tiêu đề, nhãn và từ khoá, và cách vẽ chữ (màu, viền, bóng) cho hợp với hình.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Main instructions", vi: "Hướng dẫn chính" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const keys = input.candidates.map((c) => c.key);
    const schema = {
      type: "object",
      properties: {
        title: { type: "string", enum: keys },
        body: { type: "string", enum: keys },
        emphasis: { type: "string", enum: keys },
        look: {
          type: "object",
          properties: {
            titleColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
            bodyColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
            accentColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
            outline: { type: "string", enum: ["none", "thin", "thick"] },
            outlineColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
            shadow: { type: "string", enum: ["none", "soft", "sticker"] },
          },
          required: ["titleColor", "bodyColor", "accentColor", "outline", "outlineColor", "shadow"],
          additionalProperties: false,
        },
        reason: { type: "string" },
      },
      required: ["title", "body", "emphasis", "look", "reason"],
      additionalProperties: false,
    } as const;
    const text = [
      `PHONG CÁCH ĐỒ HOẠ CỦA VIDEO: ${input.styleName}\n${input.styleText.trim() || "(không có mô tả — dựa vào ảnh mẫu)"}`,
      `ẢNH ĐÍNH KÈM: ${input.styleImages.length ? `${input.styleImages.length} ảnh mẫu phong cách, rồi ` : ""}ảnh mẫu chữ (cuối cùng).`,
      ...(input.skillRules ? [`LUẬT CỦA SKILL DỰNG video-craft về CHỮ — đọc kỹ rồi áp dụng khi chọn phông và cách vẽ chữ; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`] : []),
      `ỨNG VIÊN (số trên ảnh mẫu chữ → key):\n${input.candidates.map((c) => `${c.n}. ${c.name} → ${c.key}`).join("\n")}`,
    ].join("\n\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PickFontsOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      images: [...input.styleImages, input.specimen],
      schema,
      schemaName: "text_fonts",
    });
    if (!result || ![result.title, result.body, result.emphasis].every((k) => keys.includes(k))) {
      throw new Error("AI không trả về phông hợp lệ.");
    }
    return result;
  },
});
