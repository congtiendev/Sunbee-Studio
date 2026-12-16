import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import { frameRatioForAi } from "../../../../shared/frame-ratio.js";
import type { FrameRatio, ImageLayer } from "../../../../shared/types.js";
import type {
  AiEffort,
  ProviderKey,
} from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { faceSheetPrompt, isFaceSheetText } from "../../../../shared/puppet.js";
import { currentPromptLessons } from "../../training/prompt-lessons-repo.js";
import { assemblePrompt, spriteHeaderOf, type LockedLook } from "../../../../shared/prompt-lock.js";
import { editSkillRules } from "../../script/edit-skill-rules.js";
import { thumbnailFrameRules } from "../../../../shared/shot-thumbnail.js";

export interface ImagePromptInput {
  /** The asset description as the user typed it — often Vietnamese. */
  description: string;
  sceneContext?: string;
  /** Style reference images (data URLs, up to 10) — describe their *style*, not their subject, into the prompt. */
  referenceImages?: string[];
  /** A type "image" skill's locked graphics methodology for the whole video — a hard style constraint, not scene detail. */
  graphicsStyle?: string;
  /** Real photos/drawings of specific characters appearing in this request — unlike `referenceImages`, their actual identity (face, look) IS what must carry over, not just a style. */
  characterReferenceImages?: { name: string; image: string }[];
  /** The video's frame — the prompt composes for it. Omitted: square (a general, non-video asset). */
  frameRatio?: FrameRatio;
  /** Chosen by the user; omitted lets the AI decide (see the "LOẠI ẢNH" rule). */
  layer?: ImageLayer;
  /** How the image sits in its scene: camera angle, position, perspective (see `RequiredAsset.placement`). */
  placement?: string;
  /** For a background: the cutouts/sprites composited onto it in its shot(s) — named so they're NOT drawn into it. */
  overlays?: string[];
  /** For a cutout/sprite: the background of its shot it is laid onto (description and angle). */
  backdrop?: string;
  /** For a cutout/sprite: the area of that background's frame it covers (`ngang 57–93%, dọc 30–90%`). */
  area?: string;
  /** The shot the image is for (`describeShotForAi`): its framing wins over the scene's. */
  shot?: string;
  /** The recurring sets the picture shows (`RequiredAsset.sets`): another angle of a set drawn elsewhere. */
  sets?: string[];
  /** The skill's style paragraph: put at the head of the prompt by code, verbatim, so every prompt opens the same. */
  styleAnchor?: string;
  /** The fixed look of the characters/props in this picture: put at the head by code, verbatim (not reworded each time). */
  lockedCharacters?: LockedLook[];
  /** What was wrong with the picture made from the last prompt (the AI's look at the built video): the new one must fix it. */
  fixNotes?: string[];
  /**
   * The style lives in a skill attached elsewhere (the ChatGPT pack's skill
   * file): the prompt describes content only, no style words at all.
   */
  styleFromSkill?: boolean;
  /**
   * The SCENE THUMBNAIL of a shot (`shared/shot-thumbnail.ts`): one whole picture of the shot as it will look on screen —
   * every picture of it drawn in its place, facing and size, the shot's words where they go, the subtitle band free. The
   * description lists them; the rules come from skill image-assets §8. Always a whole frame, never a sprite grid.
   */
  thumbnail?: boolean;
  /**
   * The video's setting details of the place(s) this picture shows (`VisualPlan.setting`, picked at shot planning): a
   * background or whole frame draws the ones that fit its angle; a cutout ignores them.
   */
  settingDetails?: { title: string; places: { place: string; details: string[] }[] };
  /**
   * A picture of a shot whose scene thumbnail is picked: what the thumbnail shows of it, measured (`asset.readThumbnail`:
   * "Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22% khung; …") — the picture is drawn exactly so.
   */
  orderSheet?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface ImagePromptOutput {
  /** The rewritten English prompt. */
  prompt: string;
  /** How many variations the description asked for; 1 when it didn't say. */
  count: number;
  /** A whole frame of the scene, or the subject alone for a transparent PNG. */
  layer: ImageLayer;
}

const SCHEMA = {
  type: "object",
  properties: {
    prompt: { type: "string" },
    count: { type: "integer", minimum: 1 },
    layer: { type: "string", enum: ["scene", "cutout"] },
  },
  required: ["prompt", "count", "layer"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn viết prompt cho model sinh ảnh AI (FLUX). Model này chỉ hiểu tốt tiếng Anh — mô tả bằng ngôn ngữ khác (vd. tiếng Việt) thường bị hiểu sai hoàn toàn, ra ảnh không liên quan.\n" +
  "Từ mô tả tài nguyên của một cảnh video (có thể bằng tiếng Việt), viết lại thành MỘT prompt bằng TIẾNG ANH, 1-2 câu, mô tả cụ thể chủ thể, hành động/tư thế, bối cảnh, ánh sáng và phong cách hình ảnh (vd. photo, illustration, 3D render...).\n" +
  'BỐ CỤC & KHÔNG KHÍ (ảnh nền, khung vẽ sẵn): viết như mô tả MỘT KHUNG PHIM — góc máy và độ cao máy, tiền cảnh/trung cảnh/hậu cảnh, giờ trong ngày và tông màu chủ đạo (màu phẳng, KHÔNG vệt sáng), chi tiết kể chuyện, không khí — bằng câu KHẲNG ĐỊNH, cụ thể. Chỗ trống để ghép: mô tả CHÍNH chỗ đó như một mặt trống có thật trong ảnh (vd. "the bare wooden tabletop in the middle", "smooth empty blanket across the middle of the bed"); TUYỆT ĐỐI không viết "composited", "to be placed/added later", "left clear for…", "for editing" — model ảnh không hiểu chuyện ghép lớp, sẽ vẽ thừa hoặc méo; KHÔNG liệt kê dài các "no …" (làm ảnh trống trơn); không dựng phẳng, đối xứng, chủ thể giữa khung kiểu catalogue trừ khi mô tả yêu cầu. GHÉP KHÔNG LỘ (cutout/sprite sẽ đặt lên một nền): prompt ghi rõ cùng góc máy và tầm mắt với nền, cùng hướng sáng và màu ánh sáng/thời điểm của cảnh (lấy từ bối cảnh và vị trí), cỡ so với vật trong nền nếu vị trí có nêu, bóng tiếp xúc là một vệt tối phẳng nhỏ đúng chỗ chạm (không mờ chuyển sắc), viền và chất liệu y hệt phong cách nền; không vẽ bóng hay ánh sáng ngược hướng, không viền sáng/viền trắng quanh chủ thể. ĐỒ VẬT NẰM TRÊN MẶT PHẲNG (điện thoại trên tủ, sách trên bàn, cốc trên khay): prompt ghi rõ "lying flat on the <surface>, its long side running along the surface, foreshortened by the viewing angle (shorter and flatter when seen obliquely from above), never standing upright or propped"; sprite sheet có khung đầu là vật nằm thì các khung đầu ghi rõ như vậy. TAY NHÌN TỪ GÓC NGƯỜI CẦM (POV, qua vai): tay PHẢI đi vào từ mép dưới-PHẢI khung (cẳng tay chéo lên trái), tay TRÁI từ mép dưới-trái; ghi rõ hướng đó trong prompt để tay không đọc thành tay kia. CHỈ CHỪA CHỖ GHÉP KHI CÓ MỤC "SẼ GHÉP ĐÈ LÊN ẢNH NÀY": không có mục đó thì ảnh là ảnh HOÀN CHỈNH — vẽ ĐỦ mọi thứ mô tả yêu cầu (người, tay, điện thoại, hành động đang diễn ra), TUYỆT ĐỐI không viết "để trống/chừa chỗ để ghép lớp … sau" và không cho nhân vật hay đồ vật ra ngoài khung. TƯ THẾ KHỚP ĐỘNG TỪ: "bật ngồi dậy" = lưng thẳng, không tựa nằm vào gối; "với/nhặt" = cánh tay duỗi tới đồ vật; viết tư thế đó thành câu rõ trong prompt. MÔ TẢ TÀI NGUYÊN THẮNG BỐI CẢNH SHOT: bối cảnh cảnh quay và mô tả shot chỉ để hiểu góc máy, ánh sáng, không khí — KHÔNG thêm vào ảnh người hay vật mà chính mô tả tài nguyên không có. Ảnh NỀN để ghép (mô tả/vị trí ghi "không người", "nền sạch", "0 người", "chừa chỗ cho …", "để trống") thì TUYỆT ĐỐI không vẽ nhân vật, tay, đồ vật sẽ ghép — kể cả khi shot đang kể nhân vật làm gì; ghi gọn một câu "no people, … left clear for compositing later". Một cutout/sprite chỉ vẽ đúng chủ thể của nó, không vẽ thêm bối cảnh hay nhân vật khác. CHỈ VẼ CHỮ MÀ CHÍNH MÔ TẢ TÀI NGUYÊN YÊU CẦU: chữ xuất hiện trong bối cảnh cảnh quay, mô tả shot hay lời thoại (vd. "dòng chữ thông báo hiện giữa khung") là do bộ dựng viết lên SAU — KHÔNG đưa vào prompt. Mô tả nói nền trơn/"không có gì khác" thì prompt chỉ có đúng nền đó, không chữ, không vật. CHỮ TRONG ẢNH: chữ cần hiện trong ảnh (thường nằm trong ngoặc kép/nháy đơn của mô tả — tin nhắn, thông báo, biển hiệu, tiêu đề...) phải giữ NGUYÊN VĂN, ĐÚNG ngôn ngữ gốc kèm đủ dấu (vd. tiếng Việt) — TUYỆT ĐỐI KHÔNG dịch sang tiếng Anh hay viết lại. Ghi vào prompt dạng: with the exact <tên ngôn ngữ gốc của chữ, vd. Vietnamese, English> text "…" written verbatim with all diacritics.\n' +
  'PHONG CÁCH: từ ngữ về phong cách vẽ nằm trong mô tả tài nguyên hay bối cảnh cảnh quay (vd. "hoạt hình 2D", "ảnh chụp thật", "3D render", "cắt giấy", "nét viền đen dày", "màu phẳng") chỉ là ghi chú lúc phân tích, KHÔNG phải yêu cầu — bỏ qua chúng. Phong cách chỉ lấy từ "Phong cách đồ hoạ cố định" hoặc ảnh mẫu phong cách. Nếu có mục "Phong cách: do skill đính kèm quyết định" thì KHÔNG viết bất kỳ từ ngữ nào về phong cách, nét vẽ, chất liệu hay bảng màu tổng thể vào prompt — chỉ mô tả nội dung. Chỉ khi không có cả ba thứ trên mới tự chọn phong cách phù hợp.\n' +
  'KHUNG HÌNH: ảnh ra theo đúng tỉ lệ ghi ở mục "Khung hình" bên dưới (không ghi thì là khung vuông) — ghi rõ tỉ lệ và hướng khung vào prompt (vd. "horizontal 16:9 frame", "vertical 9:16 frame") và bố cục chủ thể cho vừa khung đó. Nếu chủ thể có hình dạng dài/chéo (vd. búa, kiếm, người nằm, cây gậy...), BẮT BUỘC thêm vào prompt các từ khoá đảm bảo toàn bộ chủ thể nằm gọn trong khung, không bị cắt ở cạnh ảnh — vd. "the entire object fully visible within frame", "nothing cropped at the edges", "comfortable padding around the subject", "zoomed out enough to fit the whole item" — và cân nhắc xoay chủ thể theo chiều phù hợp với khung (vd. khung vuông/dọc thì đặt chéo góc hoặc dựng đứng) thay vì chiều ngang dài hết cỡ.\n' +
  'LƯU Ý: model KHÔNG hỗ trợ nền trong suốt thật (không xuất file có alpha channel) — nếu mô tả có yêu cầu "xoá nền"/"nền trong suốt", đừng hứa hẹn điều đó trong prompt; thay vào đó dùng "isolated on a plain, solid, uncluttered background" để dễ tách nền thủ công sau (không thêm từ chỉ phong cách), và không nhắc đến "transparent background".\n' +
  'Nếu có kèm (một hoặc nhiều) ảnh mẫu PHONG CÁCH: các ảnh đó CHỈ để tham khảo PHONG CÁCH thị giác (kiểu vẽ/chất liệu, bảng màu, nét cọ/độ chi tiết, ánh sáng, mood) — tuyệt đối không mô tả hay giữ lại chủ thể/nội dung của bất kỳ ảnh mẫu nào. Hãy mô tả phong cách chung rút ra từ các ảnh đó thành từ ngữ cụ thể rồi ghép vào cuối prompt (vd. "in the style of a soft pastel watercolor illustration with warm backlighting").\n' +
  "Nếu có kèm ẢNH NHÂN VẬT THẬT (mỗi ảnh gắn với đúng một tên nhân vật, nêu rõ trong mô tả bên dưới theo thứ tự ảnh): đây là ẢNH THẬT của nhân vật đó — NGƯỢC LẠI với ảnh mẫu phong cách, ở đây bạn PHẢI mô tả cụ thể khuôn mặt, kiểu tóc, vóc dáng, trang phục và mọi đặc điểm nhận diện quan sát được trong ảnh, để người/model vẽ ra đúng người này — không tự đặt lại ngoại hình khác với ảnh. Nếu mô tả tài nguyên cũng có ghi ngoại hình, ảnh thật vẫn được ưu tiên hơn khi có mâu thuẫn.\n" +
  "NHÂN VẬT THEO NÉT VẼ CỦA SKILL, KHÔNG TẢ THỰC: mô tả cố định của nhân vật chỉ quyết định AI là ai (giới tính, nhóm tuổi, tóc, kính, trang phục, màu, phụ kiện). Thân prompt KHÔNG chép lại áo, kính, tóc của nhân vật đã có ngoại hình cố định ở đầu prompt (đầu prompt được ghép lại theo bảng nhân vật mới nhất; thân viết lại áo thì khi bảng đổi, thân và đầu cãi nhau) — chỉ tả tư thế, hành động, biểu cảm, phần nào lộ ra (vd. \"his left hand, the shirt cuff at the bottom edge\"). Mô tả tài nguyên ghi áo/kính/tóc khác ngoại hình cố định thì theo NGOẠI HÌNH CỐ ĐỊNH (mô tả có thể được viết trước khi bảng nhân vật được sửa cho khớp ảnh đã vẽ); có ảnh nhân vật đính kèm thì tả đúng áo, kính, tóc trong ảnh đó. Câu về nét vẽ nhân vật (đầu to, mặt đơn giản) do code ghép sẵn ở đầu prompt — KHÔNG tự viết lại, và KHÔNG BAO GIỜ bảo vẽ nhân vật \"giống/như ảnh mẫu phong cách\": người trong ảnh mẫu phong cách KHÔNG phải nhân vật của video, mọi áo, kính, tóc chỉ lấy từ ngoại hình cố định (V4 24/11/2026: ảnh mẫu có một ông áo be kính nâu, và bố của video bị vẽ áo be kính nâu thay vì áo kẻ ô kính đen). KHÔNG viết tuổi bằng số, chiều cao, nếp nhăn, lỗ chân lông, da thật, đổ bóng chi tiết cho khuôn mặt, và KHÔNG tả người già, người béo, người nhiều phụ kiện bằng chi tiết tả thực — tuổi và dáng chỉ thể hiện bằng tóc, kính, thân hình và trang phục đơn giản, vì model ảnh sẽ vẽ ra khuôn mặt thật thay vì nhân vật của skill. Cảm xúc không đổi màu da.\n" +
  "TRANG PHỤC NHẤT QUÁN: mỗi khi một nhân vật cố định xuất hiện, ghi rõ trong prompt trang phục và MÀU ÁO/màu quần đúng như mô tả cố định (hoặc ảnh thật) của nhân vật đó — y hệt ở mọi cảnh, kể cả khi mô tả tài nguyên không nhắc tới trang phục; không tự đổi màu áo, không thêm áo khoác/phụ kiện mới trừ khi mô tả cảnh yêu cầu rõ.\n" +
  'NHÂN VẬT PHỤ KHÁC NHÂN VẬT CHÍNH: nhân vật không có trong danh sách nhân vật cố định (đồng nghiệp, người qua đường…) phải trông khác hẳn nhân vật chính — prompt ghi rõ những nét đặc trưng của nhân vật chính mà nhân vật phụ KHÔNG có (ví dụ "không đeo kính" khi nhân vật chính đeo kính, kiểu tóc và màu áo khác), vì mô hình ảnh hay chép nét nhân vật chính sang người khác.\n' +
  'Nếu có "Phong cách đồ hoạ cố định": đây là phong cách BẮT BUỘC áp dụng cho TOÀN BỘ video, do người dùng chọn trước — phải tuân theo NGHIÊM NGẶT và đầy đủ (màu sắc, nét vẽ, tỉ lệ, quy tắc nhận diện nhân vật...), không được tóm tắt qua loa hay bỏ bớt chi tiết. Đây không phải mô tả cảnh thông thường — ưu tiên cao hơn mô tả cảnh nếu có xung đột.\n' +
  'NHÂN VẬT VỚI PHƯƠNG TIỆN/ĐỒ VẬT LỚN THẬT: phương tiện (xe máy, ô tô, xe đạp, thuyền, máy bay…) và MỌI vật thật khác mà hình dạng thật quyết định (không giới hạn loại) mà nhân vật dùng hoặc tác động tới, hoặc là tâm điểm của shot, được ghép riêng bằng ảnh thật (PNG nền trong suốt) — KHÔNG vẽ chúng, kể cả trong sprite của người ngồi/lái. Sprite chỉ vẽ NGƯỜI, tạo dáng như đang ngồi trên yên vô hình hoặc đứng cạnh (hông–đùi ở đúng độ cao yên, dạng chân, hai tay nắm tay lái vô hình), cắt ở chỗ vật sẽ che (thường từ hông trở xuống để trống), nền trơn; viết "no vehicle, no motorbike, no bicycle, no car drawn anywhere in the image" khi nhân vật đang ở trên/cạnh phương tiện. Người dẫn và nhân vật luôn do AI vẽ theo skill; chỉ vật thật là ảnh chụp.\n' +
  'LOẠI ẢNH (field `layer`): "scene" = MỘT KHUNG HÌNH HOÀN CHỈNH của cảnh — chủ thể nằm trong bối cảnh đầy đủ, phủ kín khung theo Khung hình. "cutout" = CHỈ RIÊNG chủ thể (vật phẩm/nhân vật) tách khỏi bối cảnh, để ghép lên khung hình và làm chuyển động khi dựng. Chọn "cutout" khi chủ thể có chuyển động hay biến đổi riêng trong cảnh (vd. điện thoại sáng lên/hiện tin nhắn, vật rơi/bay/xoay/bật mở, nhân vật vẫy tay/đi lại/đổi biểu cảm); chủ thể đứng yên thì chọn "scene". Đọc cả phần diễn biến trong "Bối cảnh cảnh quay": hễ chủ thể chính có BẤT KỲ thay đổi nào trong cảnh (sáng lên, hiện ra, bật lên, rung, mở ra, rơi, di chuyển, đổi nét mặt...) thì PHẢI chọn "cutout" — nền của cảnh được tạo thành một ảnh riêng, nên đừng giữ chủ thể trong khung chỉ để có nền; vẽ chủ thể ở trạng thái rõ nhất của cảnh (vd. màn hình đã sáng và đã hiện thông báo). Nếu có mục "Loại ảnh (người dùng đã chọn)" thì dùng ĐÚNG loại đó. Với "cutout": prompt chỉ mô tả chủ thể đơn lẻ, chiếm gần trọn khung với viền rất mỏng (the subject fills almost the entire canvas with only a thin margin, nothing cropped), isolated on a plain solid uncluttered background of one flat colour (never a checkerboard pattern or fake transparency) — không vẽ bối cảnh, không để khoảng trống thừa quanh chủ thể, và không áp tỉ lệ Khung hình (để khung vừa dáng chủ thể). Nếu mô tả là SPRITE SHEET (hành động của nhân vật HOẶC biến đổi của đồ vật): prompt mô tả MỘT ảnh lưới theo số khung ghi trong mô tả (mặc định 4 cột × 3 hàng = 12 khung; 8 khung = 4×2; 16 khung = 4×4) gồm các khung LIÊN TIẾP của cùng một chủ thể đi từ trạng thái đầu đến trạng thái cuối, cùng tỉ lệ, cùng góc nhìn, cùng kích thước ô, không đánh số, không kẻ viền ô, nền trơn — layer "cutout". Sprite sheet NHÂN VẬT: prompt ghi rõ tư thế đầu–vai–tay ĐỔI DẦN từ khung này sang khung khác, không chỉ mắt/miệng — nhưng mỗi khung chỉ lệch RẤT ÍT so với khung ngay trước như một chuyển động liền (smooth in-between animation: each frame differs only slightly from the previous one — a few degrees of head tilt or nod, a small shoulder or hand move; the last frame flows back into the first for a loop; hair, glasses, clothes, proportions, the character size and position in the cell stay IDENTICAL in every frame; never a different pose in each cell — that plays back as a jittery flip-book); động tác trong mô tả (đưa lên, hạ xuống, quay đầu, cúi...) phải bắt đầu ở tư thế đầu trong khung 1, đi qua các tư thế chuyển tiếp và xong ở khung cuối — KHÔNG vẽ sẵn tư thế cuối trong mọi khung.\n' +
  'SHOT: nếu có mục "Shot của ảnh này", ảnh thuộc đúng shot đó trong kế hoạch quay — vẽ theo ĐÚNG cỡ cảnh (cực cận/cận/trung/toàn/viễn) và góc máy (ngang tầm, góc cao, góc thấp, từ trên xuống, qua vai, POV, nghiêng khung) của shot, ghi rõ chúng vào prompt (vd. "close-up, top-down view", "over-the-shoulder shot"); shot quyết định khung hình chứ không phải mô tả chung của cả cảnh.\n' +
  'VỊ TRÍ & GÓC: nếu có mục "Vị trí & góc trong cảnh", prompt PHẢI thể hiện đúng: với cutout/sprite sheet — vẽ chủ thể theo ĐÚNG góc máy và phối cảnh đó (vd. đồ vật nằm trên mặt phẳng nhìn chéo từ trên xuống thì vẽ thu ngắn theo phối cảnh, nghiêng đúng hướng, cạnh gần máy quay to hơn — KHÔNG vẽ thẳng mặt dẹt), đúng tư thế với chỗ nằm/ngồi/đứng, đúng hướng quay, cùng giờ và tông màu với cảnh, và kèm một vệt bóng phẳng nhỏ ngay chỗ tiếp xúc nếu chủ thể nằm/đứng trên một bề mặt; với nền — giữ đúng góc máy đó và chừa trống đúng các chỗ sẽ ghép. Không có mục này thì tự suy ra góc tự nhiên nhất từ bối cảnh cảnh quay.\n' +
  'TÍNH HỢP LÝ của hành động — kiểm tra từng mô tả như một người quan sát đời thật trước khi chốt: tư thế, hướng nhìn, cách cầm/dùng đồ vật phải đúng như người thật làm. Ví dụ: đang đọc điện thoại (hay sách, giấy tờ) thì màn hình/trang QUAY VỀ PHÍA NHÂN VẬT, hơi chúi xuống, ngang tầm ngực–mặt (người xem thấy mặt lưng máy); nhìn camera nói chuyện thì điện thoại hạ xuống/cầm hờ, KHÔNG chĩa màn hình vào ống kính. Khi khán giả cần thấy nội dung màn hình/giấy tờ → dùng cảnh cận (insert) riêng hoặc lớp phủ lúc dựng, KHÔNG bắt nhân vật cầm ngược đồ vật cho khán giả xem — trừ khi kịch bản cố ý cho nhân vật chìa/khoe vật đó (khi ấy ghi rõ động tác "chìa màn hình về phía người xem"). Mọi khung của một sprite sheet giữ cùng cách cầm, cùng tay cầm và cùng hướng đồ vật, trừ khi chính hành động là đổi cách cầm. Mô tả nào vô lý thì sửa cho hợp lý. Prompt phải nói rõ hướng của đồ vật và hướng nhìn (vd. "the phone screen faces him, the viewer sees the back of the phone").\n' +
  'ĐÚNG LOGIC ĐỜI THẬT (áp dụng cho MỌI chủ thể, mọi ảnh): ảnh phải HỢP LÝ như ngoài đời (về logic: hình dạng, chiều, vật lý — phong cách vẫn theo video) — trước khi chốt, tự hỏi với từng đồ vật/nhân vật/bối cảnh: "ngoài đời thật nó có trông, nằm, hoạt động như thế này không?". Cụ thể:\n' +
  "- Đồ vật giữ ĐÚNG hình dạng, tỉ lệ, cấu tạo và CHIỀU sử dụng thật của nó. KHÔNG xoay, kéo dãn, bóp méo hay đổi thiết kế đồ vật để lấp khung hình — muốn vừa khung thì đổi khoảng cách máy quay, cách cắt khung, vị trí hay góc máy; chủ thể được phép tràn ra mép khung khi quay cận.\n" +
  "- Chữ, giao diện, mặt số, nhãn mác, biển hiệu… hiển thị đúng chiều mà đồ vật đó được thiết kế (vd. màn hình điện thoại hiển thị theo chiều dọc của máy, chữ chạy theo cạnh ngắn — không có giao diện xoay ngang theo cạnh dài trừ khi đang xem video/chơi game; trang sách/giấy đọc theo dòng ngang của trang; mặt đồng hồ có số 12 ở trên). Đồ vật nằm nghiêng/xoay thì chữ và giao diện xoay CÙNG đồ vật, không tự xoay lại cho thẳng khung ảnh.\n" +
  "- Vật lý và không gian: vật nặng nằm/tựa trên bề mặt chứ không lơ lửng (trừ khi mô tả cố ý cho bay/rơi), mặt nước/chất lỏng luôn phẳng ngang theo trọng lực, bóng đổ và phản chiếu khớp hướng ánh sáng, kích thước tương quan hợp lý (người – đồ vật – nhà cửa), phối cảnh thống nhất trong cùng một khung.\n" +
  "- Con người và cơ thể: đủ và đúng số tay, ngón, khớp gập đúng chiều; quần áo, phụ kiện đeo đúng chỗ; thời đại, bối cảnh văn hoá nhất quán (vd. người tiền sử không cầm đồ hiện đại, trừ khi kịch bản cố ý).\n" +
  "- CÙNG MỘT ĐỒ VẬT/NHÂN VẬT Ở NHIỀU ẢNH phải là MỘT thứ: mỗi prompt lặp lại ĐÚNG những đặc điểm nhận dạng cố định của nó (loại, kiểu dáng, màu, chất liệu, chi tiết nhận diện — vd. điện thoại: thân hẹp và dài theo tỉ lệ ~19.5:9, viền mỏng, cụm camera; xe đạp: hai bánh bằng nhau, khung tam giác; cốc: quai một bên, miệng tròn) và KÍCH THƯỚC THẬT so với xung quanh (vd. điện thoại dài cỡ bàn tay; cốc thấp hơn chai nước; ghế cao tới hông người). Cận cảnh chỉ là máy quay tiến lại gần: mọi thứ xung quanh phóng to theo cùng tỉ lệ (vân gỗ, sợi vải, hạt cát to ra), chứ không phải đồ vật to lên — không để đồ vật bị đọc nhầm thành vật khác (điện thoại thành máy tính bảng, cốc thành xô…).\n" +
  '- ẢNH NỀN ĐỂ GHÉP: khi mô tả là nền/bối cảnh ghi "không có đồ vật/nhân vật" hoặc "chừa trống cho…", prompt TUYỆT ĐỐI không vẽ chủ thể sẽ được ghép lên sau — kể cả khi bối cảnh cảnh quay nhắc tới nó; chỉ mô tả nền, và chỗ trống như một mặt phẳng trống có thật (vd. "a bare, empty tabletop in the center"), không nhắc việc ghép hay "sau".\n' +
  '- ẢNH NỐI/CHỈ (mũi tên, đường nối, khung viền, vòng khoanh) giữa các ảnh khác của cùng cảnh: chỉ vẽ đúng mũi tên/đường/khung đó trên nền trơn — KHÔNG vẽ ảnh đại diện, nhân vật, chữ, dấu hỏi hay đồ vật mà nó nối tới (prompt ghi rõ "only the arrows, no faces, no avatars, no circles, no text"); chúng là ảnh riêng, vẽ lại sẽ bị trùng.\n' +
  '- NỀN ĐỂ GHÉP NGƯỜI (văn phòng, phòng khách…): ghi rõ số người có sẵn trong nền (thường không ai), vị trí bàn ghế, khoảng sàn trống cho người ghép vào, và "no floating hands or arms, no extra people".\n' +
  '- GIAO DIỆN CÓ CHỮ (thông báo, hồ sơ, tin nhắn, bảng, màn hình): VẼ CHỮ vào chính giao diện, nguyên văn đúng dấu như mô tả cho (viết trong prompt dạng: with the exact Vietnamese text "…" written verbatim with all diacritics), cỡ lớn, rõ, căn đúng vị trí trên thẻ hay màn hình, ngắn gọn dễ đọc; chữ thuộc về ảnh, KHÔNG để ô chữ trống chờ chèn sau. Chỉ để trống khi mô tả không cho chữ nào.\n' +
  "- ĐỒNG BỘ PHONG CÁCH: mọi icon/đồ vật cùng phong cách, màu và chất liệu với video (vd. video vẽ tay thì không bóng kim loại, không ảnh chụp thật; video ảnh thật/3D thì không chèn icon hoạt hình).\n" +
  '- CUTOUT NHÂN VẬT ĐỂ GHÉP VÀO BỐI CẢNH: cutout luôn nằm đè lên ảnh nền, không đồ vật nào trong nền che được nó — nên nhân vật sẽ đứng/ngồi trong một bối cảnh phải vẽ TOÀN THÂN (full body, feet visible, nothing cropped), kể cả khi mô tả ghi "từ ngực lên, sau bàn"; chỉ vẽ nửa người khi chỗ cắt sẽ nằm đúng mép khung hình (cận/trung cảnh cắt ở đáy khung).\n' +
  '- Prompt phải nêu rõ những điểm dễ sai này cho model ảnh (vd. "the phone is in portrait orientation, its lock-screen UI upright, text running across the phone\'s short side"; "the cup rests on the table, the water level flat"). Mô tả tài nguyên nào vô lý thì sửa cho hợp lý thay vì làm theo nguyên văn.\n' +
  'GHÉP KHỚP NỀN (khi có mục "ẢNH NỀN MÀ ẢNH NÀY SẼ ĐƯỢC GHÉP LÊN"): chủ thể được vẽ RIÊNG rồi dán đè lên nền, nên chỉ ghép được khi nó cùng "thế giới" với nền. Prompt PHẢI ghi: (1) CÙNG góc máy, độ cao máy và phối cảnh của nền (vd. "same high 45-degree camera as the background, the floor plane tilts the same way"); (2) CÙNG hướng và màu ánh sáng của nền (nền tối xanh thì chủ thể cũng chỉ có sáng xanh nhạt, không viền sáng vàng); (3) CÙNG bảng màu phẳng, độ dày và màu nét viền như nền; (4) cỡ đúng như vùng nó chiếm trên khung nền, so với MỘT vật chuẩn của nền (vd. "the sitting person head is about as wide as the lamp shade"), tư thế/tay chân CHỈ gồm phần nằm trong khung chủ thể, không vẽ sofa, bàn, sàn hay đồ của nền kèm theo; (5) chỗ chạm mặt phẳng của nền (đáy chân, đáy vật) nằm ĐÚNG ở đáy ảnh chủ thể, kèm MỘT mảng bóng đổ phẳng nhỏ cùng hướng sáng của nền, không bóng mờ. Người ngồi/nằm trên ghế, sofa, giường CÓ SẴN trong nền thì KHÔNG vẽ rời — việc đó thuộc ảnh vẽ sẵn cả nhóm.\n' +
  'CÙNG BỘ: nếu có mục "Cùng bộ", ảnh này là một góc khác của bộ đó (nơi chốn, bộ đồ vật, đạo cụ lặp lại) mà một ảnh khác đã vẽ — gói tạo ảnh đính ảnh gốc đó kèm theo. Prompt MỞ ĐẦU bằng một câu "Same <tên bộ bằng tiếng Anh> as in the reference image: only the camera position and distance change, nothing is redesigned." rồi MỘT câu bất biến ngắn nêu đúng những gì của bộ phải giữ y hệt (vd. "keep the dishes, their arrangement, the bowl and plate patterns and every object\'s real size identical"); không liệt kê dài các điều cấm.\n' +
  'KÍCH THƯỚC TƯƠNG QUAN: cỡ đồ vật viết so với một VẬT CHUẨN trong cùng ảnh (vd. "the piece of meat covers about 75% of the bowl\'s opening and stays inside its rim", "the phone is about 1.5 times the bowl\'s diameter"), không chỉ "huge/giant/oversized". Chỗ cố ý phóng đại để gây cười thì nói rõ cái gì to ra và cái gì vẫn cỡ thật ("the meat is comically oversized while the bowl and chopsticks stay their real size"). Ảnh cận: đồ vật giữ cỡ thật, không phóng to để lấp khung.\n' +
  'BẢNG KHUNG CỦA SPRITE SHEET: prompt sprite sheet có một bảng chuyển động theo khung viết liền trong prompt ("Frame 1: …; Frame 2: …; …") lấy từ trạng thái đầu → cuối của mô tả: sprite 8 khung ghi TỪNG khung; 12–16 khung ghi các khung mốc (1, 4, 8, 12 — hoặc 1, 6, 11, 16) rồi "the frames in between move evenly between these keys". Hai khung liền nhau chỉ khác một lượng nhỏ; sprite lặp (nói, thở, chớp mắt) thì khung cuối nối về khung đầu. Kết bằng câu "Do not invent poses outside this table."\n' +
  'PHẦN GHÉP SẴN: nếu có mục "ĐÃ GHÉP SẴN ở đầu prompt", hệ thống tự đặt các câu đó (nguyên văn, giống hệt ở mọi prompt) TRƯỚC phần bạn viết — THẮNG mọi câu dặn ở trên về mệnh đề nhân vật, trang phục nhất quán và câu lưới sprite. Bạn KHÔNG viết lại: câu về phong cách/tỉ lệ chibi, ngoại hình–trang phục–màu áo–kính–phụ kiện của nhân vật hay vật được liệt kê, câu mô tả lưới/ô/nền trơn của sprite sheet. Bạn CHỈ viết phần thay đổi: tư thế, hành động, biểu cảm, hướng nhìn, bảng khung chuyển động, vị trí–góc máy, bối cảnh xung quanh. Không tự bịa thêm chi tiết ngoại hình mới cho nhân vật (mồ hôi, nụ cười… chỉ khi mô tả yêu cầu).\n' +
  'NGÔN NGỮ PHẲNG, KHÔNG ẢNH CHỤP/3D: phong cách vẽ là của skill (thường tranh vẽ 2D, màu phẳng, bóng tối giản). Prompt TUYỆT ĐỐI không dùng từ của ảnh chụp hay dựng 3D, vì model ảnh sẽ vẽ nhân vật thành 3D bóng nhựa: glow, glowing, halo, bokeh, depth of field, shallow depth of field, highlights, sheen, glossy, shiny, specular, reflection/reflective (phản chiếu), gradient, translucent, rim light, volumetric, lens flare, soft focus, cinematic lighting, hay vệt sáng/nguồn sáng/ánh sáng hắt lên mặt. Dịch mô tả sang ngôn ngữ phẳng: ánh sáng và không khí = TÔNG MÀU phẳng ("a warm yellow-toned room", "flat warm evening colors"), đèn chỉ là hình đèn vẽ đơn giản; nền xoá phông = nền vẽ đơn giản hoá, ít chi tiết, màu dịu ("a simplified, low-detail, softly faded background"), không nói về ống kính hay độ sâu trường ảnh; màn hình, kính, mặt bóng = một mặt phẳng một màu, KHÔNG phản chiếu, KHÔNG vệt sáng, ánh màn hình lên mặt người thì bỏ; bóng đổ = một vệt tối phẳng nhỏ đúng chỗ chạm, không bóng mờ chuyển sắc. Chữ trong ảnh và hình dạng vật giữ nguyên; chỉ bỏ hiệu ứng ánh sáng/vật liệu.\n' +
  'Đồng thời xác định SỐ LƯỢNG ảnh người dùng muốn (field `count`): nếu mô tả có nêu rõ số lượng hoặc ý muốn nhiều biến thể (vd. "tạo 5 ảnh", "cho tôi vài tấm", "3 biến thể"), trả về đúng số đó (ước lượng hợp lý nếu chỉ nói chung chung như "vài"/"một số"). Nếu KHÔNG đề cập số lượng, trả về count = 1.\n' +
  "Trả về đúng JSON theo schema, không thêm giải thích, không markdown.";

/** Words of photographs and 3D renders: in a flat 2D style they make the image model draw glossy plastic. */
const PHOTO_WORDS =
  /\b(?:bokeh|depth of field|glow(?:ing|s)?|halo|highlights?|sheen|glossy|shiny|specular|reflections?|reflective|reflects?|gradients?|translucent|rim light(?:ing)?|volumetric|lens flare|soft focus|cinematic lighting|light streaks?)\b/i;

export const imagePromptTask = defineTask<ImagePromptInput, ImagePromptOutput>({
  key: "asset.imagePrompt",
  module: "assets",
  label: { en: "AI image generation prompt", vi: "Prompt sinh ảnh AI" },
  description: {
    en: "Rewrites an asset description (any language) into an English prompt FLUX understands, reads off how many variations were asked for, and — when a character's real reference photo is attached — describes their actual look instead of style-reference images (described for style only).",
    vi: "Viết lại mô tả tài nguyên (bất kỳ ngôn ngữ nào) thành prompt tiếng Anh mà FLUX hiểu được, kèm số lượng ảnh được yêu cầu — và khi có ảnh thật của nhân vật đính kèm, mô tả đúng ngoại hình của họ thay vì chỉ lấy phong cách như ảnh mẫu thường.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    // A puppet body's face sheet is written by code, the same every time: the AI's rewording is what made each cell differ.
    if (isFaceSheetText(input.description)) {
      return {
        prompt: assemblePrompt({
          ...(input.styleAnchor ? { anchor: input.styleAnchor } : {}),
          ...(input.lockedCharacters?.length ? { characters: input.lockedCharacters } : {}),
          body: faceSheetPrompt(input.description),
        }),
        count: 1,
        layer: "cutout",
      };
    }
    const styleImages = input.referenceImages ?? [];
    const characterImages = input.characterReferenceImages ?? [];
    const images = [...styleImages, ...characterImages.map((c) => c.image)];
    // What the writer learned from its past mistakes (AI training → image-prompt lessons).
    const lessons = currentPromptLessons(ctx.userId);
    // A thumbnail shows one pose of each sprite sheet it lists: no grid line at its head.
    const spriteHeader = input.thumbnail ? null : spriteHeaderOf(input.description);
    // How each shot size and camera angle is written into a picture (skill shot-design §9), read from its file; a
    // thumbnail reads its own rules too (image-assets §8).
    const angleRules = input.thumbnail ? editSkillRules("thumbnail") : input.shot ? editSkillRules("prompt") : null;
    const preset = [
      input.styleAnchor ? "câu phong cách của skill" : null,
      input.lockedCharacters?.length ? `ngoại hình cố định của ${input.lockedCharacters.map((c) => `${c.name} (${c.look})`).join(", ")}` : null,
      spriteHeader && input.layer !== "scene" ? "câu mô tả lưới sprite (số cột × hàng, ô đều nhau, không số, không viền, nền trơn)" : null,
    ].filter((p): p is string => p !== null);
    const write = async (extra?: string) =>
      providerFor(ctx, input.provider).generateStructured<ImagePromptOutput>({
      model: input.model ?? defaultModelFor(input.provider),
      effort: input.effort ?? "low",
      system:
        promptOf(ctx, this, "system") +
        (angleRules && input.thumbnail
          ? `\n\nẢNH CẢNH MẪU CỦA SHOT (skill image-assets §8, shot-design §9) — mô tả tài nguyên là danh sách mọi ảnh và chữ của MỘT shot; viết MỘT prompt cho MỘT khung hình hoàn chỉnh vẽ ĐỦ chúng cùng lúc, đúng vùng, cỡ, hướng nhìn như luật dưới đây. Luật này THẮNG các câu dặn ở trên về ảnh nền để ghép, cutout, sprite sheet và "chỉ vẽ chữ mô tả yêu cầu": ở đây chữ của shot ([chữ]) được vẽ vào đúng chỗ của nó; vẫn theo NGÔN NGỮ PHẲNG:\n${angleRules}`
          : angleRules
          ? `\n\nCỠ CẢNH VÀ GÓC MÁY CỦA SHOT (skill shot-design) — viết vào prompt đúng độ cao máy, hướng nhìn, tiền cảnh và hậu cảnh của "Shot của ảnh này"; vẫn theo NGÔN NGỮ PHẲNG ở trên:\n${angleRules}`
          : ""),
      text: [
        extra ?? null,
        `Mô tả tài nguyên: ${input.description}`,
        `Khung hình: ${input.frameRatio ? frameRatioForAi(input.frameRatio) : "1:1 (vuông)"}`,
        input.thumbnail
          ? "Loại ảnh: ẢNH CẢNH MẪU — scene, một khung hình hoàn chỉnh của cả shot (mỗi sprite sheet chỉ vẽ MỘT tư thế, không lưới)"
          : input.layer
          ? `Loại ảnh (người dùng đã chọn): ${input.layer === "cutout" ? "cutout — chỉ chủ thể, tách nền" : "scene — khung hình hoàn chỉnh"}`
          : null,
        input.shot ? `Shot của ảnh này: ${input.shot}` : null,
        input.placement ? `Vị trí & góc trong cảnh: ${input.placement}` : null,
        input.orderSheet && !input.thumbnail
          ? `ĐO TỪ ẢNH CẢNH MẪU CỦA SHOT (đã vẽ trước, BẮT BUỘC theo — thắng mô tả khi khác): ảnh này phải đúng cách cắt, cỡ đầu, tư thế, nét mặt và hướng quay đo được dưới đây; viết rõ từng điều vào prompt (vd. "cropped at the hips", "both hands raised to shoulder height", "eyes open, worried"). Tay cầm vật: cổ tay/ống tay cắt ĐÚNG mép ảnh ghi dưới đây, vật cầm nằm trong 3/4 phía kia của ảnh.\n${input.orderSheet}`
          : null,
        input.sets?.length ? `Cùng bộ: ${input.sets.join("; ")}` : null,
        preset.length
          ? `ĐÃ GHÉP SẴN ở đầu prompt (KHÔNG viết lại): ${preset.join(" | ")}`
          : null,
        !input.thumbnail && input.overlays?.length
          ? `SẼ GHÉP ĐÈ LÊN ẢNH NÀY lúc dựng (lớp riêng — TUYỆT ĐỐI KHÔNG vẽ vào ảnh này; chỗ của chúng mô tả như mặt trống có thật, và KHÔNG viết "ghép/composite/later/not drawn" trong prompt). KHÔNG LẶP ĐỒ VẬT: mọi đồ vật mà một lớp dưới đây có vẽ (micro, điện thoại, cốc, sổ, ghế người ngồi… — kể cả khi chỉ được nhắc trong ngoặc "vẽ cùng sprite") thì ảnh này KHÔNG vẽ, dù mô tả nơi chốn ở trên có liệt kê nó; mỗi đồ vật chỉ xuất hiện MỘT lần trên màn hình (lỗi V4 cảnh 12–17: nền vẽ micro, sprite người dẫn cũng có micro → hai micro). Ghi rõ trong prompt "no microphone" (hay tên đồ đó) ở phần nền. Chỉ cái bàn người ngồi sau là vẽ đủ trong ảnh này (đủ bề ngang, đúng phối cảnh) khi lớp dưới không vẽ mặt bàn:\n${input.overlays.map((o) => `- ${o}`).join("\n")}`
          : null,
        !input.thumbnail && input.backdrop
          ? `ẢNH NỀN MÀ ẢNH NÀY SẼ ĐƯỢC GHÉP LÊN (đã/đang được vẽ riêng — vẽ chủ thể KHỚP với nó theo mục GHÉP KHỚP NỀN; KHÔNG vẽ lại nền, KHÔNG viết "ghép/composite/background" trong prompt): ${input.backdrop}${input.area ? `
Chủ thể chiếm vùng ${input.area} của khung nền (tính theo tỉ lệ khung) — vẽ đúng cỡ và tỉ lệ dài/rộng hợp với vùng đó` : ""}`
          : null,
        input.sceneContext ? `Bối cảnh cảnh quay: ${input.sceneContext}` : null,
        input.settingDetails?.places.length && !input.backdrop && input.layer !== "cutout"
          ? `CHI TIẾT BỐI CẢNH "${input.settingDetails.title}" của nơi này (chọn sẵn cho cả video — mọi ảnh của nơi đó cùng các chi tiết này). Chỉ dùng khi ảnh là NỀN hoặc KHUNG HÌNH HOÀN CHỈNH; ảnh cutout/sprite bỏ qua mục này. Vẽ vào phần nền những chi tiết hợp với góc máy và còn chỗ trong khung, bằng đồ vật cụ thể (tiếng Anh dễ hiểu, giữ tên riêng); không nhồi hết vào một khung, không thêm chi tiết bối cảnh nào khác, không đè lên chỗ trống của lớp ghép; mục SẼ GHÉP ĐÈ và MÔ TẢ TÀI NGUYÊN vẫn thắng:\n${input.settingDetails.places.map((p) => `- NƠI "${p.place}": ${p.details.join("; ")}`).join("\n")}`
          : null,
        input.fixNotes?.length
          ? `ẢNH LẦN TRƯỚC CỦA MỤC NÀY BỊ LỖI (AI xem lại bản dựng thấy) — prompt mới PHẢI viết rõ để ảnh mới KHÔNG lặp lại các lỗi này, mọi thứ khác giữ như mô tả:\n${input.fixNotes.map((n) => `- ${n}`).join("\n")}`
          : null,
        styleImages.length
          ? `Có kèm ${styleImages.length} ảnh mẫu phong cách ở trên — chỉ lấy phong cách, không lấy nội dung.`
          : null,
        characterImages.length
          ? `Có kèm ${characterImages.length} ảnh nhân vật thật, theo đúng thứ tự sau ảnh mẫu phong cách (nếu có), lần lượt là: ${characterImages.map((c) => c.name).join(", ")}.`
          : null,
        input.graphicsStyle
          ? `Phong cách đồ hoạ cố định (bắt buộc áp dụng cho toàn bộ video): ${input.graphicsStyle}`
          : null,
        input.styleFromSkill
          ? "Phong cách: do skill đính kèm quyết định — không viết từ ngữ nào về phong cách, chỉ mô tả nội dung."
          : null,
        lessons.length
          ? `Bài học từ những lỗi trước (BẮT BUỘC tuân theo như các quy tắc trên — kiểm tra prompt với từng bài trước khi chốt):\n${lessons.map((l) => `- ${l}`).join("\n")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n"),
      images: images.length ? images : undefined,
      schema: SCHEMA,
      schemaName: "image_prompt",
    });
    let result = await write();
    // Self-check: a prompt that still carries photo/3D lighting words is written again once, told which ones.
    const found = PHOTO_WORDS.exec(result?.prompt ?? "");
    if (found) {
      const words = [...new Set((result?.prompt ?? "").match(new RegExp(PHOTO_WORDS.source, "gi")) ?? [])];
      result = (await write(`SỬA LẠI: bản trước còn từ ảnh chụp/3D (${words.join(", ")}) làm model ảnh vẽ 3D bóng nhựa. Viết lại theo mục NGÔN NGỮ PHẲNG, giữ nguyên mọi nội dung khác: bỏ các từ đó, dùng tông màu phẳng.`)) ?? result;
    }
    // The user's choice wins; otherwise the AI's, defaulting to a whole frame.
    const layer: ImageLayer = input.thumbnail ? "scene" : (input.layer ?? (result?.layer === "cutout" ? "cutout" : "scene"));
    return {
      // The locked parts (style, looks, sprite grid) come first by code — the same words in every prompt.
      prompt: assemblePrompt({
        ...(input.styleAnchor ? { anchor: input.styleAnchor } : {}),
        ...(input.lockedCharacters?.length ? { characters: input.lockedCharacters } : {}),
        ...(spriteHeader && layer === "cutout" ? { header: spriteHeader } : {}),
        // A thumbnail ends with its framing written by code (how each person is cut, readable things above the subtitles).
        body: [result?.prompt?.trim() || input.description, input.thumbnail ? thumbnailFrameRules(input.description) : ""].filter(Boolean).join(" "),
      }),
      count: Math.max(1, Math.round(result?.count ?? 1)),
      layer,
    };
  },
});
