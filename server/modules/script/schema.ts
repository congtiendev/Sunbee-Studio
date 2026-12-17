const NARRATIVE_ROLES = [
  "hook",
  "context",
  "buildup",
  "keyPoint",
  "emotionalBeat",
  "proof",
  "transition",
  "callToAction",
  "outro",
] as const;

const SHOT_SIZES = [
  "extremeCloseUp",
  "closeUp",
  "medium",
  "wide",
  "extremeWide",
] as const;

const CAMERA_MOVEMENTS = [
  "static",
  "pan",
  "tilt",
  "zoom",
  "handheld",
  "tracking",
] as const;

import { randomUUID } from "node:crypto";
import type {
  AssetBox,
  RequiredAsset,
  SceneShot,
  ScriptScene,
} from "../../../shared/types.js";
import { SCENE_TIMES, type VideoFormat } from "../../../shared/video-format.js";

const REQUIRED_ASSET_TYPES = ["image", "video", "audio", "graphic"] as const;
const REQUIRED_ASSET_SOURCES = ["generate", "stock", "provided"] as const;
const SHOT_ANGLES = [
  "eyeLevel",
  "highAngle",
  "lowAngle",
  "topDown",
  "overShoulder",
  "pov",
  "dutch",
] as const;

/** One shot of a scene (see `SceneShot`). */
export const SCENE_SHOT_SCHEMA = {
  type: "object",
  properties: {
    order: { type: "integer" },
    shotSize: { type: "string", enum: SHOT_SIZES },
    angle: { type: "string", enum: SHOT_ANGLES },
    cameraMovement: { type: "string", enum: CAMERA_MOVEMENTS },
    subject: { type: "string" },
    purpose: { type: "string" },
    durationSec: { type: "integer" },
    technique: { type: "string" },
  },
  required: [
    "order",
    "shotSize",
    "angle",
    "cameraMovement",
    "subject",
    "purpose",
    "durationSec",
    "technique",
  ],
  additionalProperties: false,
} as const;

/** "none": audio/video — no image layer. Mapped away by `withAssetLayers`. */
const REQUIRED_ASSET_LAYERS = ["scene", "cutout", "none"] as const;

/** One required asset, as every AI task that lists them returns it. */
export const REQUIRED_ASSET_ITEM_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", enum: REQUIRED_ASSET_TYPES },
    description: { type: "string" },
    source: { type: "string", enum: REQUIRED_ASSET_SOURCES },
    layer: { type: "string", enum: REQUIRED_ASSET_LAYERS },
    placement: { type: "string" },
    box: {
      type: "object",
      properties: {
        left: { type: "number" },
        top: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
      },
      required: ["left", "top", "width", "height"],
      additionalProperties: false,
    },
    shot: { type: "integer" },
    text: { type: "string" },
    sets: { type: "array", items: { type: "string" } },
  },
  required: [
    "type",
    "description",
    "source",
    "layer",
    "placement",
    "box",
    "shot",
    "text",
    "sets",
  ],
  additionalProperties: false,
} as const;

/**
 * How required images are layered — shared by the scene analysis and the
 * "split layers" pass over an existing analysis, so both split the same way.
 */
/**
 * Breaking each scene into shots like a film director — shared by the scene
 * analysis and the "shots & layers" pass over an existing analysis.
 */
