import { defaultModelFor } from "../../../../shared/script-cost-estimate.js";
import type { ProviderKey } from "../../../services/ai/providers/index.js";
import { registerAnswerCheck } from "../../../services/ai/answer-checks.js";
import {
  defineTask,
  promptOf,
  providerFor,
} from "../../../services/ai/task.js";
import { skillBlock } from "../../script/edit-skill-rules.js";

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
  /** `meme`: a meme sound (Vine boom, Bruh…) — a card with a meme takes one of these, a card without takes a plain one. */
  sounds: {
    index: number;
    name: string;
    use: string;
    seconds?: number;
    meme?: boolean;
  }[];
  /** The most memes the video may have (one for every two cards); fewer when fewer moments call for one. 0: no memes. */
  wanted: number;
  /** The pictures of the cards that show some (the card's screenshot, as a data URL), for the AI to look at. */
  images?: { card: number; image: string }[];
  /** The video is cut "fast" (sample 2): short cards one into the next, a meme right after each punchline. */
  fast?: boolean;
  /**
   * The user asked for a meme on this one card ("AI chọn meme", 2/12/2026): one meme and one sound for it only, the
   * other cards are there for the story around it.
   */
  focus?: number;
  /**
   * Only these cards are picked for (cards new to the video): the others keep what they have (`fixed`, told to the AI
   * so it does not repeat a meme or sound right next to them) — 2/12/2026, the user: "a change never picks again".
   */
  only?: number[];
  fixed?: { card: number; meme?: string; sound?: string }[];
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

/** What an answer is checked against: the cards that must sound, and which sounds are meme sounds. */
interface PickCheck {
  must: number[];
  memeSounds: number[];
}

registerAnswerCheck("threadsVideo.pickMemes", (data, value) => {
  const items = (value as PickMemesResult | null)?.items ?? [];
  // Requests queued before 2/12/2026 carry only the cards that must sound.
  const check: PickCheck = Array.isArray(data)
    ? { must: data as number[], memeSounds: [] }
    : (data as PickCheck);
  const out: string[] = [];
  const sounded = new Set(
    items.filter((i) => typeof i.sound === "number").map((i) => i.card),
  );
  const silent = check.must.filter((card) => !sounded.has(card));
  if (silent.length > 0)
    out.push(
      `Thẻ có ảnh và các thẻ nhiều tim nhất phải có tiếng hiệu ứng, còn thiếu ở thẻ: ${silent.map((c) => `[${c}]`).join(", ")}.`,
    );
  if (check.memeSounds.length > 0) {
    const memeSound = new Set(check.memeSounds);
    const plainWithMeme = items.filter(
      (i) =>
        typeof i.meme === "number" &&
        typeof i.sound === "number" &&
        !memeSound.has(i.sound),
    );
    const memeWithout = items.filter(
      (i) =>
        typeof i.meme !== "number" &&
        typeof i.sound === "number" &&
        memeSound.has(i.sound),
    );
    if (plainWithMeme.length > 0)
      out.push(
        `Thẻ có meme phải dùng tiếng MEME (ghi [meme] trong danh sách tiếng), sai ở thẻ: ${plainWithMeme.map((i) => `[${i.card}]`).join(", ")}.`,
      );
    if (memeWithout.length > 0)
      out.push(
        `Thẻ không có meme chỉ dùng tiếng thường (không ghi [meme]), sai ở thẻ: ${memeWithout.map((i) => `[${i.card}]`).join(", ")}.`,
      );
  }
  return out;
});

