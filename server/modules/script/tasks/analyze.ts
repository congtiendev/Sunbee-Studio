import { ANALYSIS_PASSAGE_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ScriptAnalyzeResult } from "../../../../shared/types.js";
import {
  buildContext,
  type ContextInput,
} from "../../../services/ai/context.js";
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
import type { VideoFormat } from "../../../../shared/video-format.js";
import {
  breakdownSchemaFor,
  CODE_SCENE_RULE,
  MUSIC_RULE,
  NARRATION_RULE,
  withAssetLayers,
} from "../schema.js";

/** How a frame ratio reads in a prompt. */
const FRAME_SHAPE: Record<string, string> = {
  "16:9": "ngang",
  "4:3": "ngang",
  "9:16": "dọc",
  "1:1": "vuông",
};

export interface AnalyzeScriptInput {
  scriptText: string;
  frames: string[];
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
  /** Skill, approved examples and reference documents to ground the analysis. */
  context?: ContextInput;
  /** Character roster already locked in for this script (name + description, free text) — use these exact names instead of inventing new ones. */
  knownCharacters?: string;
  /** Recurring object/prop roster already locked in for this script — use these exact names in requiredAssets descriptions instead of inventing new wording for the same thing. */
  knownObjects?: string;
  /** A type "editing" skill's locked shot/cut/pacing methodology, applied as a hard constraint independent of `context`'s skill. */
  editingStyle?: string;
  /** The video's genre in words ("phim tài liệu"…): decides e.g. whether real things are shown as real photos. */
  videoGenre?: string;
  /** How the video's pictures look (its image skill's style), so shots and assets are planned for that look. */
  visualStyle?: string;
  /** The video's frame ("16:9", "9:16", "1:1", "4:3"): layouts and placements are for this shape. */
  frameRatio?: string;
  /** The video's format: a code video's scenes are cut one place each and name it (`CODE_SCENE_RULE`, `place`). */
  videoFormat?: VideoFormat;
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là trợ lý sản xuất video. Đọc kịch bản người dùng cung cấp, chia thành các phân cảnh hợp lý theo thứ tự. Mỗi cảnh gồm:\n" +
  "- content: nội dung/thoại/hành động diễn ra trong cảnh.\n" +
  '- visualDescription: mô tả hình ảnh CHI TIẾT và SỐNG ĐỘNG, viết như đang kể lại cảnh quay cho một người hoàn toàn chưa xem video và sẽ không được xem ảnh minh hoạ — họ chỉ có đúng đoạn mô tả này để hình dung. Tối thiểu 3-4 câu cụ thể, nêu rõ: bối cảnh/địa điểm, thời điểm trong ngày và kiểu ánh sáng, nhân vật xuất hiện (ngoại hình, trang phục, tư thế, biểu cảm, hành động đang làm), màu sắc chủ đạo, bố cục khung hình, và các chi tiết đáng chú ý trong nền hoặc chữ/overlay nếu có. Tránh câu chung chung kiểu "một người đang đứng trong phòng" — hãy cụ thể hoá tối đa những gì thực sự quan sát được (hoặc, nếu không có khung hình tham khảo, những gì hợp lý nhất để hình dung từ kịch bản).\n' +
  "- thời lượng ước tính tính bằng giây, vai trò trong mạch truyện (narrativeRole), cỡ cảnh gợi ý (shotSize), chuyển động máy quay gợi ý (cameraMovement), có phải là cảnh cao trào/đáng chia sẻ nhất không (heroMoment).\n" +
  "Bước này CHỈ chia cảnh — KHÔNG lên shot, KHÔNG liệt kê ảnh/tài nguyên (bước Tạo prompt làm việc đó theo từng cụm cảnh, đọc đúng visualDescription của bạn). Vì vậy visualDescription phải đủ để lên shot: nơi chốn cụ thể (cùng một nơi thì gọi cùng một tên ở mọi cảnh), ai ở đâu, làm gì, cầm gì, đồ vật quan trọng, cảm xúc; ghi chú [ẢNH THẬT…] của kịch bản thì nhắc lại trong visualDescription.\n" +
  "NHỊP PHIM TRONG visualDescription: viết như trình tự các khoảnh khắc đạo diễn sẽ quay, đúng thứ tự thời gian. Khi nhân vật đổi trạng thái hoặc phản ứng với một tác nhân (thông báo, chuông, tiếng động, người bước vào), ghi đủ: trạng thái cũ → tác nhân được CHO THẤY (vật rung/sáng/phát tiếng ở đâu, máy lia hay đẩy tới đó thế nào) → phản ứng ở trạng thái mới. Không viết gộp kiểu 'đang ngủ rồi ngồi dậy cầm điện thoại' khi thiếu tác nhân và cú nối: người xem phải thấy VÌ SAO nhân vật động đậy trước khi thấy anh động đậy.\n" +
  "NGÔN NGỮ DỰNG PHIM Ở CẤP CẢNH: mỗi nhịp trong visualDescription có CHỨC NĂNG gọi tên được (thiết lập nơi chốn, chèn vật mang chuyện, phản ứng, hậu quả, tiết lộ…) và nối với nhịp kế bằng một ĐỘNG CƠ gọi tên được (tiếng động, ánh nhìn vừa dừng, hành động đang dở, ý vừa trọn, đối lập). Vật sắp làm nên chuyện (điện thoại sắp rung, cánh cửa sắp mở, tin nhắn sắp tới) phải được GÀI ngay ở nhịp thiết lập đứng trước — viết rõ nó đã nằm sẵn ở đâu trong khung — rồi mới đến nhịp chèn cận vật đó. Chọn narrativeRole, shotSize, cameraMovement và heroMoment của cảnh theo nhịp chủ đạo của nó; cảnh mở (hook) nén ngắn nhưng vẫn đủ trình tự; câu đùa hay cú sốc cần một nhịp GIỮ cho phản ứng (2–2,5 giây), và sau cú sốc có một nhịp thở. Khi có phong cách dựng cố định (skill dựng) thì theo skill về cỡ cảnh, nhịp, chuyển cảnh và chuyển động máy; riêng trình tự tác nhân → phản ứng vẫn giữ (skill cấm lia máy thì dùng nhịp chèn cận tác nhân thay cho cú lia).\n" +
  "KHÔNG CẢNH CÂM CÓ CHỮ: cảnh hiện câu chữ để đọc (câu hỏi hook, tiêu đề mở đầu) thì `narration` của CHÍNH cảnh đó đọc đúng câu ấy — người xem nghe và đọc cùng lúc; không tách câu hook thành một thẻ tiêu đề câm ở đầu video rồi mới đọc ở cảnh sau. Cảnh mở đầu video luôn có lời đọc. Cảnh không lời chỉ dành cho một nhịp hình ngắn (chuyển cảnh, phản ứng không chữ).\n" +
  "ẢNH THẬT KHI CẦN: khi cảnh nhắc tới một thứ CÓ THẬT và cụ thể mà người xem cần thấy ĐÚNG nó (người thật nêu tên, sự kiện hay tin tức có thật, trang báo/web có thật, thương hiệu hay sản phẩm thật, địa danh nêu tên, hoặc đồ vật thật mà vẻ thật của nó mới thuyết phục như tờ tiền, hộp thuốc, giấy tờ), ghi trong visualDescription một dòng [ẢNH THẬT: <cái cần tìm> — <vì sao phải là ảnh thật>] (hoặc [ẢNH THẬT (tách nền): <đồ vật> — …] cho đồ vật), kể cả khi kịch bản không ghi dấu. Không ghi cho nhân vật hay tình huống tưởng tượng/giả định của câu chuyện, cũng không cho minh hoạ chung chung.\n" +
  '- characters: danh sách NHÂN VẬT (người/con vật có vai trò riêng trong câu chuyện) xuất hiện trong cảnh này, mỗi người gồm `name` (tên/định danh ngắn gọn) và `action` (hành động/cử chỉ cụ thể họ đang làm trong cảnh, ngắn gọn). Dùng ĐÚNG MỘT tên nhất quán cho cùng một nhân vật xuyên suốt toàn bộ kịch bản (không đổi cách gọi giữa chừng, ví dụ không lúc gọi "Người dẫn chuyện" lúc gọi "MC") để đếm và gom nhóm chính xác được số nhân vật khác nhau trong cả video. Cảnh không có ai xuất hiện (chỉ cảnh vật/đồ vật/chữ) thì để mảng rỗng.\n' +
  NARRATION_RULE +
  "\n" +
  MUSIC_RULE +
  "\n" +
  "Ngoài ra liệt kê tài nguyên tổng thể cần chuẩn bị để quay/dựng (số cảnh quay, giọng đọc cần, nhạc nền, hình ảnh/b-roll cần, ghi chú khác), và tóm tắt phong cách tổng thể (thể loại, các từ khoá phong cách, mô tả tone/giọng điệu) để có thể lưu lại dùng cho các video sau. Trả lời bằng cùng ngôn ngữ với kịch bản gốc.";

/**
 * A code video's breakdown (cinecode's story step, `CODE_SCENE_RULE` appended): scenes only — place, time, who and what,
 * the turn. No framing, camera or composition: the storyboard frames the shots, the painter composes the place.
 */
const DEFAULT_CODE_SYSTEM_PROMPT =
  "Bạn là trợ lý sản xuất video. Đọc kịch bản người dùng cung cấp, chia thành các phân cảnh hợp lý theo thứ tự. Mỗi cảnh gồm:\n" +
  "- content: nội dung/thoại/hành động diễn ra trong cảnh.\n" +
  "- visualDescription: chuyện xảy ra trên hình, như kể cho người chưa xem video: nơi đó có gì cần cho chuyện, ai ở đó (ngoại hình, trang phục khi cần), làm gì, cầm gì, cảm xúc, theo đúng thứ tự thời gian; vật sắp làm nên chuyện (điện thoại sắp rung, cánh cửa sắp mở) nói rõ nó đã nằm sẵn ở đâu trước khi nó làm nên chuyện; chữ trên một vật (màn hình, biển, giấy) ghi nguyên văn trong ngoặc kép.\n" +
  "- thời lượng ước tính tính bằng giây, vai trò trong mạch truyện (narrativeRole), có phải là cảnh cao trào/đáng chia sẻ nhất không (heroMoment).\n" +
  "Bước này CHỈ chia cảnh — KHÔNG chia shot, KHÔNG chọn cỡ khung, góc máy, chuyển động máy hay bố cục.\n" +
  "KHÔNG CẢNH CÂM CÓ CHỮ: cảnh hiện câu chữ để đọc (câu hỏi hook, tiêu đề mở đầu) thì `narration` của CHÍNH cảnh đó đọc đúng câu ấy. Cảnh mở đầu video luôn có lời đọc.\n" +
  '- characters: danh sách NHÂN VẬT (người/con vật có vai trò riêng trong câu chuyện) xuất hiện trong cảnh này, mỗi người gồm `name` (tên/định danh ngắn gọn) và `action` (hành động/cử chỉ cụ thể họ đang làm trong cảnh, ngắn gọn). Dùng ĐÚNG MỘT tên nhất quán cho cùng một nhân vật xuyên suốt toàn bộ kịch bản. Cảnh không có ai xuất hiện thì để mảng rỗng.\n' +
  NARRATION_RULE +
  "\n" +
  MUSIC_RULE +
  "\n" +
  "Ngoài ra liệt kê tài nguyên tổng thể (số cảnh, giọng đọc cần, nhạc nền, hình cần vẽ, ghi chú khác), và tóm tắt phong cách tổng thể (thể loại, các từ khoá phong cách, mô tả tone/giọng điệu). Trả lời bằng cùng ngôn ngữ với kịch bản gốc.";

const DEFAULT_FRAMES_HINT =
  "Ngoài kịch bản, bạn còn được cung cấp một số khung hình (ảnh tĩnh) lấy đều theo thời gian từ chính video gốc, theo đúng thứ tự thời gian, ở độ phân giải cao — hãy nhìn kỹ từng khung hình (màu sắc, ánh sáng, nhân vật, chữ/overlay xuất hiện trong ảnh, bối cảnh, chi tiết nền) để viết visualDescription chính xác và cụ thể, thay vì chỉ đoán từ chữ. Đặc biệt chú ý ĐỌC KỸ mọi chữ/số nhỏ xuất hiện trong khung hình (tin nhắn, đồng hồ, mốc thời gian, chỉ số, tên hiển thị...) — khoảng cách thời gian hoặc con số cụ thể giữa các khung hình thường chính là điểm nhấn của video (ví dụ: 2 mốc giờ trong một đoạn chat cách nhau rất ngắn cho thấy nhân vật di chuyển/phản hồi nhanh bất thường), đừng bỏ qua chi tiết này. Khung hình có thể không khớp chính xác từng phân cảnh vì được lấy mẫu đều theo thời gian (không theo điểm cắt cảnh thật). Nếu một khung hình có nội dung/phong cách hình ảnh khác hẳn các khung hình xung quanh (ví dụ chuyển sang một đoạn clip/thể loại khác hẳn), đừng vội kết luận đó là lỗi chèn nhầm — trước tiên hãy xét xem nó có thể là một ẩn dụ/so sánh có chủ đích hay không (ví dụ: một cảnh chèn hay hình minh hoạ để ví von — như hình vận động viên tốc độ cho một hành động rất nhanh), dựa trên mạch truyện và các chi tiết thời gian/số liệu đã đọc được. Chỉ ghi nhận là bất thường/không liên quan khi thực sự không tìm ra được mối liên hệ hợp lý nào.";

export const analyzeScriptTask = defineTask<
  AnalyzeScriptInput,
  ScriptAnalyzeResult
>({
  key: "script.analyze",
  module: "script",
  group: "analyze",
  label: {
    en: "Analyze script into scenes",
    vi: "Phân tích kịch bản thành cảnh",
  },
  description: {
    en: "Splits the script into scenes with visuals, timing, framing and required assets, and summarizes the overall style.",
    vi: "Chia kịch bản thành các cảnh kèm mô tả hình ảnh, thời lượng, cỡ cảnh, tài nguyên cần có, và tóm tắt phong cách tổng thể.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Main instructions", vi: "Hướng dẫn chính" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
    {
      key: "systemCode",
      label: { en: "Main instructions (code video)", vi: "Hướng dẫn chính (video code)" },
      description: {
        en: "A code video's breakdown: places, times, who and what — framing and camera are the storyboard's.",
        vi: "Phân tích cảnh của video code: nơi chốn, giờ, ai làm gì — cỡ khung và máy là việc của Storyboard.",
      },
      default: DEFAULT_CODE_SYSTEM_PROMPT,
    },
    {
      key: "framesHint",
      label: {
        en: "Extra instructions when frames are attached",
        vi: "Hướng dẫn thêm khi có khung hình",
      },
      description: {
        en: "Appended only when the script comes with frames sampled from the source video.",
        vi: "Chỉ được thêm vào khi kịch bản có kèm khung hình lấy từ video gốc.",
      },
      default: DEFAULT_FRAMES_HINT,
    },
  ],

  async run(input, ctx) {
    const provider = providerFor(ctx, input.provider);
    const hasFrames = input.frames.length > 0;
    const knownCharacters = input.knownCharacters?.trim();
    const knownObjects = input.knownObjects?.trim();
    const editingStyle = input.editingStyle?.trim();
    const code = input.videoFormat === "code";
    // How a director breaks a scene into shots (skill shot-design), read from its file each run — an image video's:
    // a code video's shots are cinecode's, at the storyboard.
    const shotRules = code ? "" : editSkillRules("breakdown");
    const system =
      promptOf(ctx, this, code ? "systemCode" : "system") +
      (shotRules
        ? `\n\nLUẬT CỦA SKILL CHIA CẢNH shot-design — bước này CHƯA lên shot: dùng các mục về shot để viết visualDescription đủ cho bước lên shot (câu "Người xem cần thấy: …" đầu tiên, hành động thành các bước mở đầu – diễn biến – kết thúc, bộ phận và đồ vật mang hành động, vị thế giữa các nhân vật):\n${shotRules}`
        : "") +
      buildContext(input.context ?? {}) +
      (hasFrames ? `\n\n${promptOf(ctx, this, "framesHint")}` : "") +
      (knownCharacters
        ? `\n\nDanh sách nhân vật đã chốt trước cho toàn bộ kịch bản (đoạn bạn đang phân tích chỉ là MỘT PHẦN của kịch bản dài hơn):\n${knownCharacters}\n` +
          "Với mỗi nhân vật xuất hiện trong đoạn này, nếu khớp một nhân vật trong danh sách trên thì PHẢI dùng ĐÚNG tên đã cho (không tự đổi cách viết/viết tắt). Chỉ thêm nhân vật mới ngoài danh sách này nếu đoạn này thực sự có người/con vật khác không nằm trong danh sách."
        : "") +
      (knownObjects
        ? `\n\nDanh sách vật phẩm/đồ vật đặc thù đã chốt trước cho toàn bộ kịch bản:\n${knownObjects}\n` +
          "Nếu cảnh có một trong các vật phẩm trên, visualDescription PHẢI nhắc ĐÚNG tên vật phẩm đã cho (không tự đổi cách gọi), để nhận ra đây là cùng một vật phẩm xuyên suốt."
        : "") +
      (editingStyle && !code
        ? `\n\nPhong cách dựng/phân cảnh cố định (bắt buộc áp dụng khi chọn shotSize, cameraMovement, heroMoment và cách chia cảnh): ${editingStyle}`
        : "") +
      (input.videoGenre ? `\n\nThể loại video: ${input.videoGenre}.` : "") +
      (input.visualStyle && !code
        ? `\n\nPhong cách hình của video (do skill ảnh quyết định — lên shot và tài nguyên hợp với nó, nhưng mô tả tài nguyên vẫn chỉ nói nội dung):\n${input.visualStyle}`
        : "") +
      (input.frameRatio && !code
        ? `\n\nKhung hình của video: ${input.frameRatio} (${FRAME_SHAPE[input.frameRatio] ?? "ngang"}).`
        : "") +
      (code ? `\n\n${CODE_SCENE_RULE}` : "");

    const result = await provider.generateStructured<ScriptAnalyzeResult>({
      maxTokens: ANALYSIS_PASSAGE_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      system,
      text: input.scriptText,
      images: input.frames,
      effort: input.effort ?? "medium",
      schema: breakdownSchemaFor(input.videoFormat),
      schemaName: "script_analysis",
    });
    if (!result) {
      throw new Error(
        input.provider === "claude"
          ? "Claude không trả về nội dung phân tích hợp lệ."
          : "OpenAI không trả về nội dung phân tích.",
      );
    }
    return withAssetLayers({
      ...result,
      scenes: result.scenes.map((scene) => ({
        ...scene,
        requiredAssets: [],
        shots: [],
      })),
    });
  },
});
