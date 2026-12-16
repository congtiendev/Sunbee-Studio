// Run: npx tsx --test server/modules/edit-plan/dead-air.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { deadAir } from "./dead-air.js";

const clip = (id: string, startMs: number, durationMs: number) => ({ id, role: "voice" as const, startMs, durationMs });

void test("stretches with no voice and no effect are holes; the ambience bed does not cover them", () => {
  const audio = [clip("vo-1", 0, 2000), clip("sfx-1", 2500, 500), clip("amb-1-1", 0, 10_000), clip("vo-2", 6000, 2000)];
  assert.deepEqual(deadAir(audio, 8000), [{ startMs: 3000, endMs: 6000 }]);
});

void test("holes shorter than the threshold and overlapping clips are fine", () => {
  const audio = [clip("a", 0, 3000), clip("b", 2000, 3000), clip("c", 5900, 1000)];
  assert.deepEqual(deadAir(audio, 7000), []);
  assert.deepEqual(deadAir([], 3000), [{ startMs: 0, endMs: 3000 }]);
});

void test("the opening's morning sound before the voice is not a hole", () => {
  assert.deepEqual(deadAir([clip("amb-1-open", 0, 3000), clip("vo-1", 2100, 2000)], 4100), []);
});
