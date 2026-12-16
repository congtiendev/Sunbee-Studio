import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { skillBlock } from "../../script/edit-skill-rules.js";

/**
 * The AI looks at the picked pictures beside their words (V4 24/11/2026: after 17 builds scenes 1–5 still showed the
 * father in a beige shirt and thin glasses in one shot, a plaid shirt and black square glasses in the next, a plaid cuff
 * on the hand holding his phone, and a phone sheet whose hand moved between frames — nothing compared a picture with
 * what it was meant to show). Two looks:
 *  - `asset.checkPictures`: every picture of one scene against its description, the roster and the scene's story;
 *  - `asset.checkLooks`: every picture of one character side by side, for a look that changes between shots.
 */

export interface PictureToCheck {
  id: string;
  /** "Cảnh 1 · shot 2 · nhân vật (sprite sheet)" — sent right before the image. */
  label: string;
  description: string;
  image: string;
}

export interface CheckPicturesInput {
  sceneIndex: number;
  /** What happens in the scene (its words and what it shows). */
  story: string;
  /** The roster names seen in the scene (who is who; their looks are compared by `asset.checkLooks`, not here). */
  roster: string[];
  pictures: PictureToCheck[];
  /**
   * The scene thumbnails of the scene's shots (`shared/shot-thumbnail.ts`): one whole picture per shot showing how it
   * must look — the shot's pictures were drawn to match it. Sent after the pictures, a reference only (not judged).
   */
  thumbnails?: { shot: number; image: string }[];
  provider: ProviderKey;
}

export interface PictureVerdict {
  id: string;
  /** What the picture shows, in its own words (looked at before judging). */
  seen: string;
  /** What a viewer would notice as wrong in the shot (empty: it works). */
  problems: string[];
  /** Small differences from the words a viewer won't notice (kept, not counted). */
  minor: string[];
}

const VERDICTS_SCHEMA = {
  type: "object",
  properties: {
    pictures: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          seen: { type: "string" },
          problems: {
            type: "array",
            items: {
              type: "object",
              properties: { text: { type: "string" }, viewerSees: { type: "boolean" } },
              required: ["text", "viewerSees"],
              additionalProperties: false,
            },
          },
          minor: { type: "array", items: { type: "string" } },
        },
        required: ["id", "seen", "problems", "minor"],
        additionalProperties: false,
      },
    },
  },
  required: ["pictures"],
  additionalProperties: false,
} as const;

