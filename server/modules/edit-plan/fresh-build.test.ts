import { strict as assert } from "node:assert";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.SUNBEE_DATA_DIR = mkdtempSync(join(tmpdir(), "sunbee-fresh-"));

void test("a fresh build ignores kept answers but never loses them, and only its own run is fresh", async () => {
  const { runBuild, isFreshBuild } = await import("./fresh-build.js");
  const { addToItemCache, readItemCache } = await import("./item-cache.js");
  await addToItemCache("t", { a: 1, b: 2 });
  assert.deepEqual(await readItemCache("t"), { a: 1, b: 2 });
  assert.equal(isFreshBuild(), false);
  await runBuild(true, async () => {
    assert.equal(isFreshBuild(), true);
    assert.deepEqual(await readItemCache("t"), {});
    // New answers are merged into what is kept, not written over it.
    await addToItemCache("t", { b: 3 });
  });
  assert.equal(isFreshBuild(), false);
  assert.deepEqual(await readItemCache("t"), { a: 1, b: 3 });
  await runBuild(false, async () => assert.equal(isFreshBuild(), false));
});
