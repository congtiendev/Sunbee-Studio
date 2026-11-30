// Run: npx tsx --test server/modules/edit-plan/mark-description.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isMarkDescription } from "./build-timeline.js";

void test("a mark drawn to lie on another picture is known by its words; the picture under it is not", () => {
  assert.equal(isMarkDescription("Item: dấu X đỏ nét sáp đậm hai vệt chéo"), true);
  assert.equal(isMarkDescription("Dấu tick xanh lá"), true);
  assert.equal(isMarkDescription("Vòng tròn khoanh đỏ quanh dòng chữ"), true);
  assert.equal(isMarkDescription("Mũi tên chỉ vào đồng hồ"), true);
  assert.equal(isMarkDescription("Item: tờ ghi chép chi tiết dày đặc nét chữ"), false);
  assert.equal(isMarkDescription("Item: dãy năm ngôi sao vàng xếp hàng ngang"), false);
});
