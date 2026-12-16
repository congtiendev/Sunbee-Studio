// Run: npx tsx --test server/modules/code-video/paper/timing.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { layShots, sceneData, sceneMs, LEAD_MS, paletteOf } from "./timing.js";

void test("every storyboard shot is kept, end to end, 4–8 s each", () => {
  const shots = layShots([{ seconds: 2 }, { seconds: 5 }, { seconds: 20 }], 7800);
  assert.deepEqual(shots.map((s) => [s.order, s.startMs, s.durationMs]), [[1, 0, 4000], [2, 4000, 5000], [3, 9000, 8000]]);
});

void test("a scene is never shorter than its voice and its quiet: the shots stretch", () => {
  const shots = layShots([{ seconds: 4 }, { seconds: 4 }], 20_000);
  assert.ok(sceneMs(shots) >= 20_000 + LEAD_MS);
  assert.equal(shots[1]!.startMs, shots[0]!.durationMs);
});

void test("data.js gives shot and line times in seconds, the lines after the lead", () => {
  const data = sceneData(layShots([{ seconds: 4, what: "a", camera: "b" }], 1000), [{ fromMs: 0, toMs: 1000, text: "Chào" }]);
  assert.match(data, /export const DURATION = 4;/);
  assert.match(data, /"from": 0.4/);
});

void test("the palette the measure gates compare with is the spec's PALETTE line", () => {
  const spec = "STOCK cardstock\nPALETTE nền #D9C9A3, lá #5c8a3c, lá #5C8A3C\nLIGHT key #ffcc88\nCAST áo #112233";
  assert.deepEqual(paletteOf(spec), ["#d9c9a3", "#5c8a3c"]);
  assert.deepEqual(paletteOf("no palette here"), []);
});
