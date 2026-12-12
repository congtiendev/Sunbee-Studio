import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import { SCREEN_BOX_RULE } from "../../script/schema.js";
import {
  HOUSE_LAYOUT_RULE,
  LAYOUT_INTRO,
  seatOnSurfaces,
  type LayerShotInput,
  type PlaceLayersInput,
  type RestsOn,
} from "./place-layers.js";

/**
 * One AI look per frame (plan "tối ưu quy trình", giai đoạn 7, 29/11/2026). Before, three AI steps each decided a part of
 * the same frame — the layout boxes (`placeLayers`), which way things face, and what a picture belongs to (guessed later
 * by the builder from distances: a blush matched to the nearest person, a label to the nearest picture). Now one call
 * sees the scene thumbnail, the backdrop, every layer's picture and words and the frame's zones, and answers the whole
 * layout of the shot: each layer's box, facing, framing as seen in its picture, and the picture it belongs to.
 *
 * It must show it read the instructions (queue workers were seen skimming them after the first request): every layer
 * says whether it was found in the scene thumbnail (`seenInThumbnail`) and which house rules placed it (`ruleRefs`, codes
 * of {@link HOUSE_RULES}). An answer missing layers, with a thumbnail answer that doesn't fit the shot, or a relation to a
 * picture not in the shot is refused ({@link composeProblems}) and asked again.
 */

/** The house rules, each with a code (B1, B2…), split from the one text (`HOUSE_LAYOUT_RULE`). */
export const HOUSE_RULES = HOUSE_LAYOUT_RULE.split("\n- ")
  .slice(1)
  .map((text, i) => ({ code: `B${i + 1}`, text: text.trim() }));

/** Codes for what placed a layer besides a house rule. */
export const PLACED_BY = {
  THUMB: "đặt đúng chỗ, cỡ, hướng của nó trong ảnh cảnh mẫu",
  SEEN: "theo cái thấy trong ảnh nền (mặt bàn, sàn, chỗ trống thật)",
  PLAN: "giữ câu vị trí / khung gợi ý của kế hoạch shot (đã đúng luật)",
  CONT: "giữ đúng khung của chính nó ở shot trước (cùng khung hình)",
  SCREEN: "luật khung số (SCREEN_BOX_RULE)",
} as const;

export const RULE_CODES = [...HOUSE_RULES.map((r) => r.code), ...Object.keys(PLACED_BY)];

export const RELATIONS = ["none", "faceMarkOf", "bubbleOf", "markOn", "heldBy", "labelOf"] as const;
export type ComposeRelation = (typeof RELATIONS)[number];
export const SEEN = ["found", "not-found", "no-thumbnail"] as const;

export interface ComposedLayer {
  id: string;
  /** Shots with a scene thumbnail: whether this layer was found in it; "no-thumbnail" for a shot without one. */
  seenInThumbnail: (typeof SEEN)[number];
  left: number;
  top: number;
  width: number;
  height: number;
  /** Which way it looks in the frame ("none": it faces nowhere — an icon, a word). */
  facing: "left" | "right" | "camera" | "none";
  /** A person's framing as seen in its picture ("none": not a person). */
  framing: "full" | "bust" | "closeup" | "none";
  /** What it belongs to: a mark on a face, a bubble of a speaker, a mark on a thing, a thing held, a picture's label. */
  relation: ComposeRelation;
  /** The layer (id of the same shot) it belongs to; "" when `relation` is "none". */
  host: string;
  /** What placed it: codes of {@link RULE_CODES}. */
  ruleRefs: string[];
}

/** A shot already laid out (cached): sent with its boxes as the frame the others keep to, not answered again. */
export interface ComposeShotDef extends LayerShotInput {
  decided?: { id: string; left: number; top: number; width: number; height: number }[];
}

export interface ComposeShotInput extends Omit<PlaceLayersInput, "shots"> {
  shots: ComposeShotDef[];
}

export interface ComposeShotOutput {
  backdropNotes?: { shot: string; tallObjects: string }[];
  restsOn?: RestsOn[];
  layers: ComposedLayer[];
  /** Layers the code moved onto their surface (`seatOnSurfaces`). */
  seated?: string[];
}

/** What checking an answer needs of the shots (small enough to go with a queued request). */
export interface ComposeCheck {
  shots: { id: string; thumbnailImage?: number; decided?: unknown; layers: { id: string; kind: string; deskless?: boolean }[] }[];
}

/** The layers this call has to answer: those of the shots not already laid out. */
export const toAnswer = <S extends ComposeCheck["shots"][number]>(input: { shots: S[] }) =>
  input.shots.filter((s) => !s.decided).flatMap((s) => s.layers.map((l) => ({ shot: s, layer: l as S["layers"][number] })));

