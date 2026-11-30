// Run: npx tsx --test server/modules/edit-plan/quality-score.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { EditPlanDiagnostic, EditPlanResponse } from "../../../shared/edit-plan.js";
import { handoverBlockers, scoreOf } from "./quality-score.js";

const d = (ruleId: string, owner: EditPlanDiagnostic["owner"], severity: EditPlanDiagnostic["severity"], extra: Partial<EditPlanDiagnostic> = {}) =>
  ({ ruleId, owner, severity, message: ruleId, autoFixed: false, ...extra }) as EditPlanDiagnostic;
const planOf = (diagnostics: EditPlanDiagnostic[]) => ({ diagnostics, builtAt: "2026-11-29T10:00:00Z" }) as unknown as EditPlanResponse;

void test("a build is scored by open faults per step, edit errors, rules fighting and golden shots", () => {
  const score = scoreOf(
    planOf([
      d("AST_X", "asset", "warning"),
      d("AST_Y", "image-prompt", "error"),
      d("PLAN", "scene-prompt", "warning"),
      d("LAY_Z", "builder", "error"),
      d("LAY_FIXED", "builder", "info", { autoFixed: true }),
      d("QA_RULE_CONFLICT", "builder", "info"),
      d("QA_GOLDEN_SCORE", "builder", "warning", { message: "Khớp khung chuẩn: 5/7 shot — 2 shot lệch" }),
    ]),
    58,
  );
  assert.deepEqual(score.openByStep, { script: 0, shots: 1, picture: 2, edit: 2 });
  assert.equal(score.editErrors, 1);
  assert.equal(score.ruleConflicts, 1);
  assert.equal(score.autoFixes, 1);
  assert.deepEqual(score.golden, { matching: 5, total: 7 });
});

void test("the gate stops a worse build, an edit error and an undeclared fight; a clean better build passes", () => {
  const base = scoreOf(planOf([]), 58);
  assert.deepEqual(handoverBlockers(base), []);
  const before = { ...base, golden: { matching: 6, total: 7 } };
  const worse = { ...base, golden: { matching: 5, total: 7 }, editErrors: 1, undeclaredConflicts: 2 };
  assert.equal(handoverBlockers(worse, before).length, 3);
  assert.deepEqual(handoverBlockers({ ...base, golden: { matching: 7, total: 7 } }, before), []);
});
