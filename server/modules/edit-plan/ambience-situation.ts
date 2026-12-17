/**
 * Which place recording suits which SITUATION (where the scene is, what time of day), by rule. It checks the AI's pick
 * on an image video, stands in when the library has no match, and chooses the bed of a code film by itself
 * (`audio-mix` §10). Pure: no files, no AI.
 *
 * RULE (15/12/2026, code film V3: the street, the tea stall and the afternoon café all played the morning's birds —
 * "toàn là tiếng chim thôi"; the birds and rooster over the 6 a.m. bedroom it opens on were right): a recording is heard
 * only in the situation it belongs to. A place the library has nothing for gets none, and the recording it lacks is
 * named.
 */

export type PlaceKind = "home" | "kitchen" | "work" | "shop" | "market" | "eatery" | "transport" | "yard" | "countryside" | "water" | "forest" | "street" | "unknown";
export type DayTime = "morning" | "day" | "evening" | "night";
export interface Situation {
  place: PlaceKind;
  time: DayTime;
}

/** A morning, in the words of where a scene happens. */
const MORNING = /buổi sáng|sáng sớm|rạng sáng|trời (?:vừa )?(?:rạng|hửng)|bình minh|(?<!\d)[5-8] giờ(?! (?:tối|chiều|đêm))(?!\d)/i;
const NIGHT = /ban đêm|về đêm|đêm khuya|nửa đêm|khuya|tối muộn|đêm hè|trong đêm/i;
const EVENING = /buổi tối|chiều tối|xẩm tối|hoàng hôn/i;
/** The first light (not just "a morning"): the only hour a room in town hears birds outside its window. */
const DAWN = /rạng sáng|sáng sớm|bình minh|tinh mơ|trời (?:vừa )?(?:rạng|hửng)|(?<!\d)[56] giờ(?! (?:tối|chiều|đêm))(?!\d)/i;
/**
 * A town: street houses, flats, the mouth of an alley, rush hour. Its mornings are traffic, not birds (RULE 16/12/2026,
 * code film "Khẩu trang" V9: the alley mouth onto the street and the tube house of a rush-hour morning played the rooster
 * and birds — "đường phố mà sao lại có tiếng chim, chả liên quan gì").
 */
const TOWN = /phố|nhà ống|chung cư|căn hộ|đầu ngõ|đầu hẻm|giờ cao điểm|thành phố|đô thị|khu dân cư/i;
/** The scene's own words ask for birds or a rooster. */
const BIRDS_NAMED = /chim|gà gáy|tiếng gà/i;

type Recording = { name: string; category?: string; heard?: readonly string[] };

/**
 * Whether birds may be heard there at all: the countryside, a garden, the water and the woods by day; a town only where
 * the words name them; a room only at first light or when its words name them.
 */
function birdsBelong({ place, time }: Situation, setting: string): boolean {
  if (BIRDS_NAMED.test(setting)) return true;
  if (time === "evening" || time === "night") return false;
  if (place === "home") return DAWN.test(setting) && !/giờ cao điểm/i.test(setting);
  if (TOWN.test(setting)) return false;
  return place === "countryside" || place === "yard" || place === "forest" || place === "water";
}

/**
 * Each thing a tagger can hear in a recording (`SystemSound.heard`) and where it belongs. A recording plays only where
 * every one of its sounds belongs (RULE 16/12/2026, code film "Khẩu trang" V10: the street beds carried distant birds
 * and the living room's day tone a standing fan the film never shows — "vẫn nghe tiếng chim ở đường phố", "còn nghe cả
 * tiếng quạt trong khi video không có quạt"). A sound not listed here belongs anywhere its recording's place does.
 */
const HEARD_BELONGS: Record<string, (situation: Situation, setting: string) => boolean> = {
  chim: birdsBelong,
  gà: birdsBelong,
  quạt: (_, setting) => /quạt/i.test(setting),
  chó: (_, setting) => /chó|cún/i.test(setting),
  nhạc: (_, setting) => /nhạc|karaoke|tiệc|đám cưới|loa/i.test(setting),
  "trẻ em": (_, setting) => /trẻ|con nít|em bé|học sinh|sân chơi|trường/i.test(setting),
  "côn trùng": ({ place, time }, setting) =>
    /dế|ve sầu|côn trùng/i.test(setting) || place === "countryside" || place === "forest" || place === "water" || place === "yard" || ((time === "evening" || time === "night") && place !== "street" && !TOWN.test(setting)),
  ếch: (_, setting) => /ếch|ao|ruộng|đầm/i.test(setting),
};

