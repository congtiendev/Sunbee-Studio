// Run: npx tsx --test server/modules/edit-plan/ambience-situation.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitsSituation, neededFor, pickForSituation, situationOf } from "./ambience-situation.js";

const library = [
  { id: "birds", name: "Chim hót buổi sáng" },
  { id: "rooster", name: "Buổi sáng có gà gáy và chim hót" },
  { id: "day", name: "Room tone - phòng khách ban ngày, quạt cây" },
  { id: "evening", name: "Room tone - phòng khách trong nhà buổi tối (ambience, tạo bằng máy)" },
  { id: "night", name: "Room tone - nhà yên tĩnh ban đêm (ambience night, tạo bằng máy)" },
];
const pick = (setting: string, opening = false) => pickForSituation(setting, library, opening)?.id;

void test("the video opens on a morning bedroom: rooster and birds", () => {
  assert.equal(pick("phòng ngủ nhà phố lúc rạng sáng, yên tĩnh, vài tiếng chim sẻ và xe máy rất xa", true), "rooster");
});

void test("a room takes the room tone of its hour", () => {
  assert.equal(pick("phòng khách nhà phố ban ngày, quạt cây chạy ù nhẹ, xe máy xa"), "day");
  assert.equal(pick("phòng khách nhà phố buổi tối, quạt cây quay rì rì, xe máy xa ngoài ngõ"), "evening");
  assert.equal(pick("phòng làm việc nhà phố về đêm, yên tĩnh, đèn bàn rè nhẹ"), "night");
});

void test("a street, a tea stall and an afternoon café never get birds: they name what is missing", () => {
  for (const setting of [
    "phố đông Hà Nội buổi sáng, xe máy xa, phố im lạ thường",
    "quán trà đá vỉa hè, phố xa, lá cây xào xạc",
    "quán cà phê vỉa hè buổi chiều, xe máy chạy xa, tiếng ly đá lách cách",
    "phố Hà Nội vắng lặng lạ thường, gió nhẹ, chim bồ câu gù xa, không tiếng xe",
  ]) {
    assert.equal(pick(setting), undefined, setting);
    assert.ok(neededFor(setting), setting);
    assert.equal(fitsSituation(library[0]!, setting), false, setting);
  }
});

void test("an alley in the morning keeps its birds", () => {
  assert.equal(pick("ngõ nhỏ nhà ống buổi sáng, chim sẻ, xe máy xa ngoài đầu ngõ"), "rooster");
});

void test("the place is the word named first, after the plan's label when there is one", () => {
  assert.equal(situationOf("góc phòng khách nhà phố ban ngày, xe máy xa ngoài ngõ").place, "home");
  assert.equal(situationOf("Nơi này nghe: tiếng phố xa. Nơi chốn (kế hoạch dựng): phòng khách buổi tối").place, "home");
  assert.equal(situationOf("8 giờ tối, phòng khách").time, "day");
  assert.equal(neededFor("sơ đồ trên nền trơn"), undefined);
});

void test("an AI pick is kept when its name says neither place nor time", () => {
  assert.equal(fitsSituation({ name: "Sóng biển" }, "bãi cát buổi chiều"), true);
  assert.equal(fitsSituation(library[4]!, "phòng khách ban ngày"), false);
});
