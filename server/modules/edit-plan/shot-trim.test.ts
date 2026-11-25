// Run: npx tsx --test server/modules/edit-plan/shot-trim.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { roomForShots, shotsToKeep } from "./shot-trim.js";

const shot = (order: number, signature: string, subject = `cảnh số ${order} riêng`, shotSize = "medium") => ({ order, signature, subject, shotSize });

void test("a shot repeating an earlier shot's pictures is left out; a camera move (no pictures of its own) is not a repeat", () => {
  const r = shotsToKeep([shot(1, "nền a|điện thoại"), shot(2, "nền b|bố"), shot(3, "nền a|điện thoại"), shot(4, "")], null, 1500);
  assert.deepEqual(r.keep, [1, 2, 4]);
  assert.deepEqual(r.dropped.map((d) => d.order), [3]);
});

void test("more shots than the voice can hold: the last ones go, the first always stays", () => {
  const names = ["", "alpha", "bravo", "charlie", "delta"];
  const shots = [1, 2, 3, 4].map((order) => shot(order, `s${order}`, names[order]!));
  assert.deepEqual(shotsToKeep(shots, 4600, 1500).keep, [1, 2, 3]);
  assert.deepEqual(shotsToKeep(shots, 900, 1500).keep, [1]);
  assert.deepEqual(shotsToKeep(shots, 8000, 1500).keep, [1, 2, 3, 4]);
});

void test("the voice's real pauses decide the room: one shot per stretch between pauses", () => {
  assert.equal(roomForShots(5500, [3000], 1500), 2);
  assert.equal(roomForShots(5500, [1000, 3000], 1500), 2); // a pause 1 s in leaves too short a first shot
  assert.equal(roomForShots(5500, [], 1500), 1);
});

void test("over the room, the shot nearly the one before (same people, one size apart) goes before the last one", () => {
  const r = shotsToKeep(
    [
      shot(1, "a", "Toàn cảnh phòng khách: Tùng ngồi ghế đơn, Bố Linh Mẹ Linh Linh ngồi sofa dài", "wide"),
      shot(2, "b", "Trung cảnh sofa dài: Bố Linh ngồi giữa, Mẹ Linh Linh hai bên", "medium"),
      shot(3, "c", "Tùng ngồi ghế đơn lưng thẳng, mồ hôi", "medium"),
    ],
    5500,
    1500,
    [3000],
  );
  assert.deepEqual(r.keep, [1, 3]);
});
