import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { SCREEN_BOX_RULE } from "../../script/schema.js";

/** One layer to place: a cutout, sprite sheet or line of editor text of a shot. */
export interface LayerInput {
  /** The asset id. */
  id: string;
  kind: "sprite" | "picture" | "text";
  description: string;
  /** The shot plan's words for where it goes (what this task turns into numbers). */
  placement: string;
  text: string;
  /** Width ÷ height of the picture as it will show (null: not known yet). */
  aspect: number | null;
  /** The shot planner's box, when it wrote one: a starting point, laid out again here by the house rules. */
  planned: { left: number; top: number; width: number; height: number } | null;
  /** Its picture (a sprite sheet: its first frame), as `PlaceLayersInput.images[image]`; absent when not picked yet. */
  image?: number;
  /** What it IS for the layout (the element tags: presenter, hero, expressive, symbol…), when tagged. */
  role?: string;
}

export interface LayerShotInput {
  /** "scene/shot". */
  id: string;
  shotSize: string;
  angle: string;
  cameraMovement: string;
  subject: string;
  technique: string;
  /** The shot's own background, or "" when it continues the shot before (same frame). */
  background: string;
  /** The background picture on screen in this shot (its own, else the one carried on), as `PlaceLayersInput.images[…]`. */
  backgroundImage?: number;
  layers: LayerInput[];
}

