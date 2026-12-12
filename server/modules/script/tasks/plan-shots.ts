import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type {
  RequiredAsset,
  SceneShot,
  ScriptScene,
} from "../../../../shared/types.js";
import { ANALYSIS_PASSAGE_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type {
  AiEffort,
  ProviderKey,
} from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { editSkillRules } from "../edit-skill-rules.js";
import {
  REAL_PHOTO_RULE,
  REQUIRED_ASSET_ITEM_SCHEMA,
  SCENE_SHOT_SCHEMA,
  assetsForPrompt,
  formatRules,
  withAssetLayers,
} from "../schema.js";

export interface PlanShotsInput {
  /** A few consecutive scenes of the breakdown. */
  scenes: ScriptScene[];
  /** Recurring characters/objects with their look, so names and looks stay the same. */
  knownCharacters?: string;
  knownObjects?: string;
  /** The video's editing skill (shot/cut/pacing methodology), when it has one. */
  editingStyle?: string;
  /** The scene right before this batch, for continuity only (not planned again). */
  previousScene?: ScriptScene;
  /** This batch's part of the shared-pictures plan (places, angles, sprites), in words. */
  sharedPlan?: string;
  /** Pictures already planned in other scenes (description, kind, where, how often), to reuse word for word. */
  library?: string;
  /** What a check found wrong in the last answer for these scenes, to fix. */
  fix?: string;
  /** The video's "nền ảnh thật" switch is on: wide/medium backgrounds are empty places (people are sprites on top). */
  realBackgrounds?: boolean;
  videoGenre?: string;
  visualStyle?: string;
  frameRatio?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

/**
 * With the video's "nền ảnh thật" switch on, half of the backgrounds will be real photographs of places: only a
 * background that is an EMPTY PLACE can be one, so wide/medium shots must be planned that way (a person drawn into
 * the background can't be swapped for a photo).
 */
export const REAL_BACKGROUND_PLAN_RULE =
  "NỀN ẢNH THẬT ĐANG BẬT (nền của những nơi chỉ xuất hiện MỘT lần trong video, từ MỘT góc, sẽ là ảnh chụp thật; nơi lặp lại qua nhiều cảnh hoặc nhiều góc luôn do AI vẽ một lần rồi dùng lại để giống nhau — vì vậy một nơi dùng lại thì ĐỪNG đổi mô tả nền giữa các shot, và một nơi chỉ có một lần thì chỉ cần MỘT nền): ở shot TOÀN/TRUNG cảnh của một nơi, nền là NƠI CHỐN KHÔNG NGƯỜI — ghi rõ 'không người' trong mô tả nền; ghế, sofa, bàn là đồ nội thất có sẵn trong nền (sofa trống) hoặc thuộc sprite của người ngồi; MỌI người đang diễn (kể cả nhiều người ngồi cạnh nhau) là sprite/cutout riêng ghép lên nền. KHÔNG vẽ sẵn người vào nền toàn/trung cảnh và KHÔNG nhắc tên nhân vật trong mô tả nền (nói 'chỗ trống bên trái', không nói 'chừa chỗ cho Tùng'). Mô tả nền toàn/trung cảnh chỉ nói loại nơi, đồ vật cố định, giờ trong ngày và màu — như bức ảnh chụp một căn phòng trống. Vẽ sẵn người vào nền chỉ khi người nằm/ngồi lún trong đồ mềm (giường, chăn, bồn tắm, sofa lún) hoặc ở khung cận/POV/qua vai cần giấu chỗ ghép; những khung đó vẫn là nền vẽ.";

export interface PlanShotsOutput {
  scenes: {
    index: number;
    shots: SceneShot[];
    requiredAssets: RequiredAsset[];
  }[];
}

/**
 * A planned shot, plus `holdReaction` (2/12/2026): the scene's last shot that HOLDS the reaction after a punchline/shock —
 * played after the words, not counted in the shots the voice carries, kept by the builder (`shared/hold-reaction.ts`).
 */
const PLANNED_SHOT_SCHEMA = {
  ...SCENE_SHOT_SCHEMA,
  properties: { ...SCENE_SHOT_SCHEMA.properties, holdReaction: { type: "boolean" } },
  required: [...SCENE_SHOT_SCHEMA.required, "holdReaction"],
} as const;

const SCHEMA = {
  type: "object",
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          shots: { type: "array", items: PLANNED_SHOT_SCHEMA },
          requiredAssets: { type: "array", items: REQUIRED_ASSET_ITEM_SCHEMA },
        },
        required: ["index", "shots", "requiredAssets"],
        additionalProperties: false,
      },
    },
  },
  required: ["scenes"],
  additionalProperties: false,
} as const;

