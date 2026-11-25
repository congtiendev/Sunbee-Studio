import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// The library lives under the data dir: a scratch one, never the real data/.
const scratch = mkdtempSync(join(tmpdir(), "sunbee-sounds-"));
process.env.SUNBEE_DATA_DIR = scratch;
mkdirSync(join(scratch, "system-sounds"), { recursive: true });
writeFileSync(
  join(scratch, "system-sounds", "catalog.json"),
  JSON.stringify({ license: "test", categories: [{ id: "ui", title: "UI", description: "", count: 0 }], sounds: [] }),
);

const { addSystemSound, deleteSystemSound, getSystemSoundLibrary, renameSystemSound, findSystemSound } = await import("./system-catalog.js");

function tone(): Buffer {
  const file = join(scratch, "tone.wav");
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.5", file]);
  assert.equal(run.status, 0, "ffmpeg makes a test tone");
  return readFileSync(file);
}

test("upload, rename and delete a system sound", async () => {
  const data = tone();
  const added = await addSystemSound({ category: "ui", name: "Ting ting", filename: "ting.wav", data, measure: async () => 0.5 });
  assert.equal(added.id, "ui:ting-ting");
  assert.equal(getSystemSoundLibrary().categories[0]!.count, 1);

  // The same name again gets its own id and file.
  const again = await addSystemSound({ category: "ui", name: "Ting ting", filename: "ting.wav", data, measure: async () => 0.5 });
  assert.equal(again.id, "ui:ting-ting-2");

  const renamed = renameSystemSound(added.id, "  Chuông   nhỏ ");
  assert.equal(renamed.name, "Chuông nhỏ");
  assert.equal(renamed.id, added.id, "the id stays so edits pointing at it keep working");

  const file = findSystemSound(added.id)!.file;
  assert.ok(existsSync(join(scratch, "system-sounds", file)));
  deleteSystemSound(added.id);
  assert.equal(findSystemSound(added.id), null);
  assert.ok(!existsSync(join(scratch, "system-sounds", file)));
  assert.equal(getSystemSoundLibrary().categories[0]!.count, 1);
});

test("refuses what isn't audio, an unknown category and a file that can't be read", async () => {
  const data = tone();
  await assert.rejects(addSystemSound({ category: "ui", name: "x", filename: "x.txt", data, measure: async () => 1 }), /file âm thanh/);
  await assert.rejects(addSystemSound({ category: "nope", name: "x", filename: "x.wav", data, measure: async () => 1 }), /không tồn tại/);
  const before = getSystemSoundLibrary().sounds.length;
  await assert.rejects(addSystemSound({ category: "ui", name: "broken", filename: "broken.wav", data, measure: async () => undefined }), /Không đọc được/);
  assert.equal(getSystemSoundLibrary().sounds.length, before);
  assert.throws(() => renameSystemSound("ui:ting-ting-2", "   "), /không được để trống/);
});
