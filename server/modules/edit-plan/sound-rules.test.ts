import assert from "node:assert/strict";
import { test } from "node:test";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { ambienceRules } from "./ambience.js";
import { musicRules } from "./music-cues.js";
import { soundRules } from "./sound-direction.js";

// The sound, music and ambience steps are shared by every format (finish-plan): each reads its video's format's rules —
// an image video exactly what it read before (the AI caches' keys hold the text), a code video never the image video's
// own numbers (capcut-editing §2).
const steps = [
  ["sound", soundRules],
  ["music", musicRules],
  ["ambience", ambienceRules],
] as const;

for (const [kind, rules] of steps) {
  void test(`the ${kind} step reads the image video's rules unchanged when the format is image or unknown`, () => {
    assert.equal(rules(), editSkillRules(kind));
    assert.equal(rules("image"), editSkillRules(kind));
  });

  void test(`the ${kind} step of a code video reads the code video's rules, not the image video's`, () => {
    const text = rules("code") ?? "";
    assert.ok(text.includes("### code-video/rules.md"), "code-video's own numbers");
    assert.ok(text.includes("### audio-mix/rules.md"), "the shared sound rules");
    assert.ok(!text.includes("### capcut-editing/rules.md"), "no image-video rules");
  });
}
