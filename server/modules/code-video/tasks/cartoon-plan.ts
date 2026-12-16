import type { CartoonScenePlan } from "../../../../shared/cartoon-film.js";
import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { FILM_PLAN_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

export interface CartoonPlanScene {
  index: number;
  place: string;
  time: string;
  narration: string;
  /** The scene's description: what happens, who is there. */
  visual: string;
  characters: string[];
}

export interface CartoonPlanInput {
  title: string;
  /** The scenes to list now. */
  scenes: CartoonPlanScene[];
  /** The product, when the video sells one: its photos are placed, never drawn. */
  product?: string;
  /** What other scenes already list, by name: the same name means the same drawing, made once. */
  known: { kind: string; name: string }[];
}

export interface CartoonPlanOutput {
  scenes: ({ index: number } & CartoonScenePlan)[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn lên DANH SÁCH CẦN VẼ cho từng cảnh của một phim hoạt hình vẽ bằng code, trước khi vẽ. Mỗi cảnh: chia thành 2–5 shot (mỗi shot ghi `framing` = cỡ cảnh · góc máy, và `what` = một dòng chuyện xảy ra trên hình), rồi liệt kê mọi thứ phải vẽ.\n" +
  "Mỗi món có `kind`: `bg` = nền (nơi chốn, một khung nền cho shot), `prop` = đồ vật hay vật chuyển động, `person` = nhân vật (mỗi tư thế/hành động đáng kể là một món); `name` = tên ngắn không dấu cách đặc biệt (bg_phong_ngu, phone_sang, nguoi_dan_ngap); `description` = nó trông thế nào và làm gì trong cảnh (một câu, tiếng Việt); `shot` = số shot dùng nó.\n" +
  "Luật: (1) cùng một nơi, một vật, một người ở nhiều cảnh thì GIỮ NGUYÊN `name` (xem danh sách đã có) — vẽ một lần dùng lại; (2) chỉ liệt kê thứ nhìn thấy trên hình theo lời đọc và tả cảnh, không bịa thêm; (3) KHÔNG liệt kê sản phẩm bán (ảnh thật của nó được đặt sẵn, không vẽ); thứ xung quanh sản phẩm (bàn, tay cầm, ổ điện) thì có; (4) chữ trên màn hình/biển là một phần của vật, ghi trong `description`; (5) không nhà nước, chính trị, thương hiệu thật; (6) mỗi shot có ít nhất một nền hoặc một vật chính; cảnh chỉ có lời kể trừu tượng thì dựng bằng người dẫn + vật tượng trưng, không để trống.\n" +
  "Trả đúng mọi cảnh được giao, mỗi cảnh một mục có `index` đúng số cảnh.";

export const cartoonPlanTask = defineTask<CartoonPlanInput, CartoonPlanOutput>({
  key: "codeVideo.cartoonPlan",
  module: "world",
  label: { en: "Cartoon film: list what each scene needs drawn", vi: "Phim hoạt hình: lên danh sách cần vẽ của từng cảnh" },
  description: {
    en: "Lists, before anything is drawn, each scene's shots and the backgrounds, props and people it needs.",
    vi: "Trước khi vẽ, liệt kê shot của từng cảnh và những nền, đồ vật, nhân vật cần vẽ.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const schema = {
      type: "object",
      properties: {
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
                  properties: { order: { type: "integer" }, framing: { type: "string" }, what: { type: "string" } },
                  required: ["order", "framing", "what"],
                  additionalProperties: false,
                },
              },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kind: { type: "string", enum: ["bg", "prop", "person"] },
                    name: { type: "string" },
                    description: { type: "string" },
                    shot: { type: "integer" },
                  },
                  required: ["kind", "name", "description", "shot"],
                  additionalProperties: false,
                },
              },
            },
            required: ["index", "shots", "items"],
            additionalProperties: false,
          },
        },
      },
      required: ["scenes"],
      additionalProperties: false,
    } as const;
    const text = [
      `Phim: ${input.title}`,
      ...(input.product ? [`Sản phẩm bán: ${input.product} (ảnh thật đặt sẵn, không vẽ)`] : []),
      ...(input.known.length ? ["", "ĐÃ CÓ trong danh sách các cảnh khác (dùng lại đúng tên):", ...input.known.map((k) => `- ${k.kind}: ${k.name}`)] : []),
      "",
      "CÁC CẢNH CẦN LẬP DANH SÁCH:",
      ...input.scenes.map((s) =>
        [
          `## Cảnh ${s.index}${s.place ? ` · ${s.place}` : ""}${s.time ? ` (${s.time})` : ""}`,
          `Lời đọc: ${s.narration}`,
          `Tả cảnh: ${s.visual}`,
          ...(s.characters.length ? [`Nhân vật: ${s.characters.join(", ")}`] : []),
        ].join("\n"),
      ),
    ].join("\n");
    const result = await providerFor(ctx, "claude").generateStructured<CartoonPlanOutput>({
      maxTokens: FILM_PLAN_OUTPUT_TOKENS,
      model: writingModelFor("claude"),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "cartoon_plan",
    });
    if (!result?.scenes?.length) throw new Error("AI không trả về danh sách cần vẽ.");
    return { scenes: result.scenes };
  },
});
