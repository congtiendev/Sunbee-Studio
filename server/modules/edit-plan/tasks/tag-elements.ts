import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/** What a picture or text of a shot IS, for laying it out, moving it and giving it a sound. */
export const ELEMENT_ROLES = [
  "presenter",
  "character",
  "group",
  "hero",
  "expressive",
  "symbol",
  "portrait",
  "unknownPortrait",
  "connector",
  "photo",
  "backdrop",
  "text",
  "sound",
] as const;
export type ElementRole = (typeof ELEMENT_ROLES)[number];
export const FACINGS = ["left", "right", "front"] as const;
export const FRAMINGS = ["full", "bust", "closeup", "none"] as const;
export const MOTIONS = ["loop", "spread", "once", "still"] as const;
/** What an element MEANS when it comes on, so it comes on that way (`entrances.ts`): neutral = by its role only. */
export const FEELS = ["neutral", "reveal", "alert", "joke", "info"] as const;
/** Where, across the backdrop, the thing it's about sits (a campfire, a door, a stage) — people stand clear of it. */
export const FOCI = ["none", "left", "center", "right"] as const;

export interface ElementInput {
  id: string;
  /** "scene/shot". */
  shot: string;
  type: string;
  layer: string;
  description: string;
  placement: string;
  text: string;
}

export interface ShotInput {
  id: string;
  shotSize: string;
  subject: string;
  purpose: string;
  technique: string;
  narration: string;
}

export interface ElementTagOut {
  id: string;
  role: ElementRole;
  facing: (typeof FACINGS)[number];
  framing: (typeof FRAMINGS)[number];
  motion: (typeof MOTIONS)[number];
  enters: boolean;
  emerges: boolean;
  relational: boolean;
  depth: boolean;
  bubble: boolean;
  readable: boolean;
  jitter: boolean;
  spins: boolean;
  onFace: boolean;
  feel: (typeof FEELS)[number];
  sound: string;
  /**
   * The words of the scene's narration, verbatim, at which this element should come on (an icon of a heart → "tình
   * yêu"); "" for what is there from the cut (people, backdrops, a thing set in the place that the voice doesn't name).
   */
  cue: string;
}

export interface ShotTagOut {
  id: string;
  reaction: boolean;
  action: boolean;
  pushIn: boolean;
  diagram: boolean;
  backdropFocus: (typeof FOCI)[number];
  comedy: string;
}