const PICTURES_PROMPT =
  "Bạn là người kiểm ảnh cho một video hoạt hình dựng từ ảnh tĩnh. Mỗi ảnh có nhãn đặt ngay trước nó, kèm MÔ TẢ ảnh phải vẽ gì, và câu chuyện của cảnh. Mỗi shot chỉ lướt qua 2–3 giây: chấm như NGƯỜI XEM, không như người soát chính tả.\n" +
  "Với TỪNG ảnh, theo đúng thứ tự:\n" +
  "1. `seen`: tả ngắn điều bạn THẬT SỰ thấy, trước khi phán: ai có mặt, ở đâu, làm gì, nhìn về đâu, vật trong tay, chữ trên màn hình/giấy. Với sprite sheet: nhìn TỪNG ô, nói các ô có giữ cùng người, cùng cỡ, cùng chỗ không, và ô đầu/ô cuối hiện gì.\n" +
  "2. `problems`: CHỈ những chỗ người xem nhận ra ngay là sai hoặc phi lý. Mỗi mục: `text` một câu ngắn (thấy gì, lẽ ra là gì) và `viewerSees` — true khi người xem lướt 2–3 giây cũng thấy sai; false khi bạn xét rồi thấy không sao, là ý đồ, hay người xem khó để ý (mục false được chuyển sang ghi chú, nên đừng viết \"…nên không tính\" vào một mục true).\n" +
  "3. `minor`: những chỗ lệch nhỏ so với mô tả mà người xem không để ý (ghi để biết, không phải lỗi).\n" +
  "VÀO `problems`:\n" +
  "- thiếu người/vật chính mô tả yêu cầu, sai người, hoặc có người/vật mà mô tả nói KHÔNG có (\"không người\", \"không có điện thoại\");\n" +
  "- hành động hay hướng nhìn quan trọng cho câu chuyện bị sai (cần nhìn xuống màn hình mà nhìn đi chỗ khác; cần cầm điện thoại mà tay trống; ngồi sai chỗ làm hỏng câu chuyện);\n" +
  "- chữ trên màn hình/giấy sai NGHĨA, hoặc hiện SAI KHUNG làm lộ điều chưa tới lúc (sprite: chữ mô tả nói chỉ có ở khung cuối mà đã có từ khung giữa);\n" +
  "- sprite sheet: các ô vẽ người/vật khác nhau (đổi áo, đổi kính, đổi cỡ), hoặc mô tả nói giữ nguyên vị trí mà vật/tay nhảy chỗ giữa các ô;\n" +
  "- trạng thái mô tả nhấn mạnh mà thiếu hẳn (\"trán lấm tấm mồ hôi\" mà không có giọt nào ở mọi ô).\n" +
  "- VẼ HAI LẦN trong cùng một shot: ảnh NỀN và một ảnh LỚP TÁCH NỀN của CÙNG shot (cùng \"Cảnh n · shot k\") cùng vẽ một vật (micro, bàn/mép bàn, laptop, cốc, điện thoại…) — ghép lớp lên nền sẽ thành hai cái (V25 26/11/2026: micro ở nền và micro trong sprite người dẫn). Báo ở ảnh nào nên bỏ vật đó (thường là ẢNH NỀN, vì vật trong sprite nằm trước người và xoá đi sẽ thủng): \"vẽ trùng <vật> với <ảnh kia> — xoá <vật> khỏi ảnh này\". Mô tả của từng ảnh có ghi vật đó cũng vẫn là lỗi. CHỈ tính vật ĐỨNG RIÊNG (micro, cốc, laptop, điện thoại, đèn…): mặt bàn, MÉP BÀN, sàn, tường, ghế lớn KHÔNG BAO GIỜ là vật để xoá — sprite vẽ kèm mép bàn thì bộ dựng đặt mép đó trùng khít mép bàn của nền, hai cái thành một (26/11/2026: \"xoá micro và mép bàn\" làm AI xoá cả mặt bàn của nền).\n" +
  "- NỀN RỐI SAU ITEM: ảnh NỀN của một shot có item minh hoạ (icon, đồ vật minh hoạ, bong bóng, chữ) ghép lên mà vùng item hiện ra đầy đồ, nhiều chi tiết, nhiều màu — item sẽ chìm, người xem không nhìn ra (luật V25: nền sau item phải tối giản). Báo \"nền rối sau item — tạo lại nền tối giản (ít đồ, mảng phẳng, chừa trống vùng item)\".\n" +
  "- HÌNH KHÔNG NÓI ĐƯỢC Ý: người xem lướt 2–3 giây không hiểu hình muốn nói gì với câu chuyện của cảnh — biểu tượng trừu tượng (khiên, trái tim, ổ khoá, dấu) đè lên che gần hết người/vật chính, hoặc ghép hai ý thành một khối khó đọc (V4 27/11/2026: khiên có trái tim che kín nhóm bóng người của gia đình — người dùng: \"nhìn vô nghĩa quá\"). Báo \"hình không nói được ý — tách biểu tượng ra khỏi chủ thể (đặt cạnh, nhỏ hơn) hoặc vẽ lại cảnh cụ thể\". Thanh/vạch dày lạ không thuộc vật nào cũng là lỗi.\n" +
  "- LỆCH PHONG CÁCH: một ảnh của cảnh vẽ khác hẳn các ảnh còn lại — bóng loáng như nhựa/kim loại, có vệt sáng phản chiếu, dựng khối 3D, ảnh chụp thật, hoặc nét mảnh khác hẳn nét nâu dày của các ảnh kia (V37 28/11/2026: nhẫn kim cương bóng loáng, máy quay giả 3D, icon y tế nét mảnh — nổi lệch giữa các hình giấy). Báo \"lệch phong cách: <thấy gì> — vẽ lại theo nét và màu của video\". Ảnh thật chỉ đúng khi nó là BẰNG CHỨNG về một thứ có thật được nêu tên (người thật, sản phẩm, trang báo); một đồ vật chung chung (máy quay, điện thoại, cái nhẫn) mà là ảnh chụp thì cũng là lệch phong cách.\n" +
  "- KHÁC ẢNH CẢNH MẪU (khi có ảnh \"ẢNH CẢNH MẪU · shot k\" — ảnh tham chiếu cả shot, KHÔNG chấm nó): ảnh của shot đó khác ảnh mẫu ở điều người xem thấy — nhân vật quay NGƯỢC hướng, sai tư thế (đứng/ngồi, tay đặt trên bàn hay giấu), sai người, thiếu/thừa vật, vật khác kiểu dáng hay màu. Báo \"khác ảnh cảnh mẫu: <thấy gì> — ảnh mẫu là <gì>\". Ảnh mẫu có người mà NỀN của shot không có người là ĐÚNG (người là lớp riêng).\n" +
  "VÀO `minor` (không phải lỗi): cỡ chữ, chữ hơi khác mà cùng nghĩa (thiếu \"Tổng:\" mà vẫn \"0 lần\"), đồ trang trí thêm trên nền, số ngón tay, màu quần, nơ tóc, tay trái hay tay phải khi câu chuyện không cần, góc máy hơi khác.\n" +
  "KHÔNG CHẤM Ở ĐÂY: áo, kính, tóc, màu đồ của nhân vật — kể cả khi mô tả có ghi — vì bước so dáng vẻ xếp mọi ảnh của nhân vật cạnh nhau và làm việc đó (danh sách tên chỉ để bạn biết ai là ai).\n" +
  "KHÔNG TÍNH: nền mô tả \"xoá phông/nhoè\" mà ảnh nét (bộ dựng tự làm mờ); nét vẽ, sắc độ màu; số/chữ cố ý đổi dần giữa các khung (đếm lên, cuộn màn hình) khi thứ tự đúng; phối cảnh xa nhỏ gần to.\n" +
  "Chỉ ghi điều bạn THẤY RÕ. Điều bạn xét rồi thấy không tính thì KHÔNG ghi vào `problems`. Ảnh ổn thì `problems` rỗng. Trả đủ mọi ảnh, đúng `id`.";

