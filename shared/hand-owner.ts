import { namedIn, withoutNegations } from "./prompt-lock.js";

/**
 * Whose hand a hand-only picture shows. The picture check uses it to put the hand beside the rest of that person's
 * pictures. The prompt step uses it to lock that person's look (and reference picture) into the prompt, so the cuff is
 * drawn in their own sleeve.
 *
 * V4 24/11/2026: five hands described as "bàn tay trái đàn ông trung niên" carried a checked cuff while the father wore
 * beige in every shot around them. No step knew they were his.
 */

/** A picture of just a hand, fingers or an arm (it wears the clothes of the person it belongs to). */
export const HAND = /bàn\s*tay|ngón\s*tay|cánh\s*tay|cổ\s*tay|tay\s+áo/i;

/**
 * The picture's SUBJECT is a hand ("Bàn tay trái của Bố Linh cầm…", "Sprite sheet 8 khung: bàn tay…"), not a person
 * whose hands are mentioned ("Linh … hai tay ôm quả quýt, ngón tay bóc vỏ" — agent test 3: Linh lost her reference
 * picture to that). The subject is the description's first phrase, after a sprite sheet's "N khung (…):" head.
 */
export function handIsSubject(description: string): boolean {
  const body = description
    .normalize("NFC")
    .replace(/^\s*sprite sheet[^:]*:\s*/i, "");
  const subject = body.split(/[(,.;:]/)[0] ?? "";
  return HAND.test(subject);
}

/** The clothing parts of a roster look ("áo sơ mi kẻ ô xanh nhạt"), lower case, long enough to be told apart. */
export function clothingOf(look: string): string[] {
  return look
    .normalize("NFC")
    .toLowerCase()
    .split(/[,;.]/)
    .map((part) => part.trim())
    .filter(
      (part) =>
        /(?:^|\s)(?:áo|váy|quần|đồ bộ|sơ mi)/u.test(part) && part.length >= 8,
    );
}

/** What a text says about a person: man or woman, and their age group (undefined: it doesn't say). */
function personOf(text: string): {
  male?: boolean;
  age?: "young" | "middle" | "old";
} {
  const t = ` ${text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, " ")} `;
  const has = (words: string[]) => words.some((w) => t.includes(` ${w} `));
  const male = has([
    "nam",
    "đàn ông",
    "ông",
    "chàng",
    "cậu",
    "thanh niên",
    "chàng trai",
  ])
    ? true
    : has(["nữ", "phụ nữ", "bà", "cô", "chị", "cô gái", "thiếu nữ"])
      ? false
      : undefined;
  const age = has(["trung niên"])
    ? "middle"
    : has(["lớn tuổi", "già", "cao tuổi"])
      ? "old"
      : has(["trẻ", "thanh niên", "thiếu niên", "cô gái", "chàng trai"])
        ? "young"
        : undefined;
  return { ...(male !== undefined ? { male } : {}), ...(age ? { age } : {}) };
}

/**
 * Whose hand a hand-only picture shows when its words name no one ("bàn tay trái đàn ông trung niên cầm điện thoại").
 * The answer is the roster person of the same scene who fits: first whoever's clothes it names, else the one person
 * whose sex and age match. With two who fit, nobody.
 */
export function handOwner(
  description: string,
  sceneCharacters: readonly { name: string; appearance: string }[],
): string | null {
  const text = withoutNegations(description.normalize("NFC").toLowerCase());
  if (!HAND.test(text)) return null;
  const byClothes = sceneCharacters.find((c) =>
    clothingOf(c.appearance).some((part) => text.includes(part)),
  );
  if (byClothes) return byClothes.name;
  const hand = personOf(text);
  const fits = sceneCharacters.filter((c) => {
    const person = personOf(c.appearance);
    return (
      (hand.male === undefined ||
        person.male === undefined ||
        hand.male === person.male) &&
      (hand.age === undefined ||
        person.age === undefined ||
        hand.age === person.age)
    );
  });
  return fits.length === 1 ? fits[0]!.name : null;
}

/**
 * The owner of a picture in a scene, when the picture names no roster person itself and is a hand: looked for among
 * the people of its own SHOT first (s1/2 of V4: "bốn ngón tay trái đàn ông" beside the father's close-up — Tùng, also a
 * man, is in the scene but not in that shot), then among the people of the whole scene.
 */
export function handOwnerInScene(
  description: string,
  scene: {
    narration?: string;
    content: string;
    requiredAssets: readonly { description: string; shot?: number }[];
  },
  characters: readonly { name: string; appearance: string }[],
  shot?: number,
): string | null {
  const names = characters.map((c) => c.name);
  if (namedIn(description, names).length > 0) return null;
  const among = (text: string) => {
    const present = new Set(namedIn(text, names));
    return handOwner(
      description,
      characters.filter((c) => present.has(c.name)),
    );
  };
  const inShot =
    shot === undefined
      ? null
      : among(
          scene.requiredAssets
            .filter((a) => a.shot === shot)
            .map((a) => a.description)
            .join(" \n "),
        );
  return (
    inShot ??
    among(
      [
        scene.narration ?? "",
        scene.content,
        ...scene.requiredAssets.map((a) => a.description),
      ].join(" \n "),
    )
  );
}
