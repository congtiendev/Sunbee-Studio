import assert from "node:assert/strict";
import { test } from "node:test";
import { answerProblems } from "../../../services/ai/answer-checks.js";
import { composeProblems, HOUSE_RULES, RULE_CODES, type ComposeCheck, type ComposedLayer } from "./compose-shot.js";

const shots: ComposeCheck["shots"] = [
  { id: "3/1", thumbnailImage: 0, layers: [{ id: "p", kind: "sprite" }, { id: "blush", kind: "picture" }, { id: "lbl", kind: "text" }] },
  { id: "3/2", layers: [{ id: "ring", kind: "picture" }] },
  { id: "2/1", decided: true, layers: [{ id: "old", kind: "picture" }] },
];

const layer = (id: string, more: Partial<ComposedLayer> = {}): ComposedLayer => ({
  id,
  seenInThumbnail: "found",
  left: 0.3,
  top: 0.2,
  width: 0.3,
  height: 0.5,
  facing: "none",
  framing: "none",
  relation: "none",
  host: "",
  ruleRefs: ["B1"],
  ...more,
});

const good = [
  layer("p", { framing: "bust", facing: "right", ruleRefs: ["THUMB"] }),
  layer("blush", { relation: "faceMarkOf", host: "p" }),
  layer("lbl", { relation: "labelOf", host: "blush", seenInThumbnail: "not-found" }),
  layer("ring", { seenInThumbnail: "no-thumbnail" }),
];

void test("an answer with every layer, fitting thumbnail answers and relations inside the shot is taken", () => {
  assert.deepEqual(composeProblems({ shots }, { layers: good }), []);
});

void test("a missing layer is refused; a shot already laid out is not asked", () => {
  const problems = composeProblems({ shots }, { layers: good.filter((l) => l.id !== "ring") });
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /thiếu 1 lớp: ring/);
});

void test("the thumbnail answer has to fit the shot (the anti-skim field)", () => {
  const skimmed = good.map((l) => ({ ...l, seenInThumbnail: "no-thumbnail" as const }));
  const problems = composeProblems({ shots }, { layers: skimmed });
  assert.equal(problems.filter((p) => p.includes("CÓ ảnh cảnh mẫu")).length, 3);
  const guessed = good.map((l) => (l.id === "ring" ? { ...l, seenInThumbnail: "found" as const } : l));
  assert.match(composeProblems({ shots }, { layers: guessed }).join(), /không có ảnh cảnh mẫu/);
});

void test("a relation names another layer of the same shot, of the right kind", () => {
  const outside = good.map((l) => (l.id === "blush" ? { ...l, host: "ring" } : l));
  assert.match(composeProblems({ shots }, { layers: outside }).join(), /không phải một lớp khác của shot 3\/1/);
  const wordsHeld = good.map((l) => (l.id === "lbl" ? { ...l, relation: "heldBy" as const, host: "p" } : l));
  assert.match(composeProblems({ shots }, { layers: wordsHeld }).join(), /chữ chỉ có thể là labelOf/);
});

void test("every layer cites at least one rule code; the codes cover every house rule", () => {
  const bare = good.map((l) => (l.id === "p" ? { ...l, ruleRefs: [] } : l));
  assert.match(composeProblems({ shots }, { layers: bare }).join(), /thiếu ruleRefs/);
  assert.ok(HOUSE_RULES.length >= 15, `luật nhà: ${HOUSE_RULES.length}`);
  assert.ok(HOUSE_RULES.every((r) => r.text.length > 20 && !r.text.includes("\n- ")));
  assert.ok(RULE_CODES.includes("THUMB") && RULE_CODES.includes(`B${HOUSE_RULES.length}`));
});

void test("a queued answer is checked at submit by the registered check", () => {
  assert.match(
    answerProblems({ kind: "editPlan.composeShot", data: { shots } }, { layers: good.slice(0, 2) }).join(),
    /thiếu 2 lớp/,
  );
  assert.deepEqual(answerProblems({ kind: "editPlan.composeShot", data: { shots } }, { layers: good }), []);
  assert.deepEqual(answerProblems({ kind: "unknown", data: null }, {}), []);
});
