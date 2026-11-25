// Run: npx tsx --test server/modules/edit-plan/blur.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ASKS_BLUR } from "./blur.js";

void test("a backdrop the plan calls out of focus is told by its words", () => {
  const asks = (text: string) => ASKS_BLUR.test(text.normalize("NFC"));
  assert.ok(asks("Nền cận xoá phông phòng khách nhà Linh buổi tối"));
  assert.ok(asks("Nền cận xóa phông phòng khách"));
  assert.ok(asks("Nền trung cận xoá phông phòng khách nhà Linh"));
  // One blurred part of a sharp room is not a blurred backdrop.
  assert.ok(!asks("Phòng khách nhà Linh buổi tối, cửa sổ nhoè ánh đèn"));
});
