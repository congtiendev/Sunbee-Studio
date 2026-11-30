import assert from "node:assert/strict";
import { test } from "node:test";
import { tierOf } from "./queue-repo.js";

test("Opus-set tasks go to the heavy tier, everything else to the light one", () => {
  assert.equal(tierOf("claude-opus-5-5"), "opus");
  assert.equal(tierOf("claude-sonnet-5-5"), "sonnet");
  assert.equal(tierOf("claude-haiku-5-5"), "sonnet");
  assert.equal(tierOf("gpt-5.6-sol"), "sonnet");
});
