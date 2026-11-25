// Genre skill sync: a folder becomes two skills (script + editing), a re-sync updates them in place.
// Runs against a throwaway data dir. Run: npx tsx --test server/services/skills/genre-sync.test.ts
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.SUNBEE_DATA_DIR = mkdtempSync(join(tmpdir(), "sunbee-genre-sync-"));
const { getDb } = await import("../db/client.js");
const { syncGenreFolder, genreOfSkillMd } = await import("./genre-sync.js");
const { listLinkedDocuments } = await import("../db/documents-repo.js");
const { listSkillVersions } = await import("../../modules/training/repo.js");
const { listTemplates } = await import("../db/style-templates-repo.js");

const userId = "u-genre-sync";
getDb()
  .prepare("INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'user', ?)")
  .run(userId, "genre@test.local", "Genre", "x", new Date().toISOString());
const caller = { id: userId, role: "user" as const };

const skillMd = (genre: string, format = "any") =>
  `---\nname: genre-comedy\ndescription: Hài hước cho video giải thích\nsunbee-genre: ${genre}\nsunbee-format: ${format}\n---\n\n# Hài hước\n`;

void test("a SKILL.md names its genre", () => {
  assert.equal(genreOfSkillMd(skillMd("comedy")), "comedy");
  assert.equal(genreOfSkillMd("---\nname: x\n---\nbody"), null);
});

void test("first sync creates the script and editing skills, tagged with the genre", () => {
  const result = syncGenreFolder(caller, "genre-comedy", [
    { path: "SKILL.md", text: skillMd("comedy") },
    { path: "script.md", text: "Viết câu chốt ngắn." },
    { path: "edit.md", text: "Giữ mặt phản ứng 12 frame." },
    { path: "references/hooks.md", text: "Mẫu hook." },
  ]);
  assert.equal(result.created.length, 2);
  assert.equal(result.updated.length, 0);
  const script = result.created.find((s) => s.type === "script")!;
  const edit = result.created.find((s) => s.type === "editing")!;
  assert.equal(script.instructions, "Viết câu chốt ngắn.");
  assert.equal(script.videoGenre, "comedy");
  assert.equal(script.videoFormat, undefined);
  assert.equal(script.sourceKey, "genre-comedy#script");
  assert.equal(edit.editingStyle, "Giữ mặt phản ứng 12 frame.");
  assert.equal(edit.sourceKey, "genre-comedy#edit");
  assert.deepEqual(
    listLinkedDocuments("skill", script.id).map((d) => d.title),
    ["genre-comedy/references/hooks.md"],
  );
});

void test("a re-sync updates the same skills, snapshots the old text, replaces the synced documents", () => {
  const before = listTemplates(userId, false);
  const result = syncGenreFolder(caller, "genre-comedy", [
    { path: "SKILL.md", text: skillMd("comedy", "image") },
    { path: "script.md", text: "Viết câu chốt ngắn hơn." },
    { path: "edit.md", text: "Giữ mặt phản ứng 15 frame." },
    { path: "references/hooks-v2.md", text: "Mẫu hook mới." },
  ]);
  assert.equal(result.created.length, 0);
  assert.equal(result.updated.length, 2);
  const after = listTemplates(userId, false);
  assert.equal(after.length, before.length, "no copies");
  const script = result.updated.find((s) => s.type === "script")!;
  assert.ok(before.some((s) => s.id === script.id), "same id");
  assert.equal(script.instructions, "Viết câu chốt ngắn hơn.");
  assert.equal(script.videoFormat, "image");
  const versions = listSkillVersions(script.id);
  assert.equal(versions.length, 1);
  assert.equal(versions[0]!.snapshot.instructions, "Viết câu chốt ngắn.");
  assert.deepEqual(
    listLinkedDocuments("skill", script.id).map((d) => d.title),
    ["genre-comedy/references/hooks-v2.md"],
  );
});

void test("a folder without a valid genre is refused", () => {
  assert.throws(() => syncGenreFolder(caller, "genre-x", [{ path: "SKILL.md", text: skillMd("horror") }, { path: "script.md", text: "x" }]));
  assert.throws(() => syncGenreFolder(caller, "genre-x", [{ path: "SKILL.md", text: skillMd("comedy") }]));
});
