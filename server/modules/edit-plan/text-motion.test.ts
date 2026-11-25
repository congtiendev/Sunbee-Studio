// Run: npx tsx --test server/modules/edit-plan/text-motion.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { TextClip } from "../../../shared/timeline.js";
import {
  countableIn,
  countUp,
  writeCount,
  emphasisOf,
  ENTRANCE_MS,
  finishTexts,
  HOLD_AFTER_SAID_MS,
  OUTRO_MS,
  revealByWord,
  subtitleKeys,
  typeOut,
  withEntrance,
  wordSpans,
} from "./text-motion.js";

const clip = (text: string, durationMs = 3000): TextClip => ({
  id: "c1",
  startMs: 1000,
  durationMs,
  text,
  transform: { x: 0, y: -0.5, scale: 1, rotation: 0, opacity: 1 },
  keyframes: [
    { atMs: 0, x: 0, y: -0.5, scale: 0.96, opacity: 0 },
    { atMs: 200, x: 0, y: -0.5, scale: 1, opacity: 1 },
  ],
  style: { size: 0.075, bold: true, color: "#8b1a1a", strokeColor: "#ffffff", strokeWidth: 0.12 },
  maxWidth: 0.8,
});

void test("words are runs of non-space, punctuation kept with its word", () => {
  assert.deepEqual(
    wordSpans("NẾU “CHUYỆN ẤY”\nTHÌ SAO?").map((w) => [w.start, w.end]),
    [
      [0, 3],
      [4, 11],
      [12, 15],
      [16, 19],
      [20, 24],
    ],
  );
});

void test("a typed text builds up step by step, each part in its final place", () => {
  const pieces = revealByWord(clip("TUẦN ĐẦU TIÊN"), [0, 400, 800], { color: "#8b1a1a", strokeColor: "#ffffff", strokeWidth: 0.12 });
  // Every piece holds the whole text (nothing reflows); words not typed yet are invisible.
  assert.ok(pieces.every((p) => p.text === "TUẦN ĐẦU TIÊN"));
  assert.equal(pieces[0]!.ranges!.filter((r) => r.alpha === 0).length, 2);
  assert.equal(pieces[0]!.ranges![0]!.color, "#8b1a1a", "no flashing accent: shown in its own colour");
  // The pieces cover the clip end to end.
  assert.equal(pieces.at(-1)!.startMs + pieces.at(-1)!.durationMs, 4000);
  for (let i = 1; i < pieces.length; i++) assert.equal(pieces[i]!.startMs, pieces[i - 1]!.startMs + pieces[i - 1]!.durationMs);
});

void test("words typed almost together come on together", () => {
  const pieces = revealByWord(clip("A B C"), [0, 30, 600], { color: "#8b1a1a" });
  assert.equal(pieces[0]!.ranges!.filter((r) => r.alpha === 0).length, 1);
});

void test("one key word per text: the chosen one, else the quote, else a number", () => {
  const look = { size: 0.08, color: "#8b1a1a" };
  const quoted = emphasisOf("NẾU LỊCH SỬ “CHUYỆN ẤY” CỦA MỖI NGƯỜI", look);
  assert.equal(quoted.length, 1);
  assert.equal(Array.from("NẾU LỊCH SỬ “CHUYỆN ẤY” CỦA MỖI NGƯỜI").slice(quoted[0]!.start, quoted[0]!.end).join(""), "“CHUYỆN ẤY”");
  assert.ok(quoted[0]!.size! > look.size);
  assert.equal(emphasisOf("-2 thành viên, 14 người", look).length, 1);
  assert.equal(emphasisOf("TUẦN ĐẦU TIÊN", look).length, 0);
  assert.equal(emphasisOf("TUẦN ĐẦU TIÊN: HỖN LOẠN", look, undefined, ["HỖN LOẠN", "TUẦN"]).length, 1, "only one accent");
});

void test("text leaving while the picture stays fades out (no lift); at a cut it just cuts", () => {
  const [mid] = finishTexts([clip("LƯU Ý")], new Map(), [{ role: "background", startMs: 0 }], 10000);
  const last = mid!.keyframes!.at(-1)!;
  assert.equal(last.opacity, 0);
  assert.equal(last.y, -0.5, "a fade only: no lift");
  assert.equal(mid!.keyframes!.at(-2)!.atMs, 3000 - OUTRO_MS);
  const [cut] = finishTexts([clip("LƯU Ý")], new Map(), [{ role: "background", startMs: 4000 }], 10000);
  assert.notEqual(cut!.keyframes!.at(-1)!.opacity, 0);
});

void test("entrances are calm: 96% → 100% with a fade in 6 frames, never a bounce", () => {
  const settle = withEntrance(clip("BẤT NGỜ"), "settle");
  assert.equal(settle.keyframes![0]!.scale, 0.96);
  assert.equal(settle.keyframes![0]!.opacity, 0);
  assert.ok(settle.keyframes!.every((k) => (k.scale ?? 1) <= 1), "no overshoot");
  assert.equal(settle.keyframes!.find((k) => k.atMs === ENTRANCE_MS)!.scale, 1);
  const fade = withEntrance(clip("LƯU Ý"), "fade");
  assert.ok(fade.keyframes!.every((k) => k.scale === 1));
  const typed = typeOut(clip("hosotinhsu.vn"), { color: "#2b1d14" });
  assert.ok(typed.length > 5, "typed letter by letter");
  assert.equal(typed[0]!.ranges!.filter((r) => r.alpha !== 0).length, 1, "the first letter, alone");
});

