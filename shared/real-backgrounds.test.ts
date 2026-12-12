import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  REAL_BACKGROUND_PREFIX,
  applyRealBackgrounds,
  chooseRealPlaces,
  eligibleBackground,
  realBackgroundGroups,
  realBackgroundShareOf,
  sharedPlaces,
} from "./real-backgrounds.js";
import {
  isRealBackground,
  isRealPhoto,
  type RequiredAsset,
  type SceneShot,
  type ScriptScene,
  type VisualPlan,
} from "./types.js";

let n = 0;
const asset = (over: Partial<RequiredAsset>): RequiredAsset => ({
  id: `a${++n}`,
  type: "image",
  description: "x",
  source: "generate",
  layer: "scene",
  shot: 1,
  ...over,
});
const shot = (order: number, shotSize: string, angle = "eyeLevel") =>
  ({
    order,
    shotSize,
    angle,
    cameraMovement: "static",
    subject: "",
    purpose: "",
    durationSec: 2,
  }) as unknown as SceneShot;
const scene = (
  index: number,
  shots: SceneShot[],
  requiredAssets: RequiredAsset[],
): ScriptScene =>
  ({
    index,
    content: "",
    narration: "",
    visualDescription: "",
    estimatedDurationSec: 5,
    narrativeRole: "context",
    shots,
    requiredAssets,
  }) as unknown as ScriptScene;

// The plan lists the places that COME BACK (two scenes or more): they must look the same, so they stay drawn.
const plan: VisualPlan = {
  locations: [
    { name: "Phòng khách", description: "", angles: [], scenes: [1, 2] },
  ],
  sprites: [],
  notes: "",
};
const bg = (place: string, angle: string, over: Partial<RequiredAsset> = {}) =>
  asset({
    description: `${place} nhìn rộng, không người, góc máy: ${angle}`,
    sets: [place],
    ...over,
  });
const cutout = (shotOrder: number) =>
  asset({
    layer: "cutout",
    description: "Sprite sheet 8 khung: người đứng",
    shot: shotOrder,
  });

/** Phòng khách comes back (plan); Văn phòng and Quán cà phê are seen once; Ga tàu twice from two angles; Bếp in two scenes. */
const manyScenes = () => [
  scene(1, [shot(1, "wide")], [bg("Phòng khách", "A"), cutout(1)]),
  scene(2, [shot(1, "medium")], [bg("Phòng khách", "D"), cutout(1)]),
  scene(3, [shot(1, "wide")], [bg("Văn phòng", "A"), cutout(1)]),
  scene(
    4,
    [shot(1, "wide"), shot(2, "closeUp")],
    [
      bg("Quán cà phê", "A"),
      bg("Quán cà phê", "xoá phông", {
        shot: 2,
        description: "Quán cà phê xoá phông, góc máy: cận",
      }),
      cutout(1),
    ],
  ),
  scene(
    5,
    [shot(1, "wide"), shot(2, "wide")],
    [bg("Ga tàu", "A"), bg("Ga tàu", "B", { shot: 2 }), cutout(1), cutout(2)],
  ),
  scene(6, [shot(1, "wide")], [bg("Bếp", "A"), cutout(1)]),
  scene(7, [shot(1, "wide")], [bg("Bếp", "A"), cutout(1)]),
];

void test("a place seen once, wide, with no one drawn in is eligible; close-ups, people drawn in and screens are not", () => {
  const wide = bg("Văn phòng", "chính diện");
  const close = bg("Văn phòng", "xoá phông", {
    shot: 2,
    description: "Văn phòng xoá phông, góc máy: gần",
  });
  const drawnIn = bg("Văn phòng", "x", {
    shot: 3,
    description: "Văn phòng có Tùng ngồi trên ghế",
  });
  const screen = bg("Văn phòng", "x", {
    shot: 4,
    description: "Cận màn hình ứng dụng, không người",
  });
  const s = scene(
    1,
    [shot(1, "wide"), shot(2, "closeUp"), shot(3, "medium"), shot(4, "wide")],
    [wide, close, drawnIn, screen, cutout(2)],
  );
  // (Three place-sized views of one office in a scene would make it shared: the other rules are checked on their own here.)
  const none = new Set<string>();
  assert.equal(eligibleBackground(wide, s, plan, ["Tùng"], none), true);
  assert.equal(eligibleBackground(close, s, plan, ["Tùng"], none), false);
  assert.equal(eligibleBackground(drawnIn, s, plan, ["Tùng"], none), false);
  assert.equal(eligibleBackground(screen, s, plan, ["Tùng"], none), false);
});

