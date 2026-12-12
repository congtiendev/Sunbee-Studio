import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import {
  POSES,
  RESTS_ON,
  type ReviewObservation,
} from "../review/observations.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

/** One shot of the built video, as the reviewer sees it (its frame is `images[image]`). */
export interface ReviewShotInput {
  /** "s3/2": scene 3, shot 2. */
  id: string;
  startSec: number;
  durationSec: number;
  image?: number;
  /** What the voice says while it is on (subtitle lines). */
  said: string;
  /** Seconds of it with nobody speaking. */
  silentSec: number;
  /** The pictures on it, bottom first: clip id, what it shows, its box on screen (shares of the frame). */
  layers: {
    clipId: string;
    what: string;
    box: [number, number, number, number];
    /** Who decided its place and which builder rules moved it after (the layout trace). */
    placedBy?: string;
  }[];
  /** The sound effects that start on it: clip id, when (seconds of the video), which file, what it is for. */
  sounds: { clipId: string; atSec: number; name: string; meaning: string }[];
  /** More pictures of this shot (`images[image]`): its start and end (to see motion), and enlarged parts around people. */
  extras?: { label: string; image: number; atSec?: number }[];
  /** When the main picture was taken (seconds of the video). */
  frameSec?: number;
}

export interface ReviewVideoInput {
  shots: ReviewShotInput[];
  /** Frames (data URLs), one per shot. */
  images: string[];
  /** The video's genre in words ("hài hước"…). */
  videoGenre?: string;
  /** The sound meanings a new sound may be asked for (key: what it is). */
  meanings: { key: string; vi: string }[];
  /** What earlier rounds found and changed (so a fix isn't undone or asked again). */
  history: string[];
  /** The editing skill's rules read whole (`video-craft` + `capcut-editing` + `audio-mix` §8). */
  skillRules?: string;
  /** Errors already seen in these shots (by what the AI observed): each MUST get a finding with a fix. */
  mustFix?: { shot: string; problem: string }[];
  /** Notes kept from earlier builds ("needs a new picture") on these shots: looked at again, still there or not. */
  recheck?: { id: string; shot: string; problem: string }[];
  provider: ProviderKey;
}

export type ReviewFixKind =
  | "none"
  | "shot.drop"
  | "layer.box"
  | "layer.flip"
  | "sound.remove"
  | "sound.move"
  | "sound.add";

export interface ReviewFinding {
  shot: string;
  problem: string;
  /** How bad: "high" breaks the video (a person floating, a sound on the wrong thing), "low" is polish. */
  severity: "high" | "low";
  /**
   * The step that owns the fault (plan "tối ưu quy trình", giai đoạn 5): only "edit" is fixed here by a box, a flip or a
   * sound; a picture drawn wrong (facing, crop, a photo among drawings, a typo on a screen), shots planned wrong, or the
   * script go back to their step as a note — never covered by moving or mirroring.
   */
  owner?: "picture" | "edit" | "shots" | "script";
  fix: {
    kind: ReviewFixKind;
    /** layer.box / sound.remove / sound.move: the clip; none: the picture to make again. */
    clipId: string;
    /** layer.box: the new box (shares of the frame); -1 when not used. */
    left: number;
    top: number;
    width: number;
    height: number;
    /** sound.move / sound.add: when, in seconds of the video; -1 when not used. */
    atSec: number;
    /** sound.add: the meaning key of the sound to add; "" when not used. */
    meaning: string;
  };
}