/** The request line of a pick for only the cards new to the video. */
function onlyLine(input: PickMemesInput): string {
  const fixed = (input.fixed ?? [])
    .map(
      (f) =>
        `[${f.card}]` +
        (f.meme ? ` meme "${f.meme}"` : "") +
        (f.sound ? ` tiếng "${f.sound}"` : ""),
    )
    .join("; ");
  const only = (input.only ?? []).map((i) => `[${i}]`).join(", ");
  return (
    `Các thẻ khác đã có meme/tiếng từ trước và GIỮ NGUYÊN (không trả lại): ${fixed || "không có"}. ` +
    `CHỈ chọn cho các thẻ mới: ${only}. ` +
    (input.wanted > 0
      ? `Cần thêm tối đa ${input.wanted} meme cho các thẻ mới (đừng lặp meme hay tiếng của thẻ liền kề).`
      : "Không thêm meme: chỉ chọn tiếng hiệu ứng nếu cần.")
  );
}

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
  "- Meme phải ĐÚNG cảm xúc của câu (đọc kỹ tình huống dùng của meme): sốc → meme sốc; vô lý → cạn lời/ngơ ngác; khoe → khinh/phán xét; buồn → buồn/tủi thân; buồn cười → cười lớn. Không để BA thẻ liền nhau cùng có meme (hai thẻ liền nhau thì được), chọn ĐỦ số meme cần, không dùng lại một meme trừ khi bắt buộc. Thẻ dưới 3 giây thì không chèn meme.\n" +
  "- Tiếng hiệu ứng vang ngay sau khi đọc xong câu của thẻ (câu chốt rơi xuống rồi mới có tiếng). Chọn tiếng đúng tình huống (đọc kỹ 'dùng khi'): sốc → tiếng sốc, ngượng/im lặng → tiếng ngượng, thất bại/thất vọng → tiếng thất bại, câu đùa → tiếng gag… Thẻ CÓ meme thì tiếng của nó PHẢI là tiếng MEME (ghi [meme] trong danh sách tiếng) hợp với meme đó; thẻ KHÔNG có meme chỉ dùng tiếng thường (không ghi [meme]), và vẫn có thể có tiếng nếu câu đó là khoảnh khắc đáng nhấn. Đừng rải tiếng ở mọi thẻ: chỉ chỗ đáng nhấn, tránh hai thẻ liền nhau cùng có tiếng trừ khi rất hợp, và đổi tiếng để không lặp lại nhàm.\n" +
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
        (input.focus !== undefined
          ? `Người dựng muốn chèn meme vào thẻ [${input.focus}]. Chỉ trả MỘT mục cho đúng thẻ [${input.focus}]: MỘT meme hợp nhất với câu của thẻ (ở đây bỏ qua luật số meme, luật thẻ dưới 3 giây và luật ba thẻ liền nhau) và MỘT tiếng hiệu ứng hợp với meme đó. Các thẻ khác chỉ để hiểu mạch chuyện, không trả.`
          : input.only
            ? onlyLine(input)
            : input.wanted > 0
              ? `Cần ${input.wanted} meme (khoảng 60% số thẻ): chọn đủ, chỉ ít hơn khi thật không meme nào hợp với các thẻ còn lại`
              : "Video này KHÔNG chèn meme: chỉ chọn tiếng hiệu ứng (bỏ trống `meme`).") +
        (input.fast &&
        input.wanted > 0 &&
        input.focus === undefined &&
        input.only === undefined
          ? "\nKiểu dựng NHANH: thẻ ngắn nối nhau không nghỉ; meme bật lên 1,2 giây NGAY SAU câu chốt nên thẻ dưới 3 giây vẫn được chèn meme, và hai thẻ liền nhau được có meme nếu cả hai đều có câu chốt. Thẻ [0] (bài gốc, đọc như câu đề) LUÔN có một meme mở màn hợp chủ đề."
          : "") +
        (input.images?.length
          ? '\nẢnh chụp của các thẻ có ảnh gửi kèm, mỗi ảnh ghi "ẢNH CỦA THẺ [n]": NHÌN ảnh để chọn tiếng hợp với nội dung ảnh.'
          : "") +
        (input.sounds.some((x) => x.meme)
          ? "\nTiếng đi cùng meme PHẢI là tiếng MEME (ghi [meme]); thẻ không có meme chỉ dùng tiếng thường (không ghi [meme])."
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
              `[${s.index}]${s.meme ? " [meme]" : ""} ${s.name}${s.seconds ? ` (${s.seconds.toLocaleString("vi-VN")} giây)` : ""} — dùng khi: ${s.use}`,
          )
          .join("\n") +
        skillBlock("threads"),
      ...(input.images?.length
        ? {
            images: input.images.map((i) => i.image),
            imageLabels: input.images.map((i) => `ẢNH CỦA THẺ [${i.card}]`),
          }
        : {}),
      // Every card with pictures and the most liked ones must get a sound: an answer that leaves one silent is sent back.
      check: {
        kind: "threadsVideo.pickMemes",
        data: {
          must:
            input.focus !== undefined
              ? [input.focus]
              : input.only
                ? mustSound(input.cards).filter((c) => input.only!.includes(c))
                : mustSound(input.cards),
          memeSounds: input.sounds.filter((x) => x.meme).map((x) => x.index),
        } satisfies PickCheck,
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
