// Run: npx tsx --test server/modules/script/hands-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RequiredAsset } from "../../../shared/types.js";
import { detachedHandsFaults } from "./hands-check.js";

const asset = (id: string, layer: "scene" | "cutout", description: string): RequiredAsset =>
  ({ id, type: "image", layer, shot: 1, description }) as RequiredAsset;
const names = ["Chàng trai hẹn hò", "Cô gái hẹn hò"];
const hands = asset(
  "h",
  "cutout",
  "Sprite sheet 8 khung (4×2): hai bàn tay của Chàng trai hẹn hò vào từ mép dưới khung cầm Điện thoại, nhìn từ sau vai người cầm.",
);

void test("hands of a person drawn in from behind are a separate sprite (V4 s28/1)", () => {
  const bg = asset(
    "b",
    "scene",
    "Quán cà phê vỉa hè. Trạng thái: nhìn chéo xuống từ sau vai phải người ngồi ghế bên trái, xoá phông. Vẽ sẵn ở tiền cảnh mép phải: vai phải và gáy Chàng trai hẹn hò (tóc đen vuốt dựng) nhìn từ sau lưng. Bên kia bàn là Cô gái hẹn hò nhoè đang cúi đầu.",
  );
  const faults = detachedHandsFaults({ requiredAssets: [bg, hands] }, names);
  assert.deepEqual(faults.map((f) => [f.shot, f.name]), [[1, "Chàng trai hẹn hò"]]);
});

void test("a shot marked POV whose background shows a person's back mixes two rows of §8", () => {
  const bg = asset("b", "scene", "Quán cà phê. Vẽ sẵn ở tiền cảnh mép phải: vai phải và gáy Chàng trai hẹn hò nhìn từ sau lưng.");
  const faults = detachedHandsFaults({ requiredAssets: [bg], shots: [{ order: 1, angle: "pov" }] }, names);
  assert.deepEqual(faults.map((f) => f.kind), ["povBack"]);
});

void test("a true POV (no back drawn in) or another person's back is fine", () => {
  const pov = asset("b", "scene", "Quán cà phê vỉa hè, bàn gỗ, bên kia bàn là Cô gái hẹn hò nhoè. Không có lưng người ở tiền cảnh.");
  assert.deepEqual(detachedHandsFaults({ requiredAssets: [pov, hands] }, names), []);
  const herBack = asset("b", "scene", "Quán cà phê. Vẽ sẵn ở tiền cảnh mép trái: vai trái và gáy Cô gái hẹn hò nhìn từ sau lưng.");
  assert.deepEqual(detachedHandsFaults({ requiredAssets: [herBack, hands] }, names), []);
});
