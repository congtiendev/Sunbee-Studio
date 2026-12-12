/**
 * Freezes what each AI step of an image video reads — its rule sections and the exact text it is given — into
 * `server/modules/script/rules-before-split.json`. Run it once BEFORE moving rule lines between skills:
 * `skill-split.test.ts` then proves every step still reads the same lines, word for word, and `editSkillRules` keeps
 * giving the old text (the rules text is part of the AI caches' keys) while the lines are the same.
 *
 *   npx tsx scripts/snapshot-skill-sections.ts
 */
import { writeFileSync } from "node:fs";
import { BEFORE_SPLIT_FILE, CODE_ONLY_KINDS, editSkillRules, readSections, WANTED, type RulesKind } from "../server/modules/script/edit-skill-rules.js";

const frozen = Object.fromEntries(
  (Object.keys(WANTED) as RulesKind[])
    .filter((kind) => !CODE_ONLY_KINDS.has(kind))
    .map((kind) => {
      const text = editSkillRules(kind);
      const sections = readSections(kind, "image");
      if (!text || sections.length === 0) throw new Error(`${kind}: không đọc được mục luật nào — thiếu .claude/skills?`);
      return [kind, { text, sections }];
    }),
);
writeFileSync(BEFORE_SPLIT_FILE, `${JSON.stringify(frozen, null, 2)}\n`);
console.log(`ok ${BEFORE_SPLIT_FILE}: ${Object.entries(frozen).map(([k, v]) => `${k} ${v.sections.length}`).join(", ")}`);
