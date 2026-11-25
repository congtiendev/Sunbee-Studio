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