/**
 * Why an answer can't be taken (empty: it can). Every layer asked once; its thumbnail answer fits its shot (a shot
 * with a thumbnail: found / not-found; without: no-thumbnail); a relation names another layer of the same shot (a label
 * is words and belongs to a picture; the other relations are pictures); a box that is a box; at least one rule code.
 */
export function composeProblems(input: ComposeCheck, output: Pick<ComposeShotOutput, "layers">): string[] {
  const problems: string[] = [];
  const asked = toAnswer(input);
  const byId = new Map<string, ComposedLayer[]>();
  for (const l of output.layers ?? []) byId.set(l.id, [...(byId.get(l.id) ?? []), l]);
  const missing = asked.filter(({ layer }) => !byId.has(layer.id)).map(({ shot, layer }) => `${layer.id} (shot ${shot.id})`);
  if (missing.length) problems.push(`thiếu ${missing.length} lớp: ${missing.slice(0, 8).join(", ")}`);
  for (const { shot, layer } of asked) {
    const answers = byId.get(layer.id) ?? [];
    if (answers.length > 1) problems.push(`lớp ${layer.id} trả lời ${answers.length} lần`);
    const a = answers[0];
    if (!a) continue;
    const hasThumb = shot.thumbnailImage !== undefined;
    if (hasThumb && a.seenInThumbnail === "no-thumbnail")
      problems.push(`lớp ${layer.id}: shot ${shot.id} CÓ ảnh cảnh mẫu (ẢNH #${shot.thumbnailImage! + 1}) — tìm lớp này trong đó (found / not-found)`);
    if (!hasThumb && a.seenInThumbnail !== "no-thumbnail") problems.push(`lớp ${layer.id}: shot ${shot.id} không có ảnh cảnh mẫu — ghi "no-thumbnail"`);
    if (!(a.width > 0 && a.height > 0 && a.width <= 1.5 && a.height <= 1.5 && a.left > -1 && a.top > -1 && a.left < 1.5 && a.top < 1.5))
      problems.push(`lớp ${layer.id}: khung không hợp lệ (${[a.left, a.top, a.width, a.height].join(", ")})`);
    if (!a.ruleRefs?.length) problems.push(`lớp ${layer.id}: thiếu ruleRefs (mã luật đã dùng để đặt nó)`);
    if (a.relation !== "none") {
      const host = shot.layers.find((l) => l.id === a.host);
      if (!host || a.host === layer.id) problems.push(`lớp ${layer.id}: ${a.relation} chỉ tới "${a.host}" — không phải một lớp khác của shot ${shot.id}`);
      else if (a.relation === "labelOf" && (layer.kind !== "text" || host.kind === "text"))
        problems.push(`lớp ${layer.id}: labelOf chỉ dành cho chữ là nhãn của một hình`);
      else if (a.relation !== "labelOf" && layer.kind === "text") problems.push(`lớp ${layer.id}: chữ chỉ có thể là labelOf (hoặc none)`);
    }
  }
  return problems;
}

registerAnswerCheck("editPlan.composeShot", (data, value) => composeProblems(data as ComposeCheck, value as ComposeShotOutput));

const COMPOSE_RULES =
  "LUẬT BỐ CỤC CỦA NHÀ (mỗi luật có MÃ; ghi mã của các luật đã dùng để đặt từng lớp vào `ruleRefs`):\n" +
  HOUSE_RULES.map((r) => `[${r.code}] ${r.text}`).join("\n") +
  "\nMÃ KHÁC cho `ruleRefs`: " +
  Object.entries(PLACED_BY)
    .map(([code, what]) => `${code} = ${what}`)
    .join("; ") +
  ".\n";

