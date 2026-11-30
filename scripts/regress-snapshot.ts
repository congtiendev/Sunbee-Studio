// A frozen copy of Sunbee's data for regression builds (plan "tối ưu quy trình", giai đoạn 0, 28/11/2026): the database
// (an online SQLite backup, safe while the app runs), the uploaded files and the caches (AI answers, cut sprites), into
// data/scratch/regress-data/ — or the folder given. A build there with SUNBEE_AI_OFFLINE=1 reads only what was cached,
// so it costs nothing and never touches the real data.
//
//   npx tsx scripts/regress-snapshot.ts [--out data/scratch/regress-data]
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import Database from "better-sqlite3";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const source = resolve("data");
const out = resolve(arg("out") ?? "data/scratch/regress-data");
if (!out.includes(`${join("data", "scratch")}`)) throw new Error("The snapshot goes under data/scratch only.");
mkdirSync(out, { recursive: true });

// 1. The database, by SQLite's own backup (a plain copy of a database in use can be torn).
const started = Date.now();
await new Database(join(source, "sunbee.db"), { readonly: true }).backup(join(out, "sunbee.db"));
console.log("database copied");

// 2. Settings and the key that opens the stored secrets.
for (const file of ["settings.json", "local.key"]) if (existsSync(join(source, file))) copyFileSync(join(source, file), join(out, file));

// 3. Files and caches, mirrored (only what changed is copied again). robocopy exits 0–7 when it worked.
for (const dir of ["files", "cache", "system-sounds"]) {
  if (!existsSync(join(source, dir))) continue;
  const run = spawnSync("robocopy", [join(source, dir), join(out, dir), "/MIR", "/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/R:1", "/W:1", "/MT:8"], { stdio: "inherit" });
  if ((run.status ?? 16) >= 8) throw new Error(`robocopy ${dir} failed (${run.status})`);
  console.log(`${dir} mirrored`);
}
// 4. The skills the cached AI answers were made with (a regression reads these, not the repo's newer ones).
{
  const run = spawnSync("robocopy", [resolve(".claude", "skills"), join(out, "skills"), "/MIR", "/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/R:1", "/W:1"], { stdio: "inherit" });
  if ((run.status ?? 16) >= 8) throw new Error(`robocopy skills failed (${run.status})`);
  console.log("skills mirrored");
}
console.log(`snapshot ready in ${out} (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(0);