const FRAME_SHAPE: Record<string, string> = {
  "16:9": "ngang",
  "4:3": "ngang",
  "9:16": "dọc",
  "1:1": "vuông",
};

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là ĐẠO DIỄN giàu kinh nghiệm của một video dựng từ ảnh, kiêm người chuẩn bị tư liệu hình. Với MỖI cảnh được cho (nội dung, lời đọc, mô tả hình, nhân vật, thời lượng), lên kế hoạch quay: danh sách `shots` và danh sách `requiredAssets` cho từng shot (nền, cutout, sprite sheet, chữ, âm thanh), theo các quy tắc bên dưới. Theo đúng thể loại, phong cách hình và khung hình của video nếu được cho.\n" +
  '- DÙNG LẠI ĐỂ ĐỠ LƯỢT TẠO ẢNH: "BẢNG DÙNG CHUNG" (nếu có) ghi nơi nào/góc nào/sprite nào dùng chung cho cảnh nào. MỖI GÓC MÁY LÀ MỘT ẢNH NỀN RIÊNG: mô tả nền = mô tả nơi (nguyên văn, chỉ phần cố định) + TRẠNG THÁI của shot (đồ vật đang ở đâu, người vẽ sẵn hay không — đúng với các lớp ghép đè và với shot trước/sau) + ", góc máy: <góc>" (nguyên văn tên góc trong bảng). "ẢNH ĐÃ CÓ" là ảnh đã lên ở cảnh khác: cùng nơi, cùng góc, cùng trạng thái thì chép NGUYÊN VĂN mô tả để dùng chung một ảnh; khác trạng thái thì không chép trạng thái cũ. KHÔNG lạm dụng: không dùng một ảnh cho hai shot liền nhau; một góc của một nơi không quá 3–4 cảnh liền; một sprite tối đa ~4 lần cả video; cảnh mở đầu, cao trào, câu chốt có hình riêng.\n' +
  '- `source`: nền/bối cảnh chung chung → "stock" CHỈ khi phong cách hình là ảnh thật/tả thực, còn lại "generate"; mọi cutout nhân vật/vật phẩm → "generate"; ảnh thật theo quy tắc ẢNH THẬT.\n' +
  '- MỌI ảnh có `shot` và `placement` theo đúng góc máy của shot đó; âm thanh/video: layer "none", shot = 0. Dùng ĐÚNG tên nhân vật/vật phẩm như danh sách đã cho. Các cảnh được cho là LIỀN NHAU (và nối với cảnh ngay trước nếu có): lên shot cho nối mạch.\n' +
  "- NHỊP GIỮ PHẢN ỨNG: sau câu chốt/câu đùa/cú sốc, shot CUỐI cảnh có thể là phản ứng GIỮ 2–2,5 giây không lời (mặt ngơ ngác, sững người) — đánh dấu `holdReaction: true` và ghi `purpose` \"Phản ứng — giữ …\". Shot này phát SAU lời đọc nên KHÔNG tính vào số shot lời đọc gánh được (được thêm đúng MỘT shot như vậy mỗi cảnh), và nên có một âm phản ứng trong `sounds` (meme đúng sắc thái với video hài, âm nhỏ của việc đang thấy với thể loại khác). Mọi shot khác `holdReaction: false`.\n" +
  "- Đọc visualDescription như TRÌNH TỰ NHỊP PHIM: mỗi nhịp (nhất là nhịp TÁC NHÂN đứng trước phản ứng) thành ít nhất một shot, giữ đúng thứ tự, không gộp hay bỏ nhịp. Nếu mô tả nhảy từ trạng thái này sang trạng thái khác mà thiếu tác nhân và cú nối, TỰ THÊM shot tác nhân theo luật DỰNG LIÊN TỤC NHƯ PHIM (ví dụ cảnh người ngủ rồi cầm điện thoại: thêm shot điện thoại rung, sáng thông báo ở giữa).\n" +
  '- TỰ KIỂM TRA trước khi trả lời: (1) mỗi shot đã đi qua các câu hỏi VẼ SẴN hay TÁCH RỜI theo thứ tự, không ghép chỗ đường ghép có thể lộ; (2) sprite luôn layer "cutout", không vẽ bối cảnh vào khung; (3) các nhịp "Nhịp k/n" của một hành động dùng CÙNG một mô tả nền, và nền đúng trạng thái của sprite ở mọi khung; (4) hai ảnh nền khác góc không trùng mô tả; (5) tay trái/phải đúng giải phẫu, đồ dùng cá nhân đúng hoạt động và nhất quán giữa các shot liền nhau; (6) chuỗi shot đủ tác nhân → phản ứng, mỗi cú cắt có động cơ, shot nào cũng gọi tên được chức năng; (7) mô tả không vô lý (hướng cầm, tư thế khớp động từ, hành động chính hiện trong ảnh).\n' +
  "- Trả về đủ mọi cảnh được cho, đúng `index`, theo cùng thứ tự; viết bằng cùng ngôn ngữ với cảnh.\n" +
  formatRules("image") +
  "\n" +
  REAL_PHOTO_RULE;

/**
 * Plans the shots and pictures of a few scenes, at the prompt step (the scene breakdown no longer does it):
 * director-style shots, and for each shot the backgrounds, cutouts and sprite sheets it needs — reusing the
 * shared-pictures plan and the pictures already planned elsewhere, within limits against repetition.
 */
