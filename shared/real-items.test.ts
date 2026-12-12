import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  REAL_ITEM_PREFIX,
  applyRealItems,
  chooseRealItems,
  eligibleItem,
  objectNameOf,
  realItemGroups,
  realItemShare,
  drawsLargeObject,
} from "./real-items.js";
import {
  isRealPhotoItem,
  type RequiredAsset,
  type ScriptScene,
} from "./types.js";

let n = 0;
const item = (
  description: string,
  over: Partial<RequiredAsset> = {},
): RequiredAsset => ({
  id: `i${++n}`,
  type: "image",
  description,
  source: "generate",
  layer: "cutout",
  shot: 1,
  ...over,
});
const scene = (index: number, requiredAssets: RequiredAsset[]): ScriptScene =>
  ({
    index,
    content: "",
    narration: "",
    visualDescription: "",
    estimatedDurationSec: 5,
    narrativeRole: "context",
    shots: [],
    requiredAssets,
  }) as unknown as ScriptScene;

void test("only a physical object is eligible; symbols, effects and sprites are not", () => {
  assert.equal(
    eligibleItem(item("Item: icon xấp tiền giấy buộc dây chun"), []),
    true,
  );
  assert.equal(eligibleItem(item("Item: ly cà phê sữa đá"), []), true);
  assert.equal(
    eligibleItem(item("Item: dấu gạch chéo X màu đỏ nét bút sáp dày"), []),
    false,
  );
  assert.equal(eligibleItem(item("Item: bong bóng nói tròn"), []), false);
  assert.equal(
    eligibleItem(item("Item: icon mặt cười tròn màu vàng"), []),
    false,
  );
  assert.equal(eligibleItem(item("Item: đám mây mưa xám"), []), false);
  assert.equal(
    eligibleItem(item("Sprite sheet 8 khung: điện thoại"), []),
    false,
  );
  assert.equal(
    eligibleItem(item("Item: điện thoại của Tùng", { layer: "scene" }), [
      "Tùng",
    ]),
    false,
  );
  assert.equal(eligibleItem(item("Item: ly của Tùng"), ["Tùng"]), false);
});

void test("the object is named in a few words", () => {
  assert.equal(
    objectNameOf("Item: icon xấp tiền giấy buộc dây chun, nền trong suốt"),
    "xấp tiền giấy buộc dây chun",
  );
  assert.equal(
    objectNameOf("Item: ly cà phê sữa đá. Nét sáp"),
    "ly cà phê sữa đá",
  );
});

const scenes = () => [
  scene(1, [
    item("Item: xấp tiền giấy"),
    item("Item: ly cà phê"),
    item("Item: dấu gạch chéo X"),
  ]),
  scene(2, [
    item("Item: điện thoại đen"),
    item("Item: ly cà phê", { shot: 2 }),
    item("Item: cuốn sổ bìa đỏ"),
  ]),
];

void test("the share is met in whole items, spread, and the choice stays when asked again", () => {
  const sc = scenes();
  // 5 distinct items (the cup twice counts once); 4 are objects.
  const half = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
    share: 0.5,
  });
  assert.equal(half.totalPictures, 5);
  assert.equal(half.realPictures, 3);
  const again = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: half.keys,
    share: 0.5,
  });
  assert.deepEqual(again.keys.sort(), half.keys.sort());
  assert.equal(
    chooseRealItems({
      scenes: sc,
      peopleNames: [],
      pickedAssetIds: new Set(),
      current: half.keys,
      share: 0,
    }).realPictures,
    0,
  );
  const all = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
    share: 1,
  });
  assert.equal(all.realPictures, 4);
  // Lowering drops items from what is real.
  const low = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: all.keys,
    share: 0.2,
  });
  assert.equal(low.realPictures, 1);
});

void test("an item whose drawn picture is already made is left alone", () => {
  const sc = scenes();
  const picked = new Set([sc[0]!.requiredAssets[0]!.id]);
  const result = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: picked,
    current: [],
    share: 1,
  });
  assert.equal(result.realPictures, 3);
  assert.equal(result.skippedWithPictures, 1);
});

void test("applying makes the chosen items real photos, keeps ids, and reverts the rest", () => {
  const sc = scenes();
  const chosen = chooseRealItems({
    scenes: sc,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
    share: 1,
  });
  const made = applyRealItems(sc, chosen.keys, []);
  const cup = made.scenes[0]!.requiredAssets[1]!;
  assert.equal(cup.id, sc[0]!.requiredAssets[1]!.id);
  assert.equal(cup.description, `${REAL_ITEM_PREFIX}ly cà phê`);
  assert.equal(cup.drawnDescription, "Item: ly cà phê");
  assert.equal(isRealPhotoItem(cup), true);
  // The same cup in scene 2 is the same real photo; the cross mark stays drawn.
  assert.equal(
    made.scenes[1]!.requiredAssets[1]!.description,
    `${REAL_ITEM_PREFIX}ly cà phê`,
  );
  assert.equal(
    made.scenes[0]!.requiredAssets[2]!.description,
    "Item: dấu gạch chéo X",
  );
  assert.equal(made.converted, 5);
  const back = applyRealItems(made.scenes, [], []);
  assert.equal(back.reverted.length, 5);
  assert.deepEqual(back.scenes[0]!.requiredAssets[0], sc[0]!.requiredAssets[0]);
});

