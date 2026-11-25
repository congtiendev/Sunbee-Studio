import type { RequiredAsset } from "../../../shared/types.js";
import { isSpriteSheetText } from "../../../shared/prompt-lock.js";

/**
 * Furniture drawn twice, or sat on across two layers — the shot plan's most repeated compositing fault (V4 scenes
 * 12–16, 25/11/2026: the narrator's sprite "ngồi sau mép bàn gỗ có micro (mép bàn và micro vẽ cùng sprite)" on a
 * background "bàn gỗ đặt micro… ghế ngồi sau bàn" — two desks, two mics and an empty chair behind him, so he looks
 * pasted on). Skill image-assets §2, rule (f) of `ASSET_LAYER_RULE`:
 *  - `carried`: furniture a sprite carries (its words say the desk edge / chair / mic is drawn with the sprite) that
 *    the same shot's background draws as well;
 *  - `seatedOn`: a named person's sprite sitting on furniture that only the background has, on a shot that isn't a
 *    close-up — such a sprite never lands on the seat (rule 5: draw the person into the background).
 */

/** Furniture a person sits at or on, by the word that names it in a description. */
const FURNITURE: readonly { name: string; re: RegExp }[] = [
  // "bàn tay/chân/phím/chải…" are not tables.
  {
    name: "bàn",
    re: /(?<![\p{L}])bàn(?![\p{L}])(?!\s*(?:tay|chân|phím|chải|là|ủi|thắng|cờ)(?![\p{L}]))/iu,
  },
  { name: "ghế", re: /ghế/i },
  { name: "sofa", re: /sofa|salon|trường kỷ/i },
  { name: "giường", re: /giường/i },
  { name: "micro", re: /micro|(?<![\p{L}])mic(?![\p{L}])/iu },
];

/** Words saying a thing is drawn as part of the sprite itself. */
const CARRY =
  /(?:vẽ|nằm|có)\s+(?:cùng|trong|luôn trong|chung)\s+(?:với\s+)?(?:sprite|lớp này|ảnh này)|thuộc\s+(?:về\s+)?(?:chính\s+)?sprite/i;
/** A person sitting or lying on something, and what on. */
const SITS_ON = /(?:ngồi|nằm|ngả|tựa|dựa)[^.;,()]{0,24}?(?:trên|lên|vào|xuống)\s+(?:mặt\s+|đệm\s+|lưng\s+)?/i;
const CLOSE = new Set(["closeUp", "extremeCloseUp"]);

const furnitureIn = (text: string) =>
  FURNITURE.filter((f) => f.re.test(text)).map((f) => f.name);

/** The parts of a sprite's words that it says are drawn with it: "(mép bàn và micro vẽ cùng sprite)". */
function carriedBy(description: string): string[] {
  return [...new Set(carryClauses(description).flatMap(furnitureIn))];
}

/** The pieces of big furniture a sprite says it draws with itself ("(mép bàn và micro vẽ cùng sprite)"). */
function carriedParts(description: string): string[] {
  // Only what the words name as drawn with it: "(mép bàn và micro vẽ cùng sprite)" — not "tờ giấy trên mặt bàn" said
  // elsewhere in the same sentence about a whole desk the sprite carries.
  const parts = carryClauses(description).filter((part) => FURNITURE_PART.test(part));
  return [...new Set(parts.flatMap(furnitureIn))];
}

/** The words that say what is drawn with the sprite: a "(… vẽ cùng sprite …)" aside, or the phrase just before it. */
function carryClauses(description: string): string[] {
  const asides = [...description.matchAll(/\(([^()]*)\)/g)]
    .map((m) => m[1]!)
    .filter((aside) => CARRY.test(aside));
  if (asides.length > 0) return asides;
  return [...description.matchAll(new RegExp(`([^.;,()]{0,60})(?:${CARRY.source})`, "gi"))].map((m) => m[1]!);
}

/**
 * What a background description says is there. A "không …" stretch (up to the sentence's end) names what isn't — and
 * wins over the place's own words: "Góc phòng… bàn gỗ…. Trạng thái: … không có mặt bàn, micro" has no desk.
 */
function drawnIn(description: string): string[] {
  // "không người, ghế sau bàn trống" — "không người/chữ" stops at its comma (the chair is still there).
  const text = description.replace(
    /không\s+(?:có\s+)?(?:người|ai|nhân vật|chữ|bóng người)[^,.;]*/gi,
    " ",
  );
  const absent = new Set([
    ...[...text.matchAll(/không[^.;]*/gi)].flatMap((m) => furnitureIn(m[0])),
    // "hai ghế đã kéo ra khỏi khung", "bàn được dọn đi": the thing named just before the removal.
    ...[
      ...text.matchAll(
        /([^,.;]{0,30}?)(?:được\s+|đã\s+)*(?:kéo|dời|dọn|cất|bỏ|đưa|lấy)\s+(?:ra\s+)?(?:khỏi|đi)/gi,
      ),
    ].flatMap((m) => furnitureIn(m[1]!)),
  ]);
  // Furniture far back ("dãy bàn trống ở hậu cảnh") is other furniture: the sprite's own stands in front of it.
  const near = text
    .replace(/không[^.;]*/gi, " ")
    .split(/[,.;]/)
    .filter((part) => !/hậu cảnh|phía xa|ở xa|đằng xa|cuối phòng/i.test(part))
    .join(",");
  return furnitureIn(near).filter((thing) => !absent.has(thing));
}

