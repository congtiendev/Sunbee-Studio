import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/**
 * The scene thumbnail of a shot read like an engineer's drawing (2/12/2026): before the shot's separate pictures are
 * drawn, each one's crop, head size, pose, expression, facing and the frame edge it comes in from are measured off the
 * thumbnail, so the pack can ORDER each picture to that sheet instead of describing it in words written before the
 * thumbnail existed (the last build's layers came out at another crop, pose or expression than their thumbnail). The
 * same reading gives step 2's checks of the thumbnail itself (a readable thing in the subtitle band, a hand floating off
 * the frame's edge) and the box the pixel measure searches around.
 */

export type ThumbnailCrop = "fullBody" | "knees" | "waist" | "chest" | "shoulders" | "face" | "hand" | "object";
export type ThumbnailFacingRead = "left" | "right" | "camera" | "none";
export type ThumbnailEdge = "none" | "bottom" | "left" | "right" | "top";

export interface ReadThumbnailInput {
  /** The thumbnail (a JPEG data URL, the whole frame). */
  image: string;
  /** The shot's pictures laid over its background. */
  layers: { id: string; kind: "sprite" | "picture"; description: string }[];
  provider: ProviderKey;
}

export interface ThumbnailLayerReading {
  id: string;
  /** The thumbnail shows this layer. */
  found: boolean;
  /** Its box in the thumbnail (shares of the thumbnail, 0–1 from the top-left). */
  left: number;
  top: number;
  width: number;
  height: number;
  crop: ThumbnailCrop;
  /** A person's head height as a share of the thumbnail's height (0 when not a person). */
  headShare: number;
  pose: string;
  expression: string;
  facing: ThumbnailFacingRead;
  /** The frame edge its cut end (a wrist, a sleeve, a body cut at the hips) comes in from. */
  entersFrom: ThumbnailEdge;
  /** That cut end lies on the frame's edge in the thumbnail. */
  cutOnEdge: boolean;
  /** A thing the viewer has to READ (a screen, card, paper, sign, text) — not a person holding one. */
  readable: boolean;
  /** Where the part to read (the screen, the card) ends, as a share of the thumbnail's height — not the hand holding it (0 when not readable). */
  readableBottom: number;
}

const SCHEMA = {
  type: "object",
  properties: {
    layers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          found: { type: "boolean" },
          left: { type: "number" },
          top: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
          crop: { type: "string", enum: ["fullBody", "knees", "waist", "chest", "shoulders", "face", "hand", "object"] },
          headShare: { type: "number" },
          pose: { type: "string" },
          expression: { type: "string" },
          facing: { type: "string", enum: ["left", "right", "camera", "none"] },
          entersFrom: { type: "string", enum: ["none", "bottom", "left", "right", "top"] },
          cutOnEdge: { type: "boolean" },
          readable: { type: "boolean" },
          readableBottom: { type: "number" },
        },
        required: ["id", "found", "left", "top", "width", "height", "crop", "headShare", "pose", "expression", "facing", "entersFrom", "cutOnEdge", "readable", "readableBottom"],
        additionalProperties: false,
      },
    },
  },
  required: ["layers"],
  additionalProperties: false,
} as const;

