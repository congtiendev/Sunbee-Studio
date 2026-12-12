// Run: npx tsx --test shared/hand-owner.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { handIsSubject, handOwnerInScene } from "./hand-owner.js";

void test("a hand is the subject only when the picture is OF a hand, not a person whose fingers are mentioned", () => {
  assert.ok(handIsSubject("Bàn tay trái của Bố Linh cầm Điện thoại"));
  assert.ok(
    handIsSubject("Sprite sheet 8 khung (4×2): bàn tay phải gõ màn hình"),
  );
  // Agent test 3: Linh's only reference candidate.
  assert.ok(
    !handIsSubject(
      "Sprite sheet 8 khung (4×2): Linh (tóc đen dài, áo len) cúi nhìn, hai tay ôm quả quýt, ngón tay bóc vỏ",
    ),
  );
  assert.ok(!handIsSubject("Điện thoại (ốp lưng đen) cầm trong bàn tay trái"));
});

const roster = [
  {
    name: "Tùng",
    appearance: "Nam thanh niên, tóc đen ngắn, áo sơ mi trắng ngà dài tay",
  },
  {
    name: "Bố Linh",
    appearance:
      "Nam trung niên, kính gọng nâu, áo sơ mi ngắn tay màu be kem trơn",
  },
  { name: "Luật sư", appearance: "Nam trung niên, vest đen" },
];

void test("a hand (or just fingers) in a scene with the father is his; the lawyer of another scene doesn't count", () => {
  const scene = {
    narration: "Nguyễn Văn Tùng, hai mươi chín tuổi.",
    content: "Bố Linh đọc hồ sơ",
    requiredAssets: [
      { description: "Nền xoá phông, Tùng ngồi ghế đơn", shot: 1 },
      { description: "Bố Linh cận đầu-vai nhìn xuống màn hình", shot: 2 },
    ],
  };
  const fingers =
    "Mặt lưng Điện thoại ốp lưng đen, bốn ngón tay trái đàn ông ôm cạnh máy";
  // V4 s1/2: only "ngón tay" (the agent's second test found it missed), and no age — the father of ITS shot.
  assert.equal(handOwnerInScene(fingers, scene, roster, 2), "Bố Linh");
  // Without the shot, two men of the scene fit: no guess.
  assert.equal(handOwnerInScene(fingers, scene, roster), null);
  // "Middle-aged" says it in the whole scene.
  assert.equal(
    handOwnerInScene("bàn tay trái đàn ông trung niên cầm máy", scene, roster),
    "Bố Linh",
  );
  // A picture that names its person is not a nameless hand.
  assert.equal(
    handOwnerInScene("Bàn tay của Tùng cầm cốc", scene, roster),
    null,
  );
  // No hand at all.
  assert.equal(
    handOwnerInScene(
      "Nền phòng khách, không có điện thoại hay bàn tay",
      scene,
      roster,
    ),
    null,
  );
});
