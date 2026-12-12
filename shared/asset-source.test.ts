import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canSwapSource, sourceOf, swapAssetSource } from "./asset-source.js";
import { applyRealBackgrounds } from "./real-backgrounds.js";
import { applyRealItems, chooseRealItems } from "./real-items.js";
import {
  isRealBackground,
  isRealPhotoItem,
  type RequiredAsset,
  type ScriptScene,
  type VisualPlan,
} from "./types.js";

let n = 0;
const asset = (
  description: string,
  over: Partial<RequiredAsset> = {},
): RequiredAsset => ({
  id: `a${++n}`,
  type: "image",
  description,
  source: "generate",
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
    shots: [
      {
        order: 1,
        shotSize: "wide",
        angle: "eyeLevel",
        durationSec: 3,
        subject: "x",
      },
    ],
    requiredAssets,
  }) as unknown as ScriptScene;
const plan = {
  locations: [{ name: "Phòng khách" }],
  sprites: [],
} as unknown as VisualPlan;

const room = (over: Partial<RequiredAsset> = {}) =>
  asset("Phòng khách buổi tối, góc máy: chính diện, không người", {
    layer: "scene",
    sets: ["Phòng khách"],
    ...over,
  });

void test("a place goes real and back to the very description it had", () => {
  const bg = room();
  const before = bg.description;
  const real = swapAssetSource([scene(1, [bg])], bg.id, "real", plan)!;
  const a = real.scenes[0]!.requiredAssets[0]!;
  assert.equal(isRealBackground(a), true);
  assert.equal(
    a.description,
    "Ảnh thật (nền): Phòng khách, góc máy: chính diện",
  );
  assert.equal(a.sourceLock, "real");
  assert.deepEqual(real.changedIds, [bg.id]);
  const back = swapAssetSource(real.scenes, bg.id, "drawn", plan)!;
  const b = back.scenes[0]!.requiredAssets[0]!;
  assert.equal(b.description, before);
  assert.equal(b.drawnDescription, undefined);
  assert.equal(b.sourceLock, "drawn");
});

void test("a small item and a vehicle go real as a cut-out photo", () => {
  const cup = asset("Item: ly cà phê sữa đá, nền trong suốt", {
    layer: "cutout",
  });
  const bike = asset("Xe máy tay ga màu đen, nhìn nghiêng phải", {
    layer: "cutout",
  });
  const done = swapAssetSource([scene(1, [cup, bike])], cup.id, "real", plan)!;
  const swapBike = swapAssetSource(done.scenes, bike.id, "real", plan)!;
  const [c, b] = swapBike.scenes[0]!.requiredAssets;
  assert.equal(c!.description, "Ảnh thật (tách nền): ly cà phê sữa đá");
  assert.equal(isRealPhotoItem(c!), true);
  assert.equal(
    b!.description,
    "Ảnh thật (tách nền): Xe máy tay ga màu đen, nhìn nghiêng phải",
  );
});

void test("a real photo the planner made goes drawn: the marker is dropped and a cut-out becomes an item", () => {
  const real = asset("Ảnh thật (tách nền): xe máy tay ga, nhìn nghiêng phải", {
    layer: "cutout",
  });
  const out = swapAssetSource([scene(1, [real])], real.id, "drawn", plan)!;
  const a = out.scenes[0]!.requiredAssets[0]!;
  assert.equal(a.description, "Item: xe máy tay ga, nhìn nghiêng phải");
  assert.equal(sourceOf(a), "drawn");
});

void test("every slot that shows the same picture swaps together; others stay", () => {
  const one = room();
  const two = room({ shot: 2 });
  const other = asset("Bếp sáng sớm, góc máy: chính diện, không người", {
    layer: "scene",
    sets: ["Bếp"],
  });
  const out = swapAssetSource(
    [scene(1, [one, other]), scene(2, [two])],
    one.id,
    "real",
    plan,
  )!;
  assert.deepEqual(out.changedIds.sort(), [one.id, two.id].sort());
  assert.equal(sourceOf(out.scenes[0]!.requiredAssets[1]!), "drawn");
});

void test("sprite sheets, editor text and plain colour backdrops cannot swap", () => {
  assert.equal(
    canSwapSource(
      asset("Sprite sheet 8 khung: Tùng ngồi", { layer: "cutout" }),
    ),
    false,
  );
  assert.equal(
    canSwapSource(asset("Tiêu đề", { type: "graphic", text: "Chào" })),
    false,
  );
  assert.equal(canSwapSource(asset("Nền màu đen", { layer: "scene" })), false);
  assert.equal(
    swapAssetSource(
      [scene(1, [asset("Sprite sheet 8 khung: Tùng", { layer: "cutout" })])],
      "a-none",
      "real",
      plan,
    ),
    null,
  );
});

void test("swapping to the source it already has changes nothing but pins it", () => {
  const bg = room();
  const out = swapAssetSource([scene(1, [bg])], bg.id, "drawn", plan)!;
  assert.deepEqual(out.changedIds, []);
  assert.equal(out.scenes[0]!.requiredAssets[0]!.sourceLock, "drawn");
});

void test("the switches never undo a pinned picture", () => {
  const pinnedDrawn = room({ sourceLock: "drawn" });
  const wide = scene(1, [pinnedDrawn]);
  const made = applyRealBackgrounds([wide], ["Phòng khách"], plan, []);
  assert.equal(made.converted, 0);
  assert.equal(
    made.scenes[0]!.requiredAssets[0]!.description,
    pinnedDrawn.description,
  );

  const pinnedReal = swapAssetSource(
    [scene(1, [room()])],
    "none",
    "real",
    plan,
  );
  assert.equal(pinnedReal, null);
  const bg = room();
  const real = swapAssetSource([scene(1, [bg])], bg.id, "real", plan)!;
  const off = applyRealBackgrounds(real.scenes, [], plan, []);
  assert.equal(isRealBackground(off.scenes[0]!.requiredAssets[0]!), true);
  assert.deepEqual(off.reverted, []);

  const cup = asset("Item: ly cà phê", {
    layer: "cutout",
    sourceLock: "drawn",
  });
  const items = scene(1, [cup]);
  const picked = chooseRealItems({
    scenes: [items],
    peopleNames: [],
    pickedAssetIds: new Set(),
    current: [],
    share: 1,
  });
  assert.equal(picked.realPictures, 0);
  assert.equal(applyRealItems([items], picked.keys, []).converted, 0);
});
