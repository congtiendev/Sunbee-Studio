import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RULES } from "../edit-plan/rules/registry.js";
import { editSkillRules, sectionsOf, SKILLS_DIR, WANTED, type RulesKind } from "./edit-skill-rules.js";

/**
 * The skills the app's AI reads stay short and in step with the code (plan "tối ưu quy trình", giai đoạn 8, 29/11/2026):
 * 258 KB of skills, 15–73k characters per step, half of it dated stories — each step now reads a short `rules.md`.
 */

const KINDS = Object.keys(WANTED) as RulesKind[];
/** What one step may read (the reviewer looks at everything, so it reads more). */
const LIMIT: Partial<Record<RulesKind, number>> = { review: 22_000 };
const DEFAULT_LIMIT = 12_500;

const rulesFile = (skill: string) => join(SKILLS_DIR(), skill, "rules.md");
const skills = [...new Set(KINDS.flatMap((k) => WANTED[k].map((w) => w.skill)))];
const ready = skills.every((skill) => existsSync(rulesFile(skill)));

void test("every skill the app reads has its rules.md", () => {
  assert.deepEqual(skills.filter((skill) => !existsSync(rulesFile(skill))), []);
});

void test("each step reads a short rulebook, and every section it asks for is there", { skip: !ready }, () => {
  for (const kind of KINDS) {
    const text = editSkillRules(kind);
    assert.ok(text, `${kind}: không đọc được luật`);
    const limit = LIMIT[kind] ?? DEFAULT_LIMIT;
    assert.ok(text.length <= limit, `${kind}: ${text.length} ký tự > ${limit}`);
    for (const w of WANTED[kind]) {
      const numbers = /\(\?:([\d|]+)\)/.exec(w.heading.source)![1]!.split("|");
      const headings = sectionsOf(readFileSync(rulesFile(w.skill), "utf8")).map((s) => s.heading);
      for (const n of numbers)
        assert.ok(
          headings.some((h) => h.startsWith(`## ${n}.`)),
          `${kind}: ${w.skill}/rules.md thiếu mục ## ${n}.`,
        );
    }
  }
});

void test("rules.md holds rules only: no dates, versions or stories", { skip: !ready }, () => {
  for (const skill of skills) {
    const text = readFileSync(rulesFile(skill), "utf8");
    const found = [
      ...(text.match(/\b20\d\d\b/g) ?? []),
      ...(text.match(/\bV\d{1,3}\b/g) ?? []),
      ...(text.match(/\b(?:1[3-9]|2\d|3[01])\/(?:1[0-2]|0?[1-9])\b/g) ?? []),
    ];
    assert.deepEqual(found, [], `${skill}/rules.md có ngày tháng / tên phiên bản: ${found.join(", ")}`);
    const unnumbered = sectionsOf(text).filter((s) => !/^## \d+\. /.test(s.heading));
    assert.deepEqual(unnumbered.map((s) => s.heading), [], `${skill}/rules.md có mục không đánh số`);
  }
});

void test("the builder's rule codes and the rulebook's agree both ways", { skip: !ready }, () => {
  const codes = new Set(RULES.map((r) => r.id).filter((id) => /^[A-Z][A-Z0-9_]+$/.test(id)));
  const text = readFileSync(rulesFile("capcut-editing"), "utf8");
  const cited = new Set([...text.matchAll(/\[([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\]/g)].map((m) => m[1]!));
  assert.deepEqual(
    [...codes].filter((id) => !cited.has(id)),
    [],
    "luật của bộ dựng chưa có trong capcut-editing/rules.md",
  );
  for (const skill of skills) {
    const other = readFileSync(rulesFile(skill), "utf8");
    const unknown = [...other.matchAll(/\[([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\]/g)].map((m) => m[1]!).filter((id) => !codes.has(id));
    assert.deepEqual(unknown, [], `${skill}/rules.md dẫn mã không có trong sổ đăng ký`);
  }
});
