// How things come on, by role and by the video's character (the skill's motion.md §4).
// Run: npx tsx --test server/modules/edit-plan/entrances.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { entranceOf, toneOf, type Tone } from "./entrances.js";
import { ELEMENT_ROLES, FEELS } from "./tasks/tag-elements.js";

const TONES: Tone[] = ["playful", "calm", "serious", "premium", "fast"];

void test("the tone follows the genre", () => {
  assert.equal(toneOf("comedy"), "playful");
  assert.equal(toneOf("storytelling"), "calm");
  assert.equal(toneOf("documentary"), "serious");
  assert.equal(toneOf("ad"), "premium");
  assert.equal(toneOf("vlog"), "fast");
  assert.equal(toneOf(null), "playful");
});

void test("every role in every tone comes on in 5–7 frames (167–233 ms), the house range", () => {
  for (const tone of TONES) {
    for (const role of [...ELEMENT_ROLES, undefined]) {
      for (const isText of [false, true]) {
        const e = entranceOf(tone, role, isText);
        assert.ok(e.durationMs >= 167 && e.durationMs <= 233, `${tone}/${role}/${isText}: ${e.durationMs} ms`);
      }
    }
  }
});

void test("a serious video only fades, a calm or premium one never bounces, a playful one pops its hero", () => {
  for (const role of ELEMENT_ROLES) assert.equal(entranceOf("serious", role, false).animation, "fade", role);
  for (const tone of ["calm", "premium"] as const) for (const role of ELEMENT_ROLES) assert.notEqual(entranceOf(tone, role, false).animation, "pop", `${tone}/${role}`);
  assert.equal(entranceOf("playful", "hero", false).animation, "pop");
});

void test("the kinds differ within one video: the hero, people, prints and words do not all come on the same way", () => {
  const kinds = new Set(["hero", "presenter", "photo", "symbol"].map((role) => entranceOf("playful", role as never, false).animation));
  kinds.add(entranceOf("playful", "text", true).animation);
  assert.ok(kinds.size >= 2);
  const premium = new Set(["hero", "presenter", "photo", "symbol"].map((role) => entranceOf("premium", role as never, false).animation));
  assert.ok(premium.size >= 2);
});

void test("what an element means changes how it comes on, within the video's tone", () => {
  // Same role, different meaning, different entrance (in a playful video).
  const by = (feel: (typeof FEELS)[number]) => entranceOf("playful", "symbol", false, feel);
  assert.notDeepEqual(by("reveal"), by("alert"));
  assert.notDeepEqual(by("alert"), by("info"));
  assert.deepEqual(by("neutral"), entranceOf("playful", "symbol", false));
  // People follow their role, whatever the feel.
  assert.deepEqual(entranceOf("playful", "character", false, "reveal"), entranceOf("playful", "character", false));
  // The tone still rules: serious only fades, calm and premium never pop, every entrance is 5–7 frames.
  for (const feel of FEELS) {
    for (const role of ELEMENT_ROLES) {
      assert.equal(entranceOf("serious", role, false, feel).animation, "fade", `serious/${role}/${feel}`);
      for (const tone of ["calm", "premium"] as const) assert.notEqual(entranceOf(tone, role, false, feel).animation, "pop", `${tone}/${role}/${feel}`);
      for (const tone of TONES) {
        const ms = entranceOf(tone, role, false, feel).durationMs;
        assert.ok(ms >= 167 && ms <= 233, `${tone}/${role}/${feel}: ${ms} ms`);
      }
    }
  }
});

void test("words never pop, whatever they mean", () => {
  for (const tone of TONES) for (const feel of FEELS) assert.notEqual(entranceOf(tone, "text", true, feel).animation, "pop", `${tone}/${feel}`);
});
