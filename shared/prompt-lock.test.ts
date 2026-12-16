import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  FIGURE_LINE,
  assemblePrompt,
  gridForFrames,
  isSpriteSheetText,
  looksInPrompt,
  namedIn,
  relockPrompt,
  spriteHeaderOf,
  staleLooks,
  styleAnchorOf,
  withoutSpriteHeader,
} from "./prompt-lock.js";

const SKILL = `Phong cách tranh giấy nét nâu ấm — dùng cho cả video.

STYLE CHUNG: Nét vẽ 2D ấm, viền dày kiểu bút sáp nâu. Màu matte phẳng, bóng đổ tối giản. TRÁNH: 3D bóng nhựa, ảnh thực.

NHÂN VẬT: Tỉ lệ chibi.`;

void test("the style anchor is the skill's own STYLE CHUNG paragraph, verbatim and on one line", () => {
  const anchor = styleAnchorOf(SKILL)!;
  assert.ok(anchor.startsWith("Nét vẽ 2D ấm"));
  assert.ok(anchor.includes("TRÁNH: 3D bóng nhựa"));
  assert.ok(!anchor.includes("NHÂN VẬT"));
  assert.ok(!anchor.includes("\n"));
  assert.equal(styleAnchorOf(SKILL), styleAnchorOf(SKILL));
});

void test("without a STYLE CHUNG paragraph the first paragraph is used; no skill, no anchor", () => {
  assert.equal(
    styleAnchorOf("Một đoạn mô tả.\n\nĐoạn hai."),
    "Một đoạn mô tả.",
  );
  assert.equal(styleAnchorOf(undefined), undefined);
  assert.equal(styleAnchorOf("   "), undefined);
});

void test("a sprite sheet's grid sentence comes from the frames its description names", () => {
  assert.match(
    spriteHeaderOf("Sprite sheet 8 khung (4×2), nền trong suốt: Tùng")!,
    /4 columns by 2 rows \(8 equal cells\)/,
  );
  assert.match(
    spriteHeaderOf("Sprite sheet 12 khung (4×3): x")!,
    /4 columns by 3 rows \(12 equal cells\)/,
  );
  assert.match(
    spriteHeaderOf("Sprite sheet 16 khung (4x4)")!,
    /4 columns by 4 rows \(16 equal cells\)/,
  );
  assert.match(
    spriteHeaderOf("Sprite sheet không ghi lưới")!,
    /4 columns by 3 rows/,
  );
  assert.equal(spriteHeaderOf("Item: icon ngôi nhà"), undefined);
});

void test("the locked parts come first, identical for the same character, then what the AI wrote", () => {
  const characters = [{ name: "Tùng", look: "tóc đen ngắn, sơ mi trắng" }];
  const a = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters,
    header: "Sprite sheet: ...",
    body: "Tùng hơi nghiêng đầu.",
  });
  const b = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters,
    header: "Sprite sheet: ...",
    body: "Tùng gật nhẹ.",
  });
  assert.ok(a.startsWith("Style — drawing technique only"));
  assert.ok(
    a.includes(
      "never copy their clothes, glasses or hair: Nét vẽ 2D. Fixed looks",
    ),
  );
  assert.ok(a.includes("Tùng — tóc đen ngắn, sơ mi trắng."));
  assert.ok(a.endsWith("Tùng hơi nghiêng đầu."));
  // Everything before the body is the same text in every prompt.
  assert.equal(
    a.slice(0, a.indexOf("Tùng hơi")),
    b.slice(0, b.indexOf("Tùng gật")),
  );
  assert.ok(!a.includes("\n"));
});

void test("nothing locked: the prompt is just the body", () => {
  assert.equal(
    assemblePrompt({ body: "  Nền phòng khách.  " }),
    "Nền phòng khách.",
  );
});

