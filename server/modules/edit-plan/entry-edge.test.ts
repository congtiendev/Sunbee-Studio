// Run: npx tsx --test server/modules/edit-plan/entry-edge.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { namedEntryEdges } from "./entry-edge.js";

void test("the edges a hand comes in from are read from its words", () => {
  // V4 scene 8: the father's hand putting the phone down.
  assert.deepEqual(
    namedEntryEdges(
      "bàn tay trái đàn ông trung niên (mép tay áo sơ mi kẻ ô xanh nhạt) vào từ mép phải, cầm Điện thoại",
    ),
    { top: false, bottom: false, left: false, right: true },
  );
  assert.deepEqual(
    namedEntryEdges(
      "tay phải vào từ mép dưới-phải, cổ tay cắt ở mép dưới khung",
    ),
    { top: false, bottom: true, left: false, right: false },
  );
  assert.deepEqual(namedEntryEdges("Điện thoại đặt giữa bàn"), {
    top: false,
    bottom: false,
    left: false,
    right: false,
  });
});

void test("light that comes from above is cut by the frame's top edge", () => {
  // V4 s21/2: "Chùm tia sáng vàng nhạt mềm hình nón chiếu xiên từ trên xuống" floated with a gap above it.
  assert.equal(namedEntryEdges("Chùm tia sáng vàng nhạt mềm hình nón chiếu xiên từ trên xuống, nền trong suốt").top, true);
  assert.equal(namedEntryEdges("Ánh nắng rọi từ trên vào bàn").top, true);
  assert.equal(namedEntryEdges("Cái đèn treo trên trần nhà").top, false);
});

void test("only light is read as coming from above, not a camera angle or a drawn line", () => {
  assert.equal(namedEntryEdges("Điện thoại úp mặt xuống bàn, nhìn từ trên xuống, chỉ thấy bàn tay").top, false);
  assert.equal(namedEntryEdges("Item: nét sáp nâu đậm dọc, hơi run tay, chạy từ trên xuống dưới").top, false);
});