export const checkPicturesTask = defineTask<CheckPicturesInput, PictureVerdict[]>({
  key: "asset.checkPictures",
  module: "assets",
  label: { en: "Check pictures against their words", vi: "Kiểm ảnh với mô tả" },
  description: {
    en: "Looks at every picked picture of a scene beside its description, the character roster and the scene's story, and lists what a viewer would see as wrong (wrong outfit or glasses, someone missing, text in the wrong frame…).",
    vi: "Nhìn từng ảnh đã chọn của một cảnh cạnh mô tả, bảng nhân vật và câu chuyện của cảnh, rồi liệt kê chỗ người xem sẽ thấy sai (sai áo, sai kính, thiếu người, chữ hiện sai khung…).",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: PICTURES_PROMPT }],

  async run(input, ctx) {
    const thumbnails = input.thumbnails ?? [];
    const text = [
      `CẢNH ${input.sceneIndex} — câu chuyện: ${input.story}`,
      input.roster.length
        ? `NHÂN VẬT TRONG CẢNH: ${input.roster.join(", ")}`
        : "NHÂN VẬT TRONG CẢNH: (không có tên trong bảng nhân vật)",
      "CÁC ẢNH (nhãn + mô tả; ảnh đi kèm theo đúng thứ tự, nhãn đặt ngay trước mỗi ảnh):",
      ...input.pictures.map((p) => `- id ${p.id} · ${p.label}\n  MÔ TẢ: ${p.description}`),
      thumbnails.length
        ? `ẢNH CẢNH MẪU (sau các ảnh trên; chỉ để so, KHÔNG chấm, không trả kết quả cho chúng): ${thumbnails.map((t) => `shot ${t.shot}`).join(", ")} — mỗi ảnh mẫu là cả shot như người xem sẽ thấy; ảnh của shot đó phải cùng nhân vật, hướng quay, tư thế, vật như ảnh mẫu (mục KHÁC ẢNH CẢNH MẪU).`
        : null,
    ]
      .filter(Boolean)
      .join("\n\n")
      // (Not part of a check's saved key: a changed rule is applied to new and changed pictures, it never re-judges
      // the ones already passed.)
      .concat(skillBlock("pictures", "LUẬT VẼ CỦA SKILL (để biết ảnh phải ra sao; vẫn chỉ báo lỗi người xem nhận ra, đúng tiêu chí ở trên):"));
    const result = await providerFor(ctx, input.provider).generateStructured<{
      pictures: { id: string; seen?: string; problems?: { text?: string; viewerSees?: boolean }[]; minor?: string[] }[];
    }>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text,
      images: [...input.pictures.map((p) => p.image), ...thumbnails.map((t) => t.image)],
      imageLabels: [
        ...input.pictures.map((p) => `id ${p.id} · ${p.label}`),
        ...thumbnails.map((t) => `ẢNH CẢNH MẪU · shot ${t.shot} (tham chiếu, không chấm)`),
      ],
      effort: "medium",
      schema: VERDICTS_SCHEMA,
      schemaName: "picture_checks",
    });
    if (!result) throw new Error("AI không trả về kết quả kiểm ảnh.");
    const known = new Set(input.pictures.map((p) => p.id));
    return (result.pictures ?? [])
      .filter((v) => known.has(v.id))
      .map((v) => {
        const listed = (v.problems ?? [])
          .map((p) => ({ text: (p.text ?? "").trim(), counts: p.viewerSees === true }))
          .filter((p) => p.text);
        const counts = (p: { text: string; counts: boolean }) => p.counts && !waived(p.text);
        return {
          id: v.id,
          seen: (v.seen ?? "").trim(),
          problems: listed.filter(counts).map((p) => p.text),
          minor: [...(v.minor ?? []).map((m) => m.trim()), ...listed.filter((p) => !counts(p)).map((p) => p.text)].filter(Boolean),
        };
      });
  },
});

