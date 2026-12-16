// Gathers what a new machine can't install by itself: the code, and Sunbee's voices, skills and sounds.
// Videos, projects and caches stay behind. Only copies; data/ is never changed. See docs/chuyen-may.md.
//
//   node scripts/export-for-new-machine.mjs [--out D:/Projects/sunbee-chuyen] [--with-settings]
//
// --with-settings also takes data/settings.json and data/local.key (the API keys).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";

const root = resolve(import.meta.dirname, "..");
const data = join(root, "data");
const at = process.argv.indexOf("--out");
const out = resolve(at > 0 ? process.argv[at + 1] : join(root, "..", "sunbee-chuyen"));
if (existsSync(out) && readdirSync(out).length) {
  console.error(`${out} already holds files: give an empty folder (--out).`);
  process.exit(1);
}
const app = join(out, basename(root));
mkdirSync(join(app, "data"), { recursive: true });

const missing = [];
const copy = (from, to, filter) => {
  if (!existsSync(from)) return missing.push(from);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true, filter });
};

// 1. The code: git's files (tracked, and new ones not ignored), its history, and .env.
const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
for (const file of listed.toString("utf8").split("\0")) {
  // A file deleted but not committed is still listed.
  if (file && existsSync(join(root, file))) copy(join(root, file), join(app, file));
}
copy(join(root, ".git"), join(app, ".git"));
if (existsSync(join(root, ".env"))) copy(join(root, ".env"), join(app, ".env"));
console.log("code ok");

// 2. The database, holding only the accounts, voices and skills. A backup is consistent even while Sunbee runs.
const KEEP = new Set([
  "schema_migrations",
  "users",
  "voice_profiles",
  "voice_favorites",
  "style_templates",
  "skill_versions",
  "documents",
  "document_links",
  "prompt_overrides",
  "prompt_lesson_versions",
  "training_digests",
  "training_images",
]);
const dbFile = join(app, "data", "sunbee.db");
const source = new Database(join(data, "sunbee.db"), { readonly: true, fileMustExist: true });
await source.backup(dbFile);
source.close();

const db = new Database(dbFile);
db.pragma("foreign_keys = OFF");
db.pragma("journal_mode = DELETE");
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").pluck().all();
for (const table of tables) if (!KEEP.has(table) && table !== "files") db.prepare(`DELETE FROM "${String(table)}"`).run();
db.prepare("DELETE FROM document_links WHERE target_type = 'project'").run();

// 3. Of the stored files, only those a kept row names (a skill's pictures and attachments, documents, voice samples).
const named = new Set();
for (const table of KEEP) {
  for (const row of db.prepare(`SELECT * FROM "${table}"`).all()) {
    for (const value of Object.values(row)) {
      if (typeof value !== "string") continue;
      for (const id of value.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) ?? []) named.add(id);
    }
  }
}
const drop = db.prepare("DELETE FROM files WHERE id = ?");
const kept = [];
for (const file of db.prepare("SELECT id, path FROM files").all()) {
  if (named.has(file.id)) kept.push(file.path);
  else drop.run(file.id);
}
db.exec("VACUUM");
const counts = ["users", "voice_profiles", "style_templates", "documents", "files"].map(
  (t) => `${t} ${String(db.prepare(`SELECT COUNT(*) FROM "${t}"`).pluck().get())}`,
);
const broken = db.pragma("foreign_key_check");
db.close();
for (const path of kept) copy(join(data, "files", path), join(app, "data", "files", path));
console.log(`database ok: ${counts.join(", ")}`);
if (broken.length) console.log(`warning: ${broken.length} rows point at something left behind`, broken.slice(0, 5));

// 4. The sound library (effects, ambience, music) and the Vietnamese text fonts the app draws with.
copy(join(data, "system-sounds"), join(app, "data", "system-sounds"));
copy(join(data, "cache", "cover-fonts"), join(app, "data", "cache", "cover-fonts"));
const features = join(data, "cache", "sound-features.json");
if (existsSync(features)) copy(features, join(app, "data", "cache", "sound-features.json"));
if (process.argv.includes("--with-settings")) {
  for (const name of ["settings.json", "local.key"]) copy(join(data, name), join(app, "data", name));
}
console.log("sounds and fonts ok");

// 5. Outside the project: Claude's notes on it, and the capcut-eyes tool (it has no git).
const project = String(root).replace(/[:\\/]/g, "-");
copy(join(homedir(), ".claude", "projects", project, "memory"), join(out, "claude-memory"));
const tool = join(root, "..", "capcut-mcp");
if (existsSync(tool)) copy(tool, join(out, "capcut-mcp"), (path) => basename(path) !== "node_modules");

if (missing.length) console.log(`not found, so not copied:\n  ${missing.join("\n  ")}`);
console.log(`Done: ${out}`);
