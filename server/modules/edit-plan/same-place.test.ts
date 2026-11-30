// Run: npx tsx --test server/modules/edit-plan/same-place.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cutInsteadOfMelt, samePlace } from "./layout.js";

void test("two backgrounds of one place are known by their set or their place words, framing aside", () => {
  const wide = { description: "Quán cà phê vỉa hè buổi chiều, nắng vàng dịu", sets: [] };
  const close = { description: "Nền cận xoá phông Quán cà phê vỉa hè buổi chiều, ngang tầm mắt" };
  const room = { description: "Lớp học ban ngày, nắng xiên qua cửa sổ" };
  assert.equal(samePlace(wide, close), true);
  assert.equal(samePlace(wide, room), false);
  assert.equal(samePlace({ description: "a", sets: ["phòng khách"] }, { description: "b", sets: ["phòng khách"] }), true);
  assert.equal(samePlace(undefined, room), false);
});

void test("a melt between two angles of one moment is a cut, unless it marks a change of time", () => {
  assert.equal(cutInsteadOfMelt("dissolve", "đổi sang cận mặt ông bố", true), true);
  assert.equal(cutInsteadOfMelt("dissolve", "10 phút sau, hai người vẫn cúi vào điện thoại", true), false);
  assert.equal(cutInsteadOfMelt("dissolve", "sang cảnh khác", false), false);
  assert.equal(cutInsteadOfMelt("crashZoom", "nhấn", true), false);
});