export const DIRECTOR_RULE =
  'Làm việc như một ĐẠO DIỄN giàu kinh nghiệm của video dựng từ ảnh, theo ĐÚNG thể loại và phong cách hình của video ("Thể loại video", "Phong cách hình" nếu được cho — không tự cho là hoạt hình hay hài): giữ người xem không rời mắt — nhịp rõ, bất ngờ, cảm xúc rõ; hài đúng lúc khi video là hài hước.\n' +
  "PHÂN SHOT (`shots` của mỗi cảnh): kể mỗi cảnh bằng các SHOT như dựng phim, không phải một khung cho cả cảnh. Chọn coverage theo diễn biến: toàn cảnh thiết lập, insert/cận đặc vật quan trọng (màn hình, chữ, đồ vật có sự kiện), cận mặt phản ứng, trung cảnh hành động, qua vai/POV khi khán giả cần thấy cái nhân vật đang nhìn (đừng bắt nhân vật lật màn hình về phía máy), nhìn thẳng camera khi nói với khán giả. Mỗi shot có `order`, `shotSize`, `angle` (eyeLevel, highAngle, lowAngle, topDown, overShoulder, pov, dutch), `cameraMovement`, `subject` (trong khung có gì, xảy ra gì), `purpose` (nhịp truyện shot gánh: mở cảnh, giải thích, chi tiết, phản ứng, bật mí), `durationSec`.\n" +
  "- Số shot do nội dung quyết định: cảnh rất ngắn (≤ 2s) hoặc thuần chuyển cảnh mới 1 shot; cảnh có sự kiện, lời thoại hoặc phản ứng có TỐI THIỂU 2 shot khác góc, thường 3–8. Tổng `durationSec` ≈ thời lượng cảnh; shot thường 1–3s, cắt theo nhịp lời kể. Không chia thêm shot chỉ vì giọng ngừng.\n" +
  "- Hai shot LIỀN NHAU phải khác cỡ cảnh HOẶC góc máy (cùng cả hai = jump cut, cấm).\n" +
  "- NỐI MẠCH: đọc cảnh ngay trước; cảnh trước kết ở một vật/hành động mà cảnh này chuyển sang nhân vật (hoặc ngược lại) → mở bằng SHOT NỐI thấy đúng vật/hành động đó. Giữ trục 180°, xen shot phản ứng sau sự kiện, đặt shot nhấn (cận đặc, nhìn camera) vào câu chốt; câu chốt (hài: câu đùa) cắt về mặt người nói và GIỮ, không thêm icon hay chữ.\n" +
  "- DỰNG LIÊN TỤC NHƯ PHIM — NGUYÊN NHÂN → DẪN MÁY → PHẢN ỨNG: khi nhân vật ĐỔI TRẠNG THÁI hoặc PHẢN ỨNG với một tác nhân (ngủ → thức vì chuông/thông báo/tiếng gõ; nghe hay thấy một thứ rồi mới hành động; có người bước vào), dựng đủ ba nhịp, mỗi nhịp một shot: (1) nhân vật ở trạng thái CŨ (đang ngủ, đang làm dở); (2) TÁC NHÂN được cho thấy — vật rung, sáng lên, phát tiếng có nguồn (điện thoại rung và sáng thông báo trên tủ), tốt nhất bằng cú LIA hoặc ĐẨY MÁY (`cameraMovement` pan/push, `technique` ghi hướng và điểm đến) đi từ nhân vật tới vật trong CÙNG một ảnh toàn cảnh có cả hai, hoặc shot chèn cận vật; (3) PHẢN ỨNG ở trạng thái MỚI (vừa thức dậy, cầm điện thoại nhìn). Tuyệt đối KHÔNG nhảy thẳng từ trạng thái cũ sang trạng thái mới giữa hai ảnh tĩnh mà thiếu tác nhân và thiếu cú nối: người xem phải hiểu VÌ SAO nhân vật đổi trạng thái, và hai shot liền nhau phải nối bằng chuyển động hoặc cú cắt có lý do (cắt theo tiếng động, cắt trên hành động). Âm thanh của tác nhân (ting, chuông, tiếng gõ) ghi vào `subject` của shot tác nhân. Một cảnh mở bằng khoảnh khắc hook vẫn theo trình tự này, chỉ nén ngắn.\n" +
  "- NGÔN NGỮ DỰNG PHIM: (a) MỖI SHOT CÓ CHỨC NĂNG gọi tên được (thiết lập nơi chốn, quan hệ giữa người với người, cận quyết định/cảm xúc, chèn vật mang chuyện, phản ứng, hậu quả, góc nhìn nhân vật, tiết lộ) — ghi vào `purpose`; không gọi tên được thì bỏ shot. (b) MỖI CÚ CẮT CÓ ĐỘNG CƠ gọi tên được: hành động đang dở, ánh nhìn vừa dừng, tiếng động, ý vừa trọn, khung hết nội dung, va chạm, hay hai ý đối lập; cắt vô cớ nhìn như slideshow. (c) TÁC NHÂN PHẢI ĐƯỢC GÀI TRƯỚC: vật sắp làm nên chuyện (điện thoại sắp rung, cánh cửa sắp mở) phải HIỆN ở shot rộng đứng trước (điện thoại nằm trên tủ ngay trong shot người ngủ) rồi mới chèn cận, nếu không cú chèn như từ đâu rơi xuống. (d) Cỡ cảnh nhảy từ hai bậc trở lên (toàn → cận) là chủ ý, dùng cho cú nhấn; còn lại liền kề nhau chỉ nhích một bậc hoặc đổi góc từ 30° trở lên. (e) NHỊP: shot chèn ngắn 0,8–1,5s; phản ứng của câu đùa/cú sốc GIỮ 2–2,5s không thêm gì; sau cú sốc có một shot thở gần như trống; chuỗi dồn dập thì mỗi shot ngắn dần (~0,7 lần shot trước) rồi một shot dài làm điểm rơi; không để ba shot liên tiếp cùng cỡ, cùng góc, cùng độ dài. (f) Chuyển động phải sống sót qua cú cắt: người hay vật rời khung bên phải thì vào khung bên trái, hai người nhìn nhau thì nhìn ngược chiều, mỗi nhân vật giữ bên khung và hướng nhìn của mình. (g) Mỗi shot chỉ MỘT cú máy chính (lia để lộ hoặc nối hai ý; đẩy chậm cho áp lực hay nhận ra; lia nhanh cần điểm đi và điểm đến).\n" +
  "- LIÊN TỤC TRẠNG THÁI giữa các shot/cảnh (nhân vật, đồ vật, trang phục, phụ kiện, không gian, giờ, ánh sáng): trạng thái ở CUỐI shot trước là ĐIỂM BẮT ĐẦU của shot sau — không tự đổi, biến mất hay bật ra mà không có hành động kể được bằng hình (đang cầm tay nào thì giữ tay đó; đồ đặt xuống ở đâu thì vẫn ở đó; cùng nơi, cùng giờ trong ngày, cùng hướng sáng nếu kịch bản không nêu time-skip). Trước khi chốt mỗi shot tự hỏi: nhân vật vừa ở đâu, làm gì, cầm/mặc/đeo gì — shot này có mâu thuẫn không? Phụ kiện nhận diện đúng với việc đang làm (ngủ/tắm không đeo kính, mũ, tai nghe — để trên tủ gần đó và nhắc vị trí trong mô tả nền), trừ khi kịch bản cố ý gây cười.\n" +
  "  · Nhân vật sắp xuất hiện trong một chỗ riêng của họ (giường, bàn làm việc, xe) thì shot trước KHÔNG vẽ chỗ đó trống tuyệt đối — cho thấy sự hiện diện (hình dáng người dưới chăn, bàn tay đã vào khung).\n" +
  '  · Shot chỉ đẩy máy/cận hơn vào ĐÚNG chủ thể và trạng thái của shot liền trước, không biến đổi mới → KHÔNG tạo ảnh: để trống `requiredAssets`, ghi trong `purpose`/`technique` đó là cú đẩy máy lúc dựng. Buộc phải vẽ riêng (đổi hẳn tỉ lệ/góc) thì mô tả mở bằng "Cùng [chủ thể] như ảnh shot {order}" và giữ Y HỆT bối cảnh, ánh sáng, vật xung quanh.\n' +
  "- KỸ THUẬT (`technique` — để trống nếu chỉ cắt thường; chọn theo nhịp thể loại, không rải đều): CHỈ ghi những gì quyết định HÌNH cần vẽ — góc máy đặc biệt (POV, qua vai, từ trên xuống, thấp hất lên, cao cho vẻ nhỏ bé, dutch, dolly zoom); chuyển cảnh bằng hình (match cut — ghi điểm khớp ở mô tả cả hai ảnh; whip pan; shot nối; pull-back reveal; smash cut/cutaway; split screen); chiều sâu lớp (parallax 2.5D → nền tách các lớp xa/trung/tiền, lớp gần là cutout; rack focus → tiền cảnh và hậu cảnh là hai lớp). Hiệu ứng thuần dựng (crash zoom, freeze frame, speed ramp, J/L-cut, chữ/emoji bật lên) để bước Kế hoạch dựng quyết định. Có phong cách dựng cố định (skill phân cảnh) thì theo nó về cỡ cảnh, nhịp, chuyển cảnh và chuyển động máy — NGOẠI TRỪ trình tự tác nhân → phản ứng (DỰNG LIÊN TỤC NHƯ PHIM) luôn được giữ: skill cấm lia/đẩy máy thì thay cú dẫn máy bằng một shot chèn cận tác nhân, skill bắt giữ cỡ cảnh thì shot chèn vẫn được dùng khi là tác nhân của phản ứng.\n" +
  "- KHUNG HÌNH ĐIỆN ẢNH cho mọi nền và mọi khung vẽ sẵn: góc máy CÓ CHỦ ĐÍCH theo nhịp truyện (toàn cảnh thiết lập từ chân giường/góc phòng; nhân vật ngồi trên giường nhìn chéo ~45° từ trên cao; vật trên mặt phẳng nhìn thẳng từ trên xuống), có TIỀN CẢNH lớn tạo chiều sâu (khối chăn nhàu, mép bàn), ánh sáng có HƯỚNG (nắng xiên), CHI TIẾT KỂ CHUYỆN nhỏ (đồng hồ báo thức, cốc dở). Không mặc định chính diện đối xứng như ảnh catalogue. Nền xoá phông cho cận cảnh vẫn có 2–3 mảng nhận ra đúng nơi đó, không phải tường trơn.\n" +
  "- HOOK (cảnh 1): kịch bản mở bằng một tình huống thì cảnh 1 (và các cảnh ngay sau, tới khi người dẫn/tiêu đề vào) là CHÍNH tình huống đó, dựng như một đoạn phim nhỏ: nơi chốn, nhân vật, vật mang chuyện, phản ứng — người dẫn và tiêu đề vào sau. Shot đầu ≤ 1,5s, mở bằng khoảnh khắc gây tò mò nhất, có MẶT NGƯỜI hoặc CHỮ ngay khung đầu — không mở bằng toàn cảnh tĩnh không người; câu hỏi/tiêu đề chính hiện trong 4s đầu (trừ khi skill nói khác).\n" +
  "- MẬT ĐỘ HÌNH (mặc định, trừ khi skill nói khác): cứ 2,5–3s thêm MỘT phần tử mới lấy từ ý chính trong lời đọc (icon, chữ khoá, đạo cụ — mỗi cái một cutout), nhưng mỗi thời điểm MỘT điểm nhìn chính: mỗi shot tối đa MỘT item chính + 2–3 icon phụ hiện lần lượt đúng lúc lời nhắc. Người dẫn không đứng nói một mình trên nền trống quá 2,5s. Một hình giữ đủ lâu để hiểu (≥ 1,2s UI/hình đơn giản, ≥ 1,8s sơ đồ/biểu đồ); ba hình cùng giải thích một ý thì gộp thành một hình biến đổi.\n" +
  "- BỐ CỤC khi có người dẫn/người nói cùng nội dung (ghi vào `box` và placement, giữ cùng template cả đoạn, người dẫn không đổi bên tuỳ hứng). Khung ngang: A — người dẫn TRÁI (6–48% bề ngang), item chính PHẢI (57–93%): đồ vật, icon, minh hoạ; B — bằng chứng TOÀN KHUNG (màn hình, biểu đồ, sơ đồ), không người dẫn; C — card/tài liệu TRÁI (42–50%), người dẫn PHẢI (32–38%), chữ nằm TRONG card; D — cận mặt phản ứng, chỉ nhân vật, giữ 0,4–0,8s sau phản ứng. Khung dọc → xếp TRÊN–DƯỚI (item ở nửa trên, người dẫn nửa dưới); vuông → chủ thể giữa. Vùng an toàn: cách mép trái/phải/trên 6%, dưới 7%; không đè mặt, kính, tay đang diễn hay phụ đề.\n" +
  "- CỠ CẢNH: không cận đặc cắt nửa mặt nhân vật chính — muốn nhấn thì giữ trung cảnh, đẩy máy 8–12%. Cắt thẳng khi đổi bằng chứng hoặc sang phản ứng; cut on action khi nâng thiết bị/chỉ tay; chuyển cảnh trang trí chỉ cho chuyển CHƯƠNG lớn.\n" +
  "- VÍ DỤ PHẢI CÓ HÌNH: khi lời đưa ví dụ/liệt kê, MỖI ví dụ có đồ vật/icon theo ĐÚNG phong cách hình của video, hiện đúng lúc nhắc tới — không bao giờ chỉ hiện chữ. Giữ MỘT ngôn ngữ hình suốt video: minh hoạ chung chung vẽ theo phong cách đó, không ảnh stock; ảnh thật chỉ theo quy tắc ẢNH THẬT.\n" +
  "- Nếu video có người dẫn: ghi rõ người dẫn chỉ DẪN (lời bình, không có mặt trong tình huống — thì không vẽ vào cảnh của nhân vật khác) hay THAM GIA. Cùng một tình huống dùng cùng tên địa điểm và tên nhân vật ở mọi shot.\n" +
  "- MỖI ảnh (image/graphic) thuộc đúng MỘT shot: `shot` = `order` của nó, tạo theo đúng cỡ cảnh + góc máy shot đó; audio/video `shot` = 0. Mỗi góc máy cần ảnh riêng (toàn cảnh phòng và mặt bàn nhìn từ trên xuống là hai NỀN khác nhau); chỉ dùng lại ảnh (mô tả Y HỆT) khi cùng bối cảnh VÀ cùng góc máy.";

/**
 * Where each layer goes ON SCREEN, as numbers (`RequiredAsset.box`) — the builder places pictures by these, never
 * by reading `placement`'s words. Shared by the shot planner and the edit step's `editPlan.placeLayers` (which gives
 * boxes to plans made before boxes existed), so both follow one rule.
 */
export const SCREEN_BOX_RULE =
  'KHUNG TRÊN MÀN HÌNH (`box`) — bộ dựng đặt ảnh theo SỐ này, không đọc chữ trong placement: với MỖI cutout/sprite và mỗi chữ editor (`text`), `box` = hình chữ nhật chủ thể chiếm trên màn hình, đo theo phần của khung (0–1) tính từ GÓC TRÊN-TRÁI: `left`, `top` (mép trái, mép trên), `width`, `height` (bề ngang, chiều cao). Ảnh được thu/phóng cho vừa trong box rồi đặt sát ĐÁY box, căn giữa ngang — nên đáy box = chỗ chủ thể tựa: mặt bàn, sàn, mặt chăn; nhân vật bị cắt ở thắt lưng/ngực thì đáy box = 1 (mép dưới khung). Nền (`scene`) và audio/video: box toàn 0. Đo cho đúng tỉ lệ thật: người toàn thân cao gấp ~2–3 lần bề ngang; điện thoại dựng đứng cao ~2 lần ngang; laptop mở rộng ~1,4 lần cao. Ràng buộc: (1) trong vùng an toàn — left ≥ 0,06, left+width ≤ 0,94, top ≥ 0,06 (trừ chủ thể cố ý cắt ở mép); (2) chữ editor và vật nhỏ KHÔNG chạm dải phụ đề (đáy box ≤ 0,8); (3) CÙNG một nhân vật/vật trên CÙNG một nền ở các shot liền nhau giữ CÙNG box (cùng chỗ, cùng cỡ) — chỉ đổi khi shot đổi cỡ cảnh hoặc có hành động dời chỗ; (4) vật người cầm/đặt nằm đúng chỗ tay hay mặt đỡ (box điện thoại nằm trong lòng bàn tay của box nhân vật, box laptop đáy trùng mặt bàn); (5) các box trong một shot không đè mặt nhau; (6) cận mặt (closeUp): đầu-vai cao ≥ 0,6 khung, đáy = 1.\n';

