// Run: npx tsx --test shared/scene-progress.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstSceneToDo } from "./scene-progress.js";
import type { RequiredAsset, SceneShot } from "./types.js";

const picture = (id: string): RequiredAsset =>
  ({
    id,
    type: "image",
    description: `Ảnh ${id}`,
    layer: "cutout",
  }) as RequiredAsset;
const shot = { order: 1 } as SceneShot;
const scene = (index: number, assets: RequiredAsset[], planned = true) => ({
  index,
  shots: planned ? [shot] : [],
  requiredAssets: assets,
});

void test("the range starts at the first scene still to make: approved or finished scenes are skipped", () => {
  const scenes = [
    scene(1, [picture("a")]),
    scene(2, [picture("b")]),
    scene(3, [picture("c")]),
    scene(4, [], false),
  ];
  // 1 finished (picked), 2 approved though a picture is missing, 3 has a picture to make.
  assert.equal(firstSceneToDo(scenes, new Set(["a"]), new Set([2])), 3);
  // Scene 3 done too: the next one has no shots yet.
  assert.equal(firstSceneToDo(scenes, new Set(["a", "c"]), new Set([2])), 4);
  // Nothing done: the first scene.
  assert.equal(firstSceneToDo(scenes, new Set(), new Set()), 1);
});

void test("every scene done or approved: none", () => {
  assert.equal(
    firstSceneToDo(
      [scene(1, [picture("a")]), scene(2, [picture("b")])],
      new Set(["a"]),
      new Set([2]),
    ),
    null,
  );
});

void test("a real photo still to find doesn't hold a scene back (no prompt to write for it)", () => {
  const real = {
    ...picture("r"),
    description: "Ảnh thật: sân bay Nội Bài",
  } as RequiredAsset;
  assert.equal(
    firstSceneToDo(
      [scene(1, [picture("a"), real]), scene(2, [picture("b")])],
      new Set(["a"]),
      new Set(),
    ),
    2,
  );
});