void test("a place that comes back — in the plan, in two scenes, or from two angles — is shared and stays drawn", () => {
  const scenes = manyScenes();
  const shared = sharedPlaces(scenes, plan);
  assert.deepEqual([...shared].sort(), ["bếp", "ga tàu", "phòng khách"]);
  // The blurred backdrop of a close-up is not "the place again": the café stays a place seen once.
  assert.equal(shared.has("quán cà phê"), false);
  const eligible = (i: number, k: number) =>
    eligibleBackground(
      scenes[i]!.requiredAssets[k]!,
      scenes[i]!,
      plan,
      [],
      shared,
    );
  assert.equal(eligible(0, 0), false);
  assert.equal(eligible(2, 0), true);
  assert.equal(eligible(3, 0), true);
  assert.equal(eligible(4, 0), false);
  assert.equal(eligible(5, 0), false);
});

void test("a background with sprites over it is eligible even if its description doesn't say it's empty; alone it is not", () => {
  const room = asset({
    description: "Văn phòng nhỏ, đèn trắng",
    sets: ["Văn phòng"],
  });
  const s = scene(1, [shot(1, "medium")], [room, cutout(1)]);
  assert.equal(
    eligibleBackground(room, s, plan, [], sharedPlaces([s], plan)),
    true,
  );
  const alone = scene(
    2,
    [shot(1, "medium")],
    [asset({ description: "Văn phòng nhỏ", sets: ["Văn phòng"] })],
  );
  assert.equal(
    eligibleBackground(
      alone.requiredAssets[0]!,
      alone,
      plan,
      [],
      sharedPlaces([alone], plan),
    ),
    false,
  );
});

void test("a background with no place named, or a POV/top-down insert, is never eligible", () => {
  const lone = asset({ description: "Góc lạ, không người" });
  const pov = bg("Văn phòng", "x", { description: "Văn phòng, không người" });
  const none = new Set<string>();
  assert.equal(
    eligibleBackground(
      lone,
      scene(1, [shot(1, "wide")], [lone]),
      plan,
      [],
      none,
    ),
    false,
  );
  assert.equal(
    eligibleBackground(
      pov,
      scene(1, [shot(1, "wide", "pov")], [pov]),
      plan,
      [],
      none,
    ),
    false,
  );
  assert.equal(
    eligibleBackground(
      pov,
      scene(1, [shot(1, "wide", "topDown")], [pov]),
      plan,
      [],
      none,
    ),
    false,
  );
});

void test("only places seen once are chosen, whole, and the choice is stable", () => {
  const scenes = manyScenes();
  const first = chooseRealPlaces({
    scenes,
    plan,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
  });
  // 8 distinct backgrounds; only the office and the café are one-off places: 2/8 is the closest to half they reach.
  assert.equal(first.totalPictures, 8);
  assert.deepEqual([...first.places].sort(), ["Quán cà phê", "Văn phòng"]);
  assert.equal(first.realPictures, 2);
  const again = chooseRealPlaces({
    scenes,
    plan,
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: first.places,
  });
  assert.deepEqual([...again.places].sort(), ["Quán cà phê", "Văn phòng"]);
});

void test("a place whose drawn background already has a picture is left alone and reported", () => {
  const scenes = manyScenes();
  const picked = new Set([scenes[2]!.requiredAssets[0]!.id]);
  const result = chooseRealPlaces({
    scenes,
    plan,
    peopleNames: [],
    pickedAssetIds: picked,
    current: [],
  });
  assert.ok(!result.places.includes("Văn phòng"));
  assert.deepEqual(result.skippedWithPictures, ["Văn phòng"]);
});

void test("applying turns the chosen one-off place into a real photo, keeps ids, shots and sets, and never touches a shared place", () => {
  const scenes = manyScenes();
  const before = scenes[2]!.requiredAssets[0]!;
  const { scenes: next, converted } = applyRealBackgrounds(
    scenes,
    ["Văn phòng", "Phòng khách"],
    plan,
    [],
  );
  const after = next[2]!.requiredAssets[0]!;
  assert.equal(converted, 1);
  assert.equal(after.id, before.id);
  assert.equal(after.shot, before.shot);
  assert.deepEqual(after.sets, before.sets);
  assert.equal(
    after.description,
    `${REAL_BACKGROUND_PREFIX}Văn phòng, góc máy: A`,
  );
  assert.equal(after.drawnDescription, before.description);
  assert.equal(isRealPhoto(after), true);
  assert.equal(isRealBackground(after), true);
  // The living room was named too, but it comes back: it stays drawn. So does the close-up backdrop of the café.
  assert.equal(isRealBackground(next[0]!.requiredAssets[0]!), false);
  assert.equal(isRealBackground(next[3]!.requiredAssets[1]!), false);
});

