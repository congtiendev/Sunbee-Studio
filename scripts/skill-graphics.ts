// Replaces an image skill's graphics style (`graphicsStyle`) with the text of a file, the way training saves a skill:
// the skill as it was is kept as a version first (when it has none), the new text is saved as the next version — so
// AI training's version list shows both and can restore the old one.
//
//   npx tsx scripts/skill-graphics.ts --skill <id>                                   print it (only reads)
//   npx tsx scripts/skill-graphics.ts --skill <id> --from <file.txt> --note "<why>"  replace it
import { readFileSync } from "node:fs";
import { getTemplateById, updateTemplate } from "../server/services/db/style-templates-repo.js";
import { getDb } from "../server/services/db/client.js";
import { snapshotOf } from "../server/modules/training/guide.js";
import { countSkillVersions, insertSkillVersion } from "../server/modules/training/repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const skillId = arg("skill");
if (!skillId) throw new Error('usage: skill-graphics.ts --skill <id> [--from <file> --note "<why>"]');
const owner = (getDb().prepare("SELECT user_id FROM style_templates WHERE id = ?").get(skillId) as { user_id: string } | undefined)?.user_id;
const skill = owner ? getTemplateById(owner, false, skillId) : null;
if (!owner || !skill) throw new Error("skill not found");
if (skill.type !== "image") throw new Error(`not an image skill (${skill.type})`);

const from = arg("from");
if (!from) {
  console.log(skill.graphicsStyle ?? "");
} else {
  const text = readFileSync(from, "utf8").replace(/\r\n/g, "\n").trim();
  if (!text) throw new Error("empty text");
  if (countSkillVersions(skill.id) === 0)
    insertSkillVersion({ skillId: skill.id, userId: owner, kind: "snapshot", note: "Bản trước khi sửa tay", snapshot: snapshotOf(skill) });
  const next = updateTemplate(owner, false, skill.id, { graphicsStyle: text });
  if (!next) throw new Error("not saved");
  const version = insertSkillVersion({ skillId: next.id, userId: owner, kind: "snapshot", note: arg("note") ?? "Sửa phong cách đồ hoạ", snapshot: snapshotOf(next) });
  console.log(`saved "${next.name}" as version ${version.version} (${text.length} chars)`);
}