export const ASSET_LAYER_RULE =
  "Áp dụng cho TỪNG SHOT (nền, cutout, sprite sheet của shot nào tạo theo góc máy của shot đó).\n" +
  "MỖI VẬT VẼ ĐÚNG MỘT LẦN TRONG SHOT: một đồ vật (micro, bàn/mép bàn, ghế, laptop, cốc, điện thoại…) nằm ở NỀN hoặc ở MỘT lớp tách nền, không bao giờ cả hai — ghép lớp lên nền thành hai cái (V25 26/11/2026: micro ở nền và micro trong sprite người dẫn). Sprite người ngồi sau bàn vẽ kèm mép bàn/micro trước người thì NỀN của shot đó KHÔNG có bàn, micro ấy ở chỗ người ngồi (ghi rõ trong mô tả nền: \"chỗ người dẫn ngồi để trống, không bàn, không micro\"); muốn bàn ở nền thì sprite cắt ở ngang ngực, không vẽ bàn, và đặt sát mép bàn của nền.\n" +
  "GIỮ CHỖ NGỒI/ĐỨNG: một nơi xuất hiện lại (cùng sofa, cùng bàn, cùng hàng ghế) thì mỗi người giữ ĐÚNG chỗ của họ — cùng thứ tự từ trái sang phải như ảnh đầu tiên của nơi đó, trừ khi lời kể nói họ đổi chỗ; mô tả ảnh có nhiều người ở nơi đó ghi rõ thứ tự (\"trên sofa từ trái sang phải: Linh, ông bố, bà mẹ\"). (V25 26/11/2026: bà mẹ và Linh đổi chỗ trên sofa giữa hai ảnh, rồi đổi lại.)\n" +
  "NỀN SAU ITEM TỐI GIẢN: shot có item minh hoạ hiện lên (icon, đồ vật minh hoạ, bong bóng, chữ khoá) thì nền của shot đó TỐI GIẢN — tường/mảng màu phẳng, ít đồ đạc, độ chi tiết thấp, màu dịu, vùng item sẽ hiện để TRỐNG hẳn — để item nổi bật, nhìn không rối (V25 26/11/2026). Nền thiết lập nơi chốn (shot không có item) vẫn đủ chi tiết kể chuyện.\n" +
  'CHỮ TRÊN HÌNH KHÔNG VẼ THÀNH ẢNH: tiêu đề, dòng chữ, nhãn, danh sách, con số, chữ khoá hiện trên hình là tài nguyên type "graphic", layer "cutout", `text` = ĐÚNG chữ hiện ra (xuống dòng bằng \\n) — lúc dựng chèn bằng chữ CapCut; `description` chỉ tả kiểu chữ, `placement` tả vị trí và cỡ. Mỗi dòng/khối hiện vào một lúc khác nhau là một tài nguyên riêng. Chữ chỉ là TỪ KHOÁ ngắn, không chép nguyên câu lời thoại. CHỮ LÀ NỘI DUNG CỦA MỘT VẬT (thẻ/khung thông báo, màn hình điện thoại, bảng giao diện, biển hiệu, trang giấy, bong bóng chat, nhãn trên đồ vật) thì VẼ VÀO ẢNH của vật đó, nguyên văn đúng dấu: ghi chữ trong dấu ngoặc kép ngay trong `description` của vật (kèm vị trí và cỡ chữ trên vật) và để `text` TRỐNG, KHÔNG tách thành tài nguyên chữ riêng — vì chữ phải đi cùng vật khi vật trượt, phóng, xoay hay rung, còn chữ do editor chèn chỉ nổi lên trên hình và không bám theo vật. Chữ editor (`text`) chỉ dành cho chữ KHÔNG thuộc vật nào: tiêu đề, phụ đề nhấn, từ khoá, nhãn bật lên. Mọi tài nguyên khác: `text` để trống.\n' +
  'LỚP (`layer`): image/graphic chọn "scene" (MỘT khung hoàn chỉnh phủ kín khung, vẽ chung bối cảnh) hoặc "cutout" (CHỈ chủ thể — nhân vật/đồ vật — trên nền trong suốt, để ghép lên và làm chuyển động lúc dựng); audio/video chọn "none". Đây là video dựng từ ảnh, không phải slide: mỗi cảnh cần SINH ĐỘNG; số lượng và cách chia tài nguyên do KỊCH BẢN quyết định — đọc diễn biến cảnh, chia thành các NHỊP hành động, liệt kê đúng những gì cần để diễn.\n' +
  "VẼ SẴN hay TÁCH RỜI — quyết định theo TỪNG SHOT, hỏi lần lượt, câu nào đúng trước dùng câu đó:\n" +
  '  1. Shot không ai/vật gì diễn (thiết lập, nối, chuyển, đẩy máy) → MỘT "scene" tĩnh, không tách.\n' +
  "  2. Nhân vật CÓ chuyển động (nói, phản ứng, cử chỉ, cầm đồ, chớp mắt) — kể cả đang ngồi ghế, sofa hay sau bàn (bàn, sofa to thì ở NỀN và sprite không vẽ mẩu nào của chúng — người ngồi sau bàn thì sprite cắt ở mép xa mặt bàn, tay trên mặt bàn vô hình; ghế nhỏ trọn vẹn thì có thể thuộc sprite và khi đó không có trong nền — xem (f)) — trên nền TRƠN, nền giấy, MÀU PHẲNG hay đồ hoạ, hoặc đứng tự do ở tiền cảnh (chân chạm đáy khung) → TÁCH: nền (hay Nền màu: … không tạo ảnh) + SPRITE theo quy tắc sprite của skill ảnh. Đây là cách mặc định của video mẫu: nhân vật nào cần chuyển động thì tạo sprite.\n" +
  "  3. CẬN/TRUNG CẬN (từ ngực/vai lên) cắt ĐÚNG mép dưới khung, nền là bối cảnh XOÁ PHÔNG không người (còn 2–3 mảng nhận ra đúng nơi) → TÁCH: nền riêng + sprite cắt ở mép khung.\n" +
  "  4. ĐỒ VẬT CỨNG trên một mặt phẳng nhìn từ trên xuống (điện thoại trên mặt chăn, cốc trên bàn) → TÁCH: nền không có vật đó + sprite/cutout vật.\n" +
  "  5. VẼ SẴN chỉ khi nhân vật KHÔNG cử động (ngủ say, đứng im làm nền) hoặc bị đồ mềm/bối cảnh bao quanh mà tách lớp sẽ lộ (nằm hay ngồi trong chăn, xe, bồn tắm, giữa đám đông, qua vai) → MỘT scene trọn khung với người trong đó. ĐẶC BIỆT: người NGỒI hay NẰM trên ghế/sofa/giường/đệm là một phần của phòng trong nền (cảnh toàn/trung cảnh, nền là cả căn phòng có đồ đạc, nhất là nhiều người cùng ngồi) → luôn VẼ SẴN cả nhóm vào một ảnh, KHÔNG tách sprite rồi ghép (sprite ngồi lên đệm của nền luôn lệch chỗ ngồi, chân lơ lửng, không có bóng — người xem thấy như dán); phản ứng của từng người diễn bằng cắt sang shot cận (nền xoá phông + sprite cận) hoặc ảnh vẽ sẵn tư thế khác, không chừa chỗ trống nếu không có mục ghép đè. Nhân vật có chuyển động mà không tách an toàn được thì chia thành các tư thế chính vẽ sẵn nối bằng cắt; không để MỘT ảnh tĩnh cho cả shot nhân vật nói hay diễn.\n" +
  "  Đổi tư thế LỚN hoặc đổi chỗ chạm với đồ mềm (ngủ → ngồi dậy khỏi chăn, ngồi lún xuống sofa, bước xuống nước) KHÔNG diễn bằng sprite: cắt sang shot khác (cận đồ vật, cắt nhảy) rồi cho nhân vật đã ở tư thế mới, vẽ sẵn. Đồ vật CHE nhân vật khi tách rời: đứng yên → cutout riêng đặt TRÊN nhân vật; chuyển động cùng nhân vật (chăn tuột khi ngồi dậy) → vẽ trong sprite hoặc chuyển sang vẽ sẵn.\n" +
  '  Trước khi tách bất kỳ chủ thể nào, kiểm: (a) CHỖ CHẠM cứng, thấy rõ — không ghép NGƯỜI vào chỗ lún/bao quanh (đệm, chăn, nước, đám đông); (b) không có gì của nền phải che chủ thể — cutout luôn nằm ĐÈ LÊN nền, nên chủ thể ghép vào bối cảnh phải toàn thân chạm đất/ghế, không "từ ngực lên sau bàn"; nửa người chỉ khi chỗ cắt trùng mép khung; (c) CÙNG góc máy, tầm mắt, phối cảnh, ánh sáng với nền, ghi CỠ so với một vật trong nền ("ngồi thì đầu cao ngang chụp đèn"); (d) nền cùng TRẠNG THÁI với chủ thể ở mọi khung sprite (sprite còn nằm trong chăn thì nền không có chăn hất). (e) nền chỉ có những gì nằm SAU LƯNG chủ thể theo hướng nhìn của shot: nền cho khung cận (sprite cắt ở mép dưới) KHÔNG có mặt bàn, lưng ghế hay vật gì ở nửa dưới khung — vì sprite luôn đè lên, mặt bàn vẽ trong nền sẽ nằm SAU người, ngược với shot rộng nơi bàn ở trước người; cần mặt bàn trước người thì làm cutout riêng đặt trên sprite. Mô tả nền của khung cận và khung góc nhìn nhân vật (POV, góc ngược) KHÔNG chép nguyên mô tả cả căn phòng: chỉ giữ phần nằm trong hướng nhìn đó; POV từ chỗ nhân vật ngồi nhìn ra phía ĐỐI DIỆN của góc chính, không thấy lại chính chiếc ghế nhân vật đang ngồi hay bức tường sau lưng nhân vật ở góc chính. (f) MỖI ĐỒ VẬT CHỈ Ở MỘT LỚP, VÀ SPRITE KHÔNG BAO GIỜ MANG MẨU ĐỒ ĐẠC: sprite không vẽ MỘT PHẦN của đồ đạc to (mép bàn, mặt bàn, nửa sofa, thành giường) — mẩu đó chỉ rộng bằng ô sprite nên ghép vào khung thành tấm ván ngắn cụt hai đầu, phẳng, lơ lửng, không theo phối cảnh nền (lỗi V4 25/11/2026: sprite người dẫn vẽ kèm mép bàn gỗ và micro, nền cũng có bàn và micro → hai mặt bàn, hai micro, tay đặt trên tấm ván lơ lửng). Người NGỒI SAU BÀN (người dẫn kiểu podcast, bàn làm việc, bàn ăn, bàn học) ở trung cảnh: bàn và đồ đứng yên trên bàn (micro, màn hình, cốc) vẽ ĐỦ trong NỀN, đủ bề ngang theo phối cảnh, ghế bị bàn và người che nên không cần; sprite CHỈ vẽ người: thân cắt ngang ở MÉP XA của mặt bàn, cẳng tay và bàn tay đặt trên mặt bàn VÔ HÌNH, ghi rõ \"không vẽ bàn, không vẽ micro\" (như yên xe vô hình); box người: đáy box ở mặt bàn chỗ bàn tay đặt, mép dưới thân trùng mép xa mặt bàn. Đồ người dùng tay (cầm, nhấc, mở) mới là cutout riêng. Một món TRỌN VẸN nhỏ đi cùng người (ghế người ngồi toàn thân, vẽ cả chân ghế chạm sàn) được vẽ cùng sprite, khi đó nền của shot KHÔNG có món đó (ghi \"không có ghế ở chỗ người\"; kể cả khi mô tả nơi chốn trong BẢNG DÙNG CHUNG có nó — đây là ảnh nền khác). Đồ đã có trong nền thì sprite không vẽ lại. (g) TAY THUỘC VỀ NGƯỜI: người đã VẼ SẴN trong nền (qua vai, nhìn từ sau lưng) thì tay và đồ người đó đang cầm (điện thoại, cốc, giấy) cũng VẼ VÀO NỀN, đúng chỗ thân người, khuất một phần sau vai/mép bàn — KHÔNG làm sprite tay riêng vào từ mép dưới khung (ghép lên thành đôi tay to như góc nhìn thứ nhất lơ lửng giữa khung, không nối với vai; đồ "dưới mép bàn" lại nổi lên trên bàn — lỗi V4 cảnh 28, 25/11/2026). Muốn tay cử động trong sprite thì dùng POV THẬT: nền không có lưng người, chỉ cảnh người đó đang nhìn. Nội dung màn hình cần đọc rõ → thêm một shot cận màn hình riêng. Không đạt thì không tách — vẽ chủ thể vào nền (tự nhiên quan trọng hơn tiết kiệm một ảnh).\n' +
  "SPRITE SHEET (phong cách vẽ/hoạt hình, mặc định khi không rõ; cắt giấy → có thể tách bộ phận xoay/trượt; ảnh thật/3D → mỗi nhịp một ảnh tĩnh + chuyển động máy, không sprite khẩu hình):\n" +
  '- LUÔN LÀ CUTOUT: sprite chỉ chứa CHỦ THỂ chuyển động trên nền trơn, KHÔNG vẽ phòng, giường, cửa sổ vào từng khung (nền không giữ y hệt qua 8–12 khung, khung chỉ ~1/4 ảnh nên phóng ra vỡ nét, nền dính vào sprite thì không dùng lại được). Bối cảnh là MỘT ảnh "scene" riêng, giữ NGUYÊN suốt một hành động liền ở một chỗ (một nền, một góc máy cho mọi nhịp).\n' +
  '- MỘT SPRITE = MỘT NHỊP LIỀN, các khung đổi dần (nói, chớp mắt, thở, nuốt, gật, vẫy, với tay, màn hình sáng dần). Chuỗi nhiều tư thế là NHIỀU nhịp, mỗi nhịp một sprite, ghi "Nhịp k/n" đúng số nhịp, khung cuối nhịp trước = tư thế đầu nhịp sau, cùng cỡ và vị trí. Lưới mặc định 12 khung 4×3; 8 khung 4×2 cho cử động nhỏ hoặc nhân vật lớn trong ảnh; 16 khung 4×4 cho động tác phức tạp; mỗi 8 khung phát ≥ ~1,5s. Ghi rõ "sprite sheet", chủ thể, hành động, trạng thái đầu → cuối.\n' +
  '- Shot nhân vật diễn/nói không bao giờ chỉ là ảnh tĩnh: có lời → sprite "nói" (khẩu hình, chớp mắt, và ĐẦU/THÂN cũng cử động — đầu nghiêng/gật theo nhịp câu, vai lên xuống, tay ra dấu nhỏ — ghi rõ vào mô tả); mỗi hành động khác (gật gù, giơ tay, lắc đầu, quay sang) → sprite riêng; biểu cảm đổi hẳn giữa chừng → sprite riêng cho từng biểu cảm. Chỉ đứng làm nền → tối thiểu sprite thở/chớp mắt 8 khung. Đồ vật biến đổi (màn hình sáng dần hiện thông báo, nắp mở, cửa đóng, cốc đổ) → sprite; chỉ dịch chuyển nguyên khối, hình không đổi (trượt vào, nảy, bay, rung) → MỘT cutout thường, chuyển động làm lúc dựng. Nhiều chủ thể chuyển động độc lập → mỗi chủ thể một cutout/sprite.\n' +
  "- Nhiều nhân vật trong một khung: mỗi người một chỗ riêng, không ai che ai, ghi rõ bên trái/giữa/phải; nền có VẬT CHÍNH (đống lửa, cánh cửa) thì ghi nó ở đâu và cho người đứng HAI BÊN. Shot có từ hai người giữ ≥ 1,8s.\n" +
  'NỀN MÀU TRƠN (đen, trắng, một màu phẳng) KHÔNG tạo ảnh: mô tả "Nền màu: <tên màu hoặc #mã>", bộ dựng tự phủ; chỉ tạo ảnh khi nền có chất liệu/chi tiết (giấy, vân, sao, gradient có chủ đích). Nền màu trơn CHỈ dùng cho thẻ toàn chữ; shot có HÌNH (icon, đồ vật, dấu X…) đứng trên nền giấy có vân của video (dùng lại nền giấy đã có) hoặc nền của cảnh — hình trên màu phẳng trông thiếu nền.\n' +
  'GOM ITEM LẺ: đồ vật/icon TĨNH, tách nền, hiện NHỎ (≤ ~1/3 khung: icon, đạo cụ trên bàn, vật cầm tay ở toàn cảnh) → mô tả BẮT ĐẦU bằng "Item:", được vẽ chung MỘT ảnh lưới (tối đa 12 ô) rồi cắt — cùng một vật ở nhiều cảnh vẫn là MỘT item (mô tả y hệt). Vật hiện TO, vật chuyển động (sprite), ảnh thật và nhân vật thì ảnh riêng. Một khối thông tin (hồ sơ, thẻ, màn hình nhiều dòng) = MỘT ảnh liền, không tách mẩu để ghép. Ảnh nối/chỉ/khoanh (mũi tên, đường nối, vòng khoanh) chỉ vẽ ĐÚNG phần đó trên nền trơn, không vẽ lại thứ nó nối tới.\n' +
  'TÁI SỬ DỤNG ĐỂ ĐỠ LƯỢT TẠO ẢNH, nhưng không lạm dụng: nền không người và sprite lặp được (nói, chớp mắt, thở) của cùng nhân vật, cùng tư thế, cùng góc → mô tả Y HỆT để dùng chung một ảnh, không gắn chi tiết riêng của một cảnh vào (đồ cầm đổi theo cảnh thì thành cutout riêng); trước khi thêm ảnh mới xem đã có ảnh dùng lại được chưa; theo "BẢNG DÙNG CHUNG" và giới hạn chống lặp khi được cho.\n' +
  'TRÁI/PHẢI THEO GIẢI PHẪU: nhân vật quay mặt về máy thì tay PHẢI của họ nằm bên TRÁI khung (quay lưng/qua vai thì cùng bên). Mô tả ghi cả bên khung lẫn tay dùng; đồ ở bên nào của nhân vật thì dùng tay CÙNG BÊN, không bắt vắt chéo người. Tư thế khớp động từ ("bật ngồi dậy" = lưng thẳng, không tựa nằm); hành động giữa chừng (đang với, đang nhấc) phải HIỆN trong ảnh; đồ sắp cầm không biến khỏi chỗ cũ mà không có tay/chỗ mới.\n' +
  'VỊ TRÍ & GÓC (`placement`): chọn MỘT góc máy/phối cảnh cho cả cảnh và ghi nhất quán vào placement của MỌI ảnh. Nền: ghi góc/phối cảnh và chỗ chừa trống CHỈ khi có mục sẽ ghép đè. Cutout/sprite: ghi đặt ở đâu trong khung, nằm/đứng/ngồi trên bề mặt nào, nghiêng theo phối cảnh ra sao, quay hướng nào, chiếm bao nhiêu khung (vd. "Nằm ngửa trên mặt chăn giữa khung, nhìn từ trên xuống chéo 45° nên thân máy thu ngắn, hơi xoay ~15°, dài ~1/3 bề ngang khung"). Không vẽ vật nằm dẹt như ảnh chụp thẳng trên nền nhìn chéo. Audio/video: placement rỗng.\n' +
  'CÙNG BỘ (`sets`): mỗi ảnh cần vẽ ghi tên các BỘ LẶP LẠI mà ảnh đó cho thấy — nơi chốn (đúng tên nơi trong BẢNG DÙNG CHUNG nếu có, vd. "Phòng khách nhà Cô gái hẹn hò"), một bộ đồ vật được nhìn ở nhiều góc (vd. "Mâm cơm nhà Cô gái hẹn hò"), một đạo cụ lặp lại (vd. "Điện thoại của ông bố"). Cùng một bộ thì ghi ĐÚNG MỘT tên ở mọi ảnh, mọi cảnh, mọi góc: toàn cảnh, cận, POV, qua vai, cutout của chính vật đó; ảnh thấy cả phòng lẫn mâm thì ghi cả hai, bộ CHÍNH (cái ảnh chủ yếu nói về) đứng ĐẦU TIÊN — ảnh cận màn hình app thì app đứng đầu, ảnh toàn cảnh phòng có điện thoại nhỏ trên bàn thì phòng đứng đầu, app đứng sau. Không ghi nhân vật (đã có danh sách nhân vật), không ghi icon hay chữ; thứ chỉ xuất hiện trong một ảnh thì không ghi; audio/video và chữ editor: mảng rỗng. Gói tạo ảnh lấy ảnh ĐẦU TIÊN của mỗi bộ làm ẢNH GỐC cho các ảnh sau ("cùng bộ, chỉ đổi góc máy") — nên ảnh đầu tiên của bộ (thường là toàn cảnh) phải cho thấy rõ bộ đó: các món, cách bày, đồ đạc, màu và hoa văn.\n' +
  'KÍCH THƯỚC TƯƠNG QUAN: cỡ đồ vật ghi so với một VẬT CHUẨN trong cùng ảnh, không bằng từ mơ hồ ("to", "khổng lồ", "chiếm gần hết") — vd. "miếng thịt phủ 70–80% miệng bát, không vượt vành bát", "điện thoại dài ~1,5 lần đường kính bát cơm", "đĩa thịt rộng gấp ~2 bát". Chỗ CỐ Ý phóng đại để gây cười thì ghi rõ cái gì to ra và cái gì giữ cỡ thật ("miếng thịt to quá khổ, nhưng bát và đũa vẫn cỡ thật"). Ảnh cận chỉ là máy tiến lại gần: đồ vật giữ cỡ thật, không phóng to để lấp khung.\n' +
  SCREEN_BOX_RULE +
  "ẢNH THẬT HAY ẢNH AI — QUYẾT ĐỊNH CHO TỪNG TÀI NGUYÊN (người dùng 21/11/2026: 'ưu tiên nhân vật do AI tạo nhưng xen kẽ đời thực'). Hỏi lần lượt, câu nào đúng trước dùng câu đó: " +
  "(1) NHÂN VẬT (người dẫn, mọi người, con vật có biểu cảm hay chuyển động): LUÔN ảnh AI (sprite theo skill). " +
  "(2) Thứ cần CHỮ, nhãn, biển hiệu, màn hình/giao diện, logo, thông báo hay bất cứ gì phải VẼ THÊM vào ảnh; ký hiệu và hiệu ứng (dấu X, mũi tên, bong bóng, emoji, mây mưa, tia); thẻ và tiêu đề; thứ không có ngoài đời (ứng dụng, vật bịa trong tình huống giả định): ảnh AI. " +
  "(3) Cái CÓ THẬT được nêu đích danh và chính nó là bằng chứng (người thật, sự kiện, thương hiệu, sản phẩm, địa danh, trang báo): ảnh thật 'Ảnh thật: …' theo luật ẢNH THẬT. " +
  "(4) VẬT THẬT bất kỳ mà hình dạng thật quyết định, không cần vẽ chữ vào và không phải nhân vật: LUÔN là PNG ảnh thật tách nền GHÉP VÀO sprite, không tạo ảnh AI cho chúng, không vẽ chúng vào sprite (chi tiết ngay dưới). KHÔNG giới hạn ở một danh sách loại: phương tiện (xe máy, ô tô, xe đạp, thuyền, máy bay, tàu…) chỉ là MỘT nhóm trong số các vật dùng ảnh thật được; đồ nội thất, máy móc, thiết bị, công trình, cây cối, con vật không cần diễn xuất, đồ ăn, dụng cụ… cũng theo cùng nguyên tắc — tự phán đoán bằng câu hỏi 'ngoài đời nó trông thế nào thì mình cần đúng như vậy, và nó có cần diễn xuất hay mang chữ không?'. CHỈ tách thành PNG riêng khi vật NỔI BẬT: nhân vật dùng hoặc tác động tới nó (cưỡi, lái, mở, cầm, đẩy, ngồi lên, nhìn vào…) hoặc nó là tâm điểm của shot. Vật chỉ là đồ trang trí / phông của nơi chốn (tủ lạnh trong góc bếp, đàn piano ở cuối phòng, xe đậu xa ở hậu cảnh, cây bên đường) KHÔNG tách riêng: nó nằm trong ảnh nền như mọi thứ khác của nơi đó. " +
  "(5) ĐỒ VẬT NHỎ thật không cần chữ (tiền, ly, điện thoại, sổ, món ăn…): ghi 'Item: …' như thường; app tự đổi một phần sang ảnh thật tách nền theo công tắc 'Item ảnh thật' của video (tỉ lệ người dùng đặt). " +
  "(6) NỀN nơi chốn cỡ toàn/trung cảnh, KHÔNG người, không chữ: ghi rõ 'không người'; app tự đổi một phần sang ảnh thật theo công tắc 'Nền ảnh thật' (tỉ lệ người dùng đặt). Nền cận cảnh xoá phông, nền vẽ sẵn người, nền có chữ/biển hiệu: ảnh AI. " +
  "(7) Còn lại (minh hoạ chung, hình khối, biểu tượng không chữ): ảnh AI theo skill.\n" +
  "CHI TIẾT (4) — VẬT THẬT (PHƯƠNG TIỆN LÀ MỘT NHÓM) LÀ ẢNH THẬT, GHÉP VÀO SPRITE — KHÔNG TẠO ẢNH AI CHO CHÚNG (người dùng 21/11/2026: 'xe máy thì ghép png vào sprite, không tạo ảnh AI xe máy; không giới hạn loại phương tiện, đây chỉ là một trong những vật dùng ảnh thật được; ưu tiên nhân vật do AI tạo nhưng xen kẽ đời thực'): ví dụ xe máy, ô tô, xe đạp, thuyền, máy bay, máy giặt, tủ lạnh, đàn piano… và MỌI vật thật khác cùng loại (không chỉ các ví dụ này) KHÔNG vẽ bằng AI và KHÔNG vẽ vào sprite nhân vật. Mỗi vật là MỘT tài nguyên riêng, type 'image', layer 'cutout', mô tả bắt đầu 'Ảnh thật (tách nền): <vật>, nhìn <góc: nghiêng trái / nghiêng phải / chính diện / chéo 3/4>' — ghi đúng góc nhìn cần, vì app tìm PNG nền trong suốt đúng góc đó; không ghi chữ, logo, biển số cần vẽ vào. Nhân vật ngồi/lái/đứng cạnh vật đó vẫn là sprite AI RIÊNG, vẽ dáng ngồi trên yên VÔ HÌNH hoặc dáng đứng và TUYỆT ĐỐI không vẽ vật (vd. 'Sprite sheet 8 khung: Tùng ngồi dạng chân như đang ngồi trên yên xe máy, hai tay nắm tay lái vô hình, không vẽ xe'). Trong requiredAssets của shot, liệt kê vật TRƯỚC sprite (vật ở lớp dưới, người đè lên); box của người đè lên box của vật: hông người ở đúng yên/mặt ngồi của vật, chân người che phần trên của vật, chỉ phần dưới (bánh xe) lộ ra. KHÔNG áp dụng cho đồ vật nhỏ cầm tay hoặc để trên bàn (điện thoại, laptop, ly, sổ, tiền): những thứ đó theo mục 'Item:' và công tắc 'Item ảnh thật'.\n" +
  "TÍNH HỢP LÝ — kiểm từng mô tả như người quan sát đời thật: tư thế, hướng nhìn, cách cầm đúng như người thật làm (đọc điện thoại thì màn hình quay về phía nhân vật; nhìn camera nói thì hạ điện thoại, không chĩa màn hình vào ống kính). Khán giả cần thấy nội dung màn hình/giấy → cảnh cận riêng hoặc lớp phủ lúc dựng, trừ khi kịch bản cố ý cho chìa ra. Mọi khung của một sprite giữ cùng cách cầm, cùng tay, cùng hướng. Cảm xúc (?, !, mặt giận) đặt quanh/trên đầu người đang cảm thấy. Cảm xúc diễn bằng nét mặt, mắt, mồ hôi, tư thế — KHÔNG ghi màu da khác thường trong mô tả hay subject (mặt tái xanh, đỏ bừng như cà chua): model ảnh sẽ tô cả khuôn mặt đổi màu (đã ra ảnh mặt xanh lá). Muốn tái thì ghi mặt nhợt nhạt, mất sắc, không nêu màu xanh hay xám. Kịch bản thiếu dữ liệu (tên, nhãn, quan hệ) thì ghi thiếu, không bịa.\n" +
  'Ví dụ: điện thoại nằm trên chăn rồi sáng lên → nền chăn (không có điện thoại) + sprite "Điện thoại sáng dần, hiện thông báo \'…\'" (8 khung); người dẫn đứng trên nền giấy nói → nền giấy + sprite "nói" (12 khung) + "Nhịp 2/2" nếu còn hành động sau; nhân vật đang ngủ trong chăn → MỘT ảnh vẽ sẵn người nằm trong chăn.\n' +
  "Mô tả tài nguyên chỉ nói NỘI DUNG — không ghi phong cách hình (do skill đồ hoạ quyết định). Chữ cần hiện trong ảnh giữ NGUYÊN VĂN.";