void test("a sprite sheet with only a frame count gets the grid of that count, not a 12-cell default", () => {
  assert.match(
    spriteHeaderOf("Sprite sheet 8 khung: Bố ngồi")!,
    /4 columns by 2 rows \(8 equal cells\)/,
  );
  assert.match(
    spriteHeaderOf("Sprite sheet 12 khung: Tùng")!,
    /4 columns by 3 rows \(12 equal cells\)/,
  );
  assert.match(
    spriteHeaderOf("Sprite sheet 6 khung: x")!,
    /3 columns by 2 rows \(6 equal cells\)/,
  );
  assert.equal(gridForFrames(7).cols * gridForFrames(7).rows >= 7, true);
});

void test("a name inside a longer name is not counted: the father's picture does not lock the daughter's look", () => {
  const roster = ["Tùng", "Linh", "Bố của Linh", "Mẹ của Linh"];
  assert.deepEqual(
    namedIn("Sprite sheet 8 khung: Bố của Linh ngồi trên sofa", roster),
    ["Bố của Linh"],
  );
  assert.deepEqual(
    namedIn("Mẹ của Linh nhìn Linh, Tùng cúi đầu", roster).sort(),
    ["Linh", "Mẹ của Linh", "Tùng"].sort(),
  );
  assert.deepEqual(namedIn("Góc phòng khách nhà Linh", roster), []);
  assert.deepEqual(namedIn("Căn phòng trống", roster), []);
});

void test("a name is matched as a whole word: the roster's \"Bố\" is not in \"bốn\" or \"bối cảnh\"", () => {
  assert.deepEqual(namedIn("Bốn người ngồi trong bối cảnh quán cà phê", ["Bố", "Mẹ"]), []);
  assert.deepEqual(namedIn("Bố ngồi đọc báo, bốn bàn ghế", ["Bố"]), ["Bố"]);
});

void test("the figure line is set by code once, and the AI's own copy of it is dropped", () => {
  const characters = [{ name: "Tùng", look: "tóc đen" }];
  const out = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters,
    body: "Tùng đứng. Characters drawn with the same simplified proportions, large head and simple face as in the attached style references. No text.",
  });
  assert.ok(
    !out.includes("simplified proportions"),
    "the AI's copy is dropped",
  );
  assert.equal(out.split(FIGURE_LINE).length - 1, 1);
  assert.ok(
    out.includes(
      `Fixed looks, drawn identically in every image: Tùng — tóc đen. ${FIGURE_LINE}`,
    ),
  );
  assert.ok(out.endsWith("Tùng đứng. No text."));
  // A background (no characters) gets no figure line.
  assert.ok(
    !assemblePrompt({
      anchor: "Nét vẽ 2D.",
      body: "Căn phòng trống.",
    }).includes(FIGURE_LINE),
  );
});

void test("a name in a place or in quoted screen text is not a person drawn", () => {
  const roster = ["Tùng", "Linh"];
  assert.deepEqual(
    namedIn("Góc trái phòng khách nhà Linh, xoá phông", roster),
    [],
  );
  assert.deepEqual(
    namedIn('Màn hình ghi "Người tra: Trần Thị Linh" và Tùng nhìn vào', roster),
    ["Tùng"],
  );
  assert.deepEqual(namedIn("Linh bước vào phòng của Tùng", roster), ["Linh"]);
});

void test("a name inside single quotes is screen text; the AI's other wordings of the figure line are dropped too", () => {
  assert.deepEqual(
    namedIn("Màn hình ghi 'Người tra: Trần Thị Linh' to đậm", ["Linh"]),
    [],
  );
  const out = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters: [{ name: "Tùng", look: "tóc đen" }],
    body: "Tùng đứng. The character is drawn with the same simplified proportions, large head and simple face as in the attached style references. Hết.",
  });
  assert.ok(!out.includes("simplified proportions"));
  assert.ok(out.includes(FIGURE_LINE));
});

