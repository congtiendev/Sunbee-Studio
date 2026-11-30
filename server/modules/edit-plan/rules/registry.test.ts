// Run: npx tsx --test server/modules/edit-plan/rules/registry.test.ts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { declaredAfter, LEDGER_STEPS, RULES, RULE_BY_ID, type RuleSpec } from "./registry.js";

const builder = readFileSync(join(import.meta.dirname, "..", "build-timeline.ts"), "utf8");

/** Every rule the builder reports as having fixed something on its own, and every step its ledger is marked with. */
function rulesUsedByBuilder(): Set<string> {
  const used = new Set<string>();
  for (const m of builder.matchAll(/fixedHere\(\s*"([A-Z_0-9]+)"/g)) used.add(m[1]!);
  for (const m of builder.matchAll(/diag\(\{([\s\S]{0,900}?)\}\)/g)) {
    const id = /ruleId:\s*"([A-Z_0-9]+)"/.exec(m[1]!);
    if (id && /autoFixed:\s*true/.test(m[1]!)) used.add(id[1]!);
  }
  for (const m of builder.matchAll(/ledger\.mark\("([^"]+)"\)/g)) if (!LEDGER_STEPS.has(m[1]!)) used.add(m[1]!);
  return used;
}

void test("every rule that changes the build on its own is in the registry", () => {
  const missing = [...rulesUsedByBuilder()].filter((id) => !RULE_BY_ID.has(id));
  assert.deepEqual(missing, [], `chưa đăng ký: ${missing.join(", ")}`);
});

void test("rule ids are unique and every 'after' names a registered rule of the same stage", () => {
  assert.equal(RULE_BY_ID.size, RULES.length, "mã luật trùng");
  for (const spec of RULES)
    for (const earlier of spec.after ?? []) {
      const other = RULE_BY_ID.get(earlier);
      assert.ok(other, `${spec.id} after ${earlier}: chưa đăng ký`);
      assert.equal(other.stage, spec.stage, `${spec.id} after ${earlier}: khác giai đoạn`);
    }
});

const overlapTargets = (a: RuleSpec, b: RuleSpec) =>
  a.appliesTo.includes("any") || b.appliesTo.includes("any") || a.appliesTo.some((t) => b.appliesTo.includes(t));

void test("no two rules of a stage change the same thing of the same layers without a declared order", () => {
  const unordered: string[] = [];
  for (const [i, a] of RULES.entries())
    for (const b of RULES.slice(i + 1)) {
      if (a.stage !== b.stage || !overlapTargets(a, b)) continue;
      const shared = a.writes.filter((w) => b.writes.includes(w));
      if (shared.length === 0) continue;
      if (declaredAfter(a.id, b.id) || declaredAfter(b.id, a.id)) continue;
      if (a.legacyConflict || b.legacyConflict) continue;
      unordered.push(`${a.id} ↔ ${b.id} (${shared.join(", ")})`);
    }
  assert.deepEqual(unordered, [], `hai luật cùng ghi mà không khai thứ tự:\n${unordered.join("\n")}`);
});

void test("no fight left from before (giai đoạn 4 took them all out)", () => {
  const legacy = RULES.filter((spec) => spec.legacyConflict).map((spec) => spec.id);
  // A new fight is declared (`after`) or fixed, never tolerated.
  assert.deepEqual(legacy, [], `luật va nhau còn lại: ${legacy.join(", ")}`);
});