/** The schema's "none" layer (audio/video) becomes no field at all. */
function normalizeAsset(asset: RequiredAsset): RequiredAsset {
  const { layer, placement, box, shot, text, sets, ...rest } = asset as Omit<
    RequiredAsset,
    "layer"
  > & {
    layer?: string;
  };
  const isImageLayer = layer === "scene" || layer === "cutout";
  // Editor text only on graphics, and only with words in it.
  const words = asset.type === "graphic" ? text?.trim() : undefined;
  // Pictures only (editor text draws nothing): the sets it shows, named once each.
  const setNames = isImageLayer && !words ? [...new Set((sets ?? []).map((s) => s.trim()).filter(Boolean))] : [];
  return {
    ...rest,
    ...(words ? { text: words } : {}),
    ...(setNames.length ? { sets: setNames } : {}),
    ...(isImageLayer ? { layer } : {}),
    ...(isImageLayer && placement?.trim()
      ? { placement: placement.trim() }
      : {}),
    ...(layer === "cutout" ? boxOf(box) : {}),
    ...(isImageLayer && shot && shot > 0 ? { shot } : {}),
  };
}

/** A usable on-screen box (inside the frame, not empty), clamped to the frame; none otherwise ("all 0" = no box). */
export function boxOf(box: AssetBox | undefined): { box: AssetBox } | Record<string, never> {
  if (!box) return {};
  const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const left = clamp(box.left);
  const top = clamp(box.top);
  const width = Math.min(1 - left, clamp(box.width));
  const height = Math.min(1 - top, clamp(box.height));
  if (width < 0.02 || height < 0.02) return {};
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { box: { left: r(left), top: r(top), width: r(width), height: r(height) } };
}