void test("an old prompt's head is made again with the roster's current looks and reference picture", () => {
  // V4: the prompts sent the father to the style sample's clothes; the roster's look is changed and a picture added.
  const old =
    "Style (exactly as the attached skill and style reference images): Nét vẽ 2D. Fixed looks, drawn identically in every image: Bố Linh — áo sơ mi kẻ ô xanh nhạt; Điện thoại — ốp đen. Characters drawn with the same simplified proportions, large head and simple face as in the attached style references. Sprite sheet: ONE image laid out as a grid. Close-up of Linh's father.";
  const out = relockPrompt(old, {
    anchor: "Nét vẽ 2D.",
    characters: [
      {
        name: "Bố Linh",
        look: "áo sơ mi be trơn ngắn tay",
        picture: "nhan-vat-bo-linh.png",
      },
      { name: "Điện thoại", look: "ốp đen" },
    ],
  });
  assert.ok(out.startsWith("Style — drawing technique only"));
  assert.ok(
    out.includes(
      "Bố Linh — áo sơ mi be trơn ngắn tay (exactly as the attached picture nhan-vat-bo-linh.png); Điện thoại — ốp đen.",
    ),
  );
  assert.ok(!out.includes("kẻ ô xanh"));
  assert.ok(!out.includes("as in the attached style references"));
  assert.ok(
    out.endsWith(
      "Sprite sheet: ONE image laid out as a grid. Close-up of Linh's father.",
    ),
  );
  // Made again from its own output: the same text.
  assert.equal(
    relockPrompt(out, {
      anchor: "Nét vẽ 2D.",
      characters: [
        {
          name: "Bố Linh",
          look: "áo sơ mi be trơn ngắn tay",
          picture: "nhan-vat-bo-linh.png",
        },
        { name: "Điện thoại", look: "ốp đen" },
      ],
    }),
    out,
  );
  // The skill changed (or its paragraph was edited): the old paragraph is found by what follows it and replaced.
  const switched = relockPrompt(old, {
    anchor: "Nét khác.",
    characters: [{ name: "Bố Linh", look: "áo be" }],
  });
  assert.ok(
    switched.includes(
      "never copy their clothes, glasses or hair: Nét khác. Fixed looks",
    ),
  );
  assert.ok(
    !switched.includes("Nét vẽ 2D.") &&
      !switched.includes("exactly as the attached skill"),
  );
  assert.ok(
    switched.endsWith(
      "Sprite sheet: ONE image laid out as a grid. Close-up of Linh's father.",
    ),
  );
  // An old head with looks but no figure line: the looks sentence ends at its full stop.
  const noFigure = relockPrompt(
    "Style (exactly as the attached skill and style reference images): Nét vẽ 2D. Fixed looks, drawn identically in every image: Tùng — sơ mi trắng. Tùng đứng.",
    {
      anchor: "Nét vẽ 2D.",
      characters: [{ name: "Tùng", look: "sơ mi trắng ngà" }],
    },
  );
  assert.ok(
    noFigure.includes("Tùng — sơ mi trắng ngà.") &&
      noFigure.endsWith("Tùng đứng."),
  );
  // No head: left as it is.
  assert.equal(
    relockPrompt("Close-up of a phone.", { anchor: "Nét vẽ 2D." }),
    "Close-up of a phone.",
  );
});

void test("a prompt written with an old look is told apart, so it is written again", () => {
  const written = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters: [
      { name: "Bố Linh", look: "áo sơ mi kẻ ô xanh nhạt" },
      { name: "Tùng", look: "sơ mi trắng" },
    ],
    body: "Bố mặc light blue checked shirt.",
  });
  assert.deepEqual(
    [...looksInPrompt(written)],
    [
      ["Bố Linh", "áo sơ mi kẻ ô xanh nhạt"],
      ["Tùng", "sơ mi trắng"],
    ],
  );
  assert.deepEqual(
    staleLooks(written, [
      { name: "Bố Linh", look: "áo be trơn" },
      { name: "Tùng", look: "sơ mi trắng." },
    ]),
    ["Bố Linh"],
  );
  // Relocked (picture names added) with the same looks: not stale.
  const relocked = relockPrompt(written, {
    anchor: "Nét vẽ 2D.",
    characters: [
      { name: "Tùng", look: "sơ mi trắng", picture: "nhan-vat-tung.png" },
    ],
  });
  assert.deepEqual(
    staleLooks(relocked, [{ name: "Tùng", look: "sơ mi trắng" }]),
    [],
  );
  assert.deepEqual(
    staleLooks("Close-up of a phone.", [{ name: "Tùng", look: "x" }]),
    [],
  );
  // A hand now known to be the father's: its head never had his look — written again.
  const hand = assemblePrompt({
    anchor: "Nét vẽ 2D.",
    characters: [{ name: "Điện thoại", look: "ốp đen" }],
    body: "A hand, light blue checked cuff.",
  });
  assert.deepEqual(
    staleLooks(hand, [
      { name: "Bố Linh", look: "áo be" },
      { name: "Điện thoại", look: "ốp đen" },
    ]),
    ["Bố Linh"],
  );
});

