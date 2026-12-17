import { writingModelFor } from "../../../../shared/script-cost-estimate.js";
import { SHORT_PICK_OUTPUT_TOKENS } from "../../../services/ai/limits.js";
import type { AiEffort, ProviderKey } from "../../../services/ai/providers/index.js";
import { defineTask, promptOf, providerFor } from "../../../services/ai/task.js";

/** A moment of the video a sound could go with. */
export interface SoundMomentItem {
  id: string;
  /**
   * "appear": something comes on screen; "punchline": a joke/reaction line just landed; "chapter": a big
   * chapter change; "hero": the scene's big event; "mood": a whole scene, for a bed under it (drone, ticking).
   */
  kind: "appear" | "punchline" | "chapter" | "hero" | "mood" | "planned";
  /** Seconds into the video. */
  atSec: number;
  /** How long it lasts (a "mood" moment: the scene). */
  durationSec?: number;
  /** What happens on screen (the element, the shot). */
  what: string;
  /** What the voice says there. */
  said: string;
  /** The scene's part in the story. */
  sceneRole: string;
  /** The meaning the rules would give it (a hint), if any. */
  hint?: string;
}

/** A sound of the library, as the AI sees it. */
export interface SoundOption {
  id: string;
  name: string;
  meanings: string[];
  /** How long it rings (ms), bright/dark, rising/falling. */
  activeMs: number;
  tone: string;
  /** What a listening model really heard in it (the name may lie), best first. */
  heard?: string[];
  /** When to use it, from the catalog ("Dùng khi …"). */
  use?: string;
}

export interface PickSoundsInput {
  moments: SoundMomentItem[];
  sounds: SoundOption[];
  /** Meaning keys with their description. */
  meanings: { key: string; vi: string }[];
  /** The video's genre in words ("hài hước"…). */
  videoGenre?: string;
  /** The editing skill's rules for sound (`audio-mix` + the shared numbers of `video-craft` §2 and the format's own §2), read whole. */
  skillRules?: string;
  provider: ProviderKey;
  model?: string;
  effort?: AiEffort;
}

export interface SoundPick {
  id: string;
  /** What the viewer should feel/understand here, in a few words — decided BEFORE the sound. */
  feeling: string;
  /** How big the event is: a small thing gets a small, short sound; only a big one a big, ringing one. */
  size: "small" | "medium" | "big";
  /** A sound id from the list, or "none". */
  sound: string;
  /** The meaning the sound plays here (a key): the same sound only ever serves one meaning. */
  meaning: string;
  /** A riser (sound id) that builds INTO this moment and ends on it, or "none". */
  leadIn: string;
  /** The sound the library lacks for this moment (told to the person to add by hand), or "" (absent in old answers). */
  need?: string;
}

