// Run: npx tsx --test shared/pack-range.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { packRangeOf } from "./pack-range.js";

void test("the range a pack names is read from its name; a single scene folder or no range is none", () => {
  assert.deepEqual(packRangeOf("papermotion-canh-6-10-5-anh-final.zip"), {
    from: 6,
    to: 10,
  });
  assert.deepEqual(packRangeOf("chatgpt-papermotion-canh-6-10.zip"), {
    from: 6,
    to: 10,
  });
  assert.deepEqual(packRangeOf("papermotion-canh-6-10-5-anh"), {
    from: 6,
    to: 10,
  });
  // A pack of the pictures to make again: the scenes it holds first, the code range after "ma-".
  assert.deepEqual(
    packRangeOf("chatgpt-papermotion-canh-1-3-5-tao-lai-5-anh_ma-1-11.zip"),
    { from: 1, to: 11 },
  );
  assert.deepEqual(packRangeOf("anh-canh-1-3-5_ma-1-11.zip"), {
    from: 1,
    to: 11,
  });
  assert.equal(packRangeOf("canh-6"), null);
  assert.equal(packRangeOf("canh-10-6"), null);
  assert.equal(packRangeOf("anh-cua-toi.zip"), null);
});