void test("a picture that says it is NOT a sprite sheet is a single picture", () => {
  // V4 s3/1: got a 4×3 grid sentence and ChatGPT made it both ways.
  const single =
    "Bố Linh cận đầu-vai, tay phải chìa thẳng về phía máy. Một ảnh đơn (không phải sprite sheet).";
  assert.equal(isSpriteSheetText(single), false);
  assert.equal(spriteHeaderOf(single), undefined);
  assert.equal(
    isSpriteSheetText("Sprite sheet 8 khung (4×2): Tùng nuốt nước bọt"),
    true,
  );
  const saved = `Style x. Sprite sheet: ONE image laid out as a grid of 4 columns by 3 rows (12 equal cells), no numbers, no cell borders, plain solid uncluttered background, the same subject at the same size and position in every cell. Close-up of the father.`;
  assert.equal(withoutSpriteHeader(saved), "Style x. Close-up of the father.");
});

void test("what a text says is not there is not named", () => {
  const roster = ["Tùng", "Điện thoại", "Bố Linh"];
  // Agent test 24/11/2026: this background locked the phone's look into its prompt.
  assert.deepEqual(
    namedIn(
      "Nền cận xoá phông: Tùng ngồi thẳng lưng; tiền cảnh trống, không có điện thoại hay bàn tay.",
      roster,
    ),
    ["Tùng"],
  );
  assert.deepEqual(namedIn("Không người, chỉ có Điện thoại trên bàn", roster), [
    "Điện thoại",
  ]);
  assert.deepEqual(
    namedIn("Bố Linh cầm Điện thoại", roster).sort(),
    ["Bố Linh", "Điện thoại"].sort(),
  );
  // Present after all: what is not seen by someone, and "no one but".
  assert.deepEqual(
    namedIn(
      "Tùng ngồi ghế đơn, không thấy Bố Linh đang lén nhìn",
      roster,
    ).sort(),
    ["Bố Linh", "Tùng"].sort(),
  );
  assert.deepEqual(
    namedIn("Phòng khách không có ai ngoài Bố Linh đang ngồi đọc", roster),
    ["Bố Linh"],
  );
  // Agent test 3: a list of absences, and a face on a screen.
  assert.deepEqual(
    namedIn(
      "Mặt bàn tối, không người, không điện thoại, không bàn tay.",
      roster,
    ),
    [],
  );
  assert.deepEqual(
    namedIn(
      "Tay phải cầm Điện thoại, màn hình có ảnh đại diện vẽ mặt Bố Linh",
      roster,
    ),
    ["Điện thoại"],
  );
});

test("a sprite's grid sentence asks for frames that match exactly, once, and relocking keeps it once", async () => {
  const { spriteHeaderOf, relockPrompt, withoutSpriteHeader } = await import("./prompt-lock.js");
  const header = spriteHeaderOf("Sprite sheet 8 khung (4×2): Người dẫn giơ tay")!;
  assert.match(header, /grid of 4 columns by 2 rows/);
  assert.match(header, /Draw frame 1 first/);
  const prompt = assemblePrompt({ anchor: "Flat crayon style.", header, body: "Người dẫn giơ tay chào." });
  const again = relockPrompt(relockPrompt(prompt, { anchor: "Flat crayon style." }), { anchor: "Flat crayon style." });
  assert.equal(again.split("Draw frame 1 first").length - 1, 1);
  assert.doesNotMatch(withoutSpriteHeader(prompt), /Draw frame 1 first|Sprite sheet/);
});