void test("real items are listed i1, i2… with identical ones together", () => {
  const sc = scenes();
  const made = applyRealItems(
    sc,
    chooseRealItems({
      scenes: sc,
      peopleNames: [],
      pickedAssetIds: new Set(),
      current: [],
      share: 1,
    }).keys,
    [],
  );
  const groups = realItemGroups(made.scenes);
  assert.deepEqual(
    groups.map((g) => g.code),
    ["i1", "i2", "i3", "i4"],
  );
  assert.equal(groups[1]!.object, "ly cà phê");
  assert.equal(groups[1]!.slots.length, 2);
});

void test("an item that needs words or a label drawn in stays an AI picture", () => {
  assert.equal(eligibleItem(item("Item: ly cà phê"), []), true);
  assert.equal(eligibleItem(item("Item: ly cà phê in chữ 'NẮNG'"), []), false);
  assert.equal(
    eligibleItem(item("Item: hộp thuốc có nhãn tên thuốc"), []),
    false,
  );
  assert.equal(
    eligibleItem(item("Item: tờ giấy ghi 'Trả tiền thì xóa'"), []),
    false,
  );
  assert.equal(
    eligibleItem(item("Item: điện thoại hiện thông báo"), []),
    false,
  );
});

void test("the share of real items is counted over distinct items", () => {
  const sc = scenes();
  assert.deepEqual(realItemShare(sc), { real: 0, total: 5 });
  const made = applyRealItems(
    sc,
    chooseRealItems({
      scenes: sc,
      peopleNames: [],
      pickedAssetIds: new Set(),
      current: [],
      share: 1,
    }).keys,
    [],
  );
  assert.deepEqual(realItemShare(made.scenes), { real: 4, total: 5 });
});

void test("an AI cutout that draws a vehicle is caught; a rider sprite that poses on an invisible saddle, and a real PNG, are not", () => {
  const drawn = item(
    "Sprite sheet 8 khung: Tùng ngồi trên xe máy, hai tay nắm tay lái",
  );
  const rider = item(
    "Sprite sheet 8 khung: Tùng ngồi dạng chân như trên yên xe máy vô hình, không vẽ xe",
  );
  const real = item("Ảnh thật (tách nền): xe máy nhìn nghiêng trái");
  const prop = item("Item: ly cà phê");
  assert.equal(drawsLargeObject(drawn), true);
  assert.equal(drawsLargeObject(rider), false);
  assert.equal(drawsLargeObject(real), false);
  assert.equal(drawsLargeObject(prop), false);
  assert.equal(
    drawsLargeObject(item("Tờ lịch ô tô", { layer: "scene" })),
    false,
  );
});

void test("every vehicle is caught, including names starting or ending with an accented letter", () => {
  for (const name of [
    "ô tô",
    "xe đạp",
    "máy bay",
    "thuyền",
    "xe buýt",
    "trực thăng",
    "xe cứu thương",
    "đàn piano",
    "tàu hỏa",
  ]) {
    assert.equal(
      drawsLargeObject(
        item(`Sprite sheet 8 khung: Tùng đứng cạnh ${name} màu đỏ`),
      ),
      true,
      name,
    );
    assert.equal(
      drawsLargeObject(
        item(
          `Sprite sheet 8 khung: Tùng đứng cạnh ${name} vô hình, không vẽ xe`,
        ),
      ),
      false,
      name,
    );
  }
});

void test("an object also seen elsewhere in the video stays drawn: one object, one look", async () => {
  const { recurringItemKeys } = await import("./real-items.js");
  const bg = (description: string): RequiredAsset => ({
    id: `b${++n}`,
    type: "image",
    description,
    source: "generate",
    layer: "scene",
  });
  const basket = item("Item: Giỏ hoa quả (giỏ mây đan vàng nâu) nơ đỏ");
  const plate = item("Item: Đĩa quýt (đĩa sứ trắng) còn năm quả");
  const cup = item("Item: Cốc trà nóng bốc khói");
  const scenes: ScriptScene[] = [
    {
      index: 1,
      requiredAssets: [
        bg("Phòng khách, bàn nước có giỏ hoa quả nơ đỏ"),
        basket,
      ],
    } as unknown as ScriptScene,
    { index: 2, requiredAssets: [plate, cup] } as unknown as ScriptScene,
    {
      index: 3,
      requiredAssets: [item("Item: Đĩa quýt nhìn từ trên xuống")],
    } as unknown as ScriptScene,
  ];
  const keys = recurringItemKeys(scenes);
  assert.equal(keys.size >= 2, true);
  const result = chooseRealItems({
    scenes,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
    share: 1,
  });
  assert.deepEqual(result.keys.length, 1); // only the cup, seen once
});
