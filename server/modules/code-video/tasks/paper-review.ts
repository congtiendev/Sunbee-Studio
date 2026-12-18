import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { FILM_REVIEW_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { READING_V2, readingOf, REVIEW_READING, type PaperEdition } from "../paper/kit.js";
import { SKILL_FIRST } from "./paper-rules.js";

export interface PaperReviewInput {
  spec: string;
  shots: { order: number; from: number; to: number; what: string; camera: string }[];
  /** The stills in order (two per shot), then the 2 fps contact sheet; each with what it is. */
  images: string[];
  labels: string[];
  /** What the skill's `measure.py` printed, when it ran. */
  measures?: string;
  /** What the app's own checks found (cards in frame, warnings), stated as facts. */
  facts?: string[];
  /** Workflow step 2: judge only the material on the test card. */
  testCard?: boolean;
}

export interface PaperProblem {
  shot: number;
  /** "must" = the scene is filmed again for it. */
  severity: "must" | "minor";
  problem: string;
  fix: string;
}

export interface PaperReviewOutput {
  problems: PaperProblem[];
  /** Every WARN of `measure.py` not listed as a problem, with why it is all right (skill: a gate, each WARN explained). */
  explained: string[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người soát khắt khe của một phim giấy pop-up (skill `papercraft`): xem các khung đã quay, chỉ ra lỗi THẤY ĐƯỢC.\n" +
  SKILL_FIRST +
  "\n\n" +
  "Soát theo SKILL.md mục 8 (checklist) và look.md mục 12 (danh sách giả-giấy). Ngoài ra mỗi shot: (1) có thấy đúng việc storyboard ghi không — thiếu việc là lỗi 'must'; (2) chủ thể nằm trong dải nét, đủ lớn, không bị che, không nằm trong dải phụ đề dưới cùng; (3) không lộ mép giấy, khoảng trống, trời, đường chân trời; (4) nhân vật đúng spec, giống nhau giữa các shot, mặt thấy được khi cần, không mảnh xuyên nhau, không trôi lơ lửng; (5) trên tấm liên hoàn 2 hình/giây, hai hình kề nhau phải khác — đứng yên như ảnh tĩnh là lỗi 'must'.\n" +
  "Soát ĐỦ TỪNG dòng checklist, không bỏ dòng nào (kể cả: mảnh 3x phóng to, bóng tiếp đất, mép cắt, mặt in, 15–25 loại mảnh, sự sống, không lặp bản sao, mỗi shot một cú máy, giữ yên không quá 2–3 s, chủ thể đủ lớn theo motion.md mục 11). Mỗi dòng WARN của measure.py: hoặc nêu thành lỗi, hoặc ghi vào `explained` vì sao chấp nhận.\n" +
  "Chỉ nêu tối đa ba lỗi nặng nhất là 'must', kèm cách sửa cụ thể bằng ngôn ngữ dựng cảnh. Lỗi nhỏ ghi 'minor'. Đừng bịa lỗi không thấy trên hình; không có gì đáng làm lại thì trả mảng rỗng.";

/** Edition 2 (style "Giấy pop-up v2", the user 18/12/2026): the skill's own critic round, nothing of the house. */
const V2_SYSTEM_PROMPT =
  "Bạn là người soát của một phim giấy pop-up theo skill `papercraft-v2`: xem các khung đã quay, chỉ ra lỗi THẤY ĐƯỢC.\n" +
  "Chỉ soát theo skill, không thêm luật nhà: SKILL.md mục 8 (đủ TỪNG dòng checklist), look.md mục 12 (danh sách giả-giấy), motion.md mục 11 (phim), process.md (vòng soát). Mỗi shot phải thấy việc storyboard ghi (thiếu việc là lỗi 'must': đó là nội dung lời đọc).\n" +
  "Mỗi dòng WARN của measure.py: hoặc nêu thành lỗi, hoặc ghi vào `explained` vì sao chấp nhận.\n" +
  "Chỉ nêu tối đa ba lỗi nặng nhất là 'must', kèm cách sửa theo skill. Lỗi nhỏ ghi 'minor'. Đừng bịa lỗi không thấy trên hình; không có gì đáng làm lại thì trả mảng rỗng.";

function paperReviewTaskOf(edition: PaperEdition) {
  const v2 = edition === 2;
  return defineTask<PaperReviewInput, PaperReviewOutput>({
    key: v2 ? "codeVideo.paperV2Review" : "codeVideo.paperReview",
    module: "world",
    label: v2 ? { en: "Paper film v2: look at a scene", vi: "Phim giấy v2: soát khung hình một cảnh" } : { en: "Paper film: look at a scene", vi: "Phim giấy: soát khung hình một cảnh" },
    description: v2
      ? {
          en: "Pop-up paper v2: the skill papercraft-v2's critic round on a filmed scene, by the skill alone.",
          vi: "Giấy pop-up v2: vòng soát của skill papercraft-v2 trên cảnh đã quay, chỉ theo skill.",
        }
      : {
          en: "Looks at a filmed scene's stills and contact sheet and names what must be mended (the skill's critic round).",
          vi: "Xem ảnh tĩnh và tấm liên hoàn của cảnh đã quay, chỉ ra lỗi phải sửa (vòng soát của skill).",
        },
    prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: v2 ? V2_SYSTEM_PROMPT : DEFAULT_SYSTEM_PROMPT }],

    async run(input, ctx) {
      const schema = {
        type: "object",
        properties: {
          problems: {
            type: "array",
            items: {
              type: "object",
              properties: {
                shot: { type: "integer" },
                severity: { type: "string", enum: ["must", "minor"] },
                problem: { type: "string" },
                fix: { type: "string" },
              },
              required: ["shot", "severity", "problem", "fix"],
              additionalProperties: false,
            },
          },
          explained: { type: "array", items: { type: "string" } },
        },
        required: ["problems", "explained"],
        additionalProperties: false,
      } as const;
      const text = [
        ...(input.testCard
          ? ["ĐÂY LÀ TẤM BÌA THỬ (SKILL.md mục 5 bước 2, process.md mục 3), CHƯA phải cảnh: chỉ soát chất liệu — lì không bóng, bóng tiếp đất có màu của thế giới, mép cắt (nét tối + viền sáng phía đèn), thớ giấy thấy mà êm, dải nét và độ mờ đúng chỗ, bóng khi chỉ còn đèn chính (look.md mục 8b: ở ảnh `diag=key` harness CỐ Ý tắt fill/sky và đổi màu bóng thành đen, nên bóng ĐEN ở ảnh đó là bình thường — chỉ soát HÌNH và độ mềm của bóng, còn màu bóng thì đọc ở ảnh chính và số shadowHex). " + (v2 ? "" : "Ảnh thật của sản phẩm (nếu có) được phủ một lớp lọc rất nhẹ; chỉ báo lỗi nếu chữ/logo/màu nhận diện khó đọc hoặc nó còn nổi như ảnh dán. ") + "Bỏ qua mật độ, bố cục, storyboard. Lỗi chất liệu nặng ghi 'must', `shot` = 0.", ""]
          : []),
        "PAPER SPEC:",
        input.spec,
        "",
        "STORYBOARD:",
        ...input.shots.map((s) => `- Shot ${s.order} (${s.from.toFixed(1)}–${s.to.toFixed(1)} s): ${s.what} | máy: ${s.camera}`),
        ...(input.facts?.length ? ["", "App đã kiểm:", ...input.facts.map((f) => `- ${f}`)] : []),
        ...(input.measures ? ["", "Số đo của measure.py (cổng kiểm, không phải bằng chứng):", input.measures] : []),
        "",
        `Ảnh kèm theo, theo thứ tự: ${input.labels.join("; ")}.`,
      ].join("\n");
      const result = await providerFor(ctx, "claude").generateStructured<PaperReviewOutput>({
        maxTokens: FILM_REVIEW_OUTPUT_TOKENS,
        model: writingModelFor("claude"),
        effort: "medium",
        system: promptOf(ctx, this, "system") + readingOf(v2 ? READING_V2.review : REVIEW_READING, ctx.aiSource === "api", edition),
        text,
        images: input.images,
        imageLabels: input.labels,
        schema,
        schemaName: "paper_review",
        cacheSystem: true,
      });
      if (!result?.problems) throw new Error("AI không trả về kết quả soát.");
      return result;
    },
  });
}

export const paperReviewTask = paperReviewTaskOf(1);
export const paperV2ReviewTask = paperReviewTaskOf(2);