const COMPOSE_ANSWER =
  "MỖI LỚP ĐƯỢC HỎI trả đúng một mục trong `layers` (shot \"ĐÃ DÀN\" chỉ để tham khảo, KHÔNG trả lại):\n" +
  "- `seenInThumbnail`: shot có ảnh cảnh mẫu → \"found\" nếu thấy lớp đó trong ảnh mẫu (rồi đặt khung ôm sát nó trong ảnh mẫu), \"not-found\" nếu ảnh mẫu không có nó; shot KHÔNG có ảnh mẫu → \"no-thumbnail\". Trả sai loại thì bị trả lại.\n" +
  "- `left/top/width/height`: khung cuối trên màn hình (0–1 theo khung, y hướng xuống).\n" +
  "- `facing`: lớp nhìn/quay về phía trái hay phải của KHUNG (theo cái thấy trong ảnh của lớp và ảnh mẫu), \"camera\" khi nhìn thẳng người xem, \"none\" khi không có hướng (icon, chữ, vật tròn).\n" +
  "- `framing` (người): nhìn ẢNH của lớp — full = thấy cả bàn chân; bust = cắt ở hông/ngực; closeup = cận mặt/vai; vật và chữ: none.\n" +
  "- `relation` + `host`: lớp này THUỘC VỀ lớp nào khác của CÙNG shot (id): faceMarkOf = dấu dán lên mặt người đó (má hồng, mồ hôi, gân giận); bubbleOf = bong bóng thoại/suy nghĩ của người đó; markOn = dấu X/khoanh/gạch đặt LÊN một vật; heldBy = vật đang cầm trong tay người đó; labelOf = CHỮ là nhãn của một hình (ngay dưới/cạnh hình đó). Không thuộc lớp nào: \"none\" và host \"\". Bộ dựng giữ lớp phụ đi theo lớp chủ khi lớp chủ bị dời.\n" +
  "- `ruleRefs`: các MÃ đã dùng để đặt lớp đó (ít nhất một).\n" +
  "Đọc ĐỦ hướng dẫn này ở MỌI lần được hỏi, kể cả khi đã làm việc giống trước đó.\n";

const DEFAULT_SYSTEM_PROMPT =
  LAYOUT_INTRO +
  "Shot ghi \"ĐÃ DÀN\" đã có khung (giữ nguyên): dùng nó làm mốc cho các shot liền kề — cùng nhân vật/vật trên cùng nền giữ cùng khung.\n" +
  COMPOSE_RULES +
  SCREEN_BOX_RULE.trim() +
  "\n" +
  // (2/12/2026, user: "ghép đúng như ảnh mẫu"): a layout AI grew people cut at the thigh by 15–25% so their cut sat on
  // the bottom edge (the rule above), and the shot no longer matched its thumbnail.
  "SHOT CÓ ẢNH CẢNH MẪU: khung của mỗi lớp là ĐÚNG chỗ và cỡ của nó trong ảnh mẫu, kể cả khi người cắt ở đùi/hông/ngực mà đường cắt nằm trên mép dưới khung như ảnh mẫu vẽ, kể cả khi tràn mép hay chạm vùng an toàn — các luật \"đáy box = 1\", vùng an toàn, cỡ người KHÔNG áp cho shot đó. Không phóng to, thu nhỏ, dời lớp nào khỏi chỗ của nó trong ảnh mẫu; ảnh lớp khác ảnh mẫu thì vẫn ôm đúng hình đó trong ảnh mẫu.\n" +
  COMPOSE_ANSWER +
  "Trả về đúng JSON theo schema.";

