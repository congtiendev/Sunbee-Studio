// Run: npx tsx --test server/modules/edit-plan/item-size.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { itemNoun, longestSide, scaleBox, sizeAgainst } from "./item-size.js";

void test("an item's noun is what its description names first", () => {
  assert.equal(itemNoun("Item: Đĩa quýt (đĩa sứ trắng tròn viền xanh lam) còn năm quả"), "đĩa quýt");
  assert.equal(itemNoun("Ảnh thật (tách nền): Giỏ hoa quả (giỏ mây)"), "giỏ hoa quả");
});

void test("the words give a size against another item of the shot", () => {
  const others = [{ id: "plate", noun: "đĩa quýt" }];
  assert.deepEqual(sizeAgainst("Điện thoại nằm úp giữa-phải khung, cạnh Đĩa quýt, dài ~0,8 đường kính đĩa; tay vào từ mép phải", others), { id: "plate", ratio: 0.8 });
  assert.equal(sizeAgainst("Điện thoại nằm úp giữa-phải khung", others), null);
});

void test("scaling keeps the centre and the frame", () => {
  const box = scaleBox({ left: 0.44, top: 0.18, width: 0.5, height: 0.6 }, 0.5);
  assert.deepEqual(box, { left: 0.565, top: 0.33, width: 0.25, height: 0.3 });
  assert.equal(Math.round(longestSide({ left: 0, top: 0, width: 0.24, height: 0.42 }, 1920, 1080)), 461);
});