void test("a heading read out lights its key word as it's said, then clears 0.4–0.7 s after", () => {
  const text = clip("TUẦN ĐẦU TIÊN: HỖN LOẠN", 5000);
  const said = [1000, 1200, 1400, 1700, 1900].map((t) => text.startMs + t);
  const out = finishTexts([text], new Map([[text, said]]), [{ role: "background", startMs: 0 }], 20000, {
    direction: new Map([[text, { entrance: "settle", emphasis: ["HỖN LOẠN"] }]]),
    role: new Map([[text, "heading"]]),
    accent: "#f2a93b",
  });
  assert.equal(out.length, 2, "before and after the key word is said");
  const key = (c: TextClip) => c.ranges!.find((r) => r.size)!;
  assert.equal(key(out[0]!).color, "#8b1a1a", "unlit before");
  assert.equal(key(out[1]!).color, "#f2a93b", "lit when said");
  assert.equal(out[1]!.startMs, text.startMs + 1700);
  const end = out[1]!.startMs + out[1]!.durationMs - text.startMs;
  assert.equal(end, 1900 + HOLD_AFTER_SAID_MS, "cleared after the last word");
  // A label stays with its picture.
  const label = clip("Bình luận", 5000);
  const [kept] = finishTexts([label], new Map([[label, [label.startMs]]]), [{ role: "background", startMs: 0 }, { role: "background", startMs: 6000 }], 20000, {
    role: new Map([[label, "label"]]),
  });
  assert.equal(kept!.durationMs, 5000);
});

void test("subtitle key word: a quote, else a number, else what's on screen — one at most", () => {
  const line = "Chỉ có dòng “Đã xem” của 14 người.";
  const keys = subtitleKeys(line, []).map((k) => Array.from(line).slice(k.start, k.end).join(""));
  assert.deepEqual(keys, ["“Đã xem”"]);
  const shared = "Tuần đầu tiên chắc chắn là loạn nhất.";
  const onScreen = subtitleKeys(shared, ["TUẦN ĐẦU TIÊN"]).map((k) => Array.from(shared).slice(k.start, k.end).join(""));
  assert.deepEqual(onScreen, ["Tuần đầu tiên"]);
  assert.deepEqual(subtitleKeys("Tuần đầu tiên: hỗn loạn", ["TUẦN ĐẦU TIÊN: HỖN LOẠN"]), [], "the line only repeats the heading");
});

void test("a number is found the way Vietnamese writes it, and written back the same way", () => {
  assert.deepEqual(countableIn("Tổng 3.000.000 đồng"), { start: 5, end: 14, value: 3000000, decimals: 0, group: "." });
  assert.equal(countableIn("Tăng 12,5 lần")!.value, 12.5);
  assert.equal(countableIn("Tăng 12,5 lần")!.decimals, 1);
  assert.equal(countableIn("78%")!.value, 78);
  // Too small to count up to.
  assert.equal(countableIn("Chỉ 7 người"), null);
  assert.equal(countableIn("Không có số"), null);
  assert.equal(writeCount(1234567, { decimals: 0, group: "." }), "1.234.567");
  assert.equal(writeCount(12.5, { decimals: 1, group: "" }), "12,5");
});

void test("a counter steps up every 3 frames to the real number, which stays for the rest of the text", () => {
  const steps = countUp(clip("Tổng 3.000.000 đồng", 4000))!;
  assert.ok(steps.length >= 5);
  // One step every 100 ms, back to back, never overlapping; the last one holds the real text.
  steps.slice(0, -1).forEach((s, k) => assert.equal(s.durationMs, 100, `step ${k}`));
  steps.slice(1).forEach((s, k) => assert.equal(s.startMs, steps[k]!.startMs + steps[k]!.durationMs));
  assert.equal(steps.at(-1)!.text, "Tổng 3.000.000 đồng");
  assert.equal(steps.at(-1)!.startMs + steps.at(-1)!.durationMs, 5000);
  // The numbers only go up, and every one is under the final.
  const values = steps.slice(0, -1).map((s) => Number(/[\d.]+/.exec(s.text.slice(5))![0].replace(/\./g, "")));
  values.forEach((v, k) => assert.ok(v < 3000000 && (k === 0 || v > values[k - 1]!), `value ${v}`));
  // Quick at first, then slowing into the real number (cubic out).
  assert.ok(values[1]! - values[0]! > values.at(-1)! - values.at(-2)!);
  // A text with nothing to count, or too short a time, is left alone.
  assert.equal(countUp(clip("Không có số", 4000)), null);
  assert.equal(countUp(clip("Tổng 3.000.000 đồng", 400)), null);
});

void test("finishTexts counts a text up only when it is told to", () => {
  const text = clip("78% người dùng", 4000);
  const plain = finishTexts([text], new Map(), [], 6000);
  const counted = finishTexts([text], new Map(), [], 6000, { direction: new Map([[text, { entrance: "settle" as const, emphasis: [], counter: true }]]) });
  assert.ok(counted.length > plain.length);
  assert.equal(counted.at(-1)!.text, "78% người dùng");
});
