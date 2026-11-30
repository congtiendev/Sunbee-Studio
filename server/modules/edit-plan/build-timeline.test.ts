// Regression checks for the edit-plan rules that went wrong in review (v8–v10).
// Run: npx tsx --test server/modules/edit-plan/build-timeline.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RequiredAsset } from "../../../shared/types.js";
import {
  alignLines,
  balancedLines,
  changeTarget,
  lastFrameQuote,
  quoteSaidIndex,
  repeatsNarration,
  speechClock,
  spriteMode,
  stillCharacter,
  subtitleLines,
  textWidth,
} from "./build-timeline.js";
import { speechText } from "./text-motion.js";

const asset = (description: string) => ({ id: "a", type: "graphic", description }) as RequiredAsset;
/** Every subtitle line boundary, as "end of one | start of next". */
const breaks = (lines: string[]) => lines.slice(1).map((line, i) => `${lines[i]!.split(" ").at(-1)} | ${line.split(" ")[0]}`);

void test("subtitles never split a word pair the review flagged", () => {
  const narration = [
    "Thử tưởng tượng sáng mai các bạn ngủ dậy, mở điện thoại ra.",
    "Với cả mấy cái tôi nói ở đây là tôi suy luận, tổng hợp từ mấy cuộc tranh luận trên mạng, cộng thêm trí tưởng tượng hơi phong phú của bản thân.",
    "Tức là nó giống cái lịch sử giao dịch ngân hàng.",
    "Nói chung là tuần đầu tiên, năng suất lao động của nhân loại chắc tụt về thời đồ đá.",
  ].join(" ");
  const cuts = breaks(subtitleLines(narration));
  for (const pair of ["các | bạn", "tranh | luận", "lịch | sử", "lao | động"]) assert.ok(!cuts.includes(pair), `split "${pair}"`);
});

void test("subtitle lines stay within the limit (a few characters over beats a broken word)", () => {
  const lines = subtitleLines("Mục đích chỉ là để thấy quyền riêng tư quan trọng thế nào thôi. Một tí.");
  assert.ok(lines.every((line) => line.length <= 48));
  assert.ok(lines.includes("Một tí."), "a short punchline keeps its own line");
});