void test("a place that came back after it was made real is drawn again, and its photo's pick is to go", () => {
  const once = applyRealBackgrounds(manyScenes(), ["Văn phòng"], plan, []);
  const office = once.scenes[2]!.requiredAssets[0]!;
  assert.equal(isRealBackground(office), true);
  // The office shows up again in a later scene: it is a place that comes back now.
  const later = [
    ...once.scenes,
    scene(8, [shot(1, "wide")], [bg("Văn phòng", "A"), cutout(1)]),
  ];
  const back = applyRealBackgrounds(later, ["Văn phòng"], plan, []);
  assert.deepEqual(back.reverted, [office.id]);
  assert.equal(isRealBackground(back.scenes[2]!.requiredAssets[0]!), false);
});

void test("applying again is a no-op, and giving no places returns every background to its drawn description", () => {
  const scenes = manyScenes();
  const once = applyRealBackgrounds(
    scenes,
    ["Văn phòng", "Quán cà phê"],
    plan,
    [],
  );
  const twice = applyRealBackgrounds(
    once.scenes,
    ["Văn phòng", "Quán cà phê"],
    plan,
    [],
  );
  assert.equal(twice.converted, 0);
  assert.deepEqual(twice.reverted, []);
  const back = applyRealBackgrounds(once.scenes, [], plan, []);
  assert.equal(back.reverted.length, 2);
  assert.deepEqual(
    back.scenes[2]!.requiredAssets[0],
    scenes[2]!.requiredAssets[0],
  );
});

void test("real backgrounds are listed r1, r2… in scene then shot order", () => {
  const { scenes: next } = applyRealBackgrounds(
    manyScenes(),
    ["Văn phòng", "Quán cà phê"],
    plan,
    [],
  );
  const groups = realBackgroundGroups(next);
  assert.deepEqual(
    groups.map((g) => g.code),
    ["r1", "r2"],
  );
  assert.equal(groups[0]!.place, "Văn phòng");
  assert.equal(groups[0]!.angle, "A");
  assert.deepEqual(
    groups.map((g) => g.slots.map((s) => s.sceneIndex)),
    [[3], [4]],
  );
});

void test("a place named after a character isn't a person drawn in; a character drawn into the background is", () => {
  const set = ["Nhà Linh (chiều tối)"];
  const empty = asset({
    description: "Nhà Linh, sofa trống, không người, chừa chỗ cho Tùng",
    sets: set,
  });
  const drawnIn = asset({
    shot: 2,
    description:
      "Nhà Linh. Trạng thái: Tùng vẽ sẵn ngồi trên ghế đơn, Bố của Linh vẽ sẵn ngồi đầu sofa",
    sets: set,
  });
  const placeOnly = asset({
    shot: 3,
    description: "Nhà Linh buổi chiều tối, đèn vàng, sofa bên phải",
    sets: set,
  });
  const s = scene(
    1,
    [shot(1, "wide"), shot(2, "wide"), shot(3, "wide")],
    [empty, drawnIn, placeOnly, cutout(3)],
  );
  const people = ["Tùng", "Linh", "Bố của Linh"];
  const none = new Set<string>();
  assert.equal(eligibleBackground(empty, s, plan, people, none), true);
  assert.equal(eligibleBackground(drawnIn, s, plan, people, none), false);
  // Its own name ("nhà Linh") isn't a person, and a sprite goes over it: eligible.
  assert.equal(eligibleBackground(placeOnly, s, plan, people, none), true);
});

void test("a place in the plan is recognised by its name without the parenthesis, so a rebuilt plan still keeps it drawn", () => {
  const rebuilt: VisualPlan = {
    locations: [
      {
        name: "Phòng khách nhà Linh (đèn vàng ấm)",
        description: "",
        angles: [],
        scenes: [1, 2],
      },
    ],
    sprites: [],
    notes: "",
  };
  const room = asset({
    description: "Phòng khách gia đình, sofa trống, không người",
    sets: [
      "Phòng khách nhà Linh (chiều tối, đèn vàng)",
      "Đĩa quýt và giỏ hoa quả",
    ],
  });
  const s = scene(1, [shot(1, "wide")], [room, cutout(1)]);
  assert.equal(
    eligibleBackground(room, s, rebuilt, [], sharedPlaces([s], rebuilt)),
    false,
  );
  // Another room with a similar start is a different place, seen once: it may be a photo.
  const other = asset({
    description: "Phòng khách ngày Tết, không người",
    sets: ["Phòng khách ngày Tết (ban ngày)"],
  });
  const o = scene(2, [shot(1, "wide")], [other, cutout(1)]);
  assert.equal(
    eligibleBackground(other, o, rebuilt, [], sharedPlaces([s, o], rebuilt)),
    true,
  );
});

