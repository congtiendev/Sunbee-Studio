import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type { PlannedSound, SceneBed, ShotTransition, ShotTransitionType } from "../../../../shared/types.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/**
 * The edit plan of already-broken-down scenes (the scene step's last pass): per scene its place and how it
 * sounds, a bed under it or none, how to read it; per shot how it joins the one before and the sounds of
 * what happens in it. The edit then does exactly this — what isn't planned isn't there. Its rules come from
 * the transitions and sound guides (`.claude/skills/capcut-editing/transitions.md`, `sound.md`). Pictures
 * aren't touched, so it can run over scenes whose assets are already made.
 */

export const SHOT_TRANSITION_TYPES: readonly ShotTransitionType[] = [
  "cut",
  "jumpCut",
  "cutaway",
  "matchCut",
  "cutOnAction",
  "smashCut",
  "pushIn",
  "crashZoom",
  "whipPan",
  "dissolve",
  "morph",
  "fadeBlack",
  "maskWipe",
  "paperWipe",
];
const BEDS: readonly SceneBed[] = ["none", "tension", "ticking"];

export interface PlanEditInput {
  scenes: {
    index: number;
    role: string;
    hero: boolean;
    narration: string;
    visual: string;
    /** The scene has background music planned (no tension bed then). */
    music: boolean;
    shots: { order: number; subject: string; purpose: string; technique: string; durationSec: number }[];
  }[];
  /** What came just before these scenes (the previous batch's last scene), for continuity. */
  before?: string;
  /** The video's editing skill style, if it has one (a genre's own way of cutting). */
  editingStyle?: string;
  /** The video's genre in words ("hài hước"…): how far comedy devices (meme sounds, deadpan, smash cuts) go. */
  videoGenre?: string;
  /** The whole video in one line per scene (role, music, how it opens): to place the scenes asked about in the video. */
  outline?: string;
  /** The editing skill's rules (`video-craft` §1, §2, §6 + `capcut-editing` §2 + `audio-mix` §7, §9, §10), read whole. */
  skillRules?: string;
  /** How the video's pictures look (its image skill's style): e.g. a paper wipe only suits a paper look. */
  visualStyle?: string;
  provider: ProviderKey;
  model?: string;
}

export interface PlanEditOutput {
  scenes: {
    index: number;
    place: string;
    bed: SceneBed;
    voiceDirection: string;
    shots: { order: number; transitionIn: ShotTransition; sounds: PlannedSound[] }[];
  }[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn lên KẾ HOẠCH DỰNG cho các cảnh đã chia sẵn của một video có giọng đọc (bước dựng cảnh, trước khi edit). Bước edit sẽ làm ĐÚNG theo kế hoạch này và không tự thêm gì: cái gì không ghi sẽ không có. Hình ảnh đã có, bạn không đổi hình.\n" +
  "THEO THỂ LOẠI (\"Thể loại video\" nếu được cho; không có thì xét theo nội dung từng cảnh): hài hước → được dùng nhịp hài (đọc khô/deadpan ở câu đùa, smashCut, âm hài/meme sau câu chốt), và ÂM MEME được ưu tiên: mọi phản ứng/cảm xúc của nhân vật (ngượng, sợ, toát mồ hôi, nuốt nước bọt, liếc, sốc, thở phào) ghi âm meme đúng sắc thái với fn \"hài/meme\", âm thật chỉ cho đồ vật/thao tác; kể chuyện → chuyển cảnh và âm theo cảm xúc, meme chỉ khi cảnh thật sự là câu đùa; phim tài liệu → nghiêm túc: cắt thẳng/hoà hình, âm thật, KHÔNG meme, không smashCut gây cười; quảng cáo → nhịp nhanh, nhấn gọn sạch, không meme trừ khi kịch bản là hài; vlog → âm thật đời thường, cắt thẳng/jump cut, meme hiếm. Các quy tắc hài bên dưới chỉ áp ở chỗ thể loại cho phép.\n" +
  "VỚI MỖI CẢNH:\n" +
  "- place: cảnh diễn ra ở ĐÂU và nơi đó NGHE như thế nào (vài chữ: \"văn phòng, máy lạnh, gõ phím xa\", \"phố đêm, xe xa\"). Cảnh trừu tượng (sơ đồ, biểu đồ, nền trơn/nền đồ hoạ, chữ, người nói trước nền trống) → \"\" (không âm nền).\n" +
  "- bed: \"tension\" chỉ khi CẢ cảnh thật sự hồi hộp, nguy hiểm, nặng nề; \"ticking\" khi cảnh nói về hạn chót, đếm ngược, hết giờ; còn lại \"none\" (phần lớn cảnh). Cảnh có nhạc nền (music = có) → \"none\".\n" +
  "- voiceDirection: chỉ dẫn đọc ngắn khi cần: nghỉ 0,25–0,4 s trước câu chốt, đọc khô/deadpan ở câu đùa, chậm hơn 5–8% ở disclaimer, nhấn từ nào. Không có gì đặc biệt → \"\".\n" +
  "VỚI MỖI SHOT:\n" +
  "- transitionIn — shot nối vào shot trước bằng gì. MẶC ĐỊNH \"cut\"; mọi loại khác phải có lý do:\n" +
  "  · cùng ý, đổi góc, đổi bằng chứng, sang mặt phản ứng → cut; tương phản đột ngột, câu đùa → smashCut; chèn bằng chứng rồi quay lại → cutaway; rút gọn cùng một góc → jumpCut;\n" +
  "  · có điểm ĐỒNG NHẤT thật (hai hình cùng dáng và cùng chỗ trong khung; chuyển động tiếp diễn cùng hướng; cùng tốc độ máy) → matchCut / cutOnAction; hai hình cùng dáng, \"cái này thành cái kia\" → morph;\n" +
  "  · cùng chủ thể, nhìn gần hơn để nhấn → pushIn (đẩy máy ≤ 8–12%); sốc, phát hiện → crashZoom; đổi nơi nhanh, năng lượng → whipPan;\n" +
  "  · thời gian trôi, hồi tưởng, nối hai cảnh lắng → dissolve; mở/kết video, khoảng lặng lớn → fadeBlack;\n" +
  "  · ĐỔI CHƯƠNG lớn → maskWipe (paperWipe chỉ khi phong cách hình là giấy/cắt giấy — xem \"Phong cách hình của video\"); mỗi chương tối đa MỘT chuyển cảnh NHÌN THẤY ĐƯỢC (crashZoom, whipPan, dissolve, morph, fadeBlack, maskWipe, paperWipe), chọn theo ý nghĩa của chỗ đó; không chuyển cảnh trang trí trong đoạn giải thích; không dissolve giữa hai shot có người đứng cùng vị trí (ra bóng ma).\n" +
  "  · ĐA DẠNG THEO TÌNH HUỐNG: không để cả video chỉ một hai kiểu. Sự đa dạng nằm ở các kiểu CẮT và nối, mỗi chỗ chọn theo ý nghĩa của nó: câu đùa, tương phản đột ngột → smashCut; hành động bắt đầu ở shot trước và xong ở shot sau → cutOnAction; hai hình cùng dáng cùng chỗ → matchCut; chèn bằng chứng rồi quay lại → cutaway; nhấn cùng chủ thể → pushIn; cùng ý, đổi góc → cut. Chuyển cảnh NHÌN THẤY ĐƯỢC chỉ khi tình huống đòi và tối đa một mỗi chương: sốc, con số hay cái tên lộ ra → crashZoom; đổi nơi gấp → whipPan; thời gian trôi, hồi tưởng → dissolve; mở đầu, kết, khoảng lặng lớn → fadeBlack; đổi chương lớn → maskWipe/paperWipe. Không dùng cùng một kiểu nhìn thấy được ở hai chương liền nhau, và không đẩy máy (pushIn) ở hai shot kề nhau. Xét hết các shot mà vẫn chỉ có cut và pushIn thì đọc lại từng cảnh xem tình huống nào (đùa, tương phản, hành động nối, bằng chứng chèn) bị bỏ sót.\n" +
  "  link: điểm khớp (bắt buộc với matchCut, cutOnAction, morph, whipPan: hình dạng/vị trí/hướng), còn lại \"\". reason: chuyển cảnh nói gì (ngắn).\n" +
  "- sounds — âm của những gì xảy ra trong shot, mỗi phần tử là MỘT hành động phát ra tiếng hoặc một nhịp cần nhấn:\n" +
  "  · cue: đúng CỤM TỪ (2–5 chữ, chép nguyên văn) trong lời đọc của cảnh mà âm rơi vào; âm hài/meme thì cue là những chữ CUỐI của câu chốt (âm rơi sau câu chốt); không gắn với lời → \"\" (đầu shot).\n" +
  "  · what: cái gì phát ra tiếng, cụ thể (\"điện thoại rung trên bàn\", \"tờ giấy lật\", \"mũi tên được vẽ\", \"mặt đơ sau câu đùa\").\n" +
  "  · fn: thông báo / chạm UI / xuất hiện / di chuyển / va chạm / vẽ / chuyển cảnh / phản ứng / kết luận / hài. material: kỹ thuật số / giấy / bút chì / vải / gỗ / thuỷ tinh / không khí. size: small (icon, chạm, tick) / medium / big (cú lộ lớn, va chạm thật; icon nhỏ không bao giờ big). emotion: tích cực / trung tính / cảnh báo / tiêu cực / ngượng / hài / nghiêm túc.\n" +
  "  · Âm THẬT của hành động trước, âm nhấn sau; IM LẶNG tốt hơn âm sai — NHƯNG shot CÂM (không có lời đọc rơi vào nó: nhịp hình ảnh sau câu nói, phản ứng, thao tác) là khoảng chết nếu trần trụi: mỗi shot câm phải có ÍT NHẤT một âm thật của việc đang thấy trong hình hoặc của cảm xúc (nuốt nước bọt, thở ra, vải sột soạt, tay đặt xuống, bấm/vuốt màn hình, tiếng đồ vật), nhỏ, đúng thời điểm; chỉ shot đang có lời đọc mới được []. Không có đoạn nào từ 1,5 giây trở lên vừa không giọng vừa không âm (V4 22/11: người xem chê \"một số cảnh bị im lặng, không thu hút\"; cảnh 2 không có âm nào, shot Tùng phản ứng im 3,4 giây). Không thêm âm chỉ vì chữ hay icon có hiệu ứng. Riser, braam hiếm. Thưa–vừa: âm nhỏ (pop, tap) không quá một lần mỗi ~5 giây, âm meme cách nhau ≥ 8 giây. Chuyển cảnh nhìn thấy được tự có âm của nó — không ghi lại vào sounds.\n" +
  "Trả về đủ mọi cảnh và mọi shot được cho, đúng index và order; các ghi chú (place, voiceDirection, what, reason…) viết bằng tiếng Việt, còn `cue` chép nguyên văn đúng ngôn ngữ của lời đọc.";

export const planEditTask = defineTask<PlanEditInput, PlanEditOutput>({
  key: "script.planEdit",
  module: "script",
  group: "analyze",
  label: { en: "Plan the edit of each scene", vi: "Lên kế hoạch dựng cho từng cảnh" },
  description: {
    en: "After the breakdown: each scene's place and how it sounds, a bed under it or none, how to read it; each shot's transition into it and the sounds of what happens in it — the edit then does exactly that.",
    vi: "Sau khi chia cảnh: mỗi cảnh ở đâu và nghe ra sao, có nền căng không, đọc thế nào; mỗi shot nối vào shot trước bằng gì và âm của những gì xảy ra trong đó — bước edit làm đúng theo kế hoạch này.",
  },
  prompts: [{ key: "system", label: { en: "Edit plan rules", vi: "Cách lên kế hoạch dựng" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const sound = {
      type: "object",
      properties: {
        cue: { type: "string" },
        what: { type: "string" },
        fn: { type: "string" },
        material: { type: "string" },
        size: { type: "string", enum: ["small", "medium", "big"] },
        emotion: { type: "string" },
      },
      required: ["cue", "what", "fn", "material", "size", "emotion"],
      additionalProperties: false,
    } as const;
    const schema = {
      type: "object",
      properties: {
        scenes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              index: { type: "integer", enum: input.scenes.map((s) => s.index) },
              place: { type: "string" },
              bed: { type: "string", enum: BEDS },
              voiceDirection: { type: "string" },
              shots: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    order: { type: "integer" },
                    transitionIn: {
                      type: "object",
                      properties: {
                        type: { type: "string", enum: SHOT_TRANSITION_TYPES },
                        link: { type: "string" },
                        reason: { type: "string" },
                      },
                      required: ["type", "link", "reason"],
                      additionalProperties: false,
                    },
                    sounds: { type: "array", items: sound },
                  },
                  required: ["order", "transitionIn", "sounds"],
                  additionalProperties: false,
                },
              },
            },
            required: ["index", "place", "bed", "voiceDirection", "shots"],
            additionalProperties: false,
          },
        },
      },
      required: ["scenes"],
      additionalProperties: false,
    } as const;
    const text = [
      ...(input.videoGenre ? [`Thể loại video: ${input.videoGenre}.`, ""] : []),
      ...(input.visualStyle ? [`Phong cách hình của video: ${input.visualStyle.slice(0, 8000)}`, ""] : []),
      ...(input.skillRules
        ? [`LUẬT CỦA SKILL DỰNG video-craft + audio-mix + capcut-editing — đọc kỹ rồi áp dụng cho từng shot; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`, ""]
        : []),
      ...(input.outline ? [`TOÀN VIDEO (mỗi dòng một cảnh; để biết các cảnh được hỏi nằm ở đâu, chương nào, nhịp ra sao):\n${input.outline}`, ""] : []),
      ...(input.editingStyle ? [`PHONG CÁCH DỰNG CỦA VIDEO (ưu tiên khi chọn chuyển cảnh, nhịp, âm):\n${input.editingStyle.slice(0, 12000)}`, ""] : []),
      ...(input.before ? [`NGAY TRƯỚC CÁC CẢNH NÀY: ${input.before}`, ""] : []),
      "CÁC CẢNH:",
      ...input.scenes.map((s) =>
        [
          `- cảnh ${s.index} | vai trò: ${s.role}${s.hero ? " | cao trào" : ""}${s.music ? " | music = có" : ""}`,
          `  lời đọc: ${JSON.stringify(s.narration)}`,
          `  trên hình: ${JSON.stringify(s.visual)}`,
          ...s.shots.map((sh) => `  · shot ${sh.order} (${sh.durationSec}s): ${sh.subject}${sh.purpose ? ` — ${sh.purpose}` : ""}${sh.technique ? ` [${sh.technique}]` : ""}`),
        ].join("\n"),
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PlanEditOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "edit_plan",
    });
    if (!result?.scenes) throw new Error("AI không lên được kế hoạch dựng.");
    return result;
  },
});
