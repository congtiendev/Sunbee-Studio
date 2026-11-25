// Run: npx tsx --test server/services/ai/providers/anthropic-retry.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A scratch data dir: the logger writes there, never to the real data/.
const dir = mkdtempSync(join(tmpdir(), "sunbee-retry-"));
process.env.SUNBEE_DATA_DIR = dir;
const { isDroppedStream, retryDroppedStream } = await import("./anthropic.js");

void test("a stream cut half way is told apart from other errors", () => {
  assert.equal(isDroppedStream(new TypeError("terminated")), true);
  assert.equal(
    isDroppedStream(
      Object.assign(new Error("fetch failed"), {
        cause: { code: "ECONNRESET" },
      }),
    ),
    true,
  );
  assert.equal(isDroppedStream(new Error("Connection error.")), true);
  assert.equal(
    isDroppedStream(new Error("Claude từ chối xử lý nội dung này.")),
    false,
  );
  assert.equal(isDroppedStream(new Error("max_tokens")), false);
});

void test("a dropped stream is asked again; another error is not; it gives up after the tries", async () => {
  let calls = 0;
  const flaky = async () => {
    calls += 1;
    if (calls < 3) throw new TypeError("terminated");
    return "ok";
  };
  assert.equal(await retryDroppedStream(flaky, 3), "ok");
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    retryDroppedStream(async () => {
      calls += 1;
      throw new TypeError("terminated");
    }, 2),
    /terminated/,
  );
  assert.equal(calls, 2);

  calls = 0;
  await assert.rejects(
    retryDroppedStream(async () => {
      calls += 1;
      throw new Error("bad request");
    }, 3),
    /bad request/,
  );
  assert.equal(calls, 1);
});

void test("cleanup", () => {
  rmSync(dir, { recursive: true, force: true });
});
