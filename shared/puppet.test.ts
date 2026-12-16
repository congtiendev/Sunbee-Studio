import assert from "node:assert/strict";
import { test } from "node:test";
import {
  faceSheetDescription,
  faceSheetPrompt,
  isFaceSheetText,
  MOOD_WORDS,
  mouthAt,
  MOUTH_MIN_MS,
  puppetBodyDescription,
  PUPPET_BODY_MARK,
  puppetSlots,
  syllablesOf,
  vowelMouth,
} from "./puppet.js";
import { isSpriteSheetText } from "./prompt-lock.js";

void test("each vowel has its mouth, whatever its marks", () => {
  assert.equal(vowelMouth("bà"), 2);
  assert.equal(vowelMouth("ơi"), 3);
  assert.equal(vowelMouth("tiếp"), 4);
  assert.equal(vowelMouth("cụ"), 3);
  assert.equal(vowelMouth("gì"), 4);
  assert.equal(vowelMouth("quê"), 4);
});

void test("words share their line's time and the mouth follows them", () => {
  const syllables = syllablesOf(["ba ba má"], [[0, 900]]);
  assert.equal(syllables.length, 3);
  assert.equal(syllables[0]!.startMs, 0);
  assert.equal(syllables.at(-1)!.endMs, 900);
  assert.equal(mouthAt(syllables, 10), 5); // b: lips pressed
  assert.equal(mouthAt(syllables, 200), 2); // a
  assert.equal(mouthAt(syllables, 950), 1); // nothing said
});

void test("a talking person's mouth drawings are held, and a shut mouth stays shut", () => {
  const syllables = syllablesOf(["một hai ba bốn năm sáu bảy tám"], [[0, 2000]]);
  const slots = puppetSlots({ from: 0, to: 2000, mouth: (t) => mouthAt(syllables, t), seed: "x" });
  assert.equal(slots[0]!.from, 0);
  assert.equal(slots.at(-1)!.to, 2000);
  for (let i = 1; i < slots.length; i++) assert.equal(slots[i]!.from, slots[i - 1]!.to);
  const changes = slots.filter((s, i) => i > 0 && s.mouth !== slots[i - 1]!.mouth).map((s) => s.from);
  for (let i = 1; i < changes.length; i++) assert.ok(changes[i]! - changes[i - 1]! >= MOUTH_MIN_MS);
  assert.deepEqual(puppetSlots({ from: 0, to: 2000, seed: "x" }), [{ from: 0, to: 2000, mouth: 1, eyes: false }]);
});

void test("blinks come now and then; a change of face comes once and is held", () => {
  const blinks = puppetSlots({ from: 0, to: 6000, eyes: "blink", seed: "a" }).filter((s) => s.eyes);
  assert.ok(blinks.length >= 2 && blinks.length <= 3);
  for (const b of blinks) assert.ok(b.to - b.from <= 220);
  const shock = puppetSlots({ from: 0, to: 3000, eyes: "shock", seed: "a" });
  assert.deepEqual(shock.map((s) => [s.from, s.to, s.eyes]), [[0, 600, false], [600, 3000, true]]);
});

void test("bared teeth only come with the wide eyes, never while the words are said", () => {
  const syllables = syllablesOf(["một hai ba bốn năm sáu"], [[0, 2000]]);
  const slots = puppetSlots({ from: 0, to: 2000, eyes: "grimace", mouth: (t) => mouthAt(syllables, t), seed: "a" });
  for (const s of slots) assert.equal(s.mouth === 6, s.eyes);
  assert.equal(slots.at(-1)!.mouth, 6);
});

void test("body and face sheet words: the mood is on both, teeth only for the grimace, no sprite words", () => {
  const body = puppetBodyDescription("Ông Tư ngồi trên ghế", "sad");
  assert.ok(body.includes(PUPPET_BODY_MARK) && body.includes(MOOD_WORDS.sad));
  assert.equal(puppetBodyDescription(body, "sad"), body);
  const sheet = faceSheetDescription(body, "sad", "blink");
  assert.ok(isFaceSheetText(sheet));
  assert.ok(!isSpriteSheetText(sheet));
  assert.ok(!sheet.includes("nhe răng"));
  assert.match(faceSheetPrompt(sheet), /corners turned down/);
  assert.match(faceSheetPrompt(sheet), /NO teeth/);
  assert.match(faceSheetPrompt(faceSheetDescription(body, "neutral", "grimace")), /bared-teeth grimace/);
});

test("a changed face carried into the next clip stays changed, and no mouth flashes before the grimace", () => {
  const carried = puppetSlots({ from: 2000, to: 4000, eyes: "grimace", held: true, seed: "a" });
  assert.deepEqual(carried, [{ from: 2000, to: 4000, mouth: 6, eyes: true }]);
  const talking = puppetSlots({ from: 0, to: 2000, eyes: "grimace", seed: "a", mouth: (t) => (t >= 560 ? 2 : 1) });
  assert.ok(talking.every((slot) => slot.mouth !== 2), "the mouth at 560 ms would show for 40 ms only");
});
