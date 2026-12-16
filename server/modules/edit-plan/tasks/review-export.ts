import { FILM_CRITERIA, FILM_STANDARD, type FilmCriterion } from "../../../../shared/film-standard.js";
import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { VOICE_TARGET_LUFS } from "../audio-levels.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import {
  POSES,
  RESTS_ON,
  type ReviewObservation,
} from "../review/observations.js";

/** One captioned frame of an exported video, as the reviewer is told of it. */
export interface ExportTile {
  /** The caption drawn on it: "00:29.6 · s6/1". */
  label: string;
  /** What the voice says there (subtitle). */
  said: string;
}

export interface ReviewExportInput {
  /** The pictures: each holds up to four frames (2 × 2, left to right, top to bottom) with their tiles in that order. */
  sheets: { image: string; tiles: ExportTile[] }[];
  videoGenre?: string;
  durationSec: number;
  /** Facts of the sound (measured by code, not heard by the AI). */
  audio: {
    loudnessLufs?: number;
    silences: { fromSec: number; toSec: number }[];
  };
  /** Problems the user marked done or skipped ("s17/3: …"): not raised again, in whatever words. */
  handled?: string[];
  /** The skill's checks before handing over and the faults met (`editSkillRules("review")`, image videos). */
  skillRules?: string;
  provider: ProviderKey;
}

export interface ExportFinding {
  /** Seconds into the video (as in the caption of the frame where it is seen). */
  at: number;
  problem: string;
  severity: "high" | "low";
  category: "layout" | "motion" | "text" | "pacing" | "other";
  /** The "chuẩn phim" criterion it breaks (`shared/film-standard.ts`); "none" = a fault outside the table. */
  criterion?: FilmCriterion | "none";
}

export interface ReviewExportOutput {
  /** Per frame (the caption as written): who is seen, what they rest on. The code reads errors from it. */
  observations: ReviewObservation[];
  findings: ExportFinding[];
}