export interface TagElementsInput {
  characters: string[];
  elements: ElementInput[];
  shots: ShotInput[];
  /** Sound meaning keys with what they're for. */
  meanings: { key: string; vi: string }[];
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface TagElementsOutput {
  elements: ElementTagOut[];
  shots: ShotTagOut[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là trợ lý dựng video. Đọc mô tả từng hình/chữ của từng shot (nội dung, vị trí, chữ) cùng nội dung shot, rồi GẮN NHÃN để bộ dựng biết xếp, cho chuyển động và gắn âm thanh — hiểu theo NGHĨA, không theo từ khoá; mô tả viết kiểu gì cũng phải nhận ra.\n" +
  "Mỗi hình/chữ (elements):\n" +
  "- role: presenter = người dẫn chương trình; character = nhân vật khác (một người); group = nhóm/đám đông trong cùng một hình; hero = MỌI hình minh hoạ điều đang được nói — đồ vật, con người, nơi chốn, icon được nhắc tới trong lời đọc (vẽ, 3D hay ảnh — theo phong cách của video), dù to hay nhỏ, dù đặt cạnh chữ hay quanh đầu, kể cả bong bóng chứa NỘI DUNG lời của người khác (tin nhắn có chữ, bình luận có chữ, dấu ba chấm đang gõ); expressive = hình mà ý chính là MỘT CẢM XÚC/PHẢN ỨNG, của ai cũng vậy: bong bóng suy nghĩ/thoại của nhân vật, bong bóng bình luận/phản ứng chỉ chứa mặt giận/cười/khóc hay dấu ?/!, mặt emoji cảm xúc, dấu hỏi/chấm than dạng hình (kể cả !!!), giọt mồ hôi, tim đập, tia giận — bộ dựng xếp chúng vòng cung quanh đầu người dẫn (nếu video có người dẫn) hoặc quanh nhân vật đang phản ứng; symbol = DẤU/PICTOGRAM nhỏ đi liền một dòng chữ để làm rõ chữ đó: dấu đồ hoạ trừu tượng (tam giác cảnh báo ⚠, dấu tích ✓, dấu x, ngôi sao, gạch đầu dòng) và MỘT icon ký hiệu phẳng duy nhất đặt ngay cạnh TIÊU ĐỀ DUY NHẤT của shot để minh hoạ đúng chữ đó (vd. icon đồng hồ cạnh một tiêu đề về giờ giấc); icon minh hoạ TỪNG Ý của một danh sách nhiều dòng/nhiều mục là hero (bộ dựng xếp chúng thành nhóm đối xứng) — còn hình có chi tiết (đồ vật, người, con vật — vẽ, 3D hay ảnh) minh hoạ cho lời nói là hero, kể cả khi đứng cạnh chữ; portrait = ảnh đại diện một người trong sơ đồ; unknownPortrait = ảnh đại diện người bí ẩn/chung; connector = mũi tên/đường nối giữa các hình; photo = CHỈ ảnh tư liệu chụp thật đặt như một tấm ảnh in (mô tả nói rõ là ảnh thật, ảnh chụp), khác với phong cách hình chính của video — một tấm thẻ/khung minh hoạ theo phong cách của video (kể cả có viền như ảnh in) là hero, VẬT THẬT TÁCH NỀN (mô tả bắt đầu \"Ảnh thật (tách nền)\") là hero, và khi cả video là ảnh chụp/tả thực thì hình minh hoạ vẫn là hero; backdrop = nền/khung hình phủ cảnh (kể cả nền là ẢNH THẬT 'Ảnh thật (nền): …' — luôn là backdrop, KHÔNG bao giờ photo); text = chữ trên hình; sound = âm thanh.\n" +
  "- facing (nhân vật): hướng mặt/thân/tay chỉ — left, right, front (chính diện). Theo khung hình người xem thấy.\n" +
  "- framing (nhân vật): full = toàn thân; bust = từ hông/ngực lên; closeup = cận mặt; none = không phải người.\n" +
  "- motion (sprite sheet): loop = CHỈ một chu kỳ khép kín không đổi trạng thái (miệng mấp máy khi nói, thở, nhún nhẹ) — khung cuối nối được về khung đầu; spread = vừa nói vừa làm một động tác; once = một hành động/biến đổi chạy MỘT lần rồi giữ khung cuối — mọi tấm có ĐỔI TRẠNG THÁI: \"từ … chuyển dần/sang …\", \"rồi\", liếc mắt, nhướng mày, đổi nét mặt, giơ/hạ tay, quay đầu — kể cả khi trong đó có một khung chớp mắt (lặp lại một cú liếc nhìn như máy, người xem thấy ngay); still = ảnh tĩnh.\n" +
  "- enters: nhân vật/vật đi/chạy/bay VÀO khung trong shot. emerges: vật bung/bắn/văng RA từ một chủ thể khác. relational: vị trí GẮN CHẶT với một vật cụ thể khác, lệch đi là sai nghĩa (cầm trên tay, đặt trên mặt bàn, nằm trong màn hình, mũi tên chỉ vào đúng một hình, khoanh quanh một chi tiết) — đứng cạnh/bên trái/bên phải/phía trên người dẫn, hay theo hướng tay chỉ, KHÔNG tính (bộ dựng tự xếp). depth: shot cố ý dàn tiền cảnh–hậu cảnh/xa–gần. bubble: BẤT KỲ bong bóng thoại/suy nghĩ/bình luận/chat nào có đuôi nhọn hoặc chuỗi chấm tròn chỉ về phía một người (dù là của nhân vật hay của người khác). readable: hình có chữ/màn hình/giao diện/tài liệu người xem cần ĐỌC. jitter: hình minh hoạ sự HỖN LOẠN, dồn dập, réo gọi (điện thoại reo liên tục, tin nhắn/bình luận ào tới, chuông báo, đồng hồ báo thức) — bộ dựng cho nó rung lắc nhẹ liên tục; hình bình thường là false. spins: vật mà NGHĨA của nó là đang quay tròn liên tục (vòng loading/đang tải, bánh xe đang lăn, quạt, đồng hồ cát xoay, vòng xoáy) — bộ dựng cho nó xoay đều quanh tâm suốt lúc hiện; mọi hình khác false (không xoay người, chữ, icon tĩnh). onFace: true CHỈ cho một HÌNH RỜI (không phải người) mà nội dung là dấu biểu cảm để DÁN LÊN MẶT một nhân vật khác trong shot — hai vệt má hồng/đỏ mặt, giọt mồ hôi, gân giận, nước mắt, các nét ngượng toả ra quanh đầu — kể cả khi kế hoạch gọi nó là nét trang trí của chữ (role của nó là expressive); bộ dựng dán nó lên mặt nhân vật. Mọi người/nhân vật/sprite người dẫn luôn false (mồ hôi vẽ sẵn trên mặt họ không tính); mọi hình khác false. Ví dụ: hình rời 'vài nét gạch nhấn ngắn và hai vệt má hồng' → role expressive, onFace true (dù vị trí ghi \"quanh chữ CHUYỆN ẤY\": má hồng là của mặt người đang ngượng, không phải của chữ); 'dấu ? to' → expressive, onFace false (đặt trên đầu).\n" +
  "- feel: ý nghĩa của phần tử lúc nó XUẤT HIỆN, để bộ dựng cho nó vào đúng kiểu (người, nền: neutral): reveal = thứ LỘ RA làm điểm rơi của câu (con số bất thường, cái tên, kết quả, bằng chứng); alert = thông báo, cảnh báo, hồ sơ nhạy cảm, điều đáng lo; joke = hình hay chữ gây cười, phản ứng hài; info = đồ hoạ giao diện, hồ sơ, thông tin trung tính để đọc; neutral = còn lại.\n" +
  "- sound: nghĩa âm thanh hợp nhất khi nó XUẤT HIỆN (khoá trong danh sách), hoặc \"none\" nếu im lặng là đúng (nhân vật, chữ, nền thường là none).\n" +
  "- cue: CHỮ GỌI nó ra — với mọi hình minh hoạ, icon, chữ, biểu cảm, dấu (hero, symbol, expressive, text, connector…): chép ĐÚNG NGUYÊN VĂN 1–5 chữ liền nhau của \"lời đọc cảnh\" (giữ dấu, không sửa, không tóm tắt) ở chỗ người xem cần thấy nó — chữ gọi tên nó hoặc ý nó minh hoạ, dù mô tả gọi khác (icon trái tim → \"tình yêu\"; nhẫn cưới → \"hôn nhân\"; dấu X gạch một vật → chữ nói vật đó bị bỏ). Nhiều hình của một danh sách thì mỗi hình chữ của MỤC đó, theo thứ tự lời đọc. Để \"\" cho: người, nhân vật, nền, và đồ vật ĐẶT SẴN trong cảnh mà lời không nhắc (cốc trên bàn, điện thoại trong tay) — những thứ có mặt từ cú cắt. Hình minh hoạ mà lời không gọi tên thì chọn chữ của ý shot đang minh hoạ, không để \"\" (luật V25 26/11/2026: item hiện khớp lời đọc, có hiệu ứng vào).\n" +
  "Mỗi shot (shots): reaction = shot mà nét mặt/phản ứng của nhân vật là nội dung chính — nét mặt làm việc; action = có biến cố mạnh xảy ra trên hình (ngã, đập, sốc, nổ…); pushIn = máy đẩy vào/zoom vào chủ thể; diagram = có sơ đồ/biểu đồ/đồ thị cần theo dõi; backdropFocus = trên ẢNH NỀN của shot, vật chính mà cảnh nói tới nằm ở đâu theo chiều ngang (vật chính giữa nền → center, cửa bên trái → left); nhân vật sẽ đứng tránh ra hai bên, không che nó; nền trơn/không có vật chính → none; comedy = nếu là nhịp hài sau câu chốt thì khoá nghĩa meme hợp nhất (awkward, fail, gag, confused, shock, nervous, …), không thì \"none\".\n" +
  "Trả về đúng JSON theo schema, đủ mọi id.";

export const tagElementsTask = defineTask<TagElementsInput, TagElementsOutput>({
  key: "editPlan.tagElements",
  module: "editPlan",
  label: {
    en: "Tag every picture and shot for the edit",
    vi: "Gắn nhãn từng hình và shot cho bước dựng",
  },
  description: {
    en: "Reads what each picture, text and shot is about and tags its role (presenter, hero item, expressive bubble, symbol…), facing, framing, motion and sound meaning — so layout, motion and sound work from meaning, not keyword lists.",
    vi: "Đọc nội dung từng hình, chữ và shot rồi gắn vai trò (người dẫn, hình chính, bong bóng biểu cảm, ký hiệu…), hướng mặt, cỡ khung, kiểu chuyển động và nghĩa âm thanh — để bố cục, chuyển động và âm thanh dựa vào nghĩa thay vì danh sách từ khoá.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const soundKeys = ["none", ...input.meanings.map((m) => m.key)];
    const schema = {
      type: "object",
      properties: {
        elements: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: input.elements.map((e) => e.id) },
              role: { type: "string", enum: [...ELEMENT_ROLES] },
              facing: { type: "string", enum: [...FACINGS] },
              framing: { type: "string", enum: [...FRAMINGS] },
              motion: { type: "string", enum: [...MOTIONS] },
              enters: { type: "boolean" },
              emerges: { type: "boolean" },
              relational: { type: "boolean" },
              depth: { type: "boolean" },
              bubble: { type: "boolean" },
              readable: { type: "boolean" },
              jitter: { type: "boolean" },
              spins: { type: "boolean" },
              onFace: { type: "boolean" },
              feel: { type: "string", enum: FEELS },
              sound: { type: "string", enum: soundKeys },
              cue: { type: "string" },
            },
            required: ["id", "role", "facing", "framing", "motion", "enters", "emerges", "relational", "depth", "bubble", "readable", "jitter", "spins", "onFace", "feel", "sound", "cue"],
            additionalProperties: false,
          },
        },
        shots: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: input.shots.map((s) => s.id) },
              reaction: { type: "boolean" },
              action: { type: "boolean" },
              pushIn: { type: "boolean" },
              diagram: { type: "boolean" },
              backdropFocus: { type: "string", enum: [...FOCI] },
              comedy: { type: "string", enum: soundKeys },
            },
            required: ["id", "reaction", "action", "pushIn", "diagram", "backdropFocus", "comedy"],
            additionalProperties: false,
          },
        },
      },
      required: ["elements", "shots"],
      additionalProperties: false,
    } as const;
    const text = [
      `NHÂN VẬT CỦA VIDEO: ${input.characters.join(", ") || "(không rõ)"}`,
      "NGHĨA ÂM THANH:",
      ...input.meanings.map((m) => `- ${m.key}: ${m.vi}`),
      "",
      "CÁC SHOT:",
      ...input.shots.map((s) => `- shot ${s.id} | ${s.shotSize} | ${s.subject} | mục đích: ${s.purpose}${s.technique ? ` | kỹ thuật: ${s.technique}` : ""}\n  lời đọc cảnh: ${JSON.stringify(s.narration)}`),
      "",
      "CÁC HÌNH/CHỮ:",
      ...input.elements.map(
        (e) => `- id=${e.id} | shot ${e.shot} | ${e.type}/${e.layer}${e.text ? ` | chữ: ${JSON.stringify(e.text)}` : ""}\n  mô tả: ${e.description}\n  vị trí: ${e.placement || "(không ghi)"}`,
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<TagElementsOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "element_tags",
    });
    if (!result?.elements || !result.shots) throw new Error("AI không trả về nhãn.");
    return result;
  },
});
