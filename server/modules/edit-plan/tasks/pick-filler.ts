import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { skillBlock } from "../../script/edit-skill-rules.js";

/** One shot too bare to look at (a chapter card with one small picture, words on empty paper) and what it could take. */
export interface FillerShot {
  /** "scene/shot". */
  id: string;
  /** What the voice says over the shot. */
  said: string;
  /** The shot's title words, when it has some. */
  title: string;
  /** The scene's role in the story ("transition" = a chapter card). */
  role: string;
  /** What is already on the shot, each with its box (shares of the frame). */
  present: { what: string; box: [number, number, number, number] | null }[];
  /** Pictures the video already has (drawn in its style), to put on it. */
  candidates: { id: string; label: string }[];
}

export interface PickFillerInput {
  shots: FillerShot[];
  provider: ProviderKey;
}

export interface PickFillerOutput {
  picks: { shot: string; assetId: string; left: number; top: number; width: number; height: number; why: string }[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người dựng video đang điền chỗ trống: mỗi shot dưới đây quá TRƠN (một chữ to và một hình nhỏ trên nền giấy, hoặc gần như không có gì) — người xem nhìn vào thấy trống. Với mỗi shot, chọn trong danh sách ứng viên MỘT hình đã có sẵn của video (vẽ đúng phong cách của video) để minh hoạ đúng ý lời đọc và tiêu đề của shot, hoặc \"none\" nếu không có hình nào hợp thật sự (không ép).\n" +
  "Hình chọn phải NÓI ĐÚNG Ý của shot (shot 'hẹn hò' → trái tim, nhẫn, cặp đôi, hai ly nước…; không chọn hình chung chung chỉ để lấp chỗ), không trùng thứ đã có trên shot, và không phải nền hay ảnh chân dung của một người cụ thể.\n" +
  "`left/top/width/height` là khung của hình trên màn hình (phần của khung 0–1): đặt vào chỗ TRỐNG, không chồng lên thứ đã có (xem khung của từng thứ trong `present`), căn GIỮA ngang, nằm giữa tiêu đề và dải phụ đề (top từ 0,3 đến 0,74 − cao); cao 36–48% khung; không đè lên phụ đề ở đáy khung.\n" +
  "THẺ CHƯƠNG (vai của cảnh là transition: tiêu đề chương + gần như không có gì khác): chọn hình nói TRỌN ý của chương. Chủ đề về người với người (hẹn hò, yêu, cưới, cãi nhau, gia đình) cần CẢ HAI người — một cặp nam nữ (thường có trái tim ở giữa), hai ly nước đặt cạnh nhau, đôi nhẫn; MỘT người đứng/ngồi một mình KHÔNG nói được ý \"hẹn hò\" (V4 27/11/2026: một anh ngồi ghế trước trái tim — người dùng: \"chuyện hẹn hò thì cần 1 cặp nam nữ và trái tim ở giữa\"). Không có hình nào nói trọn ý thì trả \"none\" — bộ dựng báo cho bước tài nguyên tạo hình mới, tốt hơn một hình sai ý.\n" +
  "`why`: một câu tiếng Việt cụ thể vì sao hình đó hợp (nêu tên hình và ý của lời đọc), không viết chung chung.";

export const pickFillerTask = defineTask<PickFillerInput, PickFillerOutput>({
  key: "editPlan.pickFiller",
  module: "editPlan",
  label: { en: "Fill bare shots from the library", vi: "Điền shot quá trơn bằng hình có sẵn" },
  description: {
    en: "Edit plan: for a shot that is nearly empty (a chapter card with one small picture), picks one of the video's existing pictures from the library that illustrates its words, and where it goes — no new picture is made.",
    vi: "Dựng: với shot gần như trống (thẻ chương chỉ có một hình nhỏ), chọn một hình có sẵn của video trong thư viện minh hoạ đúng lời đọc và chỗ đặt — không tạo ảnh mới.",
  },
  prompts: [{ key: "system", label: { en: "Choice", vi: "Cách chọn" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const ids = [...new Set(input.shots.flatMap((s) => s.candidates.map((c) => c.id)))];
    const schema = {
      type: "object",
      properties: {
        picks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shot: { type: "string", enum: input.shots.map((s) => s.id) },
              assetId: { type: "string", enum: ["none", ...ids] },
              left: { type: "number" },
              top: { type: "number" },
              width: { type: "number" },
              height: { type: "number" },
              why: { type: "string" },
            },
            required: ["shot", "assetId", "left", "top", "width", "height", "why"],
            additionalProperties: false,
          },
        },
      },
      required: ["picks"],
      additionalProperties: false,
    } as const;
    const text = input.shots
      .map((s) =>
        [
          `SHOT ${s.id} (vai của cảnh: ${s.role || "—"})`,
          `  lời đọc: ${JSON.stringify(s.said)}`,
          `  tiêu đề: ${JSON.stringify(s.title)}`,
          `  đã có trên shot: ${s.present.length ? s.present.map((p) => `${p.what}${p.box ? ` ${JSON.stringify(p.box)}` : ""}`).join("; ") : "(không có gì)"}`,
          "  ứng viên:",
          ...s.candidates.map((c) => `   - ${c.id} | ${c.label}`),
        ].join("\n"),
      )
      .join("\n\n")
      .concat(skillBlock("layout"));
    const result = await providerFor(ctx, input.provider).generateStructured<PickFillerOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "filler_picks",
    });
    if (!result?.picks) throw new Error("AI không chọn được hình điền shot trơn.");
    return result;
  },
});
