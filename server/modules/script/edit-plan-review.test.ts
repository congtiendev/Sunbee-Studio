// The look-back after an edit plan: the skill's checklist applied to what the AI wrote.
// Run: npx tsx --test server/modules/script/edit-plan-review.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ScriptScene, ShotTransitionType } from "../../../shared/types.js";
import { reviewEditPlan } from "./edit-plan-review.js";
import { editSkillRules, sectionsOf } from "./edit-skill-rules.js";

const scene = (index: number, kinds: (ShotTransitionType | [ShotTransitionType, string])[], role: ScriptScene["narrativeRole"] = "buildup"): ScriptScene =>
  ({
    index,
    narrativeRole: role,
    requiredAssets: [],
    shots: kinds.map((k, i) => {
      const [type, link] = Array.isArray(k) ? k : [k, "khớp"];
      return { order: i + 1, transitionIn: { type, link, reason: "lý do" } };
    }),
  }) as unknown as ScriptScene;
const typesOf = (scenes: ScriptScene[]) => scenes.flatMap((s) => s.shots!.map((sh) => sh.transitionIn!.type));

void test("one visible transition a chapter: the earliest stays, the rest become cuts", () => {
  const { scenes, report } = reviewEditPlan([scene(1, ["cut", "crashZoom", "cut"]), scene(2, ["dissolve", "cut", "fadeBlack"])]);
  assert.deepEqual(typesOf(scenes), ["cut", "crashZoom", "cut", "cut", "cut", "cut"]);
  assert.equal(report.changes.length, 2);
  // A new chapter (a `transition` scene) starts the count again.
  const next = reviewEditPlan([scene(1, ["crashZoom"]), scene(2, ["cut", "whipPan"], "transition")]);
  assert.deepEqual(typesOf(next.scenes), ["crashZoom", "cut", "whipPan"]);
});

void test("the same visible transition is never used twice in a row, and push-ins never on neighbouring shots", () => {
  const { scenes } = reviewEditPlan([scene(1, ["crashZoom"]), scene(2, ["crashZoom"], "transition"), scene(3, ["pushIn", "pushIn", "cut", "pushIn"])]);
  assert.deepEqual(typesOf(scenes), ["crashZoom", "cut", "pushIn", "cut", "cut", "pushIn"]);
});

void test("a match cut, cut on action, morph or whip pan with no link cannot be made: a cut", () => {
  const { scenes, report } = reviewEditPlan([scene(1, [["matchCut", ""], ["cutOnAction", "tay → tay"], ["morph", " "], ["whipPan", "trái → phải"]])]);
  assert.deepEqual(typesOf(scenes), ["cut", "cutOnAction", "cut", "whipPan"]);
  assert.equal(report.changes.length, 2);
});

void test("a plan that follows the rules is left exactly as it is, and the input is never changed", () => {
  const input = [scene(1, ["cut", "smashCut", "cutOnAction", "pushIn"]), scene(2, ["cut", "cut"])];
  const before = JSON.stringify(input);
  const { scenes, report } = reviewEditPlan(input);
  assert.equal(report.changes.length, 0);
  assert.equal(JSON.stringify(scenes), before);
  assert.equal(JSON.stringify(input), before);
});

void test("the skill's rules are read from its files, whole sections only, without the notes about the code", () => {
  const rules = editSkillRules();
  assert.ok(rules, "the editing skills (video-craft, audio-mix, capcut-editing) are in the repo");
  // (the plan reads video-craft §1, 2, 6 + capcut-editing §2 + audio-mix §7, 9, 10.)
  assert.ok(rules!.includes("## 2. Số chung của nhà"), "the house numbers are in");
  assert.ok(rules!.includes("## 6. Chuyển cảnh"), "how a transition is chosen is in");
  assert.ok(rules!.includes("## 7. Chọn âm thanh"), "how a sound is chosen is in");
  assert.ok(!rules!.includes("## 3. Bố cục"), "a section the plan doesn't read is not");
  assert.ok(!/\b20\d\d\b/.test(rules!), "no dated history");
  assert.deepEqual(sectionsOf("x\n## A\none\n## B\ntwo").map((s) => [s.heading, s.body.trim()]), [["## A", "one"], ["## B", "two"]]);
});
