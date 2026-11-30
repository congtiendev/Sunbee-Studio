import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";

export interface PickMemesInput {
  /** The cards of the video in the order they play: `index` points back at one, the words go in whole. */
  /** `pictures`: how many pictures or videos the card shows (the video holds on them a moment once it is read). */
  /** `hearts`: the card's likes on Threads (the most liked are the video's high points). */
  cards: {
    index: number;
    text: string;
    seconds: number;
    pictures?: number;
    hearts?: number;
  }[];
  /** The memes to choose from: their name, the situation they are for, their feeling tags. */
  memes: { index: number; name: string; description: string; tags: string[] }[];
  /** The sound effects to choose from: their name and what they are for. */
  sounds: { index: number; name: string; use: string; seconds?: number }[];
  /** The most memes the video may have (one for every two cards); fewer when fewer moments call for one. 0: no memes. */
  wanted: number;
  /** The pictures of the cards that show some (the card's screenshot, as a data URL), for the AI to look at. */
  images?: { card: number; image: string }[];
  provider: ProviderKey;
}

export interface PickMemesResult {
  /**
   * What a card gets for its moment: a meme, a sound effect, or both. Cards left out get neither. The sound of a card
   * plays as its words end (the punchline lands, then the sound).
   */
  items: { card: number; meme?: number; sound?: number }[];
}

/** The cards with pictures (their indexes) that the answer left without a sound. */
/** How many of the most liked cards must get a sound (the video's high points: 29/11, a 1,600-heart punchline had none). */
const TOP_CARDS_WITH_SOUND = 4;

/** The cards that must get a sound: those with pictures, and the most liked ones. */
function mustSound(cards: PickMemesInput["cards"]): number[] {
  const top = [...cards]
    .filter((c) => c.hearts !== undefined)
    .sort((a, b) => b.hearts! - a.hearts!)
    .slice(0, TOP_CARDS_WITH_SOUND)
    .map((c) => c.index);
  return [
    ...new Set([
      ...cards.filter((c) => c.pictures).map((c) => c.index),
      ...top,
    ]),
  ];
}

