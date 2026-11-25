import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { RequiredAsset } from "../../../shared/types.js";
import { isPrintPhoto } from "./photo-roles.js";

const asset = (description: string, layer: "scene" | "cutout"): Pick<RequiredAsset, "type" | "layer" | "description"> => ({
  type: "image",
  layer,
  description,
});

void test("a real background is never a print, even when the AI tagged it a photo", () => {
  const bg = asset("Ảnh thật (nền): Phòng khách nhà Linh, góc máy: toàn cảnh", "scene");
  assert.equal(isPrintPhoto(bg, "photo"), false);
  assert.equal(isPrintPhoto(bg, undefined), false);
  assert.equal(isPrintPhoto(bg, "backdrop"), false);
});

void test("a real photo of a thing in the story is still a print, and a real object cut out is not", () => {
  const print = asset("Ảnh thật: trang báo về vụ việc", "cutout");
  assert.equal(isPrintPhoto(print, undefined), true);
  assert.equal(isPrintPhoto(print, "photo"), true);
  assert.equal(isPrintPhoto(print, "hero"), false);
  assert.equal(isPrintPhoto(asset("Ảnh thật (tách nền): tờ tiền 500 nghìn", "cutout"), "photo"), false);
  assert.equal(isPrintPhoto(asset("Phòng khách vẽ tay", "scene"), undefined), false);
});