const DEFAULT_SYSTEM_PROMPT =
  'Bạn là người DỰNG VIDEO kỳ cựu, xem VIDEO ĐÃ XUẤT từ CapCut (video làm từ ảnh: tranh nhân vật ghép lên nền, giọng đọc, phụ đề) trước khi giao. Bạn được cho các ẢNH, mỗi ảnh ghép 4 khung của video (2 × 2, trái sang phải, trên xuống dưới), mỗi khung có chú thích "phút:giây.phần mười · số shot" ở góc trên-trái, kèm lời đọc ở khung đó. Đây là video THẬT người xem sẽ xem, nên chỉ báo lỗi một người xem thật sẽ thấy.\n' +
  'BƯỚC 1 — QUAN SÁT (điền `observations`, TRƯỚC khi kết luận): với MỖI khung, `shot` = chú thích của khung viết lại Y NGUYÊN (vd. "00:29.6 · s6/1"); liệt kê từng NGƯỜI nhìn thấy (who = tên hoặc vài chữ như "người mẹ áo tím"). Với mỗi người ghi pose (sitting/standing/lying/other) và restsOn = thứ mà MÔNG (nếu ngồi) hoặc BÀN CHÂN (nếu đứng) đang chạm TRONG ẢNH: seat = đệm ghế/sofa/giường; floor = sàn; table-or-shelf = mặt bàn, kệ, tủ; backrest-or-armrest = lưng tựa hoặc tay vịn; air = lơ lửng không chạm gì; not-visible = bị khung cắt. hiddenByOther = true khi người ấy bị người/vật khác che gần hết hoặc chồng lên nhau (như ngồi lên đùi). Quan sát bằng MẮT, không suy từ lời. GÓC NHÌN: tranh thường nhìn chếch từ trên xuống, bàn nước đặt PHÍA TRƯỚC sofa nên chân người ngồi sofa hay chồng lên vùng bàn nước trên ảnh mà thực tế vẫn thả xuống sàn — KHÔNG phải ngồi trên bàn; với người ngồi chỉ xét MÔNG (có đệm dưới mông là seat). Khung không có người thì để people rỗng.\n' +
  "BƯỚC 2 — Liệt kê LỖI (`findings`), mỗi lỗi có at = giây của khung nơi thấy (đúng như chú thích), severity (high = hỏng cảnh, người xem thấy ngay; low = chưa đẹp), category:\n" +
  "- layout: người/vật lơ lửng, sai cỡ so với đồ cạnh nó, đè lên mặt người, tay/ống tay cụt giữa khung, người bị cắt mất mặt, hình đè lên hình, nội dung quan trọng bị cắt ở mép khung (vd. màn hình điện thoại bị phóng quá to, mất tiêu đề).\n" +
  "- motion: so các khung LIỀN NHAU của cùng shot hoặc hai shot liền nhau: người nhảy chỗ không lý do, số/chữ trong hình đổi giữa các khung của cùng một hình (vd. số trên điện thoại 2 rồi 8 rồi 7), hai shot gần như giống hệt (như bị vấp). Số/chữ đổi DẦN đúng chiều thời gian (đếm lên, cuộn, hiện dần) là chủ ý, không phải lỗi. Hai số chỉ mâu thuẫn khi CÙNG MỘT nhãn ghi hai số khác nhau: hai ô khác nhau của một màn hình (vd. ô \"Tổng: 0 lần\", dưới đó dòng \"Lượt tra cứu trong tuần\" bị mép cắt, cuộn xuống mới thấy \"… trong tuần: 47\") là hai số khác nhau — nhãn bị mép cắt thuộc ô kế tiếp, không thuộc số phía trên; số mà lời đọc đọc to là số đúng.\n" +
  "- text: phụ đề đè lên chữ cần đọc trong hình, chữ sai chính tả hoặc khó đọc, chữ lệch khỏi khung, HAI CHỮ CHỒNG LÊN NHAU (chữ trên che giữa chữ dưới, mép chữ dưới lòi ra hai bên trông như ký tự thừa — ghi rõ là hai chữ đè nhau, đừng gọi là lỗi phông).\n" +
  "- LỖI ĐÃ GẶP trong video xuất (nhận ra và ghi đúng loại): người ngồi sau bàn mà thân đè qua mặt bàn xuống tận đáy khung (layout); hai hình minh hoạ cùng nằm một phía của người dẫn thay vì đối xứng (layout); người ngồi quay lưng/chân hướng ra xa người đối diện (layout); bong bóng thoại cách xa đầu người nói (layout); hình cắt phẳng ở một cạnh (tay, chùm sáng) lơ lửng không chạm mép khung (layout); chữ bị mép khung cắt hoặc to lấn hết nửa khung (text); thẻ trên nền giấy có dải trống lớn giữa nhóm hình và nhóm chữ, hoặc nhãn tiêu đề nhỏ đến đọc không ra (layout); chữ trên màn hình điện thoại/biển của hình bị dải phụ đề che mất (layout); nhãn chữ to bằng hoặc hơn hình nó đi kèm, hoặc đè lên hình đó (text); hình minh hoạ trên cảnh có người mà nền không tối đi để hình nổi lên (layout); vật chính của shot không người hiện chậm sau cú cắt thay vì có ngay từ đầu (motion); cú cắt hoặc chuyển cảnh rơi giữa câu đang đọc, hoặc cắt gắt ngay sau câu cuối không có nhịp nối (pacing); người ngồi sau bàn mà lơ lửng phía trên mép bàn, hở khe, hoặc thân đè xuống mặt bàn — chuẩn là thân khuất sau mép xa của bàn, mặt bàn hiện ra phía trước (layout); hai người ngồi đối diện qua bàn mà một người quay ra ngoài (layout); hình biểu tượng che kín chủ thể đến mức không hiểu hình nói gì, hoặc chủ đề cặp đôi mà chỉ có một người (other); hình minh hoạ hiện không khớp lời đọc, hoặc đã biến mất trước khi câu nói về nó đọc xong (motion); khung trống sau cú cắt cả giây rồi mới có hình (pacing); nền mờ làm mất mặt người, shot trên nền giấy gần như trống (other); sprite đứng yên như tượng (motion). Các dòng đo bằng máy đã báo ở trên là có thật.\n" +
  "- BIỂU CẢM KHÔNG PHẢI LỖI: dấu hỏi, dấu chấm than, giọt mồ hôi, gân giận, bong bóng suy nghĩ/thoại của một người được ĐẶT CỐ Ý sát đầu, chạm tóc hoặc chồng nhẹ lên một góc mặt (kể cả che một phần một mắt) — đó là cách vẽ biểu cảm, KHÔNG báo lỗi và KHÔNG dời nó (27/11/2026, người dùng: \"dấu biểu cảm như này thì không phải lỗi\"). Chỉ báo khi nó che gần hết khuôn mặt (không còn thấy mặt là ai) hoặc nằm ở người khác, không phải người đang cảm thấy.\n" +
  "- pacing: chỉ khi nhìn thấy trong các khung (shot đứng im lâu không ai nói, shot thừa). Nhịp âm thanh bạn KHÔNG nghe được: đừng đoán; sự im lặng và độ to đã được đo bằng máy.\n" +
  "- other: lỗi khác thật sự.\n" +
  "HIỆU ỨNG ĐANG CHẠY KHÔNG PHẢI LỖI: một khung có thể chụp đúng lúc chữ/hình đang hiện dần, đang gõ từng chữ, đang trượt vào, đang mờ ra, phụ đề đang đổi dòng hay từ khoá đang sáng lên, hoặc đang chuyển cảnh — chữ thiếu nửa, mờ nửa, lệch chỗ hay chồng nhẹ trong lúc đó là trạng thái DỞ DANG của hiệu ứng. Chỉ báo khi lỗi vẫn còn ở một khung khác của cùng shot lúc mọi thứ đã đứng yên, hoặc rõ ràng không do hiệu ứng (sai chữ, sai chính tả, sai số).\n" +
  "Chỉ báo lỗi THẬT, cụ thể (khung nào, cái gì, vì sao), bằng tiếng Việt ngắn gọn. Một lỗi thấy ở nhiều khung chỉ báo MỘT lần (ở khung đầu tiên thấy). Không có lỗi đáng kể thì findings rỗng. Phần bị cắt là cố ý ở cận cảnh thì không phải lỗi.";