/** The first thing heard in the recording that doesn't belong there, if any. */
export function heardOutOfPlace(recording: Recording, setting: string): string | undefined {
  const situation = situationOf(setting);
  return recording.heard?.find((thing) => HEARD_BELONGS[thing] && !HEARD_BELONGS[thing](situation, setting));
}

/** Whether a place is described as a morning — one with a sound of its own to be heard (birds, a rooster). */
export const isMorning = (setting: string) => MORNING.test(setting);

/** Where it is: the word named FIRST wins ("phòng ngủ nhà phố" is a room, "quán trà đá vỉa hè" a tea stall). */
const PLACES: [PlaceKind, RegExp][] = [
  ["eatery", /quán|cà ?phê|cafe|coffee|trà đá|nhà hàng|tiệm ăn/i],
  ["work", /văn phòng|công sở|phòng họp|lớp học|trường học|giảng đường|sân trường/i],
  ["kitchen", /căn bếp|nhà bếp|gian bếp|góc bếp|trong bếp|bếp ăn|bên bếp|bếp gas|bếp củi/i],
  ["market", /chợ|siêu thị|trung tâm thương mại|tttm|cửa hàng tiện lợi/i],
  ["transport", /bến xe|trạm xe|nhà ga|sân ga|sân bay|xe buýt|xe khách/i],
  // A display stage, showroom, shop, gym or factory floor (RULE 16/12/2026, code film "Kẽm" scene 1: "bục trưng bày sản phẩm, buổi sáng" played the rooster and birds): indoors and commercial, so no morning birds; only a room tone may play there.
  ["shop", /trưng bày|gian hàng|cửa hàng|showroom|bục|sân khấu|phòng tập|phòng gym|nhà máy|xưởng|studio|phim trường/i],
  ["home", /phòng|trong nhà|căn nhà|ngôi nhà|ở nhà|nhà ống|nhà của|về nhà|sofa|giường/i],
  ["water", /bờ biển|bãi biển|biển|bờ sông|ven sông|dòng sông|bến sông|bờ hồ|ven hồ|suối|thác/i],
  ["forest", /rừng|công viên|sân chơi|lửa trại|cắm trại/i],
  ["countryside", /làng|quê|ruộng|cánh đồng|đồng lúa|nông trại|trang trại|chuồng|(?<!\p{L})ao(?!\p{L})/iu],
  ["yard", /(?<!đầu )ngõ|(?<!đầu )hẻm|sân(?! khấu| bay| ga| chơi| trường)|vườn/i],
  ["street", /(?<!nhà )phố|con đường|đường phố|ngã (?:tư|ba)|vỉa hè|mặt đường|trên đường|công trường|quảng trường|đèn đỏ|^đường (?!làng|quê|mòn)|đường ven|ven đường|bên đường|lề đường|đầu ngõ|đầu hẻm/i],
];

export function situationOf(setting: string): Situation {
  // The plan's own words for the place, when they follow what the project says it sounds like.
  const where = /Nơi chốn[^:]*:\s*([\s\S]*)/.exec(setting)?.[1] ?? setting;
  let place: PlaceKind = "unknown";
  let first = Infinity;
  for (const [kind, words] of PLACES) {
    const at = where.search(words);
    if (at >= 0 && at < first) [place, first] = [kind, at];
  }
  const time: DayTime = MORNING.test(setting) ? "morning" : NIGHT.test(setting) ? "night" : EVENING.test(setting) ? "evening" : "day";
  return { place, time };
}

type RecordingKind = "rain" | "birds" | "night" | "indoor" | "kitchen" | "eatery" | "market" | "work" | "transport" | "water" | "forest" | "countryside" | "street" | "other";

/** The library's place categories ("Âm nền · …") and the kind of recording each holds. */
const CATEGORY_KIND: Record<string, RecordingKind> = {
  "amb-pho": "street",
  "amb-nha": "indoor",
  "amb-bep": "kitchen",
  "amb-quan": "eatery",
  "amb-cho": "market",
  "amb-lang": "countryside",
  "amb-dem": "night",
  "amb-mua": "rain",
  "amb-nuoc": "water",
  "amb-rung": "forest",
  "amb-congso": "work",
  "amb-benxe": "transport",
};

