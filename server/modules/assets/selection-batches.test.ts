// Run: npx tsx --test server/modules/assets/selection-batches.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AssetCandidate } from "../../../shared/types.js";

// A scratch data dir: never the real data/.
const dir = mkdtempSync(join(tmpdir(), "sunbee-batches-"));
process.env.SUNBEE_DATA_DIR = dir;
const {
  listSceneResources,
  listSelectionBatches,
  rollbackSelectionBatch,
  setSceneResource,
} = await import("./repo.js");
const { getDb } = await import("../../services/db/client.js");
getDb().pragma("foreign_keys = OFF");

const pick = (id: string): AssetCandidate => ({
  sourceKey: "library",
  externalId: id,
  mediaType: "image",
  title: id,
  url: `/api/files/${id}`,
});
const set = (assetId: string, id: string, batchId?: string) =>
  setSceneResource("u1", {
    videoId: "v1",
    assetId,
    assetDescription: `d-${assetId}`,
    candidate: pick(id),
    ...(batchId ? { batchId } : {}),
  });
const urlOf = (assetId: string) =>
  listSceneResources("v1").find((r) => r.assetId === assetId)?.candidate.url;

void test("rolling a batch back puts replaced pictures back and removes the ones it added", () => {
  set("a1", "old"); // an earlier pick, no batch
  set("a1", "wrong", "batch-1"); // the import replaces it…
  set("a2", "wrong2", "batch-1"); // …and sets one that had none
  assert.equal(urlOf("a1"), "/api/files/wrong");
  assert.deepEqual(
    listSelectionBatches("v1").map((b) => [b.batchId, b.count]),
    [["batch-1", 2]],
  );
  assert.equal(rollbackSelectionBatch("u1", "v1", "batch-1"), 2);
  assert.equal(urlOf("a1"), "/api/files/old");
  assert.equal(urlOf("a2"), undefined);
  assert.deepEqual(listSelectionBatches("v1"), []);
});

void test("a batch that set one picture twice puts back the earliest, and an unknown batch changes nothing", () => {
  set("b1", "orig");
  set("b1", "first", "batch-2");
  set("b1", "second", "batch-2");
  assert.equal(urlOf("b1"), "/api/files/second");
  rollbackSelectionBatch("u1", "v1", "batch-2");
  assert.equal(urlOf("b1"), "/api/files/orig");
  assert.equal(rollbackSelectionBatch("u1", "v1", "no-such-batch"), 0);
  assert.equal(urlOf("b1"), "/api/files/orig");
});

void test("picks made without a batch leave no history", () => {
  set("c1", "x");
  set("c1", "y");
  assert.deepEqual(listSelectionBatches("v1"), []);
});

void test("cleanup", () => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});