registerAnswerCheck("threadsVideo.pickMemes", (data, value) => {
  const items = (value as PickMemesResult | null)?.items ?? [];
  const sounded = new Set(
    items.filter((i) => typeof i.sound === "number").map((i) => i.card),
  );
  const silent = (data as number[]).filter((card) => !sounded.has(card));
  return silent.length > 0
    ? [
        `Thẻ có ảnh và các thẻ nhiều tim nhất phải có tiếng hiệu ứng, còn thiếu ở thẻ: ${silent.map((c) => `[${c}]`).join(", ")}.`,
      ]
    : [];
});

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          card: { type: "integer" },
          meme: { type: "integer" },
          sound: { type: "integer" },
        },
        required: ["card"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const DEFAULT_SYSTEM_PROMPT =
  "Bạn là người dựng video TikTok hài đọc bài Threads. Video đọc lần lượt từng thẻ (bài gốc, bình luận). Thỉnh thoảng một meme phản ứng bật lên trên thẻ, và có tiếng hiệu ứng (sound effect) đúng lúc để câu chữ buồn cười hơn.\n" +
  "Cho danh sách thẻ (số thứ tự, lời đọc, số giây), danh sách meme (số thứ tự, tên, tình huống dùng, nhãn cảm xúc) và danh sách tiếng hiệu ứng (số thứ tự, tên, dùng khi nào). Với mỗi thẻ cần, chọn meme và/hoặc tiếng hiệu ứng:\n" +
  "- Đặt theo TÌNH HUỐNG, không theo thời gian: chỉ chèn ở chỗ thật sự cần (câu chốt, câu sốc, vô lý, cà khịa, than thở, tức giận, khoe khoang…). Thẻ bình thường thì bỏ qua.\n" +
  "- ƯU TIÊN meme cho các bình luận NHIỀU TIM nhất (số tim ghi ở mỗi thẻ): đó là những khoảnh khắc người xem thích nhất. Dùng suất meme cho thẻ nhiều tim trước, thẻ ít tim chỉ khi còn suất và thật đáng. 4 thẻ nhiều tim nhất LUÔN có tiếng hiệu ứng (kể cả khi không có meme vì đứng liền thẻ có meme).\n" +
  "- KHÔNG LẠC QUẺ: chỉ đặt meme khi nó hợp NGAY với câu của thẻ và mạch chuyện của bài (đọc cả bài gốc và các thẻ quanh nó). Meme có tình huống dùng khác ý câu (câu khen mà meme khinh, câu đùa nhẹ mà meme kinh dị, câu không nói tới bỏ đi mà meme lái xe bỏ đi…) thì KHÔNG dùng; không có meme nào thật hợp thì để thẻ đó không meme, chỉ chọn tiếng hiệu ứng.\n" +
  "- Meme phải ĐÚNG cảm xúc của câu (đọc kỹ tình huống dùng của meme): sốc → meme sốc; vô lý → cạn lời/ngơ ngác; khoe → khinh/phán xét; buồn → buồn/tủi thân; buồn cười → cười lớn. Không đặt meme ở hai thẻ liền nhau, không vượt số meme tối đa, không dùng lại một meme trừ khi bắt buộc. Thẻ dưới 3 giây thì không chèn meme.\n" +
  "- Tiếng hiệu ứng vang ngay sau khi đọc xong câu của thẻ (câu chốt rơi xuống rồi mới có tiếng). Chọn tiếng đúng tình huống (đọc kỹ 'dùng khi'): sốc → tiếng sốc, ngượng/im lặng → tiếng ngượng, thất bại/thất vọng → tiếng thất bại, câu đùa → tiếng gag… Thẻ có meme thì nên có tiếng hợp với meme. Thẻ không có meme vẫn có thể có tiếng nếu câu đó là khoảnh khắc đáng nhấn. Đừng rải tiếng ở mọi thẻ: chỉ chỗ đáng nhấn, tránh hai thẻ liền nhau cùng có tiếng trừ khi rất hợp, và đổi tiếng để không lặp lại nhàm.\n" +
  "- Tiếng hiệu ứng là một cú nhấn NGẮN, không phải bài nhạc: ưu tiên tiếng dưới 2,5 giây (độ dài ghi cạnh tên). Tiếng dài bị cắt khi thẻ sau hiện ra, nên đừng chọn tiếng mà phần hay nằm ở giữa hay cuối; tiếng dài hơn 4 giây chỉ dùng khi thật hợp và phần đầu của nó đã đủ ý.\n" +
  "- Thẻ CÓ ẢNH: đọc xong, video dừng thêm 1–2 giây cho người xem nhìn ảnh; thẻ CHỈ CÓ ẢNH thì không có lời đọc. Các khoảng lặng đó KHÔNG được im: MỌI thẻ có ảnh đều phải có tiếng hiệu ứng, chọn theo những gì NHÌN THẤY trong ảnh gửi kèm (ảnh chat, meme, ảnh khoe, ảnh dễ thương, cảnh bất ngờ…) và câu của thẻ, kể cả khi đứng liền thẻ khác có tiếng.\n" +
  "Chỉ trả danh sách {card, meme?, sound?}, không giải thích.";

/**
 * Picks the moments of a Threads video that get a reaction — a meme, a sound effect, or both — by what each card says,
 * what each meme is for (its name, situation and feeling tags from the library) and what each sound is for.
 */
export const pickMemesTask = defineTask<PickMemesInput, PickMemesResult>({
  key: "threadsVideo.pickMemes",
  module: "threads-video",
  label: {
    en: "Pick memes and sounds by situation",
    vi: "Chọn meme và tiếng hiệu ứng theo tình huống",
  },
  description: {
    en: "Reads every card of a Threads video and puts a reaction meme and/or a sound effect on the moments that call for one.",
    vi: "Đọc từng thẻ của video Threads và đặt meme phản ứng và/hoặc tiếng hiệu ứng ở những chỗ tình huống cần.",
  },
  prompts: [
    {
      key: "system",
      label: { en: "Instructions", vi: "Hướng dẫn" },
      default: DEFAULT_SYSTEM_PROMPT,
    },
  ],

  async run(input, ctx) {
    const result = await providerFor(
      ctx,
      input.provider,
    ).generateStructured<PickMemesResult>({
      model: defaultModelFor(input.provider),
      system: promptOf(ctx, this, "system"),
      text:
        (input.wanted > 0
          ? `Tối đa ${input.wanted} meme (ít hơn nếu ít chỗ thật sự cần)`
          : "Video này KHÔNG chèn meme: chỉ chọn tiếng hiệu ứng (bỏ trống `meme`).") +
        (input.images?.length
          ? '\nẢnh chụp của các thẻ có ảnh gửi kèm, mỗi ảnh ghi "ẢNH CỦA THẺ [n]": NHÌN ảnh để chọn tiếng hợp với nội dung ảnh.'
          : "") +
        "\n\nTHẺ:\n" +
        input.cards
          .map(
            (c) =>
              `[${c.index}] (${Math.round(c.seconds)} giây${c.hearts !== undefined ? `, ${c.hearts.toLocaleString("vi-VN")} tim` : ""}${c.pictures ? `, có ${c.pictures} ảnh` : ""})\n${c.text || "(chỉ có ảnh, không có lời)"}`,
          )
          .join("\n\n") +
        "\n\nMEME:\n" +
        input.memes
          .map(
            (m) =>
              `[${m.index}] ${m.name} — ${m.description} (nhãn: ${m.tags.join(", ")})`,
          )
          .join("\n") +
        "\n\nTIẾNG HIỆU ỨNG:\n" +
        input.sounds
          .map(
            (s) =>
              `[${s.index}] ${s.name}${s.seconds ? ` (${s.seconds.toLocaleString("vi-VN")} giây)` : ""} — dùng khi: ${s.use}`,
          )
          .join("\n"),
      ...(input.images?.length
        ? {
            images: input.images.map((i) => i.image),
            imageLabels: input.images.map((i) => `ẢNH CỦA THẺ [${i.card}]`),
          }
        : {}),
      // Every card with pictures and the most liked ones must get a sound: an answer that leaves one silent is sent back.
      check: {
        kind: "threadsVideo.pickMemes",
        data: mustSound(input.cards),
      },
      effort: "low",
      schema: SCHEMA,
      schemaName: "meme_picks",
    });
    if (!result) throw new Error("AI không trả về meme cho các thẻ.");
    const num = (v: unknown) =>
      typeof v === "number" && Number.isInteger(v) ? v : undefined;
    return {
      items: (result.items ?? []).map((i) => {
        const meme = num(i.meme);
        const sound = num(i.sound);
        return {
          card: Number(i.card),
          ...(meme !== undefined ? { meme } : {}),
          ...(sound !== undefined ? { sound } : {}),
        };
      }),
    };
  },
});