/** What a recording is: by its category when it has one, else by its name. */
function kindOfRecording(recording: Recording): RecordingKind {
  const name = recording.name;
  if (/gà gáy|chim hót|rooster/i.test(name) && !/sông|suối|rừng|công viên|ngoại ô/i.test(name)) return "birds";
  const byCategory = recording.category ? CATEGORY_KIND[recording.category] : undefined;
  if (byCategory) return byCategory;
  if (/mưa|\brain/i.test(name)) return "rain";
  if (/gà gáy|chim|bird|rooster/i.test(name)) return "birds";
  if (/room ?tone/i.test(name)) return "indoor";
  if (/quán|cà ?phê|cafe|coffee|nhà hàng|restaurant/i.test(name)) return "eatery";
  if (/văn phòng|office/i.test(name)) return "work";
  if (/phố|đường|xe cộ|street|traffic|city|chợ|market|crowd/i.test(name)) return "street";
  return "other";
}

/**
 * A recording named for one particular thing plays only where the scene's words name it too: the sea only by the sea, a
 * building site only on one, the bus station only at a bus station.
 */
const NAMED_FOR: [RegExp, RegExp][] = [
  [/biển/i, /biển/i],
  [/sông/i, /sông|hồ|kênh|bến/i],
  [/suối/i, /suối|khe|thác/i],
  [/công trường/i, /công trường|xây dựng|làm đường/i],
  [/nhậu|tiệc/i, /nhậu|tiệc|liên hoan|ồn ào/i],
  [/chuồng|lợn/i, /chuồng|lợn|heo|chăn nuôi/i],
  [/ấm nước/i, /sôi|đun|ấm nước/i],
  [/giông|sấm/i, /giông|sấm|bão/i],
  [/trường học/i, /trường|lớp/i],
  [/văn phòng/i, /văn phòng|công sở|phòng họp/i],
  [/trong xe buýt/i, /trong xe|trên xe|xe buýt|xe khách/i],
  [/bến xe/i, /bến xe|trạm xe/i],
  [/nhà ga/i, /nhà ga|sân ga|tàu hỏa/i],
  [/sân bay/i, /sân bay/i],
  [/sân chơi/i, /sân chơi|trẻ em|trẻ con/i],
  [/^rừng/i, /rừng/i],
  [/công viên/i, /công viên/i],
  [/lửa trại/i, /lửa trại|cắm trại|đốt lửa/i],
  [/siêu thị/i, /siêu thị|cửa hàng tiện lợi/i],
  [/chợ/i, /chợ|đông người/i],
  [/trung tâm thương mại/i, /trung tâm thương mại|tttm|mall/i],
  [/ếch/i, /ếch|ao|ruộng|đầm|ven rừng/i],
  [/đầm/i, /đầm|ruộng|ao/i],
  [/quảng trường/i, /quảng trường/i],
  [/vỉa hè/i, /vỉa hè|đi bộ/i],
  [/quạt/i, /quạt/i],
  [/đồng hồ/i, /đồng hồ|phòng ngủ/i],
];

/** How well a recording of a known kind suits the situation: 0 = it doesn't belong there. */
function suits(name: string, kind: RecordingKind, { place, time }: Situation, setting: string): number {
  if (NAMED_FOR.some(([own, where]) => own.test(name) && !where.test(setting))) return 0;
  const dark = time === "evening" || time === "night";
  const outdoors = place === "yard" || place === "countryside" || place === "forest" || place === "water";
  switch (kind) {
    case "rain":
      if (!/mưa/i.test(setting)) return 0;
      return 5 + (/đêm/i.test(name) === (time === "night") ? 0.3 : 0) + (/nhẹ|lâm râm/i.test(name) === /mưa nhẹ|mưa phùn|lâm râm|lất phất/i.test(setting) ? 0.3 : 0);
    case "birds":
      // The morning's own sound, outside the window too; by day only in a garden or alley that is said to have birds.
      // An unknown place gets none: a morning is not a reason for birds over a place the words never put outdoors or at home.
      // In town only where the words name the birds, or a room at first light (outside its window).
      if (TOWN.test(setting) && !BIRDS_NAMED.test(setting) && !(place === "home" && DAWN.test(setting))) return 0;
      // A room by morning: only at first light, or when its words name the birds.
      if (place === "home" && !DAWN.test(setting) && !BIRDS_NAMED.test(setting)) return 0;
      if (time === "morning" && (place === "home" || place === "yard" || place === "countryside")) return 4;
      if (place === "countryside" && time === "day") return 2;
      return place === "yard" && time === "day" && /chim/i.test(setting) ? 3 : 0;
    case "night":
      // Crickets and frogs: the dark of the countryside, a garden, a pond, a forest — never a town street or a room.
      return dark && (outdoors || (place === "home" && /quê|làng|ruộng|dế|ếch/i.test(setting))) ? 3 + (["ếch", "dế"].some((w) => name.includes(w) && setting.includes(w)) ? 0.5 : 0) : 0;
    case "indoor": {
      if (place !== "home" && place !== "work" && place !== "shop") return 0;
      if (/đêm|night/i.test(name)) return time === "night" ? 3 : time === "evening" ? 1 : 0;
      if (/tối|evening/i.test(name)) return time === "evening" ? 3 : time === "night" ? 1 : 0;
      if (/ban ngày|\bday/i.test(name)) return time === "day" ? 3 : time === "morning" ? 2 : 0;
      if (/người nói/i.test(name)) return /đông người|cả nhà|họ hàng|khách/i.test(setting) ? 3.5 : 0;
      if (/phòng ngủ/i.test(name)) return /phòng ngủ/i.test(setting) ? 3.2 : 0;
      return 1;
    }
    case "kitchen":
      return place === "kitchen" ? 3 + (/ghép/i.test(name) ? 0.4 : 0) + (/chiên|rán/i.test(name) && /chiên|rán/i.test(setting) ? 0.6 : 0) : 0;
    case "street":
      if (place !== "street") return 0;
      // A night street only after dark; the day's traffic only by day.
      if (/đêm/i.test(name)) return dark ? 3.5 : 0;
      if (dark) return 0;
      return 3 + (/đông|ngã tư/i.test(name) && /đông|kẹt|tắc|giờ cao điểm|ngã tư|đèn đỏ/i.test(setting) ? 0.6 : 0);
    case "countryside":
      return place === "countryside" && !dark ? 3 + (/sáng/i.test(name) === (time === "morning") ? 0.3 : 0) : 0;
    case "water":
    case "forest":
      return place === kind && !(dark && !/đêm|lửa trại/i.test(name)) ? 3 : 0;
    case "eatery":
    case "market":
    case "work":
    case "transport":
      return place === kind ? 3 : 0;
    case "other":
      return 0;
  }
}