/**
 * A "problem" whose own sentence ends by waiving it ("…nên không tính.", "…người xem khó để ý.") is a note — the AI's
 * `viewerSees` is the first word on it, this the safety net. Only at the END of the sentence: "…không tính là đúng thứ
 * tự", "…nhưng là do mô tả cũ, vẫn phải vẽ lại" and "…không (thể) chấp nhận được" are problems (agent tests 24/11/2026).
 */
const WAIVER =
  /(?:không\s+tính(?:\s+là\s+lỗi)?|không\s+phải\s+(?:là\s+)?lỗi|không\s+ảnh\s+hưởng(?:\s+\S+){0,4}|(?:người\s+xem\s+)?khó\s+(?:để\s+)?ý|không\s+(?:có\s+)?(?:điều\s+|gì\s+|chỗ\s+)?khác\s+biệt\s+(?:rõ|đáng\s+kể)|là\s+do\s+cuộn|(?:chỉ\s+)?(?:khác|lệch|ghi\s+nhận)\s+nhẹ)[\s.!…]*$/iu;
// ("chấp nhận được" is gone from the net: "không hề / khó / chẳng chấp nhận được" are all problems, and `viewerSees`
// carries the AI's own "acceptable".)
export const waived = (text: string): boolean => WAIVER.test(text.trim());

export interface CheckLooksInput {
  name: string;
  /** A prop, not a person: only the thing itself is compared (not its screen, not who holds it). */
  object: boolean;
  /** The roster's words for this character's look (may be empty). */
  look: string;
  pictures: PictureToCheck[];
  provider: ProviderKey;
}

const LOOKS_PROMPT =
  "Bạn so DÁNG VẺ của MỘT nhân vật qua nhiều ảnh của cùng một video (mỗi ảnh có nhãn đặt ngay trước nó). Người xem phải thấy đó là cùng một người trong cùng một buổi: áo (màu, hoạ tiết, dài/ngắn tay), kính (có/không, màu và hình gọng), kiểu và màu tóc, phụ kiện phải GIỐNG NHAU ở mọi ảnh. Ảnh ghi \"chỉ thấy tay\" là bàn tay của nhân vật đó: cổ tay áo phải cùng áo với các ảnh còn lại.\n" +
  "Cách làm:\n" +
  "1) `reference`: dáng vẻ mà SỐ ĐÔNG các ảnh vẽ (người xem thấy sự đổi qua lại giữa các shot, không đọc bảng nhân vật). Không có số đông rõ thì theo BẢNG NHÂN VẬT.\n" +
  "2) `differs`: từng ảnh khác `reference` ở điều người xem nhận ra được (đổi màu/hoạ tiết áo, có/không kính, gọng khác hẳn, tóc khác màu) — `id`, `problem` (thấy gì, lẽ ra như các ảnh khác là gì) và `viewerSees`: true khi người xem lướt qua cũng thấy là người khác/đổi đồ; false khi chỉ khác nhẹ, khó để ý (mục false không tính là lỗi).\n" +
  "3) `rosterDiffers`: true khi `reference` khác BẢNG NHÂN VẬT ở điều người xem thấy (áo, kính, tóc, phụ kiện); khác vặt hoặc khớp thì false. `rosterNote`: khi true, ghi ngắn khác ở đâu (để sửa bảng cho khớp ảnh, thay vì vẽ lại mọi ảnh); khớp thì để rỗng.\n" +
  "4) `rosterLook`: dáng vẻ chuẩn viết lại theo kiểu BẢNG NHÂN VẬT để thay vào bảng — tiếng Việt, ngắn, CHỈ những gì nhận diện: nhóm tuổi/giới, tóc (màu, kiểu), kính (gọng màu gì, hình gì), áo/quần/váy (màu, hoạ tiết, dài/ngắn tay), phụ kiện. KHÔNG tả mặt, da, chiều cao, cảm xúc, tư thế, đồ đang cầm.\n" +
  "Ảnh có nhãn \"ẢNH MẪU\" là ảnh mẫu đã duyệt của nhân vật: khi có, `reference` theo ĐÚNG ảnh mẫu (không theo số đông) và so mọi ảnh khác với nó.\n" +
  "ĐỒ VẬT (khi được ghi LOẠI: đồ vật): chỉ so BẢN THÂN vật — màu, hình, ốp, hoạ tiết. Chữ hay hình trên màn hình, đồ bên trong (quả còn hay đã ăn), tay ai đang cầm, tay trái hay phải: KHÔNG so — chúng đổi theo câu chuyện.\n" +
  "KHÔNG TÍNH: biểu cảm, tư thế, góc máy, cỡ cảnh, ánh sáng hắt lên mặt, nét vẽ, sắc độ hơi khác, chi tiết nhỏ khó thấy. Ảnh không thấy nhân vật đó thì bỏ qua. Chỉ ghi điều bạn THẤY RÕ.";

