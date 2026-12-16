import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BEFORE_SPLIT_FILE, CODE_ONLY_KINDS, editSkillRules, linesBySection, readSections, WANTED, type RulesKind, type Section } from "./edit-skill-rules.js";

/**
 * The rulebook split (capcut-editing → video-craft + audio-mix + capcut-editing, plan 2026-12-08-code-video-format,
 * giai đoạn A): an image video must read exactly the rule lines it read before. `rules-before-split.json` is what each
 * step read before the split (`scripts/snapshot-skill-sections.ts`). Lines are compared per section number, sorted, so a
 * line may move to another skill and a section may be split in two — but no line may be lost, added or changed.
 */

const frozen = JSON.parse(readFileSync(BEFORE_SPLIT_FILE, "utf8")) as Record<RulesKind, { text: string; sections: Section[] }>;
/** Steps that came after the split: nothing to compare them with. */
const ADDED_SINCE = new Set<RulesKind>(["faces"]);
/** An image video's steps (the code video's own steps came after the split). */
const KINDS = (Object.keys(WANTED) as RulesKind[]).filter((k) => !CODE_ONLY_KINDS.has(k) && !ADDED_SINCE.has(k));

void test("every step of an image video reads the same rule lines, word for word, after the split", () => {
  for (const kind of KINDS) assert.deepEqual(linesBySection(readSections(kind, "image")), linesBySection(frozen[kind].sections), kind);
});

void test("while its lines are the same, a step is given the very text it had before (AI caches stay valid)", () => {
  for (const kind of KINDS) assert.equal(editSkillRules(kind), frozen[kind].text, kind);
});