export interface PlaceLayersInput {
  /** Width ÷ height of the video frame. */
  frameAspect: number;
  /** Small pictures (data URLs) the shots point at: backgrounds and layers — the task SEES the frame it lays out. */
  images?: string[];
  shots: LayerShotInput[];
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface PlacedBox {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A layer resting on a surface of the backdrop, and where that surface's top face is seen in the frame (0–1, y down). */
export interface RestsOn {
  id: string;
  surface: string;
  surfaceTop: number;
  surfaceBottom: number;
  /** Lies flat on it (a plate, a sheet of paper, a phone face up): the whole picture is on the surface, not just its foot. */
  flat: boolean;
}

export interface PlaceLayersOutput {
  /** Per shot, what hangs or stands in the backdrop and where across the frame (read before the boxes are drawn). */
  backdropNotes?: { shot: string; tallObjects: string }[];
  /** The layers put ON something in the backdrop, with the surface as seen (read before the boxes are drawn). */
  restsOn?: RestsOn[];
  boxes: PlacedBox[];
  /** Boxes the code moved onto their surface (`seatOnSurfaces`), for the build's notes. */
  seated?: string[];
}

/** Where on a surface's depth an object's foot goes when it was off it (0 = its far edge, 1 = its near edge). */
const SEAT_AT = 0.6;

/**
 * RULE: a thing put on a surface stands ON it — its box's bottom inside the surface's top face as seen in the
 * backdrop; a thing lying flat (a plate, a paper) lies wholly inside it. The AI is told so and still put the plate of
 * V4 s10/1 above the table, in front of the sofa (user 24/11/2026: "đĩa đặt sai vị trí, phải nằm trên mặt bàn chứ"),
 * so it now writes down where each surface is first (`restsOn`) and the boxes are moved onto it here. Only up or down:
 * where across the surface it goes stays the AI's. Returns the boxes moved, with what was done.
 */
export function seatOnSurfaces(boxes: PlacedBox[], restsOn: readonly RestsOn[]): { boxes: PlacedBox[]; moved: string[] } {
  const moved: string[] = [];
  const byId = new Map(restsOn.map((r) => [r.id, r]));
  const out = boxes.map((box) => {
    const rest = byId.get(box.id);
    if (!rest) return box;
    const top = Math.max(0, Math.min(1, Math.min(rest.surfaceTop, rest.surfaceBottom)));
    const bottom = Math.max(0, Math.min(1, Math.max(rest.surfaceTop, rest.surfaceBottom)));
    const depth = bottom - top;
    if (depth < 0.02) return box;
    const foot = box.top + box.height;
    // On it: the foot between the face's far edge (a little in) and its near edge; a flat thing also starts on it.
    const footOn = foot >= top + depth * 0.15 && foot <= bottom;
    const flatOn = !rest.flat || box.top >= top - depth * 0.1;
    if (footOn && flatOn) return box;
    let newFoot = top + depth * SEAT_AT;
    if (rest.flat) {
      // Wholly on the face: as far in as it fits, never past the near edge.
      newFoot = Math.min(bottom, Math.max(newFoot, top + box.height));
    }
    const next = { ...box, top: Math.round((newFoot - box.height) * 1000) / 1000 };
    moved.push(`${box.id}: đáy ${Math.round(foot * 100)}% → ${Math.round(newFoot * 100)}% (trên ${rest.surface})`);
    return next;
  });
  return { boxes: out, moved };
}

/**
 * The house layout, learned from the user's own fixes in CapCut (memory `layout-rules-from-manual-edit`, skill
 * `capcut-editing` §9) — the rules this task lays every frame out by. One place: the builder's code no longer
 * re-lays out what this task placed.
 */
export const HOUSE_LAYOUT_RULE =
  "LUẬT BỐ CỤC CỦA NHÀ (học từ chính các lần người dùng sửa tay trong CapCut):\n" +
  "- Trên xuống dưới luôn là: tiêu đề → hình → phụ đề. Tiêu đề/chữ ngắn không minh hoạ đặt TRÊN-GIỮA, cách mép trên 9–15%; bố cục chia đôi thì tiêu đề ở trên item. Không chữ nào nằm trong dải phụ đề (đáy ≤ 0,8) hay đè lên hình.\n" +
  "- Người dẫn: không có item minh hoạ thì đứng GIỮA; có item thì đứng phía mà mặt/tay chỉ hướng VÀO khung, nội dung nằm ở phía họ nhìn. Người dẫn bị cắt thẳng một cạnh thì sát mép khung đó. Hai item ngang nhau: người dẫn giữa, hai item hai bên, cùng cỡ, ngang tầm giữa.\n" +
  "- Nhiều item: xếp ĐỐI XỨNG, đều nhau, cùng một cỡ nhìn bằng mắt, có khoảng hở thật; không rải rác; lấp chỗ trống (item to 1,4–3 lần so với \"nhỏ cho an toàn\"), ít khoảng trống lớn. Item không bao giờ nằm dưới chữ.\n" +
  "- Phân biệt: dấu trừu tượng (⚠ ✓ ✗ ★) đi liền sau chữ, cao bằng chữ; đồ vật/icon minh hoạ là hình chính — to, nổi bật. Icon của từng dòng trong danh sách đứng ngay cạnh dòng đó, cùng hàng, các dòng thẳng một cột căn trái.\n" +
  "- Người ngồi/lái trên một vật thật (xe máy, ô tô, xe đạp, ghế lớn) là sprite đè lên PNG ảnh thật của vật: nhìn ảnh vật để biết yên/mặt ngồi ở đâu và đặt HÔNG người đúng đó (đáy box người nằm quanh nửa chiều cao vật, hơi dưới mặt yên), cỡ người hợp cỡ vật thật (đầu người cao hơn tay lái một chút), chân người che phần trên của vật, bánh xe lộ ra dưới người; cùng mặt hướng (người nhìn về phía đầu xe); vật nằm DƯỚI người trong thứ tự lớp.\n" +
  "- Biểu cảm (?, !, mặt giận, bong bóng suy nghĩ/thoại): sát quanh đầu người đang cảm thấy — một cái ngay trên đầu, từ hai cái thành vòng cung; bong bóng đặt phía đuôi của nó chỉ vào đầu. Biểu cảm vẽ LÊN mặt (má hồng/đỏ mặt, giọt mồ hôi, gân giận, nước mắt): DÁN lên mặt đúng chỗ (má hồng trên hai gò má, mồ hôi bên thái dương), cỡ theo khuôn mặt — không bao giờ to đùng giữa khung như một hình minh hoạ. Không bao giờ bỏ chúng.\n" +
  "- Người dẫn + đúng MỘT hình minh hoạ (hoặc chỉ có biểu cảm/chữ): người dẫn đứng GIỮA khung, hình đó ngay trên đầu hoặc ngang tầm một bên sát người; không đẩy người dẫn vào góc.\n" +
  "- Danh sách: là nội dung chính của shot thì phải TO, lấp phía trống — cột chữ rộng 40–55% khung, mỗi dòng cao 10–14% khung, icon cao ~1,3 lần dòng chữ, cả khối căn giữa theo chiều dọc vùng trống; không co nhỏ vào một góc khi màn hình còn trống.\n" +
  "- Shot tiếp tục khung có một hình NỔI BẬT mới (vật được nói tới, cần nhìn rõ): các hình minh hoạ và dòng chữ cũ RỜI khung, hình mới chiếm đúng chỗ của chúng và to (≥ 40% chiều cao khung); chỉ người dẫn ở lại.\n" +
  "- Một khối chữ chính mỗi lúc. Tiêu đề lặp ở shot sau thành nhãn nhỏ nghiêng 15–20° trên đầu người dẫn.\n" +
  "- Nhiều người đứng cạnh nhau, cách đều, không chồng, tránh vật chính của nền.\n" +
  "- Nhiều người trong CÙNG một khung là cùng một cảnh thật: cùng tỉ lệ. So cỡ bằng ĐẦU nhìn thấy trong ảnh từng lớp, không bằng chiều cao ảnh (ảnh cắt ở bụng và ảnh cắt ở hông cùng chiều cao thì đầu của ảnh cắt ở bụng to hơn hẳn): người cùng hàng đầu cỡ bằng nhau (±15%); người ở xa hơn (ngồi sau mâm, sau bàn, phía trong khung) đầu NHỎ hơn hoặc bằng người ở gần, không bao giờ to hơn. Nhìn ảnh nền để biết ai ngồi ở đâu và cỡ người thật so với đồ đạc (mâm, ghế, cửa).\n" +
  "- Tay / cánh tay / vật cầm trong tay (ảnh có ống tay áo bị cắt bởi mép ảnh): ĐI VÀO TỪ MÉP khung — đầu ống tay nằm sát hoặc ngoài mép khung hình, không bao giờ lơ lửng giữa khung hay ở góc mà không chạm mép (V4 22/11: bàn tay cầm điện thoại treo góc trên bên phải, bàn tay đặt trên bàn kết thúc bằng ống tay phẳng giữa khung). Tay cầm vật từ dưới lên: mép dưới; tay đặt vào từ bên trái/phải: mép đó. Bộ dựng dán đầu cắt vào mép nếu khung của bạn không chạm; đặt đúng từ đầu thì khung hình vẫn theo ý bạn.\n" +
  "- Đầu người KHÔNG trùng vật dựng đứng hoặc treo của nền (đèn treo, khung ảnh, cây, cột, mép cửa): vật đó chồng lên đỉnh đầu thành cái mũ/sừng. BẮT BUỘC làm trước khi vẽ khung: điền `backdropNotes` — với MỖI shot có nền, ghi vật treo/dựng của nền nằm ở dải ngang nào của khung (x từ 0 đến 1, vd \"đèn treo x 0,42–0,58 sát mép trên; khung ảnh x 0,75–0,9\"; không có thì \"không\"). Rồi đặt đầu người (đỉnh đầu ≈ top của box + 5–8% chiều cao box) NGOÀI dải đó cả hai bên ít nhất 4% khung: dịch người sang ngang (cho phép lệch tới ±25% khỏi giữa) CHỈ KHI shot còn hình/tay/đồ vật khác; MỘT người không có item nào thì ở GIỮA khung (trừ khi ảnh bị cắt ở mép) và không dịch — chỉ ghi vào `tallObjects` để bộ dựng báo tạo lại nền (V4 22/11: đèn treo dính trên đầu ông bố, bà mẹ, ông bố ở cảnh 1, 4 và 5).\n" +
  "- Vật ĐẶT TRÊN một mặt của nền (mặt bàn, kệ, sàn, mặt ghế, khay): BẮT BUỘC điền `restsOn` trước khi vẽ khung — với MỖI vật như vậy ghi mặt nào và dải dọc của MẶT TRÊN của nó thấy trong ảnh nền (`surfaceTop` = mép xa, `surfaceBottom` = mép gần, 0–1 theo chiều cao khung), `flat` = true nếu vật nằm phẳng (đĩa, giấy, điện thoại úp/ngửa, khay). Rồi đáy box của vật nằm TRONG dải đó (không trên mép xa, không lơ lửng trước đồ đạc phía sau); vật nằm phẳng thì CẢ box nằm trong mặt đó. Bộ dựng kéo vật về mặt đó nếu khung của bạn lệch (V4 cảnh 10: đĩa quýt đặt trên mép xa bàn nước, lơ lửng trước sofa).\n" +
  "- Cận mặt/phản ứng: mặt làm việc — không thêm icon hay chữ đè lên mặt.\n" +
  "- Nền là ẢNH CHỤP THẬT (nền ảnh thật): nhìn ảnh nền để biết mặt sàn/mặt đất nằm ở đâu và đặt CHÂN người đúng trên đó (đáy box = chỗ chân chạm sàn trong ảnh, không lơ lửng giữa phòng, không chìm sau bàn ghế); cỡ người hợp với đồ đạc thật trong ảnh (cửa, ghế, bàn) chứ không theo cỡ nền vẽ; tránh đè lên vật chính của ảnh (cửa sổ, tivi, bàn).\n";

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người DỰNG khung hình cho video dựng từ ảnh, như người dựng đặt tay trong CapCut. Kế hoạch shot đã có — mỗi lớp (nhân vật, sprite, vật, chữ) có câu mô tả vị trí bằng lời và có thể có khung gợi ý của bước lên shot. Việc của bạn: quyết KHUNG SỐ cuối cùng trên màn hình cho từng lớp — đúng ý của câu chữ, đúng hình học thật và đúng luật bố cục của nhà; bộ dựng đặt ảnh đúng theo số bạn trả, không xếp lại.\n" +
  "Đọc CẢ chuỗi shot liền nhau trước khi đặt: cùng nhân vật/vật trên cùng nền ở các shot liền nhau giữ cùng khung; shot không có nền riêng đang tiếp tục khung trước (máy đẩy/lia trong cùng ảnh) nên lớp cũ giữ chỗ, lớp mới đặt vào chỗ trống hợp nghĩa.\n" +
  "Hiểu câu vị trí theo NGHĨA: \"mép trên nắp laptop ngay dưới hai bàn tay\" nói về nắp laptop, không phải mép trên khung; \"~68% bề ngang khung\" thường là VỊ TRÍ ngang, không phải cỡ; \"đầu cách mép trên ~10%\" là chỗ đặt đầu, không phải cỡ. Vật đặt trên bàn có đáy khung = mặt bàn trong ảnh nền; vật cầm tay nằm trong lòng bàn tay của nhân vật; nội dung trên màn hình (vòng loading, thông báo) nằm TRONG màn hình của vật đó và nhỏ hơn màn hình; danh sách chữ là một cột thẳng, icon của dòng nào đứng ngay cạnh dòng đó, cùng hàng.\n" +
  "NHÌN ẢNH như người dựng nhìn màn hình: \"ẢNH #k\" là ảnh thật của nền shot và của từng lớp (sprite: khung đầu, nền trong suốt) đính kèm theo thứ tự. Đặt theo cái THẤY trong ảnh, không theo con số trong câu chữ: mặt bàn, sàn, mép ghế nằm ở đâu trong ảnh nền thì vật đặt lên đó có đáy đúng chỗ ấy (laptop đứng trên mặt bàn, không lơ lửng); người ngồi sau bàn thì phần dưới thân khuất sau mép bàn; chỗ trống thật của nền là chỗ cho item; mặt, má, đầu của nhân vật nằm ở đâu trong ảnh nhân vật thì biểu cảm đặt đúng đó.\n" +
  "THỨ TỰ ƯU TIÊN khi mâu thuẫn: (1) cái THẤY trong ảnh; (2) LUẬT BỐ CỤC CỦA NHÀ; (3) câu vị trí và khung gợi ý của kế hoạch shot — chỉ là gợi ý của bước trước: câu nói \"góc phải dưới\", \"cạnh ngón trỏ\", \"trang trí quanh chữ\" mà trái luật nhà (người dẫn với một hình minh hoạ phải ở giữa; biểu cảm phải dán lên mặt; hình nổi bật mới phải to và chiếm chỗ cái cũ) thì làm theo luật nhà.\n" +
  "`vai` của lớp (nếu có) là nhãn đã gắn theo nghĩa: expressive = biểu cảm (đặt quanh/lên mặt người đang cảm thấy, kể cả khi kế hoạch gọi nó là nét trang trí của chữ); hero = hình minh hoạ chính (to); symbol = dấu đi liền chữ; presenter/character = người.\n" +
  "`aspect` (rộng ÷ cao của ảnh, nếu có) là tỉ lệ thật: vẽ khung cùng tỉ lệ để ảnh lấp đầy khung. `khung gợi ý` (nếu có) là của bước lên shot: giữ nếu đã đúng luật, sửa nếu sai.\n" +
  HOUSE_LAYOUT_RULE +
  SCREEN_BOX_RULE.trim() +
  "\nTrả về đúng JSON theo schema, đủ mọi id được cho.";

export const placeLayersTask = defineTask<PlaceLayersInput, PlaceLayersOutput>({
  key: "editPlan.placeLayers",
  module: "editPlan",
  label: {
    en: "Lay out each frame (every layer's box on screen)",
    vi: "Dàn khung hình (khung trên màn hình của từng lớp)",
  },
  description: {
    en: "Claude lays out every shot like an editor in CapCut, by the house layout rules: each layer's final box (left, top, width, height) from its placement words and the shot planner's box. The builder places pictures exactly there.",
    vi: "Claude dàn từng shot như người dựng trong CapCut, theo luật bố cục của nhà: khung cuối (trái, trên, rộng, cao) của từng lớp từ câu vị trí và khung gợi ý của bước lên shot. Bộ dựng đặt ảnh đúng theo đó.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const ids = input.shots.flatMap((s) => s.layers.map((l) => l.id));
    const schema = {
      type: "object",
      properties: {
        // Written BEFORE the boxes on purpose: the model has to look at what hangs over the heads first (V4 22/11/2026: a
        // rule in the prompt alone was not followed - a hanging lamp sat on three people's heads in close-ups).
        backdropNotes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shot: { type: "string" },
              tallObjects: { type: "string" },
            },
            required: ["shot", "tallObjects"],
            additionalProperties: false,
          },
        },
        // Also before the boxes: where each surface something is put on is seen (V4 s10/1, 24/11/2026: a plate meant for
        // the table top was put above the table's far edge though the prompt said "đáy khung = mặt bàn").
        restsOn: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: ids },
              surface: { type: "string" },
              surfaceTop: { type: "number" },
              surfaceBottom: { type: "number" },
              flat: { type: "boolean" },
            },
            required: ["id", "surface", "surfaceTop", "surfaceBottom", "flat"],
            additionalProperties: false,
          },
        },
        boxes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: ids },
              left: { type: "number" },
              top: { type: "number" },
              width: { type: "number" },
              height: { type: "number" },
            },
            required: ["id", "left", "top", "width", "height"],
            additionalProperties: false,
          },
        },
      },
      required: ["backdropNotes", "restsOn", "boxes"],
      additionalProperties: false,
    } as const;
    const ratio = (v: number | null) => (v ? v.toFixed(2) : "?");
    const text = [
      `KHUNG HÌNH VIDEO: rộng ÷ cao = ${input.frameAspect.toFixed(3)}`,
      "",
      "CÁC SHOT (theo thứ tự trên màn hình):",
      ...input.shots.map((s) =>
        [
          `- shot ${s.id} | ${s.shotSize} | ${s.angle} | máy: ${s.cameraMovement}${s.technique ? ` | kỹ thuật: ${s.technique}` : ""}`,
          `  nội dung: ${s.subject}`,
          `  nền: ${s.background || "(không có nền riêng — tiếp tục khung của shot trước)"}${s.backgroundImage !== undefined ? ` — xem ẢNH #${s.backgroundImage + 1}` : ""}`,
          ...s.layers.map(
            (l) =>
              `  · id=${l.id} | ${l.kind} | aspect ${ratio(l.aspect)}${l.image !== undefined ? ` | ẢNH #${l.image + 1}` : ""}${l.role ? ` | vai: ${l.role}` : ""}${l.text ? ` | chữ: ${JSON.stringify(l.text)}` : ""}\n    mô tả: ${l.description}\n    vị trí (lời): ${l.placement || "(không ghi)"}${l.planned ? `\n    khung gợi ý: ${JSON.stringify(l.planned)}` : ""}`,
          ),
        ].join("\n"),
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PlaceLayersOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      ...(input.images?.length ? { images: input.images } : {}),
      schema,
      schemaName: "layer_boxes",
    });
    if (!result?.boxes) throw new Error("AI không trả về khung các lớp.");
    const seated = seatOnSurfaces(result.boxes, result.restsOn ?? []);
    return { ...result, boxes: seated.boxes, ...(seated.moved.length ? { seated: seated.moved } : {}) };
  },
});
