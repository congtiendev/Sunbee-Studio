// The look-back after sounds and on-screen text are chosen: the skills' checklists applied to what the AI picked.
// Run: npx tsx --test server/modules/edit-plan/skill-reviews.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { reviewSoundPicks, type PickedMoment } from "./sound-picks-review.js";
import { reviewTextChoice } from "./text-direction-review.js";

const moment = (id: string, atSec: number, meaning: PickedMoment["meaning"], over: Partial<PickedMoment> = {}): PickedMoment => ({
  id,
  atSec,
  size: "medium",
  soundId: `s-${id}`,
  meaning,
  leadInId: null,
  ...over,
});

void test("a small event never gets a big ringing sound; the others are left alone", () => {
  const { moments, review } = reviewSoundPicks([moment("a", 1, "impact", { size: "small" }), moment("b", 20, "impact", { size: "big" }), moment("c", 40, "pop", { size: "small" })]);
  assert.deepEqual(moments.map((m) => m.soundId), [null, "s-b", "s-c"]);
  assert.equal(review.dropped.length, 1);
});

void test("a braam once a video, memes 8 s apart, risers 20 s apart", () => {
  const { moments } = reviewSoundPicks([
    moment("b1", 10, "braam", { size: "big" }),
    moment("b2", 200, "braam", { size: "big" }),
    moment("m1", 30, "gag"),
    moment("m2", 36, "gag"),
    moment("m3", 39, "awkward"),
    moment("m4", 40, "gag"),
    moment("r1", 100, "tick", { leadInId: "riser-1" }),
    moment("r2", 110, "tick", { leadInId: "riser-2" }),
    moment("r3", 125, "tick", { leadInId: "riser-3" }),
  ]);
  const get = (id: string) => moments.find((m) => m.id === id)!;
  assert.equal(get("b1").soundId, "s-b1");
  assert.equal(get("b2").soundId, null);
  // 30 stays; 36 is 6 s after it: dropped; 39 is 9 s after 30: stays; 40 is 1 s after 39: dropped.
  assert.deepEqual(["m1", "m2", "m3", "m4"].map((id) => get(id).soundId !== null), [true, false, true, false]);
  assert.deepEqual(["r1", "r2", "r3"].map((id) => get(id).leadInId), ["riser-1", null, "riser-3"]);
});

void test("a plan of sounds that follows the rules is left as it is and the input is not changed", () => {
  const input = [moment("a", 1, "pop", { size: "small" }), moment("b", 30, "gag"), moment("c", 90, "impact", { size: "big", leadInId: "riser" })];
  const before = JSON.stringify(input);
  const { moments, review } = reviewSoundPicks(input);
  assert.equal(review.dropped.length, 0);
  assert.equal(JSON.stringify(moments), before);
  assert.equal(JSON.stringify(input), before);
});

const text = (over: Partial<Parameters<typeof reviewTextChoice>[0]> = {}) => ({ id: "t", text: "Tổng số lần tra cứu hôm nay", role: "keyword" as const, spoken: false, ...over });

void test("a key word must be a verbatim piece of the text, one only, and not on a one- or two-word text", () => {
  assert.deepEqual(reviewTextChoice(text(), { entrance: "settle", emphasis: ["tra cứu"] }).choice.emphasis, ["tra cứu"]);
  assert.deepEqual(reviewTextChoice(text(), { entrance: "settle", emphasis: ["Tra Cứu"] }).choice.emphasis, []);
  assert.deepEqual(reviewTextChoice(text(), { entrance: "settle", emphasis: ["Tổng", "tra cứu"] }).choice.emphasis, ["Tổng"]);
  assert.deepEqual(reviewTextChoice(text({ text: "47 lần" }), { entrance: "settle", emphasis: ["47"] }).choice.emphasis, []);
});

void test("a typewriter only for short words typed on a screen: never a title, never spoken words", () => {
  const typed = text({ text: "tra cứu: Trần Thị Linh", role: "label" });
  assert.equal(reviewTextChoice(typed, { entrance: "typewriter", emphasis: [] }).choice.entrance, "typewriter");
  assert.equal(reviewTextChoice({ ...typed, role: "heading" }, { entrance: "typewriter", emphasis: [] }).choice.entrance, "settle");
  assert.equal(reviewTextChoice({ ...typed, spoken: true }, { entrance: "typewriter", emphasis: [] }).choice.entrance, "settle");
  assert.equal(reviewTextChoice({ ...typed, text: "x".repeat(49) }, { entrance: "typewriter", emphasis: [] }).choice.entrance, "settle");
  assert.equal(reviewTextChoice(typed, { entrance: "fade", emphasis: [] }).fixed.length, 0);
});

void test("each step reads its own part of the skill, whole sections only", () => {
  const sound = editSkillRules("sound")!;
  const words = editSkillRules("text")!;
  // (sound: video-craft §2 + the format's §2 + audio-mix §7, 8; text: video-craft §2, 4, 5 + the format's §2.)
  assert.ok(sound.includes("## 7. Chọn âm thanh") && !sound.includes("## 4. Chữ trên hình"));
  assert.ok(words.includes("## 4. Chữ trên hình") && words.includes("## 5. Chuyển động"));
  assert.ok(sound.includes("## 2. Số chung của nhà") && words.includes("## 2. Số chung của nhà"));
  assert.ok(!words.includes("## 7. Chọn âm thanh"));
});
