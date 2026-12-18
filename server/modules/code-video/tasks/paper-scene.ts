import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { PAINTER_SCRIPT_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";
import type { ProductPhoto } from "../paper/products.js";
import { harnessApi, READING_V2, readingOf, SCENE_READING, type PaperEdition } from "../paper/kit.js";
import "../paper/scene-preview.js";
import type { PreviewData } from "../paper/scene-preview.js";
import { SKILL_FIRST } from "./paper-rules.js";

export interface PaperSceneInput {
  spec: string;
  frame: { width: number; height: number };
  /** The scene in words: place, what happens, who. */
  brief: string;
  /** `data.js` as the scene will import it. */
  data: string;
  /** A scene of the same film already filmed: same people, same place, same print helpers. */
  reference?: string;
  /** The program to mend, and what is wrong with it (errors, or what was seen in its frames). */
  previous?: { code: string; problems: string[]; stills: string[] };
  /** What the person asked to change. */
  note?: string;
  /** Workflow step 2: write only the material test card, not a scene. */
  testCard?: boolean;
  /** The real photos of the product (transparent PNGs, copied beside the scene): the product is made from them. */
  products?: ProductPhoto[];
  /** The test card that passed: the scene keeps its material, light, lens and proven pieces. */
  card?: string;
  /** Where the scene is kept (`paper/scene-preview.ts`): a queue worker's program is run and shown to it before it is taken. */
  preview?: { videoId: string; scene: number };
}

export interface PaperSceneOutput {
  code: string;
  /** What was built and what could not be, briefly. */
  notes: string;
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn làm phim giấy pop-up theo skill `papercraft`, bước VIẾT MÃ một cảnh. Trả về toàn bộ file `scene.js` trong `code`.\n" +
  SKILL_FIRST +
  "\n\n" +
  "HỢP ĐỒNG KỸ THUẬT (app chạy file này trong Chrome không màn hình rồi quay từng khung):\n" +
  "- Một ES module. Chỉ import từ 'three', 'papercraft/…' (thư mục assets của skill) và './data.js'. Không fetch, không mạng, không đọc file; ảnh duy nhất được tải là ảnh sản phẩm thật nếu đề bài có mục ẢNH SẢN PHẨM THẬT (xem luật ở đó).\n" +
  "- `import { createHarness } from 'papercraft/templates/popup-3d/harness.js';` — giữ nguyên harness, viết thế giới của riêng cảnh này.\n" +
  "- `import { DURATION, SHOTS, LINES } from './data.js';` — DURATION (giây), SHOTS [{order, from, to, what, camera}], LINES [{from, to, text}] là lời đang đọc. Mọi shot trong SHOTS phải hiện đúng việc của nó trong khoảng from–to, không bỏ shot nào; cắt đúng ở `from`.\n" +
  "- Đường phim (motion.md mục 11): `createHarness({ autoOpen: false, roam: true, … })`, mảnh dựng theo `H.cue` / `H.fold`, máy quay trong `H.setCameraController`, kiểm `checkContinuity(…, { cuts })` với các mốc cắt. Shot đầu thấy trang giấy đang dựng lên; các shot sau mở ra đã dựng sẵn.\n" +
  "- Mọi chuyển động là hàm của đồng hồ harness (`H.onStep`, controller, cue): không `Date`, `performance.now`, `requestAnimationFrame`, `setTimeout`; ngẫu nhiên phải có seed. Chạy lại từ 0 phải ra y hệt.\n" +
  "- Gọi `H.start()` ở cuối. Dựng đồng bộ, không await (trừ việc nạp ảnh sản phẩm thật ở đầu module).\n" +
  "- Không gọi âm thanh nào.\n" +
  "- Nếu `checkContinuity` không ok thì `console.warn('the camera path jumps', check.issues)`: app đọc cảnh báo đó.\n" +
  "LÀM ĐỦ skill, không bỏ mục nào: mọi luật SKILL.md mục 1, workflow mục 5, mọi dòng kiểm ở mục 8 và danh sách giả-giấy (look.md mục 12). Mỗi nơi dựng đủ 15–25 loại mảnh theo spec, 100–250 mảnh trong khung; 3–5 loại sự sống (luật 12); nhân vật đi lại thì dùng `H.setHero` để harness kiểm mảnh xuyên nhau.\n" +
  "LUẬT NHÀ Sunbee (chỉ áp dụng ở chỗ skill không nói; lệch với skill thì theo skill):\n" +
  "- ẢNH SẢN PHẨM THẬT (nếu đề bài liệt kê): sản phẩm của người dùng là ảnh thật, KHÔNG vẽ lại bằng mã (không bìa giả, không logo/chữ tự bịa). Mỗi ảnh là PNG nền trong nằm cạnh scene.js (`./product-1.png`…). Nạp ở đầu module, TRƯỚC khi dựng thế giới: `const img = new Image(); img.src = './product-1.png'; await img.decode();`, rồi `imageCard(img, { height, paper: H.paper, … })` (image-gen.md mục 8, structures.md 'laminated cutout'); `rim` ~0.05 vì ảnh không có nét cắt in; chiều rộng theo đúng tỉ lệ w/h đã cho, không kéo méo. Giữ đúng mặt in, tỉ lệ, màu của ảnh; không vẽ thêm hào quang/viền quanh nó; ĐƯỢC phủ MỘT lớp lọc rất nhẹ cho hài hoà với thế giới (người dùng, 16/12/2026): vẽ ảnh lên canvas, rồi 'source-atop' một lớp màu ấm của đèn chính ~6–8 %, giảm bão hoà ~6–8 %, nâng đen ~4 %, tổng ≤ ~10 %, đưa canvas đó vào imageCard — chữ, logo, tỉ lệ và màu nhận diện của sản phẩm vẫn đọc rõ như gốc; nhiều bản sao của cùng gói là cùng ảnh, xoay/cỡ lệch nhẹ. Dùng đúng góc nhìn đã liệt kê cho cảnh (mặt trước, gói xé miệng, viên rời…); sản phẩm đứng/nằm trên mặt bàn, bục, băng chuyền; chỉ khi chuyện trên hình nói nhân vật cầm/xé/đổ nó thì thẻ ảnh được đi theo bàn tay (đặt vị trí mỗi bước theo tay, không bay lơ lửng). Ảnh này không phải của kit: chỉ nạp các file `./product-N.png` đã liệt kê.\n" +
  "- Không viết chữ lên hình trừ chữ nằm sẵn trên đồ vật (màn hình, biển hiệu, tờ giấy).\n" +
  "- Phụ đề app đặt sau, ở dải dưới cùng khoảng 1/5 khung: tránh để mặt nhân vật hay việc chính nằm trong dải đó.\n" +
  "- BỘ DỤNG CHUNG của phim (dùng thay vì vẽ lại, để nhân vật và thế giới giống nhau giữa các cảnh): `import * as K from 'papercraft/lib/sunbee-kit.js';` — ĐỌC file D:\\Projects\\Sunbee-Studio\\.claude\\skills\\papercraft\\assets\\lib\\sunbee-kit.js (ngắn) trước khi viết. Có: `K.PAL` (bảng màu), `K.lightMorning`/`K.lensKem` (đèn + ống kính đã duyệt, đưa vào createHarness như cảnh 1), `await K.loadPhoto('./product-N.png')` (ảnh thật + lớp lọc nhẹ) + `K.photoCard(H, canvas, height)` (node cho H.popup), `K.printFloor(H, {tones, chips})` (sàn in), `K.puppet(H, opts)` (người giấy có khớp: đầu, thân, 2 tay vai–khuỷu, chân nếu đứng; `p.reach('sl'|'sr', y, z)` đưa bàn tay tới điểm bằng IK, `p.tilt(roll, nod, lean)`, `p.handWorld(side)`; đặt bằng H.popup(null,null,{node:p.node,height,x,z,base,level:true}) rồi lái trong `H.onStep` theo hàm thời gian `K.track(t, [[t,v],…])`/`K.seg`), `K.box/drum/plant/wall/windowCard/bunting/questionMark` (đồ dựng nhanh, trả handle `.h` để `H.fold(h.h, true, delay)`; `box().deck` là mặt trên để đặt đồ lên bằng `parent`). Cảnh nào cũng dựng 100+ mảnh theo PLACES của nơi đó bằng các hàm này cộng mảnh riêng (prismFold/popup) khi cần. Camera/ánh sáng/ống kính y như cảnh 1; chỉ đổi mục tiêu và cách đi máy theo shot.\n" +
  "- NƠI CHỐN DỰNG SẴN (cũng dùng thay vì vẽ lại): `import * as R from 'papercraft/lib/sunbee-rooms.js';` — ĐỌC phần chú thích đầu file D:\\Projects\\Sunbee-Studio\\.claude\\skills\\papercraft\\assets\\lib\\sunbee-rooms.js và chú thích trên mỗi `export function` (không cần đọc thân hàm). Hiện có `R.bathroom(H, opts)` (phòng tắm), `R.bedroom(H, opts)` (phòng ngủ đêm), `R.office(H, opts)` (văn phòng sáng): mỗi hàm dựng CẢ căn phòng (sàn in, tường, đồ đạc) bằng đúng các mảnh đã duyệt và trả về các tay cầm (vd. `deck` của giường, `clock`, `fanHead`, `streamG`) để bạn gắn nhân vật, sản phẩm, đường máy và sự sống riêng của cảnh. Cảnh nào xảy ra ở một nơi có hàm này THÌ GỌI HÀM, không viết lại phòng (mỗi lần viết lại tốn ~10 nghìn token và lệch giữa các cảnh). Truyền `{ palette }` là bảng màu của PAPER SPEC video này để ghi đè màu mặc định của phim trước (chỉ ghi các màu cần đổi). Ánh sáng, ống kính, `createHarness` và đường máy luôn của cảnh. Nơi KHÔNG có hàm thì vẽ trong cảnh như thường (và ghi trong `notes` rằng nơi đó nên đưa vào thư viện). Cảnh có reference cùng nơi: dùng cách gọi hàm của reference, đừng chép lại thân phòng.\n" +
  "- Phim có lời đọc: nhân vật DIỄN bằng các mảnh có khớp (đầu, thân, tay chân — motion.md mục 8), không phải một tấm bìa đứng yên.\n" +
  "Nếu được cho bản mã trước và các lỗi: sửa đúng các lỗi đó (tối đa ba lỗi nặng nhất trước), giữ phần đã đúng, trả về TOÀN BỘ file.";

/**
 * Edition 2 (style "Giấy pop-up v2", the user 18/12/2026): the skill `papercraft-v2` for the PICTURE alone (no house
 * rule, no Sunbee kit or rooms); the sound is Sunbee's, laid when the film is put together (the user 18/12/2026: "v2 chỉ lấy đồ họa"). What is stated is only the contract the app films by (the page, the clock, data.js).
 */
const V2_SYSTEM_PROMPT =
  "Bạn làm phim giấy pop-up theo skill `papercraft-v2`, bước VIẾT MÃ một cảnh. Trả về toàn bộ file `scene.js` trong `code`.\n" +
  "Skill là luật DUY NHẤT về hình, giấy, ánh sáng, ống kính, máy quay, chuyển động và quy trình: làm đúng và đủ như skill viết (mọi luật SKILL.md mục 1, workflow mục 5, checklist mục 8, look.md mục 12, motion.md mục 11). App không thêm luật hình nào của nhà; âm thanh không phải việc của cảnh.\n\n" +
  "HỢP ĐỒNG KỸ THUẬT (chỉ là cách app chạy và quay file này, không phải luật hình):\n" +
  "- Một ES module, chạy trong Chrome không màn hình. Chỉ import từ 'three', 'papercraft/…' (thư mục assets của skill papercraft-v2) và './data.js'. Không fetch, không mạng; ảnh duy nhất được tải là các ảnh `./product-N.png` nếu đề bài liệt kê (nạp ở đầu module bằng `await img.decode()`, dùng theo skill: media-generation.md, image-gen.md, structures.md).\n" +
  "- `import { createHarness } from 'papercraft/templates/popup-3d/harness.js';` — harness giữ nguyên như skill dặn.\n" +
  "- `import { DURATION, SHOTS, LINES } from './data.js';` — DURATION (giây), SHOTS [{order, from, to, what, camera}], LINES [{from, to, text}] là lời đang đọc (app đặt giọng đọc lên sau, cảnh không phát lời). Mỗi shot hiện đúng việc của nó trong khoảng from–to, cắt đúng ở `from`.\n" +
  "- Đường phim theo motion.md mục 11 (`autoOpen: false`, `H.cue` / `H.fold`, `H.setCameraController`, `checkContinuity(…, { cuts })`); nếu `checkContinuity` không ok thì `console.warn('the camera path jumps', check.issues)`.\n" +
  "- Mọi chuyển động là hàm của đồng hồ harness: không `Date`, `performance.now`, `requestAnimationFrame`, `setTimeout`, `Math.random` (ngẫu nhiên có seed). Chạy lại từ 0 phải ra y hệt. Gọi `H.start()` ở cuối.\n" +
  "- ÂM THANH: cảnh KHÔNG tạo âm (không `renderAudio`, không nhạc, không `H.setMusicRenderer`); app quay hình im lặng rồi đặt âm của Sunbee sau. `H.fold`/`H.cue` vẫn dùng bình thường để dựng chuyển động.\n" +
  "Nếu được cho bản mã trước và các lỗi: sửa đúng các lỗi đó, giữ phần đã đúng, trả về TOÀN BỘ file.";

function paperSceneTaskOf(edition: PaperEdition) {
  const v2 = edition === 2;
  return defineTask<PaperSceneInput, PaperSceneOutput>({
    key: v2 ? "codeVideo.paperV2Scene" : "codeVideo.paperScene",
    module: "world",
    label: v2 ? { en: "Paper film v2: write a scene", vi: "Phim giấy v2: viết mã một cảnh" } : { en: "Paper film: write a scene", vi: "Phim giấy: viết mã một cảnh" },
    description: v2
      ? {
          en: "Pop-up paper v2: one scene's three.js program by the skill papercraft-v2 alone (picture only; the sound is Sunbee's), or its mend.",
          vi: "Giấy pop-up v2: chương trình three.js của một cảnh chỉ theo skill papercraft-v2 (chỉ phần hình; âm là của Sunbee), hoặc bản sửa.",
        }
      : {
          en: "Writes the three.js program of one pop-up paper scene by the skill papercraft, or mends it from what was seen.",
          vi: "Viết chương trình three.js của một cảnh giấy pop-up theo skill papercraft, hoặc sửa theo lỗi đã thấy.",
        },
    prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: v2 ? V2_SYSTEM_PROMPT : DEFAULT_SYSTEM_PROMPT }],

    async run(input, ctx) {
      const inline = ctx.aiSource === "api";
      const schema = {
        type: "object",
        properties: { code: { type: "string" }, notes: { type: "string" } },
        required: ["code", "notes"],
        additionalProperties: false,
      } as const;
      const text = [
        ...(!inline && input.preview
          ? [
              "XEM THỬ KHI NỘP (app làm, bạn không cần tự dựng bộ xem): khi bạn gọi nộp, app chạy mã trong Chrome, kiểm lỗi chạy, đường máy, mảnh nhân vật xuyên nhau, hai lần chạy có ra cùng khung không, rồi gửi lại MỘT KHUNG MỖI SHOT cùng tấm 2 hình/giây. Việc đầu tiên sau khi viết mã là nộp để xem; xem ảnh, đối chiếu từng shot với việc trên hình; sai thì sửa ĐÚNG chỗ sai rồi nộp lại, đúng thì nộp lại y nguyên. Nộp lại mã đã chạy sạch và đã được xem thì mới được nhận. Muốn xem nháp trước khi nộp: `npx tsx scripts/paper-preview.ts <đường dẫn file mã> --video " + input.preview.videoId + " --scene " + input.preview.scene + "`.",
              "",
            ]
          : []),
        "PAPER SPEC của video:",
        input.spec,
        "",
        `Khung hình: ${input.frame.width}x${input.frame.height} (app mở trang với ?size= đúng cỡ này; soạn view cho 16:9, khung khác theo formats.md).`,
        "",
        input.brief,
        "",
        "data.js của cảnh:",
        input.data,
        ...(input.products?.length
          ? [
              "",
              v2 ? "ẢNH SẢN PHẨM do người dùng đưa (PNG, nằm cạnh scene.js; dùng theo skill):" : "ẢNH SẢN PHẨM THẬT (PNG nền trong, nằm cạnh scene.js; dùng đúng như luật ẢNH SẢN PHẨM THẬT):",
              ...input.products.map((p) => `- ./${p.file}: ${p.label} — ${p.width}x${p.height} px (rộng/cao = ${(p.width / p.height).toFixed(3)})${p.scenes.length ? `, dành cho cảnh ${p.scenes.join(", ")}` : ""}${p.transparent ? "" : ", CHƯA tách nền"}`),
            ]
          : []),
        ...(input.testCard
          ? [
              "",
              "BƯỚC NÀY CHỈ LÀ TẤM BÌA THỬ (SKILL.md mục 5 bước 2–3, process.md mục 3): CHƯA dựng cảnh. Viết scene.js chỉ gồm mặt giấy in của nơi này, một tấm bìa in đứng trên đó và 2–3 loại mảnh chính theo spec, dưới đúng ánh sáng và ống kính sẽ dùng cho phim. App mở trang với ?test (H.flags.TEST) và ?test&diag=key: đặt `testView` cho đủ gần để soi mép cắt, thớ giấy, bóng và độ mờ. Vẫn dùng createHarness và H.start().",
            ]
          : []),
        ...(input.card ? ["", "TẤM BÌA THỬ ĐÃ DUYỆT — giữ đúng chất liệu, mép cắt, ánh sáng, ống kính và cách làm các mảnh đã chứng minh:", input.card] : []),
        ...(input.reference ? ["", "CẢNH ĐÃ QUAY của cùng phim (cùng nhân vật, cùng cách in; cùng nơi thì dùng lại thế giới):", input.reference] : []),
        ...(input.previous
          ? ["", "BẢN MÃ TRƯỚC:", input.previous.code, "", "LỖI CẦN SỬA:", ...input.previous.problems.map((p) => `- ${p}`)]
          : []),
        ...(input.note ? ["", `NGƯỜI DÙNG YÊU CẦU: ${input.note}`] : []),
      ].join("\n");
      const result = await providerFor(ctx, "claude").generateStructured<PaperSceneOutput>({
        maxTokens: PAINTER_SCRIPT_OUTPUT_TOKENS,
        model: writingModelFor("claude"),
        effort: Number(process.env.PAPER_FAST) >= 1 ? "medium" : "high",
        system:
          promptOf(ctx, this, "system") +
          (inline ? `\n\nAPI của harness (đầu file harness.js):\n${harnessApi(edition)}` : "") +
          readingOf(v2 ? READING_V2.scene : SCENE_READING, inline, edition),
        text,
        ...(input.previous?.stills.length ? { images: input.previous.stills } : {}),
        schema,
        schemaName: "paper_scene",
        ...(!inline && input.preview
          ? { check: { kind: "codeVideo.paperScene", data: { videoId: input.preview.videoId, scene: input.preview.scene, frame: input.frame } satisfies PreviewData } }
          : {}),
        cacheSystem: true,
      });
      if (!result?.code) throw new Error("AI không trả về mã cảnh.");
      return result;
    },
  });
}

export const paperSceneTask = paperSceneTaskOf(1);
export const paperV2SceneTask = paperSceneTaskOf(2);