export const planShotsTask = defineTask<PlanShotsInput, PlanShotsOutput>({
  key: "script.planShots",
  module: "script",
  label: { en: "Plan shots & pictures", vi: "Lên shot & tách lớp" },
  description: {
    en: "A few scenes at a time, before their prompts are written: breaks each into shots and lists the images each shot needs — a background without people kept for the whole action, the moving characters and objects as cutout sprite sheets — reusing shared backgrounds and sprites where the plan says so.",
    vi: "Mỗi lần vài cảnh, trước khi viết prompt: chia mỗi cảnh thành shot và liệt kê ảnh mỗi shot cần — nền không người giữ suốt hành động, nhân vật/đồ vật chuyển động là sprite sheet tách nền — dùng lại nền và sprite chung theo bảng dùng chung.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const scenes = input.scenes.map((scene) => ({
      index: scene.index,
      content: scene.content,
      narration: scene.narration,
      visualDescription: scene.visualDescription,
      estimatedDurationSec: scene.estimatedDurationSec,
      narrativeRole: scene.narrativeRole,
      heroMoment: scene.heroMoment,
      shotSize: scene.shotSize,
      cameraMovement: scene.cameraMovement,
      characters: scene.characters ?? [],
      // A scene re-planned (a fix, or one planned before) shows what it has.
      ...(scene.shots?.length ? { shots: scene.shots } : {}),
      ...(scene.requiredAssets.length
        ? { requiredAssets: assetsForPrompt(scene.requiredAssets) }
        : {}),
    }));
    const editingStyle = input.editingStyle?.trim();
    // How a director breaks a scene into shots (skill shot-design), read from its file each run.
    const shotRules = editSkillRules("shots");
    const text = [
      input.videoGenre ? `Thể loại video: ${input.videoGenre}.` : null,
      input.frameRatio
        ? `Khung hình của video: ${input.frameRatio} (${FRAME_SHAPE[input.frameRatio] ?? "ngang"}).`
        : null,
      input.visualStyle
        ? `Phong cách hình của video (do skill ảnh quyết định — mô tả tài nguyên vẫn chỉ nói nội dung):\n${input.visualStyle}`
        : null,
      input.knownCharacters
        ? `Nhân vật đã chốt:\n${input.knownCharacters}`
        : null,
      input.knownObjects
        ? `Vật phẩm đã chốt (nhắc đúng tên trong mô tả tài nguyên):\n${input.knownObjects}`
        : null,
      input.sharedPlan
        ? `BẢNG DÙNG CHUNG cho các cảnh này:\n${input.sharedPlan}`
        : null,
      input.library
        ? `ẢNH ĐÃ CÓ ở các cảnh khác (mô tả | loại | dùng ở cảnh, số lần):\n${input.library}`
        : null,
      input.realBackgrounds ? REAL_BACKGROUND_PLAN_RULE : null,
      input.previousScene
        ? `Cảnh ngay trước (CHỈ để nối mạch, KHÔNG trả về): ${JSON.stringify({
            index: input.previousScene.index,
            content: input.previousScene.content,
            lastShot: input.previousScene.shots?.at(-1) ?? null,
          })}`
        : null,
      input.fix ? `SỬA LẠI — lần trước các cảnh này sai:\n${input.fix}` : null,
      `Các cảnh cần lên kế hoạch:\n${JSON.stringify(scenes, null, 2)}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<PlanShotsOutput>({
      maxTokens: ANALYSIS_PASSAGE_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system:
        promptOf(ctx, this, "system") +
        (shotRules
          ? `\n\nLUẬT CỦA SKILL CHIA CẢNH shot-design — đọc kỹ rồi áp dụng cho từng shot (chọn cỡ cảnh từ điều người xem cần thấy, góc máy từ chỗ đặt người xem, ba nhịp của mỗi hành động, nhịp và độ dài); khi lệch với luật VẼ SẴN hay TÁCH RỜI ở trên thì luật tách lớp thắng, nhưng shot vẫn giữ đúng ý của nó:\n${shotRules}`
          : "") +
        (editingStyle
          ? `\n\nPhong cách dựng/phân cảnh cố định (bắt buộc áp dụng khi chia shot, chọn cỡ cảnh, góc máy và nhịp cắt): ${editingStyle}`
          : ""),
      text,
      schema: SCHEMA,
      schemaName: "plan_shots",
    });
    if (!result?.scenes?.length)
      throw new Error("AI không trả về kế hoạch shot và ảnh.");
    // Same normalization as an analysis: shots in order, image-only fields dropped from audio/video,
    // links to missing shots removed.
    const normalized = withAssetLayers({
      scenes: result.scenes
        .filter((scene) => input.scenes.some((s) => s.index === scene.index))
        .map((scene) => ({
          ...input.scenes.find((s) => s.index === scene.index)!,
          shots: scene.shots,
          requiredAssets: scene.requiredAssets,
        })),
    });
    return {
      scenes: normalized.scenes.map((scene) => ({
        index: scene.index,
        shots: scene.shots ?? [],
        requiredAssets: scene.requiredAssets,
      })),
    };
  },
});