void test("the percentage steers how many places are real: lower drops places, higher adds them, 0 and 100 are the ends", () => {
  const scenes = manyScenes();
  const choose = (share: number, current: string[]) =>
    chooseRealPlaces({
      scenes,
      plan,
      peopleNames: [],
      pickedAssetIds: new Set(),
      current,
      share,
    });
  // 8 distinct backgrounds; the places that can be real are the office and the café, one background each.
  assert.deepEqual(choose(0, ["Văn phòng", "Quán cà phê"]).places, []);
  assert.deepEqual(choose(1, []).places.sort(), ["Quán cà phê", "Văn phòng"]);
  assert.equal(choose(1, []).realPictures, 2);
  // Lowering from a quarter (both) to an eighth keeps one.
  assert.equal(choose(0.125, ["Văn phòng", "Quán cà phê"]).realPictures, 1);
  // Raising it adds the place that is missing.
  assert.equal(choose(0.5, ["Quán cà phê"]).realPictures, 2);
});

void test("a percentage reads as a share, clamped, with a default", () => {
  assert.equal(realBackgroundShareOf(undefined), 0.5);
  assert.equal(realBackgroundShareOf(30), 0.3);
  assert.equal(realBackgroundShareOf(150), 1);
  assert.equal(realBackgroundShareOf(-5), 0);
});

void test("the angle keeps a parenthesis that has commas in it", () => {
  const room = asset({
    description:
      "Văn phòng, không người, góc máy: toàn cảnh đối xứng (ghế trái, bàn giữa, tủ phải)",
    sets: ["Văn phòng"],
  });
  const { scenes } = applyRealBackgrounds(
    [scene(1, [shot(1, "wide")], [room, cutout(1)])],
    ["Văn phòng"],
    plan,
    [],
  );
  assert.equal(
    scenes[0]!.requiredAssets[0]!.description,
    `${REAL_BACKGROUND_PREFIX}Văn phòng, góc máy: toàn cảnh đối xứng (ghế trái, bàn giữa, tủ phải)`,
  );
  assert.equal(
    realBackgroundGroups(scenes)[0]!.angle,
    "toàn cảnh đối xứng (ghế trái, bàn giữa, tủ phải)",
  );
});

void test("a background with words, a sign or a screen drawn into it stays an AI picture", () => {
  const room = (description: string) =>
    asset({ description, sets: ["Văn phòng"] });
  const s = (a: RequiredAsset) => scene(1, [shot(1, "wide")], [a, cutout(1)]);
  const plain = room("Văn phòng, bàn trống, không người");
  const quoted = room(
    "Văn phòng, trên tường treo bảng chữ 'CHÀO MỪNG', không người",
  );
  const sign = room("Phố có biển hiệu cửa hàng lớn, không người");
  const notice = room("Văn phòng, màn hình tivi hiện thông báo, không người");
  const eligible = (a: RequiredAsset) =>
    eligibleBackground(a, s(a), plan, [], sharedPlaces([s(a)], plan));
  assert.equal(eligible(plain), true);
  for (const a of [quoted, sign, notice]) assert.equal(eligible(a), false);
});

void test("a real background of a place that must look the same, planned as real with no drawn description kept, goes back to a drawn one", () => {
  const room = asset({
    description: `${REAL_BACKGROUND_PREFIX}Phòng khách, góc máy: trung cảnh sofa`,
    sets: ["Phòng khách"],
  });
  const { scenes: next, reverted } = applyRealBackgrounds(
    [scene(1, [shot(1, "medium")], [room, cutout(1)])],
    [],
    plan,
    [],
  );
  assert.deepEqual(reverted, [room.id]);
  assert.equal(isRealBackground(next[0]!.requiredAssets[0]!), false);
  assert.equal(
    next[0]!.requiredAssets[0]!.description,
    "Phòng khách, góc máy: trung cảnh sofa",
  );
});
