// Run: npx tsx --test server/modules/assets/picture-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { clothingOf, handOwner, referenceCandidate } from "./picture-check.js";
import { waived } from "./tasks/check-pictures.js";

void test("a hand with no name is the scene's one person it fits — not by clothes words the roster no longer has", () => {
  // V4 scene 1 after the roster was corrected to the pictures: the hand still says "tay áo sơ mi kẻ ô xanh nhạt".
  const scene = [
    { name: "Tùng", appearance: "Nam thanh niên, tóc đen ngắn, áo sơ mi trắng ngà dài tay" },
    { name: "Bố Linh", appearance: "Nam trung niên, kính gọng nâu, áo sơ mi ngắn tay màu be kem trơn" },
  ];
  assert.equal(
    handOwner("Điện thoại cầm dựng đứng trong bàn tay trái đàn ông trung niên, mép tay áo sơ mi kẻ ô xanh nhạt ở đáy", scene),
    "Bố Linh",
  );
  // Two middle-aged men in the scene: no guess.
  assert.equal(
    handOwner("bàn tay đàn ông trung niên", [...scene, { name: "Luật sư", appearance: "Nam trung niên, vest đen" }]),
    null,
  );
  // "No hand" is not a hand picture.
  assert.equal(handOwner("Nền phòng khách, Tùng áo sơ mi trắng ngồi; không có điện thoại hay bàn tay.", scene), null);
});

void test("a problem the AI waived itself is a note; one it calls unacceptable stays a problem", () => {
  assert.ok(waived("Bố cầm điện thoại bằng tay phải, nhưng không ảnh hưởng truyện nên không tính."));
  // "…chấp nhận được" is the AI's viewerSees=false now, never guessed from words ("không hề / khó chấp nhận được").
  assert.ok(!waived("Lỗi rõ, người xem dễ nhận ra, khó chấp nhận được."));
  assert.ok(!waived("Bố đổi áo, không hề chấp nhận được."));
  assert.ok(waived("Tay áo dài cuộn thay vì ngắn tay; khác nhẹ."));
  assert.ok(!waived("Bố Linh đổi áo giữa hai shot, không chấp nhận được."));
  // Seen on V4 24/11/2026, all written as "problems":
  assert.ok(waived("Từ ô 5 dòng 47 đã hiện; điều này đúng với việc cuộn dần nên không phải lỗi."));
  assert.ok(waived("Ô cuối không còn thấy tên, nhưng đó là do cuộn."));
  assert.ok(waived("Tay áo hơi be trơn, khớp; không có điều khác biệt rõ."));
  assert.ok(!waived("Số 47 hiện từ ô 5, lẽ ra chỉ ở ô cuối."));
  // Second agent test: real problems that the first net swallowed, and waivers it missed.
  assert.ok(!waived("Bố Linh đổi áo giữa hai shot, không thể chấp nhận được."));
  assert.ok(!waived("Cổ tay áo kẻ ô, nhưng là do mô tả cũ ghi kẻ ô, vẫn phải vẽ lại."));
  assert.ok(!waived("Số đếm nên không tính là đúng thứ tự."));
  assert.ok(waived("Tay áo thấy được là be kem trơn, khớp với các ảnh khác, không khác biệt đáng kể."));
  assert.ok(waived("Linh nhìn sang phải, nhưng điều này người xem khó để ý."));
});

void test("a character's reference is their clearest passed picture alone: a single cutout before a sheet, never a room or a hand", () => {
  const names = ["Bố Linh", "Linh", "Mẹ Linh", "Tùng"];
  const pictures = [
    { id: "room", layer: "scene", passed: true, description: "Phòng khách, có người vẽ sẵn: Bố Linh ngồi giữa, Linh bên trái" },
    { id: "hand", layer: "cutout", passed: true, description: "Bàn tay trái của Bố Linh cầm điện thoại" },
    { id: "sheet", layer: "cutout", passed: true, description: "Sprite sheet 8 khung (4×2): Bố Linh cận đầu-vai, đọc to" },
    { id: "wrong", layer: "cutout", passed: false, description: "Bố Linh cận đầu-vai chìa tay" },
    { id: "single", layer: "cutout", passed: true, description: "Bố Linh cận đầu-vai nhìn xuống màn hình" },
    { id: "two", layer: "cutout", passed: true, description: "Bố Linh và Mẹ Linh ngồi cạnh nhau" },
  ];
  assert.equal(referenceCandidate("Bố Linh", names, pictures)?.id, "single");
  // Only a sheet passed: it is taken (its first cell is cut out).
  assert.equal(referenceCandidate("Bố Linh", names, pictures.filter((p) => p.id !== "single"))?.id, "sheet");
  // The daughter is only named inside "Bố Linh"/"Mẹ Linh" and in a room: no reference for her.
  assert.equal(referenceCandidate("Linh", names, pictures), null);
});

void test("a roster look's clothes are told apart, so a hand wearing them joins the character's pictures", () => {
  // V4: the father's phone hand ("mép tay áo sơ mi kẻ ô xanh nhạt") is his, though the hand's words never name him.
  const look = "tóc đen điểm bạc cắt ngắn, kính gọng đen vuông, áo sơ mi kẻ ô xanh nhạt, quần kaki nâu";
  const clothes = clothingOf(look);
  assert.deepEqual(clothes, ["áo sơ mi kẻ ô xanh nhạt", "quần kaki nâu"]);
  assert.ok(clothes.some((c) => "bàn tay trái đàn ông trung niên, mép tay áo sơ mi kẻ ô xanh nhạt ở đáy".includes(c)));
  assert.deepEqual(clothingOf("tóc búi, hoa tai ngọc trai"), []);
});