export interface PickSoundsOutput {
  picks: SoundPick[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là sound designer cho video CÓ GIỌNG ĐỌC, theo đúng thể loại của video (\"Thể loại video\" nếu được cho): hài hước → được dùng âm hài/meme ở nhịp chốt; kể chuyện, phim tài liệu → âm thật, tiết chế, không meme; quảng cáo → nhấn gọn, sạch; vlog → âm thật đời thường. Giọng là vua: mật độ âm thưa–vừa, âm kịch (riser, braam, drone) hiếm. Âm thanh để người xem TIN và CẢM, không để lấp chỗ trống.\n" +
  "CÁCH CHỌN — với MỖI khoảnh khắc, làm đúng thứ tự:\n" +
  "① feeling: viết vài chữ người xem cần cảm thấy/hiểu gì ở đây (ví dụ \"tò mò chờ đáp án\", \"điện thoại vừa có tin\", \"ngượng sau câu đùa\", \"áp lực sắp hết giờ\"). Không có cảm giác nào cần nhấn → sound \"none\".\n" +
  "② size: độ lớn sự việc. small (icon, chạm, tick) → âm nhỏ, ngắn, khô; medium; big (cú lộ lớn, va chạm thật, sự thật nặng) mới được âm lớn, vang. Icon nhỏ không bao giờ dùng tiếng nổ.\n" +
  "③ Âm THẬT trước: thứ trên hình thật sự phát ra tiếng gì (lật giấy, gõ phím, thông báo, bước chân, cửa đóng)? Có thì chọn đúng tiếng đó. Không có tiếng thật mới thêm âm nhấn (whoosh cho chuyển động, hit cho chốt, meme cho nhịp hài).\n" +
  "④ Rồi mới chọn sound có HÌNH DẠNG tạo ra cảm giác đó (xem độ dài vang, âm sắc sáng/trầm, đi lên/xuống): sắp có chuyện → âm đi lên; sức mạnh → trầm, vang; nhấn hành động → ngắn, khô; lỗi máy → nhiễu sáng; áp lực thời gian → tích tắc.\n" +
  "MA TRẬN: điện thoại nhận thông báo → ping mềm (chỉ đúng lúc đó); chạm/mở màn hình → click khô; hiện thông tin trung tính → tick nhỏ; card/tài liệu → lật/trượt giấy; mũi tên/đường nối hiện ra → bút chì chỉ khi nó được VẼ DẦN như nét tay, còn lại swoosh/tick nhỏ; icon nhỏ → pop nhỏ; thông tin tiêu cực, rời nhóm, giảm → blip đi xuống; cảnh báo/sự thật nặng → thịch trầm nhỏ; chuyển chương lớn → whoosh ngắn; end card/kết êm → sting ấm; máy lỗi, bị hack, màn hình nhiễu → glitch.\n" +
  "LEADIN (riser): chỉ cho cú lộ thật sự đáng chờ — số liệu gây sốc, đáp án câu hỏi đã treo, sự thật lớn của cảnh (thường là hero, đôi khi appear/chapter). Riser KẾT THÚC đúng khoảnh khắc đó, rồi sound của khoảnh khắc là cú chạm (hit/thịch/tick). Tối đa khoảng 1 riser mỗi 20–30 giây; còn lại leadIn \"none\".\n" +
  "BRAAM: chỉ cho MỘT khoảnh khắc nghiêm trọng/quy mô lớn nhất cả video, hoặc không dùng — nghe lần hai là nhàm. Không dùng cho hài.\n" +
  "MOOD (cả cảnh): chọn NỀN dưới cả cảnh — drone khi cảnh thật sự hồi hộp/đáng sợ/nghiêm trọng (nguy hiểm, mất mát, căng thẳng); clock khi cảnh nói về deadline, đếm ngược, hết giờ. Cảnh vui, trung tính, kể/thuật bình thường → \"none\". Phần lớn cảnh là \"none\".\n" +
  "KHÔNG dùng: chuông/ding sáng kiểu \"thành công\" cho thứ không phải thông báo hay thành công thật; tiếng tiền cho con số chỉ hiện trên màn hình (không có tiền thật); va chạm lớn cho icon nhỏ; âm cho chữ chỉ vì chữ có hiệu ứng; âm kinh dị/drone cho cảnh vui, disclaimer.\n" +
  "ÂM MEME (nghĩa có chữ MEME) là gia vị: chỉ ở NHỊP HÀI — punchline vừa rơi, mặt đơ/ngượng sau câu đùa, thất bại, bối rối \"???\", lo lắng toát mồ hôi; chọn đúng sắc thái (ngượng → awkward, thất vọng → fail, câu đùa khô → gag, bối rối → confused, sốc thật sự → shock nhưng RẤT hiếm). Không meme cho cảnh nghiêm túc; video không phải hài: không hai âm meme trong ~8 giây; không để meme lố hơn câu đùa. Âm meme chỉ cho khoảnh khắc punchline/hero; âm punchline rơi SAU câu chốt.\n" +
  "VIDEO HÀI (Thể loại video = hài hước): âm MEME là lựa chọn ĐẦU TIÊN — mọi câu chốt và mọi phản ứng/cảm xúc của nhân vật (ngượng, sợ, toát mồ hôi, nuốt nước bọt, liếc nhìn, sốc, im lặng khó xử, thở phào) dùng âm meme đúng sắc thái thay cho âm thật; âm thật chỉ còn cho đồ vật/thao tác không mang cảm xúc (điện thoại rung, lật giấy, cửa). Meme cách nhau ≥ ~3,5 giây; vẫn không meme lố hơn câu đùa.\n" +
  "ÂM ẤM/DỄ THƯƠNG (blushing, cute, sting ấm) chỉ cho khoảnh khắc ấm áp, đáng yêu thật hoặc end card — không cho câu nghiêm túc, cảnh báo, chuyện nhạy cảm.\n" +
  "TÁI SỬ DỤNG: một âm cho một nghĩa (mọi lần chạm UI dùng một họ click; mọi lần lật giấy dùng một họ giấy); một âm đã gắn một nghĩa (vd. âm thông báo) không dùng lại cho nghĩa khác (biểu đồ, sơ đồ, end card). Cùng một việc không chồng nhiều tiếng; riser→hit là một chuỗi, được.\n" +
  "Im lặng tốt hơn âm sai. Với mỗi id trả về: feeling, size, sound (id âm hoặc \"none\"), meaning (khoá nghĩa âm đảm nhận), leadIn (id riser hoặc \"none\"), need (khi khoảnh khắc ĐÁNG có âm mà danh sách không có âm nào đúng nên phải để \"none\": ghi ngắn âm cần THÊM vào thư viện để người dùng tự tải, vd. \"tiếng khay nhẫn gỗ run lạch cạch\"; có âm đúng hoặc im lặng là đúng → \"\"). Trả về đúng JSON theo schema, đủ mọi id.";

export const pickSoundsTask = defineTask<PickSoundsInput, PickSoundsOutput>({
  key: "editPlan.pickSounds",
  module: "editPlan",
  label: {
    en: "Choose each moment's sound effect",
    vi: "Chọn hiệu ứng âm thanh cho từng khoảnh khắc",
  },
  description: {
    en: "For every moment that could have a sound (something appears, a punchline lands, a chapter changes, a whole tense scene) it first names the feeling and the size of the event, then picks the library sound whose meaning and shape fit — a riser that builds into a reveal, a bed under a tense scene, meme sounds on comedic beats — or none.",
    vi: "Với từng khoảnh khắc có thể có âm (vật xuất hiện, câu đùa rơi, chuyển chương, cả một cảnh căng), trước hết nêu cảm giác cần có và độ lớn sự việc, rồi chọn âm trong thư viện đúng nghĩa và hình dạng — riser dẫn vào cú lộ, nền dưới cảnh căng, âm meme cho nhịp hài — hoặc không dùng âm.",
  },
  prompts: [{ key: "system", label: { en: "Main instructions", vi: "Hướng dẫn chính" }, default: DEFAULT_SYSTEM_PROMPT }],

  async run(input, ctx) {
    const risers = input.sounds.filter((s) => s.meanings.includes("riser")).map((s) => s.id);
    const schema = {
      type: "object",
      properties: {
        picks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", enum: input.moments.map((m) => m.id) },
              feeling: { type: "string" },
              size: { type: "string", enum: ["small", "medium", "big"] },
              sound: { type: "string", enum: ["none", ...input.sounds.map((s) => s.id)] },
              meaning: { type: "string", enum: input.meanings.map((m) => m.key) },
              leadIn: { type: "string", enum: ["none", ...risers] },
              need: { type: "string" },
            },
            required: ["id", "feeling", "size", "sound", "meaning", "leadIn", "need"],
            additionalProperties: false,
          },
        },
      },
      required: ["picks"],
      additionalProperties: false,
    } as const;
    const text = [
      ...(input.videoGenre ? [`Thể loại video: ${input.videoGenre}.`, ""] : []),
      ...(input.skillRules
        ? [`LUẬT CỦA SKILL audio-mix (và số chung video-craft §2) về ÂM THANH — đọc kỹ rồi áp dụng cho từng khoảnh khắc; khi các mục lệch nhau thì SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng:\n${input.skillRules}`, ""]
        : []),
      ...(input.moments.some((m) => m.kind === "planned")
        ? [
            "KHOẢNH KHẮC \"planned\" đã được lên kế hoạch ở bước dựng cảnh (\"trên hình\" ghi cái gì phát ra tiếng, chức năng, chất liệu, cỡ, cảm xúc): chọn đúng âm theo mô tả đó, giữ đúng cỡ; chỉ \"none\" khi thư viện thật sự không có âm hợp. Âm hài/meme chỉ khi mô tả nói là hài.",
            "",
          ]
        : []),
      "NGHĨA ÂM THANH:",
      ...input.meanings.map((m) => `- ${m.key}: ${m.vi}`),
      "",
      "THƯ VIỆN (id | tên | nghĩa | độ dài vang | âm sắc | NGHE THẬT | dùng khi) — chọn theo \"dùng khi\" và \"nghe thật\" (một mô hình nghe đã nghe file: tên file có thể sai), không theo tên:",
      ...input.sounds.map(
        (s) => `- ${s.id} | ${s.name} | ${s.meanings.join(", ") || "?"} | ${s.activeMs} ms | ${s.tone}${s.heard ? ` | nghe thật: ${s.heard.join(", ")}` : ""}${s.use ? ` | ${s.use}` : ""}`,
      ),
      "",
      "CÁC KHOẢNH KHẮC (theo thời gian):",
      ...input.moments.map(
        (m) =>
          `- id=${m.id} | ${m.atSec.toFixed(1)}s${m.durationSec ? ` (dài ${m.durationSec.toFixed(1)}s)` : ""} | ${m.kind} | cảnh: ${m.sceneRole}${m.hint ? ` | gợi ý: ${m.hint}` : ""}\n  trên hình: ${JSON.stringify(m.what)}\n  lời đọc: ${JSON.stringify(m.said)}`,
      ),
    ].join("\n");
    const result = await providerFor(ctx, input.provider).generateStructured<PickSoundsOutput>({
      maxTokens: SHORT_PICK_OUTPUT_TOKENS,
      model: input.model ?? writingModelFor(input.provider),
      effort: input.effort ?? "medium",
      system: promptOf(ctx, this, "system"),
      text,
      schema,
      schemaName: "sound_picks",
    });
    if (!result?.picks) throw new Error("AI không trả về âm thanh.");
    return result;
  },
});