export interface ReviewVideoOutput {
  satisfied: boolean;
  findings: ReviewFinding[];
  /** What it saw, person by person, in each shot (the code reads errors from it). */
  observations: ReviewObservation[];
  /** Of `recheck`, each note looked at again: what the frames show now, in time order, and whether it is still there. */
  rechecked: { id: string; whatYouSee: string; stillThere: boolean }[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người DỰNG VIDEO kỳ cựu, xem lại một bản dựng từ ảnh (tranh nhân vật ghép lên nền, giọng đọc, phụ đề, hiệu ứng âm thanh) trước khi giao cho khách. Mỗi shot có một khung hình (ẢNH #k) chụp ở giữa shot, kèm lời đọc trong shot, số giây im lặng, các lớp hình (id, là gì, khung trên màn hình [trái, trên, rộng, cao] theo tỉ lệ khung) và các âm thanh (id, giây, tên file, dùng cho việc gì).\n" +
  'BƯỚC 1 — QUAN SÁT (điền `observations`, TRƯỚC khi kết luận): với MỖI shot, liệt kê từng NGƯỜI nhìn thấy trong khung ẢNH (who = tên hoặc vài chữ như "người mẹ áo tím"). Với mỗi người ghi pose (sitting/standing/lying/other) và restsOn = thứ mà MÔNG (nếu ngồi) hoặc BÀN CHÂN (nếu đứng) đang chạm TRONG ẢNH: seat = đệm ghế/sofa/giường; floor = sàn; table-or-shelf = mặt bàn, kệ, tủ; backrest-or-armrest = lưng tựa hoặc tay vịn; air = lơ lửng không chạm gì; not-visible = bị khung cắt. hiddenByOther = true khi người ấy bị người/vật khác che gần hết hoặc chồng lên nhau (như ngồi lên đùi). Quan sát bằng MẮT trên ảnh, không suy từ mô tả. GÓC NHÌN: tranh thường nhìn chếch từ trên xuống, bàn nước đặt PHÍA TRƯỚC sofa nên bàn chân người ngồi sofa hay chồng lên vùng bàn nước TRÊN ẢNH mà thực tế vẫn thả xuống sàn — đó KHÔNG phải ngồi trên bàn. Với người NGỒI chỉ xét MÔNG: có đệm ghế/sofa ngay dưới mông (mông trên mặt đệm, lưng gần lưng tựa) thì restsOn = seat dù chân chồng lên bàn; chỉ ghi table-or-shelf khi chính MÔNG nằm trên mặt bàn/kệ, không có đệm nào dưới mông. Không nhìn thấy ai thì để people rỗng.\n' +
  "ẢNH THÊM: ngoài ẢNH chính, một shot có thể có ảnh ĐẦU và CUỐI shot (so với ảnh chính để thấy người nhảy chỗ, hình giật, thứ hiện/mất sai lúc) và ảnh CẬN của từng người (phóng to quanh người ấy để nhìn kỹ mông ngồi lên đâu, bàn chân chạm gì, tay cầm gì, có bị che không). Dùng ảnh cận để điền quan sát cho chính xác; ảnh cận là một phần của khung nên đừng coi phần bị cắt là lỗi. SỐ/CHỮ ĐỔI THEO CHỦ Ý: khi mô tả lớp hình nói nó đổi dần (đếm lên/xuống, cuộn màn hình, hiện dần, gõ thêm) thì số/chữ khác nhau giữa các ảnh của shot là ĐÚNG — đọc theo THỨ TỰ THỜI GIAN ghi ở mỗi shot (ảnh chính ở giữa shot, không phải ảnh đầu); chỉ là lỗi khi nó đi NGƯỢC chiều mô tả hoặc nhảy lung tung theo thời gian.\n" +
  "BƯỚC 2 — Tìm những chỗ BẤT HỢP LÝ mà người xem thấy ngay, theo thứ tự quan trọng:\n" +
  "- HÌNH: người NGỒI phải ngồi trên ĐỆM ghế/sofa (mông trên mặt đệm, lưng tựa vào lưng ghế) — không ngồi trên lưng tựa hay tay vịn, không treo lơ lửng trước ghế; người ĐỨNG có chân chạm sàn; nhìn kỹ từng người trong cảnh toàn, cả người ở xa (V4 cảnh 6: Linh ngồi trên lưng tựa sofa). Người/đồ vật lơ lửng không chạm sàn/mặt bàn, sai cỡ thật so với vật cạnh nó, đồ vật đè lên mặt người, vật treo/dựng của nền (đèn, khung ảnh) dính trên đỉnh đầu, tay/ống tay cụt giữa khung, phụ đề đè chữ cần đọc trong hình, người bị cắt mất mặt, hai shot liền nhau gần như giống hệt (cùng người, chỉ khác cỡ chút ít → như bị vấp).\n" +
  "- CHỦ CỦA LỖI (`owner`, bắt buộc): \"picture\" khi lỗi nằm trong chính ẢNH — vẽ quay ngược hướng, cận quá chặt hay mất cằm, ảnh chụp lẫn giữa tranh vẽ, chữ sai trên màn hình/giấy, thiếu/thừa vật trong ảnh, đồ trong nền vẽ trùng — thì kind \"none\" với clipId của ảnh đó, KHÔNG dời khung hay lật để che; \"shots\" khi shot lên sai (thiếu hình cho câu, shot thừa); \"script\" khi lời đọc/đoạn dẫn dài lê thê; \"edit\" khi chỉ cách dựng sai (chỗ, cỡ, thời điểm, âm) — chỉ lỗi \"edit\" mới sửa bằng layer.box, layer.flip hay sound.*.\n" +
  "- LỖI ĐÃ GẶP — nhận ra và sửa ngay bằng đúng một kiểu sửa: (a) người ngồi sau bàn của NỀN mà thân đè qua mặt bàn xuống đáy khung: layer.box dời ĐÁY người lên đúng mép bàn (mép XA của mặt bàn nếu ảnh người không vẽ bàn, mép GẦN nếu có vẽ); (b) người dẫn với đúng HAI hình minh hoạ mà cả hai nằm cùng một phía, hoặc người dẫn lệch giữa: layer.box đặt người ra giữa, mỗi hình một bên, cùng độ cao và cỡ; (c) hai người cùng khung có liên quan nhau (nói chuyện, ngồi cạnh, canh chừng, hẹn hò — ngồi hay đứng, có bàn hay không) mà một người quay lưng/chân/mặt hướng ra xa người kia: layer.flip người đó (nhìn ghế: lưng ghế nằm SAU lưng người, người quay về phía ngược lưng ghế); người đứng thấp hơn người ngồi cạnh: layer.box phóng người đứng (đáy giữ nguyên); (d) bong bóng thoại/nghĩ không nằm ngay trên đầu người nói: layer.box dời bong bóng lên đầu người đó; (e) tay hay lớp cắt phẳng ở một cạnh (tay cầm điện thoại, chùm sáng từ trên xuống) mà mép cắt không chạm mép khung: layer.box cho mép cắt chạm mép khung; (f) chữ bị mép khung cắt (kể cả lúc máy đẩy vào): layer.box với clipId của CHỮ, dời vào trong; (g) hai chữ đè nhau: layer.box dời một chữ; (g2) thẻ trên nền giấy trơn mà hình ở trên, chữ ở dưới cách nhau cả một dải trống (> ~15% khung): layer.box dời nhóm thấp lên sát nhóm trên; nhãn tiêu đề lặp quá nhỏ đọc không ra hoặc đè đồ vật của nền: layer.box phóng to hoặc dời ra chỗ trống; (g3) nhãn chữ của một hình (\"HẸN HÒ\" dưới trái tim, \"KINH TẾ\" dưới đồng xu) to bằng hoặc hơn chính hình đó, hoặc đè lên hình: layer.box với clipId của CHỮ — nhỏ hơn hình (hẹp hơn hình, cao không quá ~1/3 hình), đặt ngay dưới hình; (g4) hình minh hoạ hiện trên một cảnh có người mà nền vẫn sáng như cũ, hình chìm vào nền: kind none, clipId = hình đó (bộ dựng làm tối nền); (g5) shot không có người mà vật chính của shot (giỏ trái cây, đĩa trên bàn) không có từ khung đầu, chỉ thấy nền trống rồi mới hiện: kind none, clipId = vật đó; (g6) shot đổi giữa câu đang đọc (lời bị cắt ngang): kind none, clipId = hình nền của shot sau; (g7) hai người ngồi hai đầu một cái bàn mà không đối xứng qua bàn — một người đè lên chân/mặt bàn, người kia tách xa đầu bàn: layer.box đặt mỗi người ngay ngoài một đầu bàn, cách đều, cùng đường sàn; (g8) người ngồi sau bàn mà dải bàn/chân bàn nhỏ vẽ kèm người lộ lên trên mặt bàn của nền, hay người lơ lửng hở khe trên mép bàn: layer.box hạ người xuống cho đáy khuất sau mép xa của bàn; (g9) shot có \"ẢNH CẢNH MẪU\" (bố cục đích vẽ trước) mà bản dựng khác nó — người/vật lệch chỗ hay cỡ, người quay ngược hướng so với ảnh mẫu, dấu X/khoanh không nằm trên vật của nó: layer.box đưa lớp về đúng chỗ và cỡ của nó trong ảnh mẫu; layer.flip khi quay ngược; ảnh mẫu là đích, không phải bản dựng (chữ và người trong ảnh mẫu không phải lỗi thiếu của bản dựng khi bản dựng có lớp đó); (h) nền mờ làm mất mặt người, shot gần như trống trên nền giấy, người đứng hình như tượng, thẻ chương chỉ một hình nhỏ: không sửa được bằng khung — kind none, clipId = lớp cần làm lại (bộ dựng sẽ điền hình có sẵn). Các dòng [đo bằng máy …] là lỗi bộ dựng ĐÃ ĐO: nhìn đúng chỗ đó, nếu thật thì sửa bằng kiểu ở trên.\n" +
  "- BIỂU CẢM KHÔNG PHẢI LỖI: dấu hỏi, dấu chấm than, giọt mồ hôi, gân giận, bong bóng suy nghĩ/thoại của một người được ĐẶT CỐ Ý sát đầu, chạm tóc hoặc chồng nhẹ lên một góc mặt (kể cả che một phần một mắt) — đó là cách vẽ biểu cảm, KHÔNG báo lỗi và KHÔNG dời nó (27/11/2026, người dùng: \"dấu biểu cảm như này thì không phải lỗi\"). Chỉ báo khi nó che gần hết khuôn mặt (không còn thấy mặt là ai) hoặc nằm ở người khác, không phải người đang cảm thấy.\n" +
  "- NHỊP: shot đứng im lâu không ai nói, không có gì xảy ra; shot quá ngắn không kịp nhìn; shot thừa không thêm thông tin.\n" +
  "- ÂM: âm không khớp việc trên hình hoặc sai cảm xúc; âm rơi trước câu chốt thay vì sau; phản ứng/câu chốt quan trọng thiếu âm; âm quá dày. Video HÀI: phản ứng và câu chốt ưu tiên âm meme đúng sắc thái.\n" +
  'Với MỖI chỗ, chọn MỘT cách sửa trong danh sách (fix.kind), điền đủ tham số, các ô không dùng để -1 hoặc "":\n' +
  "- shot.drop: bỏ shot thừa/lặp (không bỏ shot duy nhất của cảnh).\n" +
  "- layer.box: đặt lại khung của MỘT lớp (clipId của lớp đó, left/top/width/height theo tỉ lệ khung, giữ đúng tỉ lệ ảnh của nó): dùng cho vật lơ lửng, sai cỡ, đè mặt, dính đèn trên đầu. Chủ yếu DỜI hình; chỉ phóng to khi người/vật rõ ràng quá nhỏ so với đồ đạc quanh nó (mỗi lần phóng tối đa ~8%), không phóng to người đã vừa cỡ.\n" +
  "- TAY/CÁNH TAY CỤT (bàn tay cầm điện thoại, tay vào từ mép): mép cắt ở cổ tay/ống tay LUÔN chạm mép khung — không bao giờ đặt khung làm tay rời mép (tay lơ lửng là lỗi người dùng đã bắt sửa); muốn đẩy phần trên lên thì PHÓNG TO giữ đáy chạm mép, không dời lên. Bộ dựng tự dán mép cắt vào mép khung.\n" +
  "- layer.flip: LẬT NGANG một lớp (clipId của lớp đó; các số để -1): dùng khi người quay SAI HƯỚNG — ngồi ở bàn mà thân/đầu gối hướng ra xa bàn hoặc xa người đang nói chuyện cùng, chỉ ngoái đầu lại; người nhìn ra ngoài khung trong khi phải nhìn người kia. Không lật hình có chữ.\n" +
  "- sound.remove: bỏ âm sai (clipId của âm). sound.move: dời âm tới giây atSec (vd. ngay sau chữ cuối của câu chốt). sound.add: thêm âm có nghĩa `meaning` (một khoá trong danh sách nghĩa) ở giây atSec.\n" +
  '- none: chỉ sửa được bằng ảnh mới (nhân vật vẽ lệch, sprite giật, sai chi tiết trong ảnh, cần góc khác…) — clipId = id lớp hình cần TẠO LẠI; problem ghi rõ ảnh mới phải khác ảnh cũ ở điểm nào (để người vẽ lại làm đúng), vd. "điện thoại phải hiện 12, không phải 47".\n' +
  "Người ngồi sai chỗ (trên bàn, trên lưng tựa, lơ lửng): dời hộp để MÔNG nằm ở mặt đệm ghế mà nền cho thấy, bàn chân thả xuống sàn; KHÔNG phóng to người để sửa. Nếu `ĐÃ SỬA Ở VÒNG TRƯỚC` đã dời hộp người đó mà mông giờ nằm trên đệm thì KHÔNG báo lại và KHÔNG dời tiếp (dời thêm lên trên làm người trôi khỏi đệm, dựa vào lưng tựa quá cao).\n" +
  "HIỆU ỨNG ĐANG CHẠY KHÔNG PHẢI LỖI: ảnh đầu/cuối shot có thể chụp đúng lúc chữ/hình đang hiện dần, đang gõ từng chữ, đang trượt vào, đang mờ ra, hoặc đang chuyển cảnh — chữ thiếu nửa, mờ nửa, lệch chỗ trong lúc đó là trạng thái DỞ DANG của hiệu ứng. Chỉ báo khi lỗi còn ở ảnh chính (chụp lúc mọi thứ đã đứng yên) hoặc rõ ràng không do hiệu ứng.\n" +
  "Chỉ báo lỗi THẬT, cụ thể (shot nào, cái gì, vì sao). Không báo lại những gì `ĐÃ SỬA Ở VÒNG TRƯỚC` (kể cả những gì người dùng KHÔNG muốn sửa) và không sửa ngược lại chúng. Không có lỗi đáng kể → satisfied = true, findings rỗng. Viết problem bằng tiếng Việt, ngắn gọn.";

export const reviewVideoTask = defineTask<ReviewVideoInput, ReviewVideoOutput>({
  key: "editPlan.reviewVideo",
  module: "editPlan",
  label: {
    en: "Review the built video and fix it",
    vi: "Xem lại bản dựng và tự sửa",
  },
  description: {
    en: "After a build, looks at a frame of every shot with its words, silences and sounds, lists what a viewer would find wrong, and picks a fix for each (drop a shot, move a picture, remove/move/add a sound) — applied and checked again, up to three rounds.",
    vi: "Dựng xong, xem khung hình từng shot cùng lời đọc, khoảng lặng và âm thanh, liệt kê chỗ người xem thấy bất hợp lý và chọn cách sửa (bỏ shot, đặt lại hình, bỏ/dời/thêm âm) — áp dụng rồi xem lại, tối đa ba vòng.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Review instructions", vi: "Cách xem lại" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const kinds: ReviewFixKind[] = [
      "none",
      "shot.drop",
      "layer.box",
      "layer.flip",
      "sound.remove",
      "sound.move",
      "sound.add",
    ];
    const schema = {
      type: "object",
      properties: {
        satisfied: { type: "boolean" },
        // What it saw, written first: the model answers better by looking person by person than by judging the whole.
        observations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shot: { type: "string" },
              people: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    who: { type: "string" },
                    pose: { type: "string", enum: [...POSES] },
                    restsOn: { type: "string", enum: [...RESTS_ON] },
                    hiddenByOther: { type: "boolean" },
                  },
                  required: ["who", "pose", "restsOn", "hiddenByOther"],
                  additionalProperties: false,
                },
              },
            },
            required: ["shot", "people"],
            additionalProperties: false,
          },
        },
        rechecked: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              whatYouSee: { type: "string" },
              stillThere: { type: "boolean" },
            },
            required: ["id", "whatYouSee", "stillThere"],
            additionalProperties: false,
          },
        },
        findings: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shot: { type: "string" },
              problem: { type: "string" },
              severity: { type: "string", enum: ["high", "low"] },
              owner: { type: "string", enum: ["picture", "edit", "shots", "script"] },
              fix: {
                type: "object",
                properties: {
                  kind: { type: "string", enum: kinds },
                  clipId: { type: "string" },
                  left: { type: "number" },
                  top: { type: "number" },
                  width: { type: "number" },
                  height: { type: "number" },
                  atSec: { type: "number" },
                  meaning: { type: "string" },
                },
                required: [
                  "kind",
                  "clipId",
                  "left",
                  "top",
                  "width",
                  "height",
                  "atSec",
                  "meaning",
                ],
                additionalProperties: false,
              },
            },
            required: ["shot", "problem", "severity", "owner", "fix"],
            additionalProperties: false,
          },
        },
      },
      required: ["observations", "satisfied", "findings", "rechecked"],
      additionalProperties: false,
    } as const;
    const box = (b: [number, number, number, number]) =>
      `[${b.map((v) => v.toFixed(2)).join(", ")}]`;
    const text = [
      `Thể loại video: ${input.videoGenre ?? "(không rõ)"}`,
      "",
      "CÁC SHOT (theo thứ tự):",
      '("đặt bởi" của một lớp = ai quyết chỗ của nó và luật nào của bộ dựng đã dời nó sau đó. Lớp đặt theo ảnh cảnh mẫu mà sai chỗ/hướng là lỗi của ảnh mẫu → owner "picture"; lớp bị một luật của bộ dựng dời sai là lỗi dựng → owner "edit", nêu tên luật đó trong problem.)',
      ...input.shots.map((s) =>
        [
          `- ${s.id} | ${s.startSec.toFixed(1)}–${(s.startSec + s.durationSec).toFixed(1)} s (${s.durationSec.toFixed(1)} s, im lặng ${s.silentSec.toFixed(1)} s)${s.image !== undefined ? ` | ẢNH #${s.image + 1}${s.frameSec !== undefined ? ` (chính, lúc ${s.frameSec.toFixed(1)} s)` : ""}` : ""}`,
          `  lời: ${s.said || "(không có)"}`,
          ...s.layers.map(
            (l) => `  · lớp ${l.clipId}: ${l.what} | khung ${box(l.box)}${l.placedBy ? ` | đặt bởi: ${l.placedBy}` : ""}`,
          ),
          ...(s.extras?.length
            ? [
                `  ảnh thêm của shot này: ${s.extras.map((e) => `ẢNH #${e.image + 1} = ${e.label}`).join("; ")}`,
              ]
            : []),
          // The frames of the shot in the order they are SEEN (the main one is mid-shot, not first): what changes
          // is read in this order — V4 24/11/2026: a counter 3 → 12 → 12 was read "12 → 3 → 12" from the list order.
          ...(s.image !== undefined &&
          s.frameSec !== undefined &&
          s.extras?.some((e) => e.atSec !== undefined)
            ? [
                `  THỨ TỰ THỜI GIAN của các ảnh shot này: ${[
                  { n: s.image + 1, at: s.frameSec },
                  ...s.extras.flatMap((e) =>
                    e.atSec !== undefined && !/^CẬN/.test(e.label)
                      ? [{ n: e.image + 1, at: e.atSec }]
                      : [],
                  ),
                ]
                  .sort((a, b) => a.at - b.at)
                  .map((f) => `ẢNH #${f.n} (${f.at.toFixed(1)} s)`)
                  .join(" → ")}`,
              ]
            : []),
          ...s.sounds.map(
            (x) =>
              `  ♪ ${x.clipId} @ ${x.atSec.toFixed(2)} s: ${x.name} (${x.meaning})`,
          ),
        ].join("\n"),
      ),
      "",
      `NGHĨA ÂM có thể thêm (meaning): ${input.meanings.map((m) => `${m.key} = ${m.vi}`).join("; ")}`,
      "",
      input.history.length
        ? `ĐÃ SỬA Ở VÒNG TRƯỚC:\n${input.history.map((h) => `- ${h}`).join("\n")}`
        : "",
      input.mustFix?.length
        ? `\nDANH SÁCH CẦN KIỂM LẠI — lần xem đầu ghi nhận các lỗi này. NHÌN LẠI kỹ ảnh chính và ảnh cận của từng shot, điền lại \`observations\` cho shot đó theo đúng điều bạn thấy bây giờ (nhớ: chân chồng lên bàn nước trên ảnh nhưng mông trên đệm sofa là seat, không phải lỗi). Nếu quan sát đầu SAI thì điền observations đúng và KHÔNG tạo finding cho shot đó. Nếu lỗi là THẬT thì PHẢI có một finding (đúng shot) với fix cụ thể (layer.box dời hình cho đúng chỗ, hoặc shot.drop…); chỉ dùng "none" khi chỉ ảnh mới sửa được:\n${input.mustFix.map((m) => `- ${m.shot}: ${m.problem}`).join("\n")}`
        : "",
      input.recheck?.length
        ? `\nGHI CHÚ CŨ CẦN NHÌN LẠI — các lỗi này được ghi ở lần dựng trước (cần ảnh mới). NHÌN LẠI ảnh chính, ảnh đầu/cuối và ảnh cận của đúng shot đó NGAY BÂY GIỜ, như chưa từng đọc ghi chú. Với MỖI id điền vào \`rechecked\`: whatYouSee = điều bạn THẤY ở từng ảnh của shot theo THỨ TỰ THỜI GIAN (vd. "ảnh #3 lúc 44.6 s hiện số 3 → ảnh #2 lúc 46.3 s hiện 12 → ảnh #4 lúc 47.3 s hiện 12"); stillThere = true CHỈ khi điều bạn vừa tả cho thấy đúng lỗi đó (nhớ: đổi dần theo chủ ý của mô tả lớp hình không phải lỗi). Không tạo finding mới cho những lỗi này:\n${input.recheck.map((r) => `- [${r.id}] ${r.shot}: ${r.problem}`).join("\n")}`
        : "",
      input.skillRules
        ? `\nLUẬT DỰNG CỦA NHÀ (tham khảo):\n${input.skillRules}`
        : "",
    ].join("\n");
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<ReviewVideoOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: writingModelFor(input.provider),
      effort: "medium",
      system: promptOf(ctx, this, "system"),
      text,
      ...(input.images.length
        ? {
            images: input.images,
            // Each frame captioned where it is sent: which shot, which frame, when.
            imageLabels: input.images.map((_, i) => {
              const main = input.shots.find((s) => s.image === i);
              if (main)
                return `ẢNH #${i + 1} — ${main.id}, ảnh chính${main.frameSec !== undefined ? ` lúc ${main.frameSec.toFixed(1)} s` : ""}:`;
              for (const s of input.shots) {
                const extra = s.extras?.find((e) => e.image === i);
                if (extra)
                  return `ẢNH #${i + 1} — ${s.id}, ${extra.label}${extra.atSec !== undefined && !/\(\d/.test(extra.label) ? ` lúc ${extra.atSec.toFixed(1)} s` : ""}:`;
              }
              return `ẢNH #${i + 1}:`;
            }),
          }
        : {}),
      schema,
      schemaName: "video_review",
    });
    if (!result) throw new Error("AI không trả về kết quả xem lại.");
    return {
      satisfied: result.satisfied === true,
      findings: result.findings ?? [],
      observations: result.observations ?? [],
      rechecked: result.rechecked ?? [],
    };
  },
});