/** What a person's sprite sits on, when its words say so ("ngồi trên đệm sofa", "ngả lưng lên ghế"). */
function seatOf(description: string): string[] {
  const out = new Set<string>();
  for (const m of description.matchAll(new RegExp(SITS_ON.source, "gi"))) {
    const after = description.slice(m.index + m[0].length, m.index + m[0].length + 16);
    for (const f of FURNITURE) if (f.name !== "micro" && f.re.test(after)) out.add(f.name);
  }
  return [...out];
}

/** A PART of big furniture drawn with a sprite ("mép bàn", "mặt bàn", "nửa sofa"): a board as wide as the cell. */
const FURNITURE_PART =
  /(?:mép|cạnh|mặt|góc|nửa|đầu|thành)\s+(?:trước\s+|trên\s+|của\s+)?(?:chiếc\s+|cái\s+)?(?:bàn|sofa|giường|salon)(?![\p{L}])/iu;

export interface FurnitureFault {
  /**
   * part: the sprite carries a piece of big furniture (a short board with cut ends, flat, floating);
   * carried: a whole thing drawn both in the sprite and in the background; seatedOn: sat on the background's seat.
   */
  kind: "part" | "carried" | "seatedOn";
  shot: number;
  sprite: RequiredAsset;
  background: RequiredAsset;
  /** The furniture concerned, by name ("bàn", "micro"…). */
  things: string[];
}

const needsPicture = (a: RequiredAsset) => a.type === "image" || a.type === "graphic";

export function furnitureFaults(
  scene: {
    shots: { order: number; shotSize?: string }[];
    requiredAssets: RequiredAsset[];
  },
  /** Character names: only a person's sprite can sit. */
  names: readonly string[],
): FurnitureFault[] {
  const out: FurnitureFault[] = [];
  for (const sprite of scene.requiredAssets) {
    if (sprite.layer !== "cutout" || !needsPicture(sprite) || sprite.shot === undefined) continue;
    const background = scene.requiredAssets.find(
      (a) => a.shot === sprite.shot && a.layer === "scene" && needsPicture(a),
    );
    if (!background) continue;
    const inBackground = new Set(drawnIn(background.description));
    const carried = carriedBy(sprite.description);
    const parts = carriedParts(sprite.description);
    if (parts.length > 0) {
      out.push({ kind: "part", shot: sprite.shot, sprite, background, things: parts });
      continue;
    }
    const twice = carried.filter((thing) => inBackground.has(thing));
    if (twice.length > 0) {
      out.push({ kind: "carried", shot: sprite.shot, sprite, background, things: twice });
      continue;
    }
    const shotSize = scene.shots.find((s) => s.order === sprite.shot)?.shotSize ?? "";
    if (CLOSE.has(shotSize) || !isSpriteSheetText(sprite.description)) continue;
    if (!names.some((n) => sprite.description.includes(n))) continue;
    const seatedOn = seatOf(sprite.description).filter(
      (thing) => inBackground.has(thing) && !carried.includes(thing),
    );
    if (seatedOn.length > 0)
      out.push({ kind: "seatedOn", shot: sprite.shot, sprite, background, things: seatedOn });
  }
  return out;
}

/** The fault in words, for the shot planner asked again for the scene. */
export function furnitureFaultText(fault: FurnitureFault): string {
  const things = fault.things.join(", ");
  const sprite = fault.sprite.description.replace(/\s+/g, " ").slice(0, 110);
  if (fault.kind === "part")
    return `shot ${fault.shot}: sprite vẽ kèm MẨU ${things} ("${sprite}") → mẩu bàn trong sprite chỉ rộng bằng ô sprite nên ghép vào khung thành tấm ván ngắn cụt hai đầu, phẳng, lơ lửng, chồng lên bàn của nền. Bàn và đồ đứng yên trên bàn (micro, màn hình) vẽ ĐỦ trong NỀN, đủ bề ngang theo phối cảnh; sprite CHỈ vẽ người: thân cắt ngang ở mép xa mặt bàn, cẳng tay và bàn tay đặt trên mặt bàn VÔ HÌNH, ghi "không vẽ bàn, không vẽ micro"; box người: đáy box ở mặt bàn chỗ bàn tay đặt`;
  return fault.kind === "carried"
    ? `shot ${fault.shot}: sprite đã vẽ kèm ${things} ("${sprite}") mà NỀN của shot cũng vẽ ${things} → hai cái chồng nhau, người lệch chỗ như dán. Mỗi món chỉ ở MỘT lớp: món trọn vẹn nhỏ đi cùng người (ghế) thì bỏ khỏi mô tả nền (ghi rõ "không có ${things} ở chỗ người"); bàn, sofa to thì để ở nền và sprite không vẽ chúng`
    : `shot ${fault.shot}: sprite người ngồi lên ${things} có sẵn trong NỀN ("${sprite}") ở khung không phải cận → sprite ngồi lên đồ của nền luôn lệch chỗ ngồi, chân lơ lửng. VẼ SẴN người vào nền (phản ứng diễn bằng shot cận nền xoá phông + sprite), hoặc cho ${things} vào chính sprite và bỏ khỏi nền`;
}