void test("a subtitle line never starts mid-quote (V4 26/11/2026)", () => {
  const lines = subtitleLines('Tức là mấy câu kinh điển như "Anh chưa yêu ai bao giờ" hay "Em ngây thơ lắm" sẽ biến mất.');
  for (const line of lines) assert.equal((line.match(/"/g) ?? []).length % 2, 0, `a quote cut in "${line}"`);
});

void test("a line break in the narration ends a subtitle line", () => {
  assert.deepEqual(subtitleLines("Tuần đầu tiên: hỗn loạn\n\nTuần đầu chắc chắn là loạn nhất."), [
    "Tuần đầu tiên: hỗn loạn",
    "Tuần đầu chắc chắn là loạn nhất.",
  ]);
});

void test("re-broken titles never break inside a quote", () => {
  const text = balancedLines("NẾU LỊCH SỬ “CHUYỆN ẤY” CỦA MỖI NGƯỜI ĐỀU CÔNG KHAI THÌ SAO?", 3);
  for (const line of text.split("\n")) assert.equal((line.match(/[“”]/g) ?? []).length % 2, 0, `quote split in "${line}"`);
});

void test("a change shown frame by frame ends on its last value", () => {
  assert.equal(changeTarget("con số sau “Đã xem:” nhảy từ “14” → “13” → “12”, rồi bật ra hai dòng"), "12");
  assert.equal(changeTarget("đèn đổi thành đỏ"), "đỏ");
  assert.equal(changeTarget("người dẫn gật đầu"), null);
});

void test("a sheet whose last frame shows words lands on them when they are read", () => {
  // V4 scene 5: the phone scrolled to the punchline before the voice read it.
  const description =
    "Sprite sheet 8 khung: Điện thoại cầm trong tay, ngón cái vuốt lên; khung đầu thấy “Nguyễn Văn Tùng – Tổng: 0 lần”, khung cuối dòng xám \"Lượt tra cứu hồ sơ này trong tuần: 47 – Người tra: Trần Thị Linh\" nằm giữa màn hình";
  const quote = lastFrameQuote(description);
  assert.equal(quote, "Lượt tra cứu hồ sơ này trong tuần: 47 – Người tra: Trần Thị Linh");
  const said = speechText("Ông bố kéo xuống dưới, đọc to: Lượt tra cứu trong tuần: bốn mươi bảy.").split(" ");
  assert.equal(quoteSaidIndex(said, quote!), said.indexOf("lượt"));
  assert.equal(quoteSaidIndex(speechText("Ông bố đọc to").split(" "), quote!), -1);
  assert.equal(lastFrameQuote("Bố Linh gật gù, khung cuối mắt vẫn nhìn màn hình"), null);
});

void test("text that only repeats the voice is dropped; headings and quotes stay", () => {
  const said = "Với cả mấy cái tôi nói ở đây là cộng thêm trí tưởng tượng hơi phong phú của bản thân.";
  assert.equal(repeatsNarration("Trí tưởng tượng phong phú", asset("chữ"), said), true);
  assert.equal(repeatsNarration("TRÍ TƯỞNG TƯỢNG PHONG PHÚ", asset("chữ"), said), false, "a heading");
  assert.equal(repeatsNarration("“Trí tưởng tượng phong phú”", asset("chữ"), said), false, "a quote");
  assert.equal(repeatsNarration("Bình luận", asset("chữ"), said), false, "not said");
});

void test("sentence ends land on the reader's pauses", () => {
  const lines = ["Trước khi vào bài tôi phải nói mấy câu nghiêm túc.", "Chuyện riêng tư của mỗi người là quyền của người ta."];
  const [[, end]] = alignLines(lines, 4000, [{ startMs: 1950, endMs: 2350 }]);
  assert.equal(end, 2150);
});

void test("a phrase is found when the voice says it", () => {
  const lines = ["Chỉ có dòng Đã xem của 14 người.", "À không, 12 người, có hai người vừa rời nhóm."];
  const clock = speechClock(lines, [
    [0, 2000],
    [2000, 5000],
  ]);
  const at = clock("12 người", 0, 5000);
  assert.ok(at !== null && at >= 2000, "after the first line");
});

void test("capitals are measured wider than lower case", () => {
  assert.ok(textWidth("BẠN ĐI LÀM") > textWidth("bạn đi làm"));
});

void test("a gesture in a talking sprite plays once; talking alone loops", () => {
  assert.equal(spriteMode("Người dẫn đang nói, tay phải giơ 2 ngón rồi 3 ngón, khẩu hình mở/đóng"), "spread");
  assert.equal(spriteMode("Người dẫn cận mặt đang nói, khẩu hình mở/đóng, chớp mắt"), "loop");
  assert.equal(spriteMode("Đồng nghiệp bật đứng dậy từ tư thế ngồi"), "once");
});

void test("a character that only blinks and talks is flagged for a new picture", () => {
  const sheet = { ...asset("Sprite sheet 12 khung (4×3): Người dẫn từ ngực lên, đang nói, khẩu hình mở/đóng"), layer: "cutout" } as RequiredAsset;
  const frames = Array.from({ length: 12 }, (_, i) => `${i}.png`);
  assert.match(stillCharacter(sheet, true, { paths: frames, motion: { range: 0.07, shape: 0.004, distinct: 7 } }) ?? "", /mắt\/miệng/);
  assert.match(stillCharacter(sheet, true, { paths: frames, motion: { range: 0.02, shape: 0.02, distinct: 3 } }) ?? "", /3 hình/);
  assert.equal(stillCharacter(sheet, true, { paths: frames, motion: { range: 0.3, shape: 0.09, distinct: 12 } }), null, "head and hands move");
  assert.equal(stillCharacter(sheet, true, { paths: frames, motion: { range: 0.1, shape: 0.001, distinct: 8 } }, "extremeCloseUp"), null, "eyes only by design");
  const still = { ...asset("Người dẫn đang nói, tay giơ lên"), layer: "cutout" } as RequiredAsset;
  assert.ok(stillCharacter(still, true, { paths: ["a.png"] }), "a single picture can't act");
  assert.equal(stillCharacter(still, false, { paths: ["a.png"] }), null, "not a person");
});
