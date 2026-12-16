/**
 * The parts of an image prompt that must read the SAME in every prompt, assembled by code — not written by the AI
 * each time. (21/11/2026: the AI wrote every prompt afresh, so the style sentence was in half of them, a character's
 * look was reworded each time and the openings all differed — the image model answered with a different style each
 * time, glossy plastic one time and the skill's drawing the next.) The AI writes only what changes: pose, action,
 * expression, placement, the scene around.
 */

/** A character or prop the prompt names, with the fixed look the roster gives it. */
export interface LockedLook {
  name: string;
  look: string;
  /** The file of its reference picture in the ChatGPT pack (`nhan-vat-*`), when it has one: drawn exactly like it. */
  picture?: string;
}

/**
 * The skill's own words on how everything is drawn, to open every prompt with: its "STYLE CHUNG" paragraph, else its
 * first paragraph. Verbatim and the same in every prompt of the video; undefined without a skill.
 */
export function styleAnchorOf(
  graphicsStyle: string | undefined,
): string | undefined {
  const text = graphicsStyle?.trim();
  if (!text) return undefined;
  const common = /STYLE CHUNG:\s*([\s\S]*?)(?:\n\s*\n|$)/i.exec(text)?.[1];
  const paragraph = (common ?? text.split(/\n\s*\n/)[0] ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return paragraph ? paragraph.slice(0, 700) : undefined;
}

/** The grid a sprite sheet of N frames is drawn in (the usual sheet shapes; any other count: as square as it gets). */
export function gridForFrames(frames: number): { cols: number; rows: number } {
  const usual: Record<number, [number, number]> = {
    2: [2, 1],
    3: [3, 1],
    4: [2, 2],
    6: [3, 2],
    8: [4, 2],
    9: [3, 3],
    10: [5, 2],
    12: [4, 3],
    15: [5, 3],
    16: [4, 4],
  };
  const known = usual[frames];
  if (known) return { cols: known[0], rows: known[1] };
  const cols = Math.max(1, Math.ceil(Math.sqrt(frames)));
  return { cols, rows: Math.max(1, Math.ceil(frames / cols)) };
}

/** "Một ảnh đơn (không phải sprite sheet)", "chứ không phải sprite": words that say a picture is NOT a sheet. */
const NOT_A_SHEET =
  /(?:không\s+(?:phải|dùng|cần|là|làm)\s+(?:là\s+)?|chứ\s+không\s+phải\s+)sprite(?:\s*sheet)?/giu;

/**
 * The picture is a sprite sheet — its words say so, and not only to say it ISN'T one (V4 s3/1, 24/11/2026: "Một ảnh
 * đơn (không phải sprite sheet)" got a 4×3 grid sentence in its prompt and the pack called it a sprite sheet; ChatGPT
 * asked which it was and made both).
 */
export function isSpriteSheetText(description: string): boolean {
  return /sprite/i.test(description.normalize("NFC").replace(NOT_A_SHEET, " "));
}

/** A prompt without a sprite sheet's grid sentence (a single picture's saved prompt that got one by mistake). */
export function withoutSpriteHeader(prompt: string): string {
  return prompt
    .replace(
      /Sprite sheet: ONE image laid out as a grid[^.]*every cell\.\s*/g,
      "",
    )
    .replace(SAME_SIZE_SENTENCE, "")
    .trim();
}

/**
 * The grid sentence of a sprite sheet of this grid (12/12/2026, V1 s4/3: the microscope ran over its cells' edges and
 * was cut in every frame; s3/2: a checkerboard was drawn as the "transparent" background and printed into the picture).
 */
function spriteSentence(cols: number, rows: number): string {
  return `Sprite sheet: ONE image laid out as a grid of ${cols} columns by ${rows} rows (${cols * rows} equal cells), no numbers, no cell borders, plain solid uncluttered background of one flat colour (never a checkerboard or any pattern), each cell holding its whole subject with an empty margin on every side — nothing touches or crosses a cell's edge except a cut the description asks for (a body cut at the bottom edge, a wrist at the edge), the same subject at the same size and position in every cell. ${SAME_SIZE_SENTENCE}`;
}

/**
 * RULE (13/12/2026, the user: "kích thước phải khớp nhau tuyệt đối tránh bị rung lắc khi ghép sprite"): frames are laid
 * one after another, so whatever is redrawn differently in a cell shakes — draw frame 1, then change only what moves.
 */
const SAME_SIZE_SENTENCE =
  "Draw frame 1 first, exactly as this character stands in the scene's reference frame; every other frame is a copy of frame 1 where ONLY the moving part changes (mouth, eyes, the arm or hand that acts) — identical head size, body size, outline, clothes, hair, feet or cut line and position in every cell, pixel for pixel wherever nothing moves.";

/**
 * The grid sentence of a sprite sheet: the grid its description names ("8 khung (4×2)"), else the grid of the frame
 * count it names ("8 khung" → 4×2, never a 12-cell grid for 8 frames), else 4×3; none for other pictures.
 */
export function spriteHeaderOf(description: string): string | undefined {
  if (!isSpriteSheetText(description)) return undefined;
  const named = /(\d+)\s*khung\s*\(\s*(\d+)\s*[×x]\s*(\d+)\s*\)/i.exec(
    description,
  );
  const frames = /(\d+)\s*khung/i.exec(description);
  const grid = named
    ? { cols: Number(named[2]), rows: Number(named[3]) }
    : frames
      ? gridForFrames(Number(frames[1]))
      : { cols: 4, rows: 3 };
  return spriteSentence(grid.cols, grid.rows);
}

/** Words that put a name in a PLACE ("nhà Linh", "phòng của Tùng"): there the name is a place, not a person drawn. */
const PLACE_WORDS =
  "nhà|phòng|căn hộ|quán|cổng|sân|vườn|bếp|cửa hàng|công ty|văn phòng|trường|lớp";
const blank = (text: string) => " ".repeat(text.length);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a text says is NOT there ("không có điện thoại hay bàn tay", "không người"), up to the next punctuation. */
// ("không thấy" is left out: "Tùng không thấy Linh đang lén nhìn" has Linh in the picture; and "không có ai ngoài Bố
// Linh" stops at "ngoài" — he is there. Agent test 24/11/2026.)
// A list of absences runs on: "không người, không điện thoại, không bàn tay" (agent test 3: the phone and a hand were
// still read in it, and the empty background was taken for the father's hand).
const NEGATION =
  /(?:không|chưa)\s+(?:có|vẽ|người)(?=[\s,.;:!?()]|$)(?:(?!\s(?:ngoài|trừ)\s)[^,.;:!?()])*(?:,\s*(?:không|chưa)\s+(?:(?!\s(?:ngoài|trừ)\s)[^,.;:!?()])*)*/giu;
/** A face drawn on a screen ("ảnh đại diện vẽ mặt Bố Linh") is not that person in the picture. */
const ON_SCREEN_FACE = /(?:ảnh\s+đại\s+diện|avatar)[^,.;:!?()]*/giu;
/**
 * The text with what it says is absent blanked out (same length, so positions hold): "tiền cảnh trống, không có điện
 * thoại hay bàn tay" names no phone and no hand (agent test 24/11/2026: such a background locked the phone's look into
 * its prompt and joined a hand-picture group).
 */
export function withoutNegations(text: string): string {
  return text.replace(NEGATION, blank).replace(ON_SCREEN_FACE, blank);
}

/**
 * The names that a text names, longest first, each counted only where it is a person: "Bố của Linh" is the father,
 * not also "Linh"; "nhà Linh" is a place; a name inside quotes is words written on a screen or a sign — so a prompt
 * about the father, a room or a phone screen never locks the daughter's look into it.
 */
export function namedIn(text: string, names: readonly string[]): string[] {
  let rest = withoutNegations(
    text
      .normalize("NFC")
      .toLowerCase()
      .replace(/["“”«»][^"“”«»]*["“”«»]/g, blank)
      .replace(/['‘][^'‘’]{2,}['’]/g, blank),
  );
  const found = new Set<string>();
  for (const name of [...new Set(names)].sort((a, b) => b.length - a.length)) {
    const key = name.normalize("NFC").trim().toLowerCase();
    if (!key) continue;
    rest = rest.replace(
      new RegExp(`(?:${PLACE_WORDS})\\s+(?:của\\s+)?${escapeRe(key)}`, "g"),
      blank,
    );
    // A whole word only: the roster's "Bố" is not in "bốn", "bối cảnh" or "bống" (V6 12/12/2026: 33 of 158 pictures of
    // one video got the father's locked look because of such a match).
    const word = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(key)}(?![\\p{L}\\p{N}])`, "gu");
    if (!word.test(rest)) continue;
    found.add(name);
    rest = rest.replace(word, blank);
  }
  return [...found];
}

/**
 * How the style line opens. The style references only teach HOW things are drawn — V4 24/11/2026: the image skill's
 * sample sheet shows a man in a beige shirt with round brown glasses, the prompts said "exactly as the attached style
 * reference images" and "the same proportions as in the attached style references", and ChatGPT dressed the father
 * (roster: light-blue checked shirt, square black glasses) in the sample man's beige shirt and brown glasses in 9 of 10
 * pictures.
 */
const STYLE_PREFIX =
  "Style — drawing technique only (lines, colours, texture, proportions) from the attached skill and style reference images; the people drawn in those references are NOT characters of this video, never copy their clothes, glasses or hair:";
/** How the style line opened before 24/11/2026 (recognized so an older prompt's head can be replaced). */
const OLD_STYLE_PREFIX =
  "Style (exactly as the attached skill and style reference images):";
const LOOKS_PREFIX = "Fixed looks, drawn identically in every image:";

/** The line that keeps every character in the skill's simplified drawing while their looks come from the roster only. */
export const FIGURE_LINE =
  "Characters keep the skill's simplified drawing (large head, simple face), but each person's clothes, glasses and hair come ONLY from the fixed looks above, never from the style references.";
/** The figure line before 24/11/2026 — the one that sent ChatGPT to copy the sample man's clothes. */
const OLD_FIGURE_LINE =
  "Characters drawn with the same simplified proportions, large head and simple face as in the attached style references.";
/** The same line as the AI used to write it, in any wording: it is set by code now, so the AI's copy is dropped. */
const WRITTEN_FIGURE_LINE =
  /(?:The )?characters? (?:is |are )?drawn with the same simplified proportions[^.]*\.\s*/gi;

const lookLine = (c: LockedLook) =>
  `${c.name} — ${c.look.trim().replace(/[.\s]+$/, "")}${c.picture ? ` (exactly as the attached picture ${c.picture})` : ""}`;

/** The prompt: the locked parts first (same words every time), then what the AI wrote — all one paragraph. */
export function assemblePrompt(parts: {
  anchor?: string;
  characters?: LockedLook[];
  header?: string;
  body: string;
}): string {
  const looks = (parts.characters ?? []).filter((c) => c.look.trim());
  return [
    parts.anchor ? `${STYLE_PREFIX} ${parts.anchor}` : null,
    looks.length ? `${LOOKS_PREFIX} ${looks.map(lookLine).join("; ")}.` : null,
    looks.length && parts.anchor ? FIGURE_LINE : null,
    parts.header ?? null,
    parts.body.replace(WRITTEN_FIGURE_LINE, "").trim(),
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * A saved prompt with its locked head (style line, fixed looks, figure line) made again from what holds NOW — the
 * current wording, the roster's current looks, their reference pictures — so a pack never carries an old head: a look
 * corrected in the roster or a reference picture added reaches every prompt without the AI writing them again. What
 * the AI wrote (and a sprite grid sentence) is kept as it is. A prompt whose head can't be told apart (it has no style
 * line, or a style line of another skill) is returned unchanged.
 */
export function relockPrompt(
  prompt: string,
  parts: { anchor?: string; characters?: LockedLook[] },
): string {
  let rest = prompt.trim();
  const prefix = [STYLE_PREFIX, OLD_STYLE_PREFIX].find((p) =>
    rest.startsWith(p),
  );
  if (!prefix) return prompt;
  rest = rest.slice(prefix.length).trimStart();
  // The style paragraph: the current skill's, else (the skill was changed or edited) whatever stands before the looks,
  // the figure line or the sprite grid — found by those markers, not by the paragraph's words.
  const markers = [LOOKS_PREFIX, FIGURE_LINE, OLD_FIGURE_LINE, SPRITE_HEAD];
  let oldAnchor: string;
  if (parts.anchor && rest.startsWith(parts.anchor)) oldAnchor = parts.anchor;
  else {
    const at = markers.map((m) => rest.indexOf(m)).filter((i) => i > 0);
    if (at.length === 0) {
      // Nothing to tell the paragraph from the body: only the old wording of the opening is put right.
      return prefix === OLD_STYLE_PREFIX
        ? `${STYLE_PREFIX}${prompt.trim().slice(OLD_STYLE_PREFIX.length)}`
        : prompt;
    }
    oldAnchor = rest.slice(0, Math.min(...at)).trim();
  }
  rest = rest.slice(rest.indexOf(oldAnchor) + oldAnchor.length).trimStart();
  if (rest.startsWith(LOOKS_PREFIX)) {
    const ends = [FIGURE_LINE, OLD_FIGURE_LINE]
      .map((line) => rest.indexOf(line))
      .filter((i) => i >= 0);
    // No figure line after the looks (an older head): the looks sentence ends at its first full stop.
    const end = ends.length ? Math.min(...ends) : rest.indexOf(". ") + 1;
    if (end <= 0) return prompt;
    rest = rest.slice(end).trimStart();
  }
  for (const line of [FIGURE_LINE, OLD_FIGURE_LINE])
    if (rest.startsWith(line)) rest = rest.slice(line.length).trimStart();
  // An older sprite sentence is made the current one for its grid (the margins and the plain background are new).
  rest = rest.replace(new RegExp(`^Sprite sheet: ONE image laid out as a grid of (\\d+) columns by (\\d+) rows[^.]*every cell\\.(?:\\s*${escapeRe(SAME_SIZE_SENTENCE)})?`), (_m, c: string, r: string) =>
    spriteSentence(Number(c), Number(r)),
  );
  return assemblePrompt({
    anchor: parts.anchor ?? oldAnchor,
    ...(parts.characters ? { characters: parts.characters } : {}),
    body: rest,
  });
}

/** The looks a saved prompt was written with, as its locked head states them (name → look). */
export function looksInPrompt(prompt: string): Map<string, string> {
  const out = new Map<string, string>();
  const start = prompt.indexOf(LOOKS_PREFIX);
  if (start < 0) return out;
  let rest = prompt.slice(start + LOOKS_PREFIX.length);
  const ends = [FIGURE_LINE, OLD_FIGURE_LINE]
    .map((line) => rest.indexOf(line))
    .filter((i) => i >= 0);
  rest = rest.slice(
    0,
    ends.length
      ? Math.min(...ends)
      : Math.max(0, rest.indexOf(". ") + 1) || rest.length,
  );
  for (const part of rest.trim().replace(/\.$/, "").split("; ")) {
    const at = part.indexOf(" — ");
    if (at <= 0) continue;
    out.set(
      part.slice(0, at).trim(),
      part
        .slice(at + 3)
        .replace(/\s*\(exactly as the attached picture [^)]*\)\s*$/, "")
        .trim(),
    );
  }
  return out;
}

/**
 * The characters whose look changed since a prompt was written (its head says one thing, the roster now another):
 * relocking puts the new look in the head, but what the AI wrote after it still describes the old clothes (agent test
 * 24/11/2026: 11 of 35 prompts said "beige shirt" in the head and "light blue checked shirt" in the body), so such a
 * prompt is written again before it goes into a pack.
 */
export function staleLooks(
  prompt: string,
  characters: readonly LockedLook[],
): string[] {
  const written = looksInPrompt(prompt);
  const norm = (text: string) =>
    text
      .trim()
      .replace(/[.\s]+$/, "")
      .replace(/\s+/g, " ");
  // A prompt with a locked head that lacks someone who belongs in it now (a hand found to be the father's) was written
  // without their look: its body describes the cuff from the old words.
  const locked = [STYLE_PREFIX, OLD_STYLE_PREFIX].some((p) =>
    prompt.trim().startsWith(p),
  );
  return characters
    .filter(
      (c) =>
        c.look.trim() &&
        (written.has(c.name)
          ? norm(written.get(c.name)!) !== norm(c.look)
          : locked),
    )
    .map((c) => c.name);
}

/** How a sprite sheet's grid sentence opens (`spriteHeaderOf`): it follows the locked head. */
const SPRITE_HEAD = "Sprite sheet: ONE image laid out as a grid";
