// Run: npx tsx --test server/modules/edit-plan/limb-cut.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isLimbDescription } from "./build-timeline.js";
import { limbCutSides } from "./sprites.js";

/** A picture W×H whose drawn pixels are those the predicate says. */
const drawn = (w: number, h: number, on: (x: number, y: number) => boolean) => ({
  alpha: (x: number, y: number) => (on(x, y) ? 255 : 0),
  box: { left: 0, top: 0, right: w - 1, bottom: h - 1 },
});

void test("a sleeve coming in over the bottom-left corner is cut on both sides: the picture goes into that corner", () => {
  // Round phone body, with a sleeve from the bottom-left corner: the bottom row is solid over 30%, the left column over
  // 10% — a cut that shows in mid-frame unless it is on the frame's left edge too (V4 s1/1: 29% and 15%).
  const { alpha, box } = drawn(100, 100, (x, y) => (y >= 99 ? x < 30 : y >= 90 ? x < 28 : x >= 8 && x < 80 && y >= 6));
  const cut = limbCutSides(alpha, box);
  assert.equal(cut.bottom, true);
  assert.equal(cut.left, true);
  assert.equal(cut.right, false);
  assert.equal(cut.top, false);
});

void test("a sleeve off the bottom that only touches a side for a few pixels is cut at the bottom alone", () => {
  // The left column holds 4% (a rounded cuff brushing the edge): under the share a cut needs.
  const { alpha, box } = drawn(100, 100, (x, y) => (y >= 99 ? x < 30 : y >= 96 ? x < 28 : x >= 8 && x < 80 && y >= 6));
  const cut = limbCutSides(alpha, box);
  assert.equal(cut.bottom, true);
  assert.equal(cut.left, false);
});

void test("a sleeve coming in from the left is a cut on the left, not the bottom", () => {
  const { alpha, box } = drawn(200, 100, (x, y) => (x === 0 ? y >= 50 && y < 95 : y >= 20 && y < 95 && x < 20 ? y >= 55 : x >= 40 && x < 150 && y >= 10 && y < 80));
  const cut = limbCutSides(alpha, box);
  assert.equal(cut.left, true);
  assert.equal(cut.bottom, false);
});

void test("round fingertips and corners touching the edge are not cuts", () => {
  // A disc: its outermost row and column are a couple of pixels.
  const { alpha, box } = drawn(100, 100, (x, y) => (x - 49.5) ** 2 + (y - 49.5) ** 2 <= 50 ** 2);
  assert.deepEqual(limbCutSides(alpha, box), { top: false, bottom: false, left: false, right: false });
});

void test("hands and arms are limbs; faces and surfaces are not", () => {
  assert.equal(isLimbDescription("Bàn tay phải thò ra từ mép chăn, quờ trên mặt tủ, nhìn ngang sát mặt gỗ; khung 8 đầu ngón tay sắp chạm điện thoại"), true);
  assert.equal(isLimbDescription("Bàn tay phải Tùng (cổ tay áo sơ mi trắng cài cúc) đặt lên cạnh điện thoại"), true);
  assert.equal(isLimbDescription("Điện thoại cầm dựng đứng trong bàn tay trái đàn ông trung niên, chỉ thấy ngón cái"), true);
  assert.equal(isLimbDescription("Mặt lưng Điện thoại ốp lưng đen, bốn ngón tay trái đàn ông ôm cạnh máy"), true);
  assert.equal(isLimbDescription("Bố Linh cận đầu-vai, mặt lạnh tanh. Tay phải chìa ra phía trái khung"), false);
  assert.equal(isLimbDescription("Cái bàn nước gỗ, mặt bàn bóng"), false);
});

void test("what a phone's screen shows is not the hand's own head", () => {
  // V4 s22/2: a portrait on the dating app's screen ("tóc đen…") made the phone-in-hand read as a person.
  assert.equal(
    isLimbDescription(
      "Điện thoại cầm dựng đứng trong bàn tay phải (chỉ thấy bàn tay và cổ tay ở đáy), màn hình mở ứng dụng hẹn hò: ảnh chân dung Chàng trai (tóc đen vuốt dựng, áo polo cam) cười tươi",
    ),
    true,
  );
  // A person holding a phone is still a person, whatever the screen shows.
  assert.equal(isLimbDescription("Mẹ Linh ngồi sofa, hai bàn tay cầm điện thoại, màn hình sáng"), false);
});
