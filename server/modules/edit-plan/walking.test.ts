// Run: npx tsx --test server/modules/edit-plan/walking.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { exitsFrame, walkDistance, walksIn } from "./walking.js";

void test("a figure walks in only in a wide or medium shot, by the element's tag or else its words", () => {
  assert.equal(walksIn("wide", "Tùng bước vào bếp"), true);
  assert.equal(walksIn("wide", "Tùng đứng bên bàn"), false);
  assert.equal(walksIn("closeUp", "Tùng bước vào khung"), false);
  // The AI's tag wins over the words in both directions.
  assert.equal(walksIn("wide", "Tùng đứng bên bàn", true), true);
  assert.equal(walksIn("wide", "Tùng bước vào bếp", false), false);
});

void test("leaving the frame is read from the words of the shot", () => {
  assert.equal(exitsFrame("wide", "Tùng lê ra khỏi phòng, khung cửa còn trống"), true);
  assert.equal(exitsFrame("medium", "Minh cầm hộp sữa đi ra khỏi khung"), true);
  assert.equal(exitsFrame("wide", "Cánh cửa mở ra"), false);
  assert.equal(exitsFrame("closeUp", "rời khung"), false);
});

void test("the walk starts just beyond the edge on the figure's own side, and alternates for one standing in the middle", () => {
  const right = walkDistance(0.5, 0.2, 1);
  assert.ok(0.5 + right > 1.2, "ends beyond the right edge");
  const left = walkDistance(-0.5, 0.2, 1);
  assert.ok(-0.5 + left < -1.2);
  assert.equal(Math.sign(walkDistance(0, 0.2, 1)), -Math.sign(walkDistance(0, 0.2, 2)));
});