const DEFAULT_PROMPT =
  "Bạn đọc ẢNH CẢNH MẪU của một shot như kỹ sư đọc bản vẽ. Ảnh mẫu là cả khung hình của shot như người xem sẽ thấy; các ảnh lớp của shot (người, tay, vật) sẽ được vẽ RIÊNG rồi ghép lên nền đúng như trong ảnh mẫu. Với TỪNG lớp trong danh sách (id + mô tả), tìm nó trong ảnh mẫu và đo:\n" +
  "- `found`: ảnh mẫu có vẽ lớp này không. Không thấy thì found=false, các số để 0, chữ để rỗng.\n" +
  "- `left`, `top`, `width`, `height`: khung bao sát phần ĐƯỢC VẼ của lớp trong ảnh mẫu, theo tỉ lệ ảnh mẫu (0–1 từ góc trên-trái). Phần lớp chạy ra ngoài mép ảnh thì khung dừng ở mép.\n" +
  "- `crop`: lớp được cắt tới đâu như thấy trong ảnh mẫu: fullBody (thấy cả chân), knees (cắt ngang gối), waist (cắt ngang hông/eo), chest (cắt ngang ngực), shoulders (đầu và vai), face (chỉ mặt), hand (chỉ bàn tay/cánh tay, không thấy đầu), object (vật, không phải người).\n" +
  "- `headShare`: chiều cao đầu người (đỉnh tóc tới cằm) chia chiều cao ảnh mẫu; 0 khi không phải người hoặc không thấy đầu.\n" +
  "- `pose`: tư thế ngắn gọn, cụ thể từng tay (vd. \"hai tay giơ ngang vai, lòng bàn tay mở\", \"tay phải nắm cổ áo, tay trái buông\", \"ngồi thẳng, hai tay trên mặt bàn\"); với vật: nằm/dựng/nghiêng thế nào.\n" +
  "- `expression`: nét mặt (mắt mở/nhắm, miệng, cảm xúc: \"mắt mở to, lông mày nhíu, lo lắng\"); không phải người thì rỗng.\n" +
  "- `facing`: người/vật quay về phía nào của KHUNG (left = quay sang trái khung, right = sang phải khung, camera = nhìn thẳng ra máy, none = vật không có hướng).\n" +
  "- `entersFrom`: chỗ cắt của lớp (cổ tay, ống tay áo, thân người cắt ngang hông/ngực) đi vào từ mép nào của khung (bottom/left/right/top); lớp trọn vẹn trong khung thì none.\n" +
  "- `cutOnEdge`: chỗ cắt đó nằm ĐÚNG trên mép khung (true) hay lơ lửng giữa khung, cách mép một khoảng (false). Lớp không có chỗ cắt: true.\n" +
  "- `readable`: lớp là thứ người xem cần ĐỌC — màn hình/giao diện có chữ, thẻ, giấy tờ, biển, tin nhắn (kể cả tay cầm điện thoại thấy màn hình); một NGƯỜI (dù đang cầm điện thoại) là false.\n" +
  "- `readableBottom`: lớp readable thì mép DƯỚI của riêng phần cần đọc (màn hình, thẻ, tờ giấy — KHÔNG tính bàn tay, cổ tay cầm nó) theo tỉ lệ chiều cao ảnh mẫu; phần đó chạy quá mép dưới thì ghi > 1 ước theo phần thấy; không readable thì 0.\n" +
  "Chỉ ghi điều bạn THẤY trong ảnh mẫu, không chép lại mô tả. Trả đủ mọi lớp, đúng `id`.";

export const readThumbnailTask = defineTask<ReadThumbnailInput, ThumbnailLayerReading[]>({
  key: "asset.readThumbnail",
  module: "assets",
  label: { en: "Read a scene thumbnail like a drawing", vi: "Đọc ảnh cảnh mẫu như bản vẽ" },
  description: {
    en: "Measures each layer of a shot on its scene thumbnail — box, crop, head size, pose, expression, facing, the edge it comes in from — so every separate picture is drawn to that sheet and the thumbnail itself is checked (readable things above the subtitles, hands cut on the frame's edge).",
    vi: "Đo từng lớp của shot trên ảnh cảnh mẫu — khung, chỗ cắt, cỡ đầu, tư thế, nét mặt, hướng quay, mép đi vào — để mỗi ảnh riêng được vẽ đúng theo đó, và kiểm chính ảnh mẫu (vật cần đọc nằm trên dải phụ đề, tay cắt đúng mép khung).",
  },
  prompts: [{ key: "system", label: { en: "Instructions", vi: "Hướng dẫn" }, default: DEFAULT_PROMPT }],

  async run(input, ctx) {
    const text = [
      "CÁC LỚP CỦA SHOT (ảnh mẫu đi kèm):",
      ...input.layers.map((l) => `- id ${l.id} · ${l.kind === "sprite" ? "sprite sheet (ảnh mẫu chỉ vẽ một tư thế của nó)" : "ảnh tách nền"} · MÔ TẢ: ${l.description}`),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<{ layers: Partial<ThumbnailLayerReading>[] }>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text,
      images: [input.image],
      imageLabels: ["ẢNH CẢNH MẪU của shot"],
      effort: "medium",
      schema: SCHEMA,
      schemaName: "thumbnail_reading",
    });
    if (!result) throw new Error("AI không trả về kết quả đọc ảnh cảnh mẫu.");
    const known = new Set(input.layers.map((l) => l.id));
    const share = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
    return (result.layers ?? [])
      .filter((l): l is Partial<ThumbnailLayerReading> & { id: string } => typeof l.id === "string" && known.has(l.id))
      .map((l) => {
        const left = share(l.left);
        const top = share(l.top);
        return {
          id: l.id,
          found: l.found === true && share(l.width) > 0 && share(l.height) > 0,
          left,
          top,
          width: Math.min(share(l.width), 1 - left),
          height: Math.min(share(l.height), 1 - top),
          crop: l.crop ?? "object",
          headShare: share(l.headShare),
          pose: (l.pose ?? "").trim(),
          expression: (l.expression ?? "").trim(),
          facing: l.facing ?? "none",
          entersFrom: l.entersFrom ?? "none",
          cutOnEdge: l.cutOnEdge !== false,
          readable: l.readable === true,
          readableBottom:
            l.readable === true && typeof l.readableBottom === "number" && Number.isFinite(l.readableBottom)
              ? Math.max(0, Math.min(1.5, l.readableBottom))
              : 0,
        };
      });
  },
});