/** Shots in screen order, numbered 1..n; an image pointing at a shot that doesn't exist loses the link. */
export function normalizeShots(shots: SceneShot[] | undefined): SceneShot[] {
  return [...(shots ?? [])].sort((a, b) => a.order - b.order);
}

/**
 * How a code video's scenes are cut: cinecode's story step (MIT © 2026 Zakaria Fatahi, `.claude/skills/cinecode/SKILL.md`
 * §1 "The story": "Locations and times", "Write for what the rigs can do"), its lines quoted as written. Each place is
 * painted once as a "world", so the breakdown names places the same way each time; framing and camera are the
 * storyboard's (cinecode's shots), the composition the painter's (the drawing skill's step 1) — never this step's.
 */
export const CODE_SCENE_RULE =
  'VIDEO VẼ BẰNG CODE — chia cảnh theo bước 1 "The story" của cinecode: mỗi cảnh là MỘT NƠI ở MỘT GIỜ trong ngày (cinecode: "Locations and times: kit + time of day per scene … what happens there").\n' +
  '- `place`: nơi đó được vẽ một lần thành một "thế giới" và mọi cảnh ở đó quay trong cùng thế giới ấy. Một nơi quay lại thì ghi `place` bằng ĐÚNG những chữ đã ghi lần trước ("quán cà phê đầu hẻm" mọi lần, không lúc "quán cà phê" lúc "quán nước").\n' +
  "- `time`: giờ trong ngày, một trong tám giờ của cinecode: dawn, morning, noon, afternoon, golden, sunset, twilight, night. Cảnh liền nhau ở cùng nơi giữ cùng giờ, trừ khi lời kể cho thời gian trôi.\n" +
  "- Cắt sang cảnh mới khi đổi nơi hoặc đổi giờ, hoặc khi lời kể rẽ sang ý khác; không cắt cảnh chỉ để đổi góc máy — máy quay đi trong thế giới của cảnh.\n" +
  '- Mỗi cảnh có một cú xoay thấy được bằng hình (cinecode: "Every scene needs a turn you can see with the sound off."). Kể bằng thứ diễn viên làm được (cinecode: "tell the story with positions, walks, looks, poses, gestures, expressions, timing and the camera"): ai đứng đâu, nhìn gì, đổi dáng ra sao, ai vào ai ra.\n' +
  "- `characters`: ai có mặt trong cảnh và làm gì.\n" +
  "- `visualDescription`: CHUYỆN XẢY RA trên hình, theo thứ tự — nơi đó có gì cần cho chuyện, ai ở đó, làm gì, cú xoay. KHÔNG ghi cỡ khung, góc máy, chuyển động máy hay bố cục (chiếm bao nhiêu khung, ở bên nào): cỡ khung và máy là việc của từng shot ở bước Storyboard (cinecode: shot có \"size, move, action and lines\"), bố cục là việc của họa sĩ ở bước 1 của skill vẽ.\n";

