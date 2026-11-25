// Run: npx tsx --test server/modules/script/furniture-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RequiredAsset } from "../../../shared/types.js";
import { furnitureFaults } from "./furniture-check.js";

const asset = (id: string, layer: "scene" | "cutout", description: string, shot = 1): RequiredAsset =>
  ({ id, type: "image", layer, shot, description }) as RequiredAsset;
const shots = [{ order: 1, shotSize: "medium" }];
const narrator =
  "Sprite sheet 8 khung (4×2): Người dẫn (hoodie xanh rêu) trung cảnh từ thắt lưng lên, ngồi sau mép trước bàn gỗ có micro thu âm trên giá đỡ (mép bàn và micro vẽ cùng sprite), ngang tầm mắt. Bàn tay phải vẫy chào.";

void test("a sprite carrying a piece of desk is a fault, whatever the background (V4 s12/1)", () => {
  const bg = asset(
    "bg",
    "scene",
    "Góc phòng nhỏ tường giấy kem buổi tối, bàn gỗ đặt micro thu âm và màn hình máy tính, kệ sách gỗ bên trái, ghế ngồi sau bàn. Trạng thái: không người, ghế sau bàn trống, góc máy: trung cảnh",
  );
  const faults = furnitureFaults({ shots, requiredAssets: [bg, asset("s", "cutout", narrator)] }, ["Người dẫn"]);
  assert.deepEqual(faults.map((f) => [f.kind, f.things]), [["part", ["bàn", "micro"]]]);
  const wall = asset("w", "scene", "Góc phòng nhỏ tường giấy kem, kệ sách gỗ bên trái. Không người");
  assert.deepEqual(
    furnitureFaults({ shots, requiredAssets: [wall, asset("s", "cutout", narrator)] }, ["Người dẫn"]).map((f) => f.kind),
    ["part"],
  );
});

void test("a whole chair carried by the sprite: a fault only while the background has a chair too", () => {
  const boy =
    "Sprite sheet 8 khung (4×2): Chàng trai toàn thân ngồi trên mặt ghế gỗ (ghế gỗ vẽ cùng sprite, chân ghế chạm sàn), nói";
  for (const description of [
    "Quán cà phê, bàn gỗ nhỏ ở giữa khung, tường gạch. Không người, không có ghế ở chỗ người",
    "Quán cà phê, bàn gỗ, ghế gỗ hai bên. Trạng thái: không người, hai ghế đã kéo ra khỏi khung nên sàn hai bên trống",
    "Lớp học, vài dãy ghế gỗ trống ở hậu cảnh, tường kem. Không người",
  ]) {
    const bg = asset("bg", "scene", description);
    assert.deepEqual(furnitureFaults({ shots, requiredAssets: [bg, asset("s", "cutout", boy)] }, ["Chàng trai"]), [], description);
  }
  const withChairs = asset("bg", "scene", "Quán cà phê, bàn gỗ, ghế gỗ hai bên. Không người");
  assert.deepEqual(
    furnitureFaults({ shots, requiredAssets: [withChairs, asset("s", "cutout", boy)] }, ["Chàng trai"]).map((f) => [f.kind, f.things]),
    [["carried", ["ghế"]]],
  );
});

void test("negations in the background are read: 'không có mặt bàn, micro hay lưng ghế'", () => {
  const mic =
    "Sprite sheet 8 khung (4×2): Người dẫn cận đầu-vai, cầm micro cầm tay (micro vẽ cùng sprite), nói";
  for (const description of [
    "Góc phòng nhỏ tường giấy kem, kệ sách gỗ bên trái. Không người, không có bàn, micro hay ghế ở giữa khung",
    "Góc phòng, bàn gỗ, micro, ghế. Trạng thái: không người; nửa dưới khung là tường nhoè, không có mặt bàn, micro hay lưng ghế",
  ]) {
    const bg = asset("bg", "scene", description);
    assert.deepEqual(furnitureFaults({ shots, requiredAssets: [bg, asset("s", "cutout", mic)] }, ["Người dẫn"]), [], description);
  }
});

void test("the old background cases stay quiet for a sprite that carries nothing", () => {
  const plain = "Sprite sheet 8 khung (4×2): Người dẫn trung cảnh, nói, vẫy tay. Không vẽ bối cảnh";
  for (const description of [
    "Góc phòng nhỏ tường giấy kem, kệ sách gỗ bên trái, đèn bàn vàng. Không người, không có bàn, micro hay ghế ở giữa khung",
    "Góc phòng, bàn gỗ, micro, ghế. Trạng thái: không người; nửa dưới khung là tường nhoè, không có mặt bàn, micro hay lưng ghế",
    "Quán cà phê, bàn gỗ và micro ở giữa. Trạng thái: không người, bàn và micro đã dọn đi nên giữa khung trống",
    "Lớp học, vài dãy bàn gỗ học sinh trống ở hậu cảnh, tường kem. Không người",
  ]) {
    const bg = asset("bg", "scene", description);
    assert.deepEqual(furnitureFaults({ shots, requiredAssets: [bg, asset("s", "cutout", plain)] }, ["Người dẫn"]), [], description);
  }
});

void test("a person's sprite sat on the background's own sofa away from a close-up; hand words are not tables", () => {
  const bg = asset("bg", "scene", "Phòng khách có bộ sofa dài gỗ, bàn nước thấp. Không người");
  const mom = asset("m", "cutout", "Sprite sheet 8 khung (4×2): Mẹ Linh ngồi trên đệm sofa, bàn tay đặt lên đùi, nói");
  assert.deepEqual(
    furnitureFaults({ shots, requiredAssets: [bg, mom] }, ["Mẹ Linh"]).map((f) => [f.kind, f.things]),
    [["seatedOn", ["sofa"]]],
  );
  assert.deepEqual(furnitureFaults({ shots: [{ order: 1, shotSize: "closeUp" }], requiredAssets: [bg, mom] }, ["Mẹ Linh"]), []);
});