const LOOKS_SCHEMA = {
  type: "object",
  properties: {
    reference: { type: "string" },
    differs: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, problem: { type: "string" }, viewerSees: { type: "boolean" } },
        required: ["id", "problem", "viewerSees"],
        additionalProperties: false,
      },
    },
    rosterDiffers: { type: "boolean" },
    rosterNote: { type: "string" },
    rosterLook: { type: "string" },
  },
  required: ["reference", "differs", "rosterDiffers", "rosterNote", "rosterLook"],
  additionalProperties: false,
} as const;

export interface LooksVerdict {
  reference: string;
  differs: { id: string; problem: string }[];
  /** How the look most pictures show differs from the roster's words (empty: they agree). */
  rosterNote: string;
  /** The look most pictures draw differs from the roster's words in something a viewer sees (a note saying "no need to change" is not). */
  rosterDiffers: boolean;
  /** That look in the roster's own words (identity only), to put in the roster when the user agrees. */
  rosterLook: string;
}

export const checkLooksTask = defineTask<CheckLooksInput, LooksVerdict>({
  key: "asset.checkLooks",
  module: "assets",
  label: { en: "Check a character's look across pictures", vi: "Kiểm dáng vẻ nhân vật qua các ảnh" },
  description: {
    en: "Lays every picture of one character side by side and lists the ones where the outfit, glasses, hair or accessories differ from the roster (or from the others).",
    vi: "Xếp mọi ảnh của một nhân vật cạnh nhau và chỉ ra ảnh nào áo, kính, tóc hay phụ kiện khác bảng nhân vật (hoặc khác các ảnh còn lại).",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: LOOKS_PROMPT }],

  async run(input, ctx) {
    const text = [
      `${input.object ? "ĐỒ VẬT" : "NHÂN VẬT"}: ${input.name}`,
      `LOẠI: ${input.object ? "đồ vật" : "người"}`,
      `BẢNG NHÂN VẬT: ${input.look || "(không ghi dáng vẻ)"}`,
      "CÁC ẢNH:",
      ...input.pictures.map((p) => `- id ${p.id} · ${p.label}: ${p.description}`),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<LooksVerdict>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text,
      images: input.pictures.map((p) => p.image),
      imageLabels: input.pictures.map((p) => `id ${p.id} · ${p.label}`),
      effort: "medium",
      schema: LOOKS_SCHEMA,
      schemaName: "character_looks",
    });
    if (!result) throw new Error("AI không trả về kết quả so dáng vẻ.");
    const known = new Set(input.pictures.map((p) => p.id));
    return {
      reference: (result.reference ?? "").trim(),
      rosterDiffers: result.rosterDiffers === true && Boolean((result.rosterNote ?? "").trim()),
      rosterNote: (result.rosterNote ?? "").trim(),
      rosterLook: (result.rosterLook ?? "").trim(),
      differs: (result.differs ?? [])
        .filter((d) => known.has(d.id) && d.problem.trim() && (d as { viewerSees?: boolean }).viewerSees !== false && !waived(d.problem))
        .map((d) => ({ id: d.id, problem: d.problem.trim() })),
    };
  },
});