/**
 * The scene-planning rules of a video format: how shots are broken down and what pictures they need.
 * "image" (stills: drawn scenes, cutouts, sprites) is today's pipeline; "clip" gets its own rules
 * (shots mapped to clips/b-roll) when that format is built.
 */
export function formatRules(format: VideoFormat): string {
  switch (format) {
    case "image":
      return DIRECTOR_RULE + "\n" + ASSET_LAYER_RULE;
    case "code":
      return CODE_SCENE_RULE;
    case "clip":
      throw new Error("Dạng video từ clip chưa có luật dựng cảnh.");
  }
}

/**
 * What a scene's `narration` is — repeated in the JSON schema itself, so it
 * holds even when a user overrides the task's prompt. The voiceover is
 * synthesized from it word for word, so it must be exactly the spoken text.
 */
export const NARRATION_RULE =
  "LỜI ĐỌC (`narration` của mỗi cảnh): chép NGUYÊN VĂN, đúng từng chữ, phần lời trong kịch bản sẽ được ĐỌC THÀNH TIẾNG trong cảnh đó (lời dẫn chuyện và lời thoại) — giọng đọc AI sẽ đọc đúng chuỗi này. " +
  'Không tóm tắt, không viết lại, không thêm chữ; bỏ ra ngoài mọi ghi chú hình ảnh/chỉ dẫn dựng (vd. phần trong [ngoặc vuông], "(cắt cảnh)", mô tả hành động không được đọc). ' +
  "Lời đọc của các cảnh nối tiếp nhau theo đúng thứ tự kịch bản: ghép lại phải ra toàn bộ phần lời của kịch bản, không sót, không lặp. Cảnh không có lời (chỉ hình) để chuỗi rỗng.";

/**
 * Where background music goes, as the script writer marks it. Music never runs under a whole video: only
 * the stretches that need it, each marked in the script so editing knows where it comes in and goes out.
 */
export const REAL_PHOTO_NOTE_RULE =
  "- ẢNH THẬT: mặc định mọi hình được tạo theo phong cách hình của video (phong cách đó đã là ảnh thật thì chỉ ghi cho thứ phải là ĐÚNG cái thật). Chỗ nào chính cái thật là bằng chứng (người thật nêu tên, sự kiện/tin tức có thật, ảnh chụp màn hình bài báo, sản phẩm/địa danh cụ thể) và người xem cần thấy ĐÚNG nó, ghi một dòng riêng [ẢNH THẬT: <cái cần tìm> — <vì sao phải là ảnh thật>] ngay trước câu tương ứng. " +
  "Một ĐỒ VẬT minh hoạ mà vẻ thật của nó mới thuyết phục (tờ tiền đúng mệnh giá, sản phẩm/bao bì có thật, món ăn, viên thuốc, giấy tờ/thẻ có thật, dụng cụ cụ thể) thì ghi [ẢNH THẬT (tách nền): <đồ vật> — <vì sao cần thấy cái thật>]. Không ghi cho minh hoạ chung chung.\n";

/**
 * Videos are published on platforms and for a general audience: the made-up system of a what-if is a private,
 * neutral app — never the state's. (The user, 20/11/2026, on "SỔ CHUYỆN ẤY QUỐC GIA": "hạn chế nhắc đến quốc gia
 * trong video clip".)
 */
export const NO_STATE_RULE =
  "- KHÔNG GẮN VỚI NHÀ NƯỚC: hệ thống/ứng dụng/sổ sách của tình huống giả định là của một công ty hay ứng dụng TƯ NHÂN, hư cấu, tên trung tính (vd. 'Sổ Chuyện Ấy'). KHÔNG dùng các chữ 'quốc gia', 'quốc dân', 'nhà nước', 'chính phủ', 'chính quyền' trong tên hay lời đọc, không để cơ quan công quyền (bộ, sở, cục, công an, cơ quan thuế) vận hành hệ thống hay xuất hiện trong chuyện đùa, không đặt tên tổ chức hay tòa nhà kiểu cơ quan ('Cục …', 'Sở …', biển đỏ chữ vàng) — công ty tư nhân là 'Công ty …' với biển hiệu thương mại, không dùng giấy tờ do nhà nước cấp (căn cước, hộ chiếu) làm chìa khoá tra cứu — dùng số điện thoại, tên đăng nhập hay mã QR. Hạn chế nhắc chính trị, chính trị gia, luật pháp: chỉ khi chính chủ đề của video là chuyện đó.\n";

export const GENRE_WRITING_RULE =
  "- THỂ LOẠI: viết đúng thể loại video được cho (nếu có) — thể loại quyết định giọng của cả kịch bản, không chỉ vài câu:\n" +
  "  · Hài hước: hài PHA XUYÊN SUỐT chứ không dồn vào vài câu đùa — giọng dí dỏm từ câu mở đầu, khoảng mỗi 3–5 câu (15–25 giây) có một nhịp cười. Kỹ thuật: tình huống đời thường ai cũng gặp rồi đẩy đến phi lý; lật kỳ vọng (dựng câu nghiêm túc, chữ cuối bẻ ngoặt); so sánh bất ngờ; người dẫn tự trào; phản ứng đơ/nghiêm mặt nói chuyện vô lý (deadpan); gọi lại (callback) câu đùa trước ở đoạn sau, nhất là ở kết. Câu chốt ngắn, chữ gây cười đặt CUỐI câu, trước nó một nhịp nghỉ. Hài phục vụ nội dung: thông tin vẫn đúng và đủ, ý chính vẫn rõ. Chủ đề nhạy cảm thì hài duyên, ẩn ý, không dung tục; không chế giễu ngoại hình, vùng miền, giới tính, nhóm yếu thế, không đùa vào bi kịch có thật.\n" +
  "  · Kể chuyện: một nhân vật, một hành trình — mở bằng tình huống, có xung đột, cao trào, kết có ý nghĩa; chi tiết cụ thể, gợi hình; hài chỉ điểm xuyết.\n" +
  "  · Phim tài liệu: giọng điềm tĩnh, chính xác; dữ kiện có thật, nói rõ nguồn khi nêu số liệu; không phóng đại, không đùa vào sự thật nghiêm túc.\n" +
  "  · Quảng cáo: 3 giây đầu chạm nỗi đau hoặc lợi ích; lợi ích trước tính năng; một thông điệp chính; kêu gọi hành động rõ ở cuối; không hứa quá sự thật.\n" +
  "  · Vlog: ngôi thứ nhất, giọng nói chuyện tự nhiên, cảm nhận cá nhân, khoảnh khắc thật; câu đệm đời thường được phép.\n" +
  "  · Bán hàng: nói thẳng với một người (\"bạn\") như nhắc bạn bè, không đọc quảng cáo; mỗi câu một ý, ngắn (khoảng 30–85 ký tự), vẽ được thành một cảnh. Sản phẩm là LỜI GIẢI của nỗi đau, không phải chủ đề của câu móc. Theo đúng thứ tự: (1) MÓC một câu — thói quen hằng ngày của người mua, nói đích danh, có chỗ/lúc cụ thể; (2) HẬU QUẢ 3–4 câu — MỘT chuỗi nguyên nhân → kết quả trên chính người xem, câu sau do câu trước gây ra, kết bằng cái giá người xem phải trả; không tả trời đất, phố xá cho có không khí, không gộp hai vấn đề, không dọa quá mức; (3) CÁCH MIỄN PHÍ trước, một câu có thao tác cụ thể — chỉ khi nó giải quyết đúng vấn đề ở phần (2) và người xem làm được ngay; không có, hoặc chỉ là mẹo gượng (đổi giờ đi làm, đi đường khác) thì bỏ phần này; (4) chỗ cách đó không đủ → SẢN PHẨM, tên/loại sản phẩm xuất hiện đúng một lần ở đây kèm chữ \"này\"; (5) TÍNH NĂNG → LỢI ÍCH 5–7 câu (không quá 7 tính năng), mỗi câu một tính năng nói bằng điều người dùng thấy hoặc cảm thấy, mỗi cái đáp lại một điều ở phần nỗi đau, thông số chỉ đi kèm điều nó làm được; ưu tiên điều người xem NHÌN hoặc THỬ được ngay (đèn đổi màu, viền ôm khít không hở), công dụng không nhìn thấy được thì gắn với một chi tiết thấy được, không liệt kê chung chung; (6) ĐỔI CÁCH NHÌN một câu 'vấn đề không nằm ở A mà ở B', lỗi thuộc món đồ cũ chứ không phải người xem; (7) CHỐT một câu có điều kiện ('bấm giỏ hàng nếu…'), một lần, không xin theo dõi, không 'nhanh tay kẻo hết'. Mở bài theo đúng phần (1)–(2) này, THAY cho luật MỞ BẰNG MỘT TÌNH HUỐNG (không cần cú lật, câu tiêu đề hay gọi lại). Chỉ dùng tính năng, thông số, giá, ưu đãi có trong ý tưởng/tài liệu của người dùng: không bịa số liệu, kiểm nghiệm, chứng nhận, 'bác sĩ khuyên'; không hứa chữa bệnh; không chê đích danh hãng khác; không dùng 'tuyệt vời', 'đỉnh cao', 'siêu phẩm'. Không cho thời lượng thì 60–70 giây; thời lượng dài hơn thì thêm chi tiết ở phần (2) và (5), không lặp lời mua.\n" +
  NO_STATE_RULE;

