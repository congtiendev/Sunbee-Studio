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

export type PlaceKind = "home" | "work" | "shop" | "eatery" | "yard" | "street" | "unknown";
export type DayTime = "morning" | "day" | "evening" | "night";
export interface Situation {
  place: PlaceKind;
  time: DayTime;
}

/** A morning, in the words of where a scene happens. */
const MORNING = /buổi sáng|sáng sớm|rạng sáng|trời (?:vừa )?(?:rạng|hửng)|bình minh|(?<!\d)[5-8] giờ(?! (?:tối|chiều|đêm))(?!\d)/i;
const NIGHT = /ban đêm|về đêm|đêm khuya|nửa đêm|khuya|tối muộn/i;
const EVENING = /buổi tối|chiều tối|xẩm tối/i;
/** Whether a place is described as a morning — one with a sound of its own to be heard (birds, a rooster). */
export const isMorning = (setting: string) => MORNING.test(setting);

/** Where it is: the word named FIRST wins ("phòng ngủ nhà phố" is a room, "quán trà đá vỉa hè" a tea stall). */
const PLACES: [PlaceKind, RegExp][] = [
  ["eatery", /quán|cà ?phê|cafe|coffee|trà đá|nhà hàng|tiệm ăn/i],
  ["work", /văn phòng|công sở|phòng họp|lớp học|trường học|giảng đường/i],
  // A display stage, showroom, shop, gym or factory floor (RULE 16/12/2026, code film "Kẽm" scene 1: "bục trưng bày sản phẩm, buổi sáng" played the rooster and birds): indoors and commercial, so no morning birds; only a room tone may play there.
  ["shop", /trưng bày|gian hàng|cửa hàng|showroom|bục|sân khấu|phòng tập|phòng gym|nhà máy|xưởng|siêu thị|studio|phim trường/i],
  ["home", /phòng|trong nhà|căn bếp|nhà bếp|gian bếp|căn nhà|ngôi nhà|ở nhà|sofa|giường/i],
  ["yard", /ngõ|hẻm|sân(?! khấu| bay| ga)|vườn|công viên|làng|cánh đồng|bờ sông|ven sông/i],
  ["street", /(?<!nhà )phố|con đường|đường phố|ngã (?:tư|ba)|vỉa hè|mặt đường|trên đường/i],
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

type RecordingKind = "rain" | "birds" | "indoor" | "eatery" | "work" | "street" | "other";

/** What a recording is, by its name. */
function kindOfRecording(name: string): RecordingKind {
  if (/mưa|\brain/i.test(name)) return "rain";
  if (/gà gáy|chim|bird|rooster/i.test(name)) return "birds";
  if (/room ?tone/i.test(name)) return "indoor";
  if (/quán|cà ?phê|cafe|coffee|nhà hàng|restaurant/i.test(name)) return "eatery";
  if (/văn phòng|office/i.test(name)) return "work";
  if (/phố|đường|xe cộ|street|traffic|city|chợ|market|crowd/i.test(name)) return "street";
  return "other";
}

/** How well a recording of a known kind suits the situation: 0 = it doesn't belong there. */
function suits(name: string, kind: RecordingKind, { place, time }: Situation, setting: string): number {
  switch (kind) {
    case "rain":
      return /mưa/i.test(setting) ? 5 : 0;
    case "birds":
      // The morning's own sound, outside the window too; by day only in a garden or alley that is said to have birds.
      // An unknown place gets none: a morning is not a reason for birds over a place the words never put outdoors or at home.
      if (time === "morning" && (place === "home" || place === "yard")) return 4;
      return place === "yard" && time === "day" && /chim/i.test(setting) ? 3 : 0;
    case "indoor": {
      if (place !== "home" && place !== "work" && place !== "shop") return 0;
      if (/đêm|night/i.test(name)) return time === "night" ? 3 : time === "evening" ? 1 : 0;
      if (/tối|evening/i.test(name)) return time === "evening" ? 3 : time === "night" ? 1 : 0;
      if (/ban ngày|\bday/i.test(name)) return time === "day" ? 3 : time === "morning" ? 2 : 0;
      return 1;
    }
    case "eatery":
    case "work":
    case "street":
      return place === kind ? 3 : 0;
    case "other":
      return 0;
  }
}

/** Whether this recording may play there. One whose name says neither place nor time is left to whoever chose it. */
export function fitsSituation(recording: { name: string }, setting: string): boolean {
  const kind = kindOfRecording(recording.name);
  return kind === "other" || suits(recording.name, kind, situationOf(setting), setting) > 0;
}

/**
 * The library's best recording for the situation, or none. A morning with both: the one with the rooster opens the video
 * and serves a home or village lane; a garden or yard gets the plain birds.
 */
export function pickForSituation<T extends { name: string }>(setting: string, options: readonly T[], opening = false): T | undefined {
  const situation = situationOf(setting);
  const rooster = opening || situation.place === "home" || /ngõ|hẻm|làng/i.test(setting);
  let best: T | undefined;
  let bestScore = 0;
  for (const option of options) {
    const kind = kindOfRecording(option.name);
    let score = suits(option.name, kind, situation, setting);
    if (score > 0 && kind === "birds" && /gà gáy|rooster/i.test(option.name) === rooster) score += 0.5;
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
      return "đường phố Việt Nam: xe máy qua lại, người đi bộ";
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
