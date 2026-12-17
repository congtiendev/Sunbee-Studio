// Run: npx tsx --test server/modules/edit-plan/ambience-situation.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitsSituation, neededFor, pickForSituation, situationOf } from "./ambience-situation.js";

const library = [
  { id: "birds", name: "Chim hót buổi sáng" },
  { id: "rooster", name: "Buổi sáng có gà gáy và chim hót" },
  { id: "day", name: "Room tone - phòng khách ban ngày, quạt cây" },
  { id: "day-quiet", name: "Room tone - nhà ban ngày, phố xa" },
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

// The place categories ("Âm nền · …", 16/12/2026): each recording is told by its category, then by the words of its name.
const places = [
  { id: "street-day", category: "amb-pho", name: "Phố xe cộ ban ngày" },
  { id: "street-busy", category: "amb-pho", name: "Phố xe cộ đông, ngã tư" },
  { id: "street-night", category: "amb-pho", name: "Phố về đêm" },
  { id: "works", category: "amb-pho", name: "Công trường có máy ủi" },
  { id: "kitchen", category: "amb-bep", name: "Bếp đang nấu: xèo xèo, bếp gas, bát đĩa (ghép)" },
  { id: "kettle", category: "amb-bep", name: "Bếp - ấm nước đang sôi" },
  { id: "eatery", category: "amb-quan", name: "Nhà hàng đông khách nói chuyện" },
  { id: "pub", category: "amb-quan", name: "Quán nhậu đông, ồn ào" },
  { id: "mall", category: "amb-cho", name: "Trung tâm thương mại đông người" },
  { id: "market", category: "amb-cho", name: "Chợ, khu đông người qua lại" },
  { id: "village", category: "amb-lang", name: "Làng quê buổi sáng: gà, vịt, chim" },
  { id: "rooster", category: "amb-lang", name: "Buổi sáng có gà gáy và chim hót" },
  { id: "village-day", category: "amb-lang", name: "Làng quê ven rừng ban ngày" },
  { id: "crickets", category: "amb-dem", name: "Dế kêu đêm hè" },
  { id: "frogs", category: "amb-dem", name: "Ao đêm: dế và ếch" },
  { id: "rain", category: "amb-mua", name: "Mưa rơi đều, kéo dài" },
  { id: "storm", category: "amb-mua", name: "Mưa giông có sấm" },
  { id: "sea", category: "amb-nuoc", name: "Sóng biển vỗ bờ" },
  { id: "river", category: "amb-nuoc", name: "Bờ sông có chim hót" },
  { id: "forest", category: "amb-rung", name: "Rừng yên tĩnh" },
  { id: "park", category: "amb-rung", name: "Công viên yên, người và trẻ em xa" },
  { id: "office", category: "amb-congso", name: "Văn phòng làm việc" },
  { id: "school", category: "amb-congso", name: "Trường học, tiếng trẻ em" },
  { id: "bus", category: "amb-benxe", name: "Bến xe buýt" },
  { id: "airport", category: "amb-benxe", name: "Sân bay đông người" },
  ...library,
];
const at = (setting: string, opening = false) => pickForSituation(setting, places, opening)?.id;

void test("each common place gets the recording of its own category", () => {
  const cases: [string, string | undefined][] = [
    ["con phố giờ cao điểm, dòng xe máy đông kín chờ đèn đỏ", "street-busy"],
    ["đường phố ban ngày, vài người qua lại", "street-day"],
    ["đường ven hàng cây sấu, ban ngày", "street-day"],
    ["đường làng buổi trưa", "village-day"],
    ["con phố vắng về đêm, đèn đường vàng", "street-night"],
    ["gian bếp nhà ống buổi tối, mẹ đang xào rau", "kitchen"],
    ["nhà ống của chị lúc chiều về, nắng xiên qua cửa", "day-quiet"],
    ["quán ăn bình dân trưa đông khách", "eatery"],
    ["quán nhậu vỉa hè ồn ào buổi tối", "pub"],
    ["siêu thị mini gần nhà", undefined],
    ["trung tâm thương mại cuối tuần", "mall"],
    ["chợ quê buổi sáng", "market"],
    ["làng quê buổi sáng sớm, sân đất có gà", "rooster"],
    ["cánh đồng lúa ban ngày", "village-day"],
    ["làng quê ban đêm, sân đất, dế kêu", "crickets"],
    ["ruộng lúa ban đêm", "frogs"],
    ["bờ ao ban đêm có ếch kêu", "frogs"],
    ["phòng khách ban ngày, ngoài trời mưa to", "rain"],
    ["mưa giông, sấm chớp trên phố", "storm"],
    ["bãi biển buổi chiều", "sea"],
    ["bờ sông ban ngày", "river"],
    ["trong rừng ban ngày", "forest"],
    ["công viên buổi chiều", "park"],
    ["văn phòng công ty ban ngày", "office"],
    ["sân trường giờ ra chơi", "school"],
    ["bến xe buýt buổi sáng", "bus"],
    ["sảnh sân bay", "airport"],
  ];
  for (const [setting, want] of cases) assert.equal(at(setting), want, setting);
});

void test("a recording named for one thing plays only where the words name it", () => {
  assert.equal(fitsSituation(places.find((p) => p.id === "works")!, "con phố ban ngày"), false);
  assert.equal(fitsSituation(places.find((p) => p.id === "works")!, "công trường làm đường ban ngày"), true);
  assert.equal(fitsSituation(places.find((p) => p.id === "kettle")!, "gian bếp buổi trưa"), false);
  assert.equal(fitsSituation(places.find((p) => p.id === "crickets")!, "con phố về đêm"), false);
  assert.equal(fitsSituation(places.find((p) => p.id === "street-day")!, "con phố về đêm"), false);
  assert.equal(fitsSituation(places.find((p) => p.id === "sea")!, "bờ sông ban ngày"), false);
});

void test("a town morning has no birds: the alley mouth is the street, a tube house hears its room (Khẩu trang V9)", () => {
  assert.equal(at("đầu ngõ, buổi sáng"), "street-day");
  assert.equal(at("nhà ống của chị, buổi sáng"), "day-quiet");
  assert.equal(at("phòng khách chung cư buổi sáng"), "day-quiet");
  // Still birds where they belong: first light in a room, a village, an alley whose words name the birds.
  assert.equal(at("phòng ngủ nhà ống lúc rạng sáng", true), "rooster");
  assert.equal(at("làng quê buổi sáng sớm"), "rooster");
  assert.equal(at("ngõ nhỏ buổi sáng, chim sẻ ríu rít"), "rooster");
});

void test("a recording plays only where everything heard in it belongs (Khẩu trang V10: birds in the street bed, a fan nobody sees)", () => {
  const beds = [
    { id: "street-birds", category: "amb-pho", name: "Phố xe cộ đông, ngã tư", heard: ["xe cộ", "chim"] },
    { id: "street-clean", category: "amb-pho", name: "Phố ban ngày có xe qua lại", heard: ["xe cộ", "còi xe"] },
    { id: "fan", category: "amb-nha", name: "Room tone - phòng khách ban ngày", heard: ["quạt"] },
    { id: "room", category: "amb-nha", name: "Room tone - nhà ban ngày, phố xa", heard: [] },
  ];
  const on = (setting: string) => pickForSituation(setting, beds)?.id;
  assert.equal(on("con phố giờ cao điểm, dòng xe máy đông kín chờ đèn đỏ"), "street-clean");
  assert.equal(on("đầu ngõ, buổi sáng"), "street-clean");
  assert.equal(on("nhà ống của chị, buổi sáng"), "room");
  assert.equal(on("phòng khách buổi trưa, quạt trần quay"), "fan");
  assert.equal(fitsSituation(beds[0], "đường ven hồ buổi sáng, chim hót trên cành"), true);
  // A name says nothing of what is in it: a fan recording named only "room tone" is still a fan.
  assert.equal(fitsSituation(beds[2], "phòng khách chung cư ban ngày"), false);
});
