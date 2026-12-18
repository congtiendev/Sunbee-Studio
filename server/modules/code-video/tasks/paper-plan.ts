import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { FILM_PLAN_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { PLAN_READING, READING_V2, readingOf, type PaperEdition } from "../paper/kit.js";
import { SKILL_FIRST, SKIN_FILM_RULE } from "./paper-rules.js";

/** A scene as the storyboard is asked about it. */
export interface PaperPlanScene {
  index: number;
  place: string;
  time: string;
  visual: string;
  characters: string;
  /** The narration as it is heard, with when (seconds into the scene's voice). */
  lines: { from: number; to: number; text: string }[];
  voiceSec: number;
  /** A sales video's last scene: it ends on the product, held, with the cart pointed at (`SALES_ENDING`). */
  salesEnding?: boolean;
}

/** The user's rule for how a sales film ends (16/12/2026), added to the last scene's storyboard request. */
const SALES_ENDING =
  "KẾT VIDEO BÁN HÀNG (bắt buộc): đây là cảnh CUỐI. Sau shot theo phần hình, thêm MỘT shot riêng 4–5 giây quay CẬN SẢN PHẨM: ảnh sản phẩm thật to (≥ nửa bề ngang khung), nét, nền mờ, giữ yên tới hết phim; một mũi tên giấy bật lên chỉ xuống GÓC DƯỚI BÊN TRÁI màn hình (chỗ nút giỏ hàng), cạnh đó một giỏ hàng giấy nhỏ sáng lên. Shot này có `sounds`: mũi tên bật, giỏ hàng 'ting'.";

export interface PaperPlanInput {
  title: string;
  genre?: string;
  frame: string;
  scenes: PaperPlanScene[];
  /** The paper spec already written for this video: kept, only grown for new places and people. */
  spec?: string;
  /** The skill's gallery as one sheet: the quality bar and the range, looked at before the spec. */
  gallery?: string;
}

export interface PlannedShot {
  what: string;
  camera: string;
  seconds: number;
  /** Things on screen that would make a sound, when (seconds into the shot): Sunbee picks the sound. */
  sounds: { at: number; what: string }[];
}

export interface PaperPlanOutput {
  spec: string;
  scenes: { index: number; shots: PlannedShot[] }[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn làm phim giấy pop-up theo skill `papercraft`, bước PHÂN CẢNH (trước khi viết mã).\n" +
  SKILL_FIRST +
  "\n\n" +
  "LÀM ĐỦ quy trình của skill (SKILL.md mục 5, process.md), không bỏ bước nào.\n" +
  SKIN_FILM_RULE + "\n" +
  "VIỆC 0 — xem tấm gallery đính kèm TRƯỚC khi viết (SKILL.md mục 2 và 5.1, gallery.md mục 1): chọn một thế giới GẦN đề nhất và một thế giới XA đề nhất, ghi dòng GALLERY trong spec: học gì về cách làm và thang chất lượng; không chép nội dung, màu hay bố cục.\n" +
  "VIỆC 1 — `spec`: viết PAPER SPEC đúng mẫu ở SKILL.md mục 3, đủ MỌI dòng bằng số, cho CẢ video (bỏ dòng SOUND), thêm ba dòng MEDIUM, LOCKED (quyết định của người dùng) và REVIEW SET (process.md mục 1). Mục CAST: mỗi nhân vật tả bằng hình giấy (dáng, tỉ lệ, tóc, áo, màu hex, chi tiết nhận ra) để mọi cảnh vẽ giống nhau; và mục PLACES: mỗi nơi chốn trong danh sách cảnh có 15–25 LOẠI mảnh, mỗi loại ghi dáng (silhouette), kiểu cấu trúc (structures.md mục 0) và mặt in (SKILL.md luật 4: 3–5 mực, một hoạ tiết). Bảng màu lấy từ chính câu chuyện (palettes.md mục 3), không chép màu của ví dụ hay gallery. Nếu đã cho sẵn SPEC: giữ NGUYÊN từng dòng, chỉ thêm nơi và người mới. Trước khi trả, TỰ SOÁT (SKILL.md mục 3): 'một đề khác tương tự mình có viết y hệt thế này không?' — nếu có thì đẩy bảng màu, hoạ tiết in và dáng mảnh về thế giới của chính chuyện này.\n" +
  "VIỆC 2 — `scenes`: storyboard từng cảnh. Mỗi shot 4–8 giây, một việc thấy được, một cú máy dứt khoát (motion.md mục 11). Đủ MỌI sự việc trong phần hình của cảnh, theo đúng thứ tự, không bỏ sự việc nào; shot khớp câu đang đọc lúc đó. Tổng giây các shot không ngắn hơn giọng đọc của cảnh cộng 1 giây.\n" +
  "`camera`: cỡ khung, độ cao, hướng và chuyển động (vd. 'toàn cảnh từ cao, đẩy chậm vào giường'; shot sau phải khác shot trước rõ rệt).\n" +
  "`sounds`: thứ trên hình thật sự phát ra tiếng (điện thoại rung, cửa đóng, lật giấy) và cú chốt đáng nhấn; `at` = giây trong shot lúc nó xảy ra; `what` = vật gì làm gì, chất liệu, cỡ, cảm xúc. " +
  "Âm thanh theo luật nhà Sunbee (skill không lo phần này): không để im lặng chết — chỗ nào không có lời đọc quá 1,5 giây thì phải có ít nhất một tiếng của việc đang thấy (vd. thở ngáy, trở mình, bước chân, mảnh giấy dựng lên). Shot không cần tiếng nào thì mảng rỗng.";

/**
 * Edition 2 (style "Giấy pop-up v2", the user 18/12/2026): the skill for the PICTURE alone. Only what the app needs to take
 * the answer is stated; the sound is Sunbee's (the user 18/12/2026: "v2 chỉ lấy đồ họa, dùng sound của v1"), so `sounds`
 * is asked as in edition 1.
 */
const V2_SYSTEM_PROMPT =
  "Bạn làm phim giấy pop-up theo skill `papercraft-v2`, bước PHÂN CẢNH (trước khi viết mã).\n" +
  "Skill là luật DUY NHẤT về hình: làm đúng và đủ mọi bước skill viết (SKILL.md mục 2–5, process.md, gallery.md). App không thêm luật dựng hay luật hình nào của nhà; phần dưới đây chỉ là chỗ app nhận kết quả. Âm thanh không phải việc của skill ở đây: app đặt âm của Sunbee sau.\n" +
  SKIN_FILM_RULE + "\n" +
  "VIỆC 0 — xem tấm gallery đính kèm như skill yêu cầu (SKILL.md mục 2 và 5.1, gallery.md mục 1) và ghi điều học được vào spec như skill dặn.\n" +
  "VIỆC 1 — `spec`: PAPER SPEC đúng mẫu SKILL.md mục 3, đủ MỌI dòng (bỏ dòng SOUND), cho CẢ video; thêm những gì process.md bảo ghi. Nếu đã cho sẵn SPEC: giữ NGUYÊN từng dòng, chỉ thêm nơi và người mới. Tự soát như SKILL.md mục 3 dặn.\n" +
  "VIỆC 2 — `scenes`: storyboard từng cảnh theo motion.md mục 11. Đủ mọi sự việc trong phần hình của cảnh, theo thứ tự lời đọc (app đặt giọng đọc lên sau, đó là nội dung của video); tổng giây các shot không ngắn hơn giọng đọc của cảnh cộng 1 giây. `camera`: cú máy của shot theo skill.\n" +
  "`sounds`: thứ trên hình thật sự phát ra tiếng (điện thoại rung, cửa đóng, lật giấy) và cú chốt đáng nhấn; `at` = giây trong shot lúc nó xảy ra; `what` = vật gì làm gì, chất liệu, cỡ, cảm xúc. " +
  "Âm thanh theo luật nhà Sunbee (skill không lo phần này): không để im lặng chết — chỗ nào không có lời đọc quá 1,5 giây thì phải có ít nhất một tiếng của việc đang thấy (vd. thở ngáy, trở mình, bước chân, mảnh giấy dựng lên). Shot không cần tiếng nào thì mảng rỗng.";

function paperPlanTaskOf(edition: PaperEdition) {
  const v2 = edition === 2;
  return defineTask<PaperPlanInput, PaperPlanOutput>({
    key: v2 ? "codeVideo.paperV2Plan" : "codeVideo.paperPlan",
    module: "world",
    label: v2 ? { en: "Paper film v2: spec and storyboard", vi: "Phim giấy v2: bản đặc tả và phân cảnh" } : { en: "Paper film: spec and storyboard", vi: "Phim giấy: bản đặc tả và phân cảnh" },
    description: v2
      ? {
          en: "Pop-up paper v2 (skill papercraft-v2 alone, no house rules): the video's paper spec and each scene's shots.",
          vi: "Giấy pop-up v2 (chỉ skill papercraft-v2, không luật nhà): bản đặc tả giấy của video và shot của từng cảnh.",
        }
      : {
          en: "Writes the video's paper spec (skill papercraft) and cuts each scene into shots before any scene is coded.",
          vi: "Viết bản đặc tả giấy của video (skill papercraft) và chia mỗi cảnh thành shot trước khi viết mã cảnh.",
        },
    prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: v2 ? V2_SYSTEM_PROMPT : DEFAULT_SYSTEM_PROMPT }],

    async run(input, ctx) {
      const schema = {
        type: "object",
        properties: {
          spec: { type: "string" },
          scenes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                index: { type: "integer" },
                shots: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      what: { type: "string" },
                      camera: { type: "string" },
                      seconds: { type: "number" },
                      sounds: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: { at: { type: "number" }, what: { type: "string" } },
                          required: ["at", "what"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["what", "camera", "seconds", "sounds"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["index", "shots"],
              additionalProperties: false,
            },
          },
        },
        required: ["spec", "scenes"],
        additionalProperties: false,
      } as const;
      const text = [
        `Video: ${input.title}${input.genre ? ` — thể loại ${input.genre}` : ""}. Khung hình: ${input.frame}.`,
        ...(input.spec ? ["", "SPEC ĐÃ CÓ (giữ nguyên, chỉ thêm):", input.spec] : []),
        "",
        "CÁC CẢNH CẦN PHÂN:",
        ...input.scenes.map(
          (s) =>
            `\n## Cảnh ${s.index} — ${s.place || "?"} (${s.time || "?"}), giọng đọc ${s.voiceSec.toFixed(1)} s\nHình: ${s.visual}\nNhân vật: ${s.characters || "—"}\nLời đọc:\n` +
            s.lines.map((l) => `  ${l.from.toFixed(1)}–${l.to.toFixed(1)} s: ${l.text}`).join("\n") +
            (s.salesEnding && !v2 ? `\n${SALES_ENDING}` : ""),
        ),
      ].join("\n");
      const result = await providerFor(ctx, "claude").generateStructured<PaperPlanOutput>({
        maxTokens: FILM_PLAN_OUTPUT_TOKENS,
        model: writingModelFor("claude"),
        effort: Number(process.env.PAPER_FAST) >= 1 ? "medium" : "high",
        system: promptOf(ctx, this, "system") + readingOf(v2 ? READING_V2.plan : PLAN_READING, ctx.aiSource === "api", edition),
        text,
        ...(input.gallery ? { images: [input.gallery], imageLabels: [v2 ? "Gallery của skill" : "Gallery của skill: thang chất lượng và độ đa dạng (không chép nội dung)"] } : {}),
        schema,
        schemaName: "paper_plan",
        cacheSystem: true,
      });
      if (!result?.scenes?.length) throw new Error("AI không trả về phân cảnh.");
      return result;
    },
  });
}

export const paperPlanTask = paperPlanTaskOf(1);
export const paperV2PlanTask = paperPlanTaskOf(2);
