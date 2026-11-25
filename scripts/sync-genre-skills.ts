/**
 * Syncs the genre skills kept in the repo (`.claude/skills/genre-<genre>/`: SKILL.md + script.md + edit.md
 * + reference files) into one user's skill library, so the app's AI uses the same text Claude Code reads.
 * Re-running updates the same skills (a snapshot of the old text is kept in their versions).
 *
 *   npx tsx scripts/sync-genre-skills.ts --email you@example.com [--dir .claude/skills]
 *
 * Uses SUNBEE_DATA_DIR like the app (default ./data). Best run with the app stopped.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { getDb } from "../server/services/db/client.js";
import { syncGenreFolder, type GenreFolderFile } from "../server/services/skills/genre-sync.js";

const arg = (flag: string) => {
  const at = process.argv.indexOf(flag);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const email = arg("--email");
const root = arg("--dir") ?? join(process.cwd(), ".claude", "skills");
if (!email) {
  console.error("Usage: npx tsx scripts/sync-genre-skills.ts --email <account email> [--dir .claude/skills]");
  process.exit(1);
}

const user = getDb().prepare("SELECT id, role FROM users WHERE lower(email) = lower(?)").get(email) as
  | { id: string; role: "admin" | "user" }
  | undefined;
if (!user) {
  console.error(`No account with email ${email}.`);
  process.exit(1);
}

const TEXT = /\.(md|markdown|txt|json|ya?ml|csv|tsv)$/i;
function textFiles(dir: string): GenreFolderFile[] {
  const out: GenreFolderFile[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (TEXT.test(name)) out.push({ path: relative(dir, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") });
    }
  };
  walk(dir);
  return out;
}

const folders = readdirSync(root).filter((name) => name.startsWith("genre-") && statSync(join(root, name)).isDirectory());
if (folders.length === 0) console.log(`No genre-* folders in ${root}.`);
let failed = false;
for (const folder of folders) {
  try {
    const result = syncGenreFolder({ id: user.id, role: user.role }, folder, textFiles(join(root, folder)));
    const names = (list: { name: string }[]) => list.map((s) => s.name).join(", ") || "—";
    console.log(`${folder}: genre ${result.genre}${result.format ? ` (${result.format})` : ""} · created ${names(result.created)} · updated ${names(result.updated)}`);
    for (const warning of result.warnings) console.log(`  ! ${warning}`);
  } catch (err) {
    failed = true;
    console.error(`${folder}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
process.exit(failed ? 1 : 0);
