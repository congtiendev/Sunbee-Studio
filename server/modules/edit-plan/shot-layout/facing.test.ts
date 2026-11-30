// Run: npx tsx --test server/modules/edit-plan/shot-layout/facing.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { decideFacing, type Facing, type FacingInput } from "./facing.js";

const person = (id: string, x: number, facing: Facing, extra: Partial<FacingInput> = {}): FacingInput => ({
  assetId: id,
  person: true,
  x,
  mirrored: false,
  measure: async () => facing,
  measureWeak: async () => 0,
  ...extra,
});

void test("two people: the one facing away from the other is mirrored, and the picture is at fault", async () => {
  const [left, right] = await decideFacing([person("a", -0.5, 1), person("b", 0.5, 1)]);
  assert.equal(left!.flip, undefined, "the left one faces right, towards the other");
  assert.equal(right!.flip, true, "the right one faces right, away");
  assert.equal(right!.source, "pair");
  assert.equal(right!.pictureFault, true);
});

void test("an edit wins over everything, the thumbnail over the pair rule, and 'camera' stops the pair rule", async () => {
  const [a] = await decideFacing([person("a", -0.5, -1, { editFlip: false, mirrored: true }), person("b", 0.5, 1)]);
  assert.deepEqual([a!.flip, a!.source], [false, "edit"]);
  const [b] = await decideFacing([person("a", -0.5, -1, { thumbnailFacing: "left" }), person("b", 0.5, -1)]);
  assert.equal(b!.flip, undefined, "the thumbnail says left and it faces left: kept, though the pair rule would flip it");
  const [c] = await decideFacing([person("a", -0.5, -1, { thumbnailFacing: "camera" }), person("b", 0.5, -1)]);
  assert.equal(c!.flip, undefined, "looks at the viewer: the pair rule does not run");
  const [d] = await decideFacing([person("a", -0.5, -1, { thumbnailFacing: "right" })]);
  assert.deepEqual([d!.flip, d!.source], [true, "thumbnail-facing"]);
});

void test("an item follows only an edit or the thumbnail's pixels", async () => {
  const item = { ...person("i", 0, 1), person: false };
  assert.equal((await decideFacing([item]))[0]!.flip, undefined);
  assert.equal((await decideFacing([{ ...item, mirrored: true }]))[0]!.flip, true);
  assert.equal((await decideFacing([{ ...item, editFlip: true }]))[0]!.flip, true);
});
