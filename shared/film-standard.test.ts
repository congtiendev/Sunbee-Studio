// Run: npx tsx --test shared/film-standard.test.ts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FILM_CRITERIA, FILM_STANDARD, filmFaultsOf, filmScore } from "./film-standard.js";

/** Every .ts file under a folder (tests left out). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

void test("every code of the table is one the builder really reports", () => {
  const code = sources(join(import.meta.dirname, "..", "server", "modules", "edit-plan"))
    .map((path) => readFileSync(path, "utf8"))
    .join("\n");
  const missing = FILM_STANDARD.flatMap((spec) => spec.codes.map((c) => c.code)).filter((id) => !code.includes(`"${id}"`));
  assert.deepEqual(missing, [], `mã không còn trong bộ dựng: ${missing.join(", ")}`);
  assert.deepEqual(FILM_STANDARD.map((s) => s.key), [...FILM_CRITERIA]);
});

void test("only open faults count; a silent hold counts as sound, a missing ambience does not", () => {
  const faults = filmFaultsOf([
    { ruleId: "MOT_HELD_STILL", severity: "warning", message: "" },
    { ruleId: "MOT_HELD_STILL", severity: "warning", message: "", autoFixed: true },
    { ruleId: "MOT_STILL_SHOT", severity: "info", message: "" },
    { ruleId: "AUD_LIBRARY_GAP", severity: "warning", message: "Nhịp giữ phản ứng chưa có âm hợp…" },
    { ruleId: "AUD_LIBRARY_GAP", severity: "warning", message: "Thư viện chưa có âm nền hợp cho cảnh 2" },
  ]);
  assert.equal(faults.alive, 1);
  assert.equal(faults.pace, 0);
  assert.equal(faults.sound, 1);
  const table = filmScore(faults, { frame: 2 });
  assert.deepEqual(
    table.filter((r) => !r.pass).map((r) => r.key),
    ["alive", "frame", "sound"],
  );
});
