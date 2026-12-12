// Run: npx tsx --test server/services/ai/queue-stall.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";

// A scratch data dir under data/scratch: never the real data/.
mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "queue-stall-"));
process.env.SUNBEE_DATA_DIR = dir;
const { getDb } = await import("../db/client.js");
const { createUser } = await import("../db/users-repo.js");
const { enqueue, claimNext, queueCounts } = await import("./queue-repo.js");

after(() => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});

const request = { model: "claude-opus-5-5", system: "s", prompt: "p" } as never;

void test("the counts say how long the oldest unclaimed request has waited (0 when none waits)", () => {
  const user = createUser("queue-stall@test.local", "T", "password-123");
  assert.equal(queueCounts(user.id).oldestWaitingSeconds, 0);
  const id = enqueue(user.id, "structured" as never, request);
  getDb()
    .prepare("UPDATE ai_queue SET created_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 150_000).toISOString(), id);
  enqueue(user.id, "structured" as never, request);
  const waited = queueCounts(user.id).oldestWaitingSeconds;
  assert.ok(waited >= 149 && waited <= 152, String(waited));
  // Claimed: a worker has it, nothing waits on it any more.
  claimNext(user.id);
  assert.ok(queueCounts(user.id).oldestWaitingSeconds < 5);
});