/**
 * How a script opens: a short situation from inside the video's own idea, not a greeting or a topic statement —
 * the user's rule after a video opened on "Xin chào các bạn…" ("cần … một tình huống mở đầu thì thú vị hơn").
 */
export const OPENING_RULE =
  "- MỞ BẰNG MỘT TÌNH HUỐNG (cold open): câu đầu tiên KHÔNG phải lời chào, giới thiệu kênh, tuyên bố chủ đề hay định nghĩa. Kịch bản mở bằng một tình huống cụ thể dài 8–15 giây (3–6 câu ngắn) thả người xem vào GIỮA chuyện: ai, đang ở đâu, đang làm gì, chuyện gì vừa xảy ra — chính chủ đề của video ĐANG DIỄN RA trước mắt (chủ đề \"nếu X thì sao\" → một khoảnh khắc trong thế giới đã có X; chủ đề giải thích Y → một người đang vướng đúng Y). Câu đầu đã có hình và hành động (không mở bằng câu chung chung); có lời thoại hoặc chi tiết gợi hình; tình huống kết bằng một cú bẻ, câu chốt hoặc câu hỏi treo, ngay sau đó mới đến tiêu đề/câu hỏi chính rồi lời chào (nếu có). Tiêu đề/câu hỏi chính là một câu ĐỌC THÀNH LỜI ngay dưới ghi chú hình của nó (người xem nghe và đọc cùng lúc) — không chỉ nằm trong ghi chú [..] hay dòng in đậm, vì như thế thành một thẻ tiêu đề câm. Ghi chú hình [..] cho từng nhịp của tình huống (nơi chốn, nhân vật, vật mang chuyện, phản ứng). Tình huống là chuyện CỦA video, không lạc đề, không gây sốc rẻ tiền, không lấy trước câu đùa đắt nhất của phần thân; phần thân hoặc kết nên gọi lại nó (callback). Theo thể loại: hài — chuyện đời thường đẩy đến phi lý, chốt bằng một câu cười; kể chuyện — nhân vật chính ngay trước biến cố; tài liệu — một chi tiết hay khoảnh khắc có thật gây tò mò (không bịa); quảng cáo — nỗi đau của khách hàng đang xảy ra; vlog — khoảnh khắc thật đang dở. Skill có cách mở bài riêng (lời chào, định nghĩa, tuyên bố chủ đề, rào trước) thì GIỮ nguyên phần đó và đặt NGAY SAU tình huống mở đầu — skill không thay được tình huống mở đầu, trừ khi skill ghi rõ \"không mở bằng tình huống\". " +
  "CHẤT LƯỢNG CỦA TÌNH HUỐNG — phải qua đủ tám phép thử, không đạt thì nghĩ tình huống khác (nghĩ ra ít nhất BA tình huống rồi chọn cái có cú lật bất ngờ nhất): " +
  "(1) NGƯỜI XEM HIỂU CHỦ ĐỀ TRONG HAI CÂU ĐẦU mà không cần ai giải thích — cho THẤY cái đang công khai bằng thứ cụ thể đọc được (một dòng chữ, một con số, một nhãn trên màn hình hoặc tờ giấy mà người chưa biết gì về video cũng hiểu), không dùng chi tiết mơ hồ kiểu 'cập nhật gần nhất: 3 năm trước' (của cái gì?); " +
  "(2) NHÂN VẬT CÓ ĐIỀU MUỐN (được tin, xin việc, cầu hôn, vay tiền, gây ấn tượng) và chủ đề ngáng đường hoặc giúp đường — có mục tiêu thì mới có chuyện, chỉ ngồi bị soi thì không; " +
  "(3) LEO THANG ít nhất hai nhịp rồi LẬT: nhịp sau phi lý hơn nhịp trước, rồi câu chốt đi NGƯỢC điều người xem vừa đoán; " +
  "(4) TRÁNH CÂU CHỐT DỄ ĐOÁN NHẤT: nếu người xem đoán ra câu chốt từ câu đầu thì nhạt — 'ai đó mở hồ sơ rồi cả nhà im lặng và thương hại' là ví dụ nhạt (phản ứng mặc định); tự hỏi 'phản ứng hiển nhiên là gì?' rồi chọn phản ứng khác; " +
  "(5) CỤ THỂ: tên, con số, vật, lời thoại thay cho tính từ ('ánh mắt thương cảm', 'không khí gượng gạo'); mỗi câu thoại có cái để cười hoặc để hiểu; " +
  "(6) CÂU ĐỌC ĐẦU TIÊN LÀ CÁI MÓC, KHÔNG PHẢI CÂU DỰNG CẢNH: câu đầu đã chứa thứ lạ nhất của tình huống (con số, dòng chữ, câu thoại gây sốc); ai, ở đâu để ghi chú hình [..] lo hoặc gói trong một câu ngắn ngay sau — ví dụ nhạt: 'Bạn đi phỏng vấn xin việc. Ngồi được một lúc thì…' (hai câu kể trước khi có gì lạ). Có thể kể ngược: cái lạ trước, chuyện dẫn tới nó sau; " +
  "(7) LUẬT CHƠI TỰ HIỂU: hành động làm lộ chủ đề (quét mã, mở ứng dụng, tra hồ sơ…) phải tự cho thấy nó là gì hoặc được nói rõ trong một câu — người xem không phải đoán vì sao nhân vật làm vậy; câu hỏi/tiêu đề chính đến trong khoảng 15 giây đầu, ngay sau cú lật; " +
  "(8) MỖI CÂU MỘT VIỆC, CÂU CHỐT ĐỨNG RIÊNG: bỏ chi tiết chỉ kéo thời gian (ăn được một lúc, rút điện thoại ra, nhìn quanh); chữ gây cười tách thành câu riêng sau một nhịp nghỉ (dấu chấm hoặc '…'), không nhét vào cuối một câu kể dài; cú lật cuối là câu ngắn nhất của tình huống. " +
  "KHAI THÁC TIỀN ĐỀ (ý tưởng giả định \"nếu X thì sao\", nhất là \"nếu X của mọi người đều công khai\"): trước khi viết, liệt kê ít nhất 15 hệ quả của tiền đề — ai sợ nhất, ai được lợi, cái gì bị lộ và với ai, nghề mới, quy tắc xã hội mới, cách lách, mặt tối, chuyện trong nhà/nơi làm việc/giới ăn chơi/người nổi tiếng (hư cấu, không tên người thật) — rồi chọn những cái ĐẮT nhất (người xem tò mò thật, chạm điều cấm kỵ, có xung đột). Mở đầu bằng một chuỗi nhanh 3–5 hệ quả đắt nhất ấy (mỗi cái một hai câu, có người, giờ, con số, leo thang) trong khoảng 15–30 giây đầu — người xem bấm vào vì tò mò đúng những chuyện đó; phần thân để một nhân vật đứng giữa và gây ra các hệ quả còn lại. Mỗi tình huống phải SUY RA ĐƯỢC từ luật của tiền đề (luật cho biết cái gì thì mới lộ cái đó); bỏ tình huống sáo rỗng (phản ứng ai cũng đoán trước, cảm giác chung chung không ai làm gì) và tình huống không gây hậu quả. " +
  "Tình huống mở đầu KHÔNG dùng bối cảnh của các đoạn thân (phần thân sẽ kể lại những nơi đó) — chọn nơi/việc khác để thân không lặp lại. " +
  "ĐOẠN DẪN NGẮN (đánh giá V37, 28/11/2026: gần một phút chào, nhắc đeo tai nghe, giải thích cách gọi, xin góp ý, rào đạo đức trước khi vào nội dung): sau tình huống mở đầu, lời chào + lưu ý + giới thiệu nội dung gộp lại tối đa ~12–16 giây lời đọc (khoảng 200–280 ký tự), mỗi ý một câu; không liệt kê hết các chương sẽ nói, không giải thích lại điều người xem đã hiểu, không thêm câu đùa ngoài lề không dẫn vào chủ đề.\n";

export const MUSIC_NOTE_RULE =
  "- NHẠC NỀN: ghi rõ đoạn nào chèn nhạc nền bằng ghi chú một dòng riêng: [NHẠC NỀN VÀO: <tính chất nhạc> — <vì sao đoạn này cần nhạc, người xem cần cảm thấy gì>] ngay trước câu đầu của đoạn, và [NHẠC NỀN RA] ngay sau câu cuối của đoạn. " +
  "Chỉ chèn nhạc ở đoạn CẦN: cảm xúc kéo dài (xúc động, buồn, ấm áp, hy vọng, day dứt), chuỗi hình ít lời/không lời, lời kết lắng đọng; mở đầu chỉ khi cần đặt không khí cho một khung cảnh. " +
  "KHÔNG chèn nhạc dưới phần giải thích thông tin hay đoạn hài/câu đùa (nhạc làm loãng nhịp hài). Phần lớn kịch bản chỉ 0–2 đoạn nhạc, mỗi đoạn ít nhất vài câu; không đoạn nào cần thì không ghi. Đây là mặc định — skill viết/skill thể loại của video nói khác thì theo skill.\n";

