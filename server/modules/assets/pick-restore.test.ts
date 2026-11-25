// Run: npx tsx --test server/modules/assets/pick-restore.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AssetCandidate, ScriptScene } from "../../../shared/types.js";

// A scratch data dir: never the real data/.
const dir = mkdtempSync(join(tmpdir(), "sunbee-backups-"));
process.env.SUNBEE_DATA_DIR = dir;
const { getDb } = await import("../../services/db/client.js");
const { listSceneResources, rollbackSelectionBatch, setSceneResource } =
  await import("./repo.js");
const {
  cleanOlderFullBackups,
  createPickBackup,
  listPickBackups,
  olderFullBackups,
} = await import("../../services/db/pick-backups.js");
const { diffPicksAgainstBackup, restorePicksFromBackup } =
  await import("./pick-restore.js");
getDb().pragma("foreign_keys = OFF");

const pick = (id: string): AssetCandidate => ({
  sourceKey: "library",
  externalId: id,
  mediaType: "image",
  title: id,
  url: `/api/files/${id}`,
});
const set = (assetId: string, id: string) =>
  setSceneResource("u1", {
    videoId: "v1",
    assetId,
    assetDescription: `d-${assetId}`,
    candidate: pick(id),
  });
const urlOf = (assetId: string) =>
  listSceneResources("v1").find((r) => r.assetId === assetId)?.candidate.url;
const scenes = [
  {
    index: 1,
    requiredAssets: [
      {
        id: "a1",
        type: "image",
        description: "ảnh một",
        layer: "scene",
        shot: 1,
      },
    ],
  },
  {
    index: 2,
    requiredAssets: [
      {
        id: "a2",
        type: "image",
        description: "ảnh hai",
        layer: "scene",
        shot: 1,
      },
    ],
  },
] as unknown as ScriptScene[];

void test("a backup of the picks shows what changed since, and a restore puts the chosen ones back (and can be undone)", () => {
  set("a1", "old1");
  set("a2", "old2");
  const backup = createPickBackup("manual");
  assert.equal(backup.kind, "picks");
  set("a1", "wrong1"); // an import replaced it
  set("a3", "gone"); // a pick for an asset no longer in the scenes is never offered
  const items = diffPicksAgainstBackup("v1", backup.name, scenes)!;
  assert.deepEqual(
    items.map((i) => [i.assetId, i.currentUrl, i.backupUrl]),
    [["a1", "/api/files/wrong1", "/api/files/old1"]],
  );
  const done = restorePicksFromBackup(
    "u1",
    "v1",
    backup.name,
    ["a1", "a2"],
    scenes,
  )!;
  assert.equal(done.restored, 1);
  assert.equal(urlOf("a1"), "/api/files/old1");
  // The restore is a batch: rolled back, the wrong picture is there again.
  rollbackSelectionBatch("u1", "v1", done.batchId);
  assert.equal(urlOf("a1"), "/api/files/wrong1");
});

void test("a name that is not one of the listed backups is refused", () => {
  assert.equal(diffPicksAgainstBackup("v1", "../../sunbee.db", scenes), null);
  assert.equal(
    diffPicksAgainstBackup("v1", "picks-1-nothing.db", scenes),
    null,
  );
});

void test("the app keeps only the newest 3 backups it made and deletes older ones", async () => {
  for (let i = 0; i < 5; i++) {
    createPickBackup(`n${i}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const own = readdirSync(join(dir, "backups")).filter((f) =>
    f.startsWith("picks-"),
  );
  assert.equal(own.length, 3);
  assert.deepEqual(
    listPickBackups().map((b) => b.label),
    ["n4", "n3", "n2"],
  );
});

void test("old full copies beyond the newest 3 are counted, and only deleted on request", () => {
  for (const [i, name] of [
    "sunbee.before-a.1.db",
    "sunbee.before-b.2.db",
  ].entries()) {
    writeFileSync(join(dir, name), "x".repeat(1000));
    const old = new Date(Date.now() - (10 + i) * 24 * 3600 * 1000);
    utimesSync(join(dir, name), old, old);
  }
  const older = olderFullBackups();
  assert.equal(older.count, 2);
  assert.equal(older.sizeBytes, 2000);
  assert.ok(existsSync(join(dir, "sunbee.before-a.1.db")));
  const freed = cleanOlderFullBackups();
  assert.equal(freed.deleted, 2);
  assert.equal(existsSync(join(dir, "sunbee.before-a.1.db")), false);
  assert.equal(olderFullBackups().count, 0);
});

void test("cleanup", () => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});