export const reviewExportTask = defineTask<
  ReviewExportInput,
  ReviewExportOutput
>({
  key: "editPlan.reviewExport",
  module: "editPlan",
  label: { en: "Review the exported video", vi: "Xem video đã xuất" },
  description: {
    en: "Looks at frames of the video exported from CapCut (several per shot, with their captions and words), notes who stands or sits on what, and lists what a viewer would find wrong — the errors go to the box of problems the build could not fix.",
    vi: "Xem các khung của video đã xuất từ CapCut (vài khung mỗi shot, kèm chú thích và lời đọc), ghi người nào ngồi hay đứng trên gì, liệt kê chỗ người xem thấy bất hợp lý — các lỗi được ghi vào hộp lỗi mà bản dựng không tự sửa được.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Review instructions", vi: "Cách xem" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
        observations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shot: { type: "string" },
              people: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    who: { type: "string" },
                    pose: { type: "string", enum: [...POSES] },
                    restsOn: { type: "string", enum: [...RESTS_ON] },
                    hiddenByOther: { type: "boolean" },
                  },
                  required: ["who", "pose", "restsOn", "hiddenByOther"],
                  additionalProperties: false,
                },
              },
            },
            required: ["shot", "people"],
            additionalProperties: false,
          },
        },
        findings: {
          type: "array",
          items: {
            type: "object",
            properties: {
              at: { type: "number" },
              problem: { type: "string" },
              severity: { type: "string", enum: ["high", "low"] },
              category: {
                type: "string",
                enum: ["layout", "motion", "text", "pacing", "other"],
              },
              criterion: { type: "string", enum: [...FILM_CRITERIA, "none"] },
            },
            required: ["at", "problem", "severity", "category", "criterion"],
            additionalProperties: false,
          },
        },
      },
      required: ["observations", "findings"],
      additionalProperties: false,
    } as const;
    const text = [
      `Thể loại video: ${input.videoGenre ?? "(không rõ)"} · dài ${input.durationSec.toFixed(1)} s`,
      "",
      "CÁC ẢNH (mỗi ảnh 4 khung theo thứ tự trái→phải, trên→dưới):",
      ...input.sheets.map((sheet, i) =>
        [
          `ẢNH #${i + 1}:`,
          ...sheet.tiles.map(
            (t) => `  - ${t.label} | lời: ${t.said || "(không có)"}`,
          ),
        ].join("\n"),
      ),
      "",
      `ÂM THANH (đo bằng máy): độ to ${input.audio.loudnessLufs !== undefined ? `${input.audio.loudnessLufs.toFixed(1)} LUFS (đích khoảng ${VOICE_TARGET_LUFS})` : "(không đo được)"}; ${
        input.audio.silences.length
          ? `im lặng: ${input.audio.silences.map((s) => `${s.fromSec.toFixed(1)}–${s.toSec.toFixed(1)} s`).join(", ")}`
          : "không có đoạn im lặng dài"
      }.`,
      "",
      "CHUẨN PHIM — bảng nghiệm thu; mỗi lỗi ghi `criterion` = tiêu chí nó phạm (none nếu ngoài bảng). Soi riêng từng tiêu chí qua các khung liền nhau, kể cả khi bố cục đúng:",
      ...FILM_STANDARD.filter((c) => c.key !== "sound").map((c) => `- ${c.key}: ${c.vi}`),
      "- sound: bạn không nghe được — đừng ghi lỗi âm thanh; máy đã đo.",
      input.handled?.length
        ? `\nNGƯỜI DÙNG ĐÃ XỬ LÝ HOẶC BỎ QUA — KHÔNG báo lại các lỗi này, dù bạn diễn đạt khác hay thấy ở khung khác của cùng shot:\n${input.handled.map((h) => `- ${h}`).join("\n")}`
        : "",
      ...(input.skillRules ? ["", "LUẬT CỦA SKILL DỰNG (tự kiểm trước khi giao và lỗi đã gặp — soi các khung theo đúng luật này):", input.skillRules] : []),
    ].join("\n");
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<ReviewExportOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      images: input.sheets.map((s) => s.image),
      schema,
      schemaName: "export_review",
    });
    if (!result) throw new Error("AI không trả về kết quả xem video.");
    return {
      observations: result.observations ?? [],
      findings: result.findings ?? [],
    };
  },
});