export const composeShotTask = defineTask<ComposeShotInput, ComposeShotOutput>({
  key: "editPlan.composeShot",
  module: "editPlan",
  label: {
    en: "Compose each frame (boxes, facing, what belongs to what)",
    vi: "Dàn khung hình (khung, hướng, lớp nào thuộc lớp nào)",
  },
  description: {
    en: "One look per frame: Claude sees the scene thumbnail, the backdrop and every layer's picture and lays the shot out by the house rules — each layer's box, facing, framing as seen, and the picture it belongs to (a blush on a face, a label under its picture) — citing the rule codes it used. The builder places layers exactly there.",
    vi: "Mỗi khung một lần nhìn: Claude xem ảnh cảnh mẫu, ảnh nền và ảnh từng lớp rồi dàn shot theo luật nhà — khung, hướng, cỡ người nhìn thấy, và lớp nào thuộc lớp nào (má hồng trên mặt ai, nhãn dưới hình nào) — kèm mã luật đã dùng. Bộ dựng đặt lớp đúng theo đó.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const ids = toAnswer(input).map(({ layer }) => layer.id);
    if (ids.length === 0) return { layers: [] };
    const schema = {
      type: "object",
      properties: {
        // Before the boxes on purpose: what hangs over the heads and where each surface is, looked at first.
        backdropNotes: {
          type: "array",
          items: {
            type: "object",
            properties: { shot: { type: "string" }, tallObjects: { type: "string" } },
            required: ["shot", "tallObjects"],
            additionalProperties: false,
          },
        },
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
              behind: { type: "boolean" },
            },
            required: ["id", "surface", "surfaceTop", "surfaceBottom", "flat", "behind"],
            additionalProperties: false,
          },
        },
        layers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: ids },
              seenInThumbnail: { type: "string", enum: [...SEEN] },
              left: { type: "number" },
              top: { type: "number" },
              width: { type: "number" },
              height: { type: "number" },
              facing: { type: "string", enum: ["left", "right", "camera", "none"] },
              framing: { type: "string", enum: ["full", "bust", "closeup", "none"] },
              relation: { type: "string", enum: [...RELATIONS] },
              host: { type: "string" },
              ruleRefs: { type: "array", items: { type: "string", enum: RULE_CODES } },
            },
            required: ["id", "seenInThumbnail", "left", "top", "width", "height", "facing", "framing", "relation", "host", "ruleRefs"],
            additionalProperties: false,
          },
        },
      },
      required: ["backdropNotes", "restsOn", "layers"],
      additionalProperties: false,
    } as const;
    const ratio = (v: number | null) => (v ? v.toFixed(2) : "?");
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const text = [
      `KHUNG HÌNH VIDEO: rộng ÷ cao = ${input.frameAspect.toFixed(3)}`,
      `PHẢI TRẢ: ${ids.length} lớp (${ids.join(", ")})`,
      "",
      "CÁC SHOT (theo thứ tự trên màn hình):",
      ...input.shots.map((s) => {
        const kept = new Map((s.decided ?? []).map((d) => [d.id, d]));
        return [
          `- shot ${s.id}${s.decided ? " | ĐÃ DÀN (giữ nguyên, chỉ để tham khảo — không trả lại)" : ""} | ${s.shotSize} | ${s.angle} | máy: ${s.cameraMovement}${s.technique ? ` | kỹ thuật: ${s.technique}` : ""}`,
          `  nội dung: ${s.subject}`,
          `  nền: ${s.background || "(không có nền riêng — tiếp tục khung của shot trước)"}${s.backgroundImage !== undefined ? ` — xem ẢNH #${s.backgroundImage + 1}` : ""}`,
          s.thumbnailImage !== undefined
            ? `  ảnh cảnh mẫu: ẢNH #${s.thumbnailImage + 1} — BỐ CỤC ĐÍCH: mỗi lớp đúng chỗ, cỡ, hướng như trong ảnh này (seenInThumbnail = found / not-found)`
            : "  ảnh cảnh mẫu: KHÔNG có (seenInThumbnail = no-thumbnail)",
          ...s.layers.map((l) => {
            const d = kept.get(l.id);
            return `  · id=${l.id} | ${l.kind} | aspect ${ratio(l.aspect)}${l.image !== undefined ? ` | ẢNH #${l.image + 1}` : ""}${l.role ? ` | vai: ${l.role}` : ""}${l.text ? ` | chữ: ${JSON.stringify(l.text)}` : ""}${l.deskless ? " | không vẽ bàn (dải bàn đã xoá, người cắt thẳng ở đáy)" : ""}\n    mô tả: ${l.description}${
              d
                ? `\n    khung đã dàn: ${JSON.stringify({ left: r2(d.left), top: r2(d.top), width: r2(d.width), height: r2(d.height) })}`
                : `\n    vị trí (lời): ${l.placement || "(không ghi)"}${l.planned ? `\n    khung gợi ý: ${JSON.stringify(l.planned)}` : ""}`
            }`;
          }),
        ].join("\n");
      }),
      ...(input.skillRules ? ["", "LUẬT DỰNG CỦA NHÀ (skill; đọc kỹ, áp dụng cùng luật bố cục ở trên):", input.skillRules] : []),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<ComposeShotOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      ...(input.images?.length ? { images: input.images } : {}),
      schema,
      schemaName: "shot_layout",
      // A queue worker's answer is checked the same way when it is submitted, and fixed there.
      check: {
        kind: "editPlan.composeShot",
        data: {
          shots: input.shots.map((s) => ({
            id: s.id,
            ...(s.thumbnailImage !== undefined ? { thumbnailImage: s.thumbnailImage } : {}),
            ...(s.decided ? { decided: true } : {}),
            layers: s.layers.map((l) => ({ id: l.id, kind: l.kind })),
          })),
        } satisfies ComposeCheck,
      },
    });
    if (!result?.layers) throw new Error("AI không trả về bố cục các lớp.");
    const problems = composeProblems(input, result);
    if (problems.length) throw new Error(`Bố cục AI trả chưa nhận được: ${problems.slice(0, 6).join("; ")}`);
    const deskless = new Set(toAnswer(input).filter(({ layer }) => layer.deskless).map(({ layer }) => layer.id));
    const seated = seatOnSurfaces(
      result.layers.map((l) => ({ id: l.id, left: l.left, top: l.top, width: l.width, height: l.height })),
      result.restsOn ?? [],
      deskless,
    );
    const seatedBox = new Map(seated.boxes.map((b) => [b.id, b]));
    return {
      ...result,
      layers: result.layers.map((l) => ({ ...l, ...seatedBox.get(l.id) })),
      ...(seated.moved.length ? { seated: seated.moved } : {}),
    };
  },
});