export const REAL_PHOTO_RULE =
  "ẢNH THẬT: mặc định mọi thứ được TẠO theo phong cách hình của video (kể cả thứ có thật ngoài đời). Có HAI kiểu ảnh thật, mỗi kiểu một chỗ dùng. " +
  "(1) ẢNH IN — khi chính cái thật là BẰNG CHỨNG: người thật được nêu tên, sự kiện/tin tức có thật, ảnh chụp màn hình bài báo/trang web/bài đăng, địa danh cụ thể được nêu tên — hoặc khi kịch bản ghi [ẢNH THẬT: …]. DÙNG ẢNH THẬT Ở MỌI THỂ LOẠI khi gặp những thứ đó, kể cả khi kịch bản KHÔNG ghi dấu [ẢNH THẬT: …] (dấu ấy chỉ là chỉ định thêm, không phải điều kiện). Thể loại chỉ quyết định mức độ: phim tài liệu, tin tức → dùng nhiều, cho mọi thứ có thật được nêu tên; hài hước, kể chuyện, quảng cáo, vlog → dùng cho cái thật được nêu cụ thể (người thật nêu tên, sự kiện hay tin tức có thật, thương hiệu/sản phẩm thật, địa danh, trang báo hay trang web có thật) nhưng KHÔNG cho nhân vật, tình huống tưởng tượng hay giả định của chính câu chuyện (người dẫn, ông sếp hay bà bán xôi chung chung vẫn vẽ theo phong cách của video). " +
  'Ghi trong requiredAssets: type "image", source "stock", layer "cutout", mô tả BẮT ĐẦU bằng "Ảnh thật:" rồi ghi đúng cái cần tìm và nguồn nên tìm (vd. "Ảnh thật: chân dung Elon Musk, ảnh báo chí rõ mặt", "Ảnh thật: ảnh chụp màn hình tiêu đề bài báo trên một trang tin lớn về …") — được đặt như MỘT TẤM ẢNH IN (viền, nghiêng nhẹ, không phủ kín khung) để tách khỏi phần hình còn lại. ' +
  "(2) VẬT THẬT TÁCH NỀN — một ĐỒ VẬT minh hoạ mà vẻ thật của nó mới làm người xem tin/hình dung đúng: tờ tiền đúng mệnh giá, sản phẩm/bao bì/nhãn hiệu có thật, món ăn, viên thuốc/hộp thuốc, giấy tờ/thẻ có thật, dụng cụ cụ thể — hoặc khi kịch bản ghi [ẢNH THẬT (tách nền): …]. Dùng được ở mọi thể loại, nhưng chỉ cho những thứ đó; đồ vật chung chung (điện thoại, cái ghế, bóng đèn ý tưởng), icon và mọi thứ có mặt/biểu cảm vẫn tạo theo phong cách của video. " +
  'Ghi: type "image", source "stock", layer "cutout", mô tả BẮT ĐẦU bằng "Ảnh thật (tách nền):" rồi ghi đúng vật cần tìm, nói rõ cần ảnh PNG nền trong suốt chụp chính diện, rõ nét (vd. "Ảnh thật (tách nền): hộp sữa <nhãn hiệu> mặt trước, PNG nền trong suốt") — được đặt như MỘT ITEM (cỡ, vị trí, vào–ra như các item khác), không phải tấm ảnh in. Tối đa 1 vật thật mỗi shot; cùng một vật thì cả video dùng một kiểu (đã thật thì luôn thật). ' +
  'KHÔNG dùng ảnh thật (cả hai kiểu) cho minh hoạ chung chung (văn phòng, đám đông, người không nêu tên) hay chỉ để "cho có hình"; không ảnh có watermark.';

/** Each scene's `music` — repeated in the JSON schema itself, so it holds when a user overrides the prompt. */
export const MUSIC_RULE =
  "NHẠC NỀN (`music` của mỗi cảnh): ghi rõ cảnh nào có nhạc nền. Nhạc nền KHÔNG phủ cả video — chỉ dùng ở đoạn CẦN: cảnh cảm xúc kéo dài (xúc động, buồn, ấm áp, hy vọng, day dứt), chuỗi hình ít lời/không lời, lời kết lắng đọng; mở đầu chỉ khi cần đặt không khí cho một khung cảnh. " +
  "Giải thích thông tin, đoạn hài/câu đùa → `use` = false. Kịch bản có ghi [NHẠC NỀN VÀO: …] … [NHẠC NỀN RA] thì theo ĐÚNG ghi chú: các cảnh nằm giữa hai mốc có `use` = true, mood và lý do lấy từ ghi chú. " +
  "Các cảnh liền nhau cùng `use` = true là MỘT đoạn nhạc liền (cùng mood); một đoạn nên dài ít nhất ~8 giây; phần lớn video chỉ 0–2 đoạn, tổng dưới ~40% thời lượng (mặc định — trừ khi skill dựng/skill thể loại của video nói khác). " +
  "`mood`: tính chất nhạc, vài chữ; `reason`: vì sao đoạn này cần nhạc — người xem cần cảm thấy gì (cả hai rỗng khi `use` = false). KHÔNG đưa nhạc nền vào requiredAssets — nhạc nền chỉ ghi ở `music`.";

const MUSIC_FIELD = {
  type: "object",
  description:
    "Background music under this scene. Music never runs under the whole video: use=true only where the stretch needs it (a lasting emotion, pictures with few words, a reflective closing), false for explaining and for jokes. Follows the script's [NHẠC NỀN VÀO: …] / [NHẠC NỀN RA] notes when present. Consecutive scenes with use=true are one stretch with one mood. mood/reason empty when use=false.",
  properties: {
    use: { type: "boolean" },
    mood: { type: "string" },
    reason: { type: "string" },
  },
  required: ["use", "mood", "reason"],
  additionalProperties: false,
} as const;

const NARRATION_FIELD = {
  type: "string",
  description:
    "Exact words spoken aloud in this scene, copied verbatim from the script (narration and dialogue only, no visual notes). Consecutive scenes' narration joined in order must reproduce the script's spoken text. Empty for a scene with no speech.",
} as const;

/**
 * Gives every scene and required asset a permanent `id` (kept as-is when
 * present, a fresh one when missing or duplicated). Picks, prompts and
 * timelines refer to assets by this id, never by position — positions shift
 * whenever scenes are renumbered or an asset list is re-planned.
 */
export function ensureSceneIds(scenes: ScriptScene[]): ScriptScene[] {
  const seen = new Set<string>();
  const fresh = (id: string | undefined) => {
    const value = id && !seen.has(id) ? id : randomUUID();
    seen.add(value);
    return value;
  };
  return scenes.map((scene) => ({
    ...scene,
    id: fresh(scene.id),
    requiredAssets: (scene.requiredAssets ?? []).map((asset) => ({
      ...asset,
      id: fresh(asset.id),
    })),
  }));
}

/** Required assets as shown to an AI: without ids (bookkeeping it can't use, and would only cost tokens). */
export function assetsForPrompt(
  assets: RequiredAsset[],
): Omit<RequiredAsset, "id">[] {
  return assets.map(({ id: _id, ...asset }) => asset);
}

export function withAssetLayers<T extends { scenes: ScriptScene[] }>(
  result: T,
): T {
  return {
    ...result,
    scenes: ensureSceneIds(result.scenes).map((scene) => {
      const shots = normalizeShots(scene.shots);
      const orders = new Set(shots.map((shot) => shot.order));
      return {
        ...scene,
        ...(shots.length ? { shots } : {}),
        requiredAssets: scene.requiredAssets
          .map(normalizeAsset)
          .map((asset) =>
            asset.shot && !orders.has(asset.shot)
              ? { ...asset, shot: undefined }
              : asset,
          ),
      };
    }),
  };
}

export const SCRIPT_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          content: { type: "string" },
          narration: NARRATION_FIELD,
          visualDescription: { type: "string" },
          estimatedDurationSec: { type: "integer" },
          narrativeRole: { type: "string", enum: NARRATIVE_ROLES },
          shotSize: { type: "string", enum: SHOT_SIZES },
          cameraMovement: { type: "string", enum: CAMERA_MOVEMENTS },
          heroMoment: { type: "boolean" },
          music: MUSIC_FIELD,
          characters: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                action: { type: "string" },
              },
              required: ["name", "action"],
              additionalProperties: false,
            },
          },
          shots: { type: "array", items: SCENE_SHOT_SCHEMA },
          requiredAssets: {
            type: "array",
            items: REQUIRED_ASSET_ITEM_SCHEMA,
          },
        },
        required: [
          "index",
          "content",
          "narration",
          "visualDescription",
          "estimatedDurationSec",
          "narrativeRole",
          "shotSize",
          "cameraMovement",
          "heroMoment",
          "music",
          "characters",
          "shots",
          "requiredAssets",
        ],
        additionalProperties: false,
      },
    },
    resources: {
      type: "object",
      properties: {
        shotCount: { type: "integer" },
        voiceover: { type: "string" },
        music: { type: "string" },
        images: { type: "array", items: { type: "string" } },
        notes: { type: "string" },
      },
      required: ["shotCount", "voiceover", "music", "images", "notes"],
      additionalProperties: false,
    },
    style: {
      type: "object",
      properties: {
        genre: { type: "string" },
        styleTags: { type: "array", items: { type: "string" } },
        toneDescription: { type: "string" },
      },
      required: ["genre", "styleTags", "toneDescription"],
      additionalProperties: false,
    },
  },
  required: ["scenes", "resources", "style"],
  additionalProperties: false,
} as const;

/**
 * The scene breakdown's answer: scenes WITHOUT shots and pictures — those are planned at the prompt step,
 * a few scenes at a time (`script.planShots`). Writing from a template still answers the full schema above.
 */
export const SCENE_BREAKDOWN_SCHEMA = (() => {
  const scene = SCRIPT_ANALYSIS_SCHEMA.properties.scenes.items;
  const {
    shots: _shots,
    requiredAssets: _assets,
    ...properties
  } = scene.properties;
  return {
    ...SCRIPT_ANALYSIS_SCHEMA,
    properties: {
      ...SCRIPT_ANALYSIS_SCHEMA.properties,
      scenes: {
        ...SCRIPT_ANALYSIS_SCHEMA.properties.scenes,
        items: {
          ...scene,
          properties,
          required: scene.required.filter(
            (k) => k !== "shots" && k !== "requiredAssets",
          ),
        },
      },
    },
  };
})();

/**
 * The breakdown a video of `format` is asked for: a code video's scenes each name their place and time of day
 * (`CODE_SCENE_RULE`: its world is painted once per place) and carry no framing — no `shotSize`/`cameraMovement`,
 * those are the storyboard's; an image video's is `SCENE_BREAKDOWN_SCHEMA` as it was (the AI caches keep their keys).
 */
export function breakdownSchemaFor(format: VideoFormat | undefined): typeof SCENE_BREAKDOWN_SCHEMA {
  if (format !== "code") return SCENE_BREAKDOWN_SCHEMA;
  const items = SCENE_BREAKDOWN_SCHEMA.properties.scenes.items;
  const { shotSize: _size, cameraMovement: _move, ...kept } = items.properties;
  return {
    ...SCENE_BREAKDOWN_SCHEMA,
    properties: {
      ...SCENE_BREAKDOWN_SCHEMA.properties,
      scenes: {
        ...SCENE_BREAKDOWN_SCHEMA.properties.scenes,
        items: {
          ...items,
          properties: { ...kept, place: { type: "string" }, time: { type: "string", enum: SCENE_TIMES } },
          required: [...items.required.filter((k) => k !== "shotSize" && k !== "cameraMovement"), "place", "time"],
        },
      },
    },
  } as unknown as typeof SCENE_BREAKDOWN_SCHEMA;
}
