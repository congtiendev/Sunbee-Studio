import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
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
  provider: ProviderKey;
}

export interface ExportFinding {
  /** Seconds into the video (as in the caption of the frame where it is seen). */
  at: number;
  problem: string;
  severity: "high" | "low";
  category: "layout" | "motion" | "text" | "pacing" | "other";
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
  "- motion: so các khung LIỀN NHAU của cùng shot hoặc hai shot liền nhau: người nhảy chỗ không lý do, số/chữ trong hình đổi giữa các khung của cùng một hình (vd. số trên điện thoại 2 rồi 8 rồi 7), hai shot gần như giống hệt (như bị vấp). Số/chữ đổi DẦN đúng chiều thời gian (đếm lên, cuộn, hiện dần) là chủ ý, không phải lỗi.\n" +
  "- text: phụ đề đè lên chữ cần đọc trong hình, chữ sai chính tả hoặc khó đọc, chữ lệch khỏi khung.\n" +
  "- pacing: chỉ khi nhìn thấy trong các khung (shot đứng im lâu không ai nói, shot thừa). Nhịp âm thanh bạn KHÔNG nghe được: đừng đoán; sự im lặng và độ to đã được đo bằng máy.\n" +
  "- other: lỗi khác thật sự.\n" +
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
            },
            required: ["at", "problem", "severity", "category"],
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
      `ÂM THANH (đo bằng máy): độ to ${input.audio.loudnessLufs !== undefined ? `${input.audio.loudnessLufs.toFixed(1)} LUFS (đích khoảng −16)` : "(không đo được)"}; ${
        input.audio.silences.length
          ? `im lặng: ${input.audio.silences.map((s) => `${s.fromSec.toFixed(1)}–${s.toSec.toFixed(1)} s`).join(", ")}`
          : "không có đoạn im lặng dài"
      }.`,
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