/** Whether this recording may play there. One whose name says neither place nor time is left to whoever chose it. */
export function fitsSituation(recording: Recording, setting: string): boolean {
  if (heardOutOfPlace(recording, setting)) return false;
  const kind = kindOfRecording(recording);
  return kind === "other" || suits(recording.name, kind, situationOf(setting), setting) > 0;
}

/**
 * The library's best recording for the situation, or none. A morning with both: the one with the rooster opens the video
 * and serves a home or village lane; a garden or yard gets the plain birds.
 */
export function pickForSituation<T extends Recording>(setting: string, options: readonly T[], opening = false): T | undefined {
  const situation = situationOf(setting);
  const rooster = opening || situation.place === "home" || /(?<!đầu )ngõ|(?<!đầu )hẻm|làng/i.test(setting);
  let best: T | undefined;
  let bestScore = 0;
  for (const option of options) {
    if (heardOutOfPlace(option, setting)) continue;
    const kind = kindOfRecording(option);
    let score = suits(option.name, kind, situation, setting);
    if (score > 0 && kind === "birds" && /gà gáy|rooster/i.test(option.name) === rooster) score += 0.5;
    // One named for exactly what the words say (the pub for "quán nhậu") beats the place's general recording.
    if (score > 0 && NAMED_FOR.some(([own]) => own.test(option.name))) score += 0.5;
    if (score > bestScore) [best, bestScore] = [option, score];
  }
  return best;
}

/** The recording to ADD to the library for a situation nothing suits, in words; none for a place that isn't one. */
export function neededFor(setting: string): string | undefined {
  switch (situationOf(setting).place) {
    case "eatery":
      return "quán nước, quán cà phê vỉa hè: tiếng người nói xa, ly đá lách cách, xe máy qua lại";
    case "street":
      return "đường phố Việt Nam: dòng xe máy, còi xe, người đi bộ";
    case "kitchen":
      return "gian bếp đang nấu: xèo xèo, bát đũa, bếp gas";
    case "market":
      return "chợ Việt Nam: người mua bán, rao hàng, xe máy len qua";
    case "transport":
      return "bến xe, nhà ga, sân bay: loa thông báo, người đi lại";
    case "countryside":
      return "làng quê Việt Nam: gà, chó xa, chim, tiếng sinh hoạt";
    case "water":
      return "sông, suối, biển: nước chảy, sóng";
    case "forest":
      return "rừng, công viên: chim, gió lá";
    case "yard":
      return "ngõ nhỏ, sân ban ngày: tiếng sinh hoạt xa, xe máy đầu ngõ";
    case "work":
      return "văn phòng: máy lạnh, gõ phím xa";
    case "shop":
      return "gian hàng, showroom, phòng tập trong nhà: tiếng phòng rộng nhẹ (room tone), người nói xa";
    case "home":
      return "tiếng phòng trong nhà (room tone)";
    case "unknown":
      return undefined;
  }
}
