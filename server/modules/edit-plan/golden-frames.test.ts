// Run: npx tsx --test server/modules/edit-plan/golden-frames.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { EditPlanResponse } from "../../../shared/edit-plan.js";
import type { ScriptScene } from "../../../shared/types.js";
import { goldenDrift, laidLayersOf, type GoldenShot } from "./golden-frames.js";

const scene = {
  index: 12,
  requiredAssets: [
    { id: "bg", type: "image", description: "nền phòng thu", source: "generate", layer: "scene", shot: 1 },
    { id: "presenter", type: "image", description: "Người dẫn sau bàn", source: "generate", layer: "cutout", shot: 1 },
  ],
} as unknown as ScriptScene;

const clip = (id: string, assetIndex: number, laid: [number, number, number, number], extra: object = {}) => ({
  id,
  mediaId: "m",
  role: assetIndex === 0 ? "background" : "cutout",
  startMs: 0,
  durationMs: 1000,
  layer: assetIndex,
  transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  origin: { sceneIndex: 12, shotOrder: 1, assetIndex, laid },
  ...extra,
});

const planWith = (clips: object[]) => ({ timeline: { visual: clips } }) as unknown as EditPlanResponse;

void test("a shot's pictures are read by their id, without the background", () => {
  const layers = laidLayersOf(planWith([clip("bg", 0, [0, 0, 1, 1]), clip("p", 1, [0.3, 0.2, 0.4, 0.6])]), [scene], 12, 1);
  assert.deepEqual(layers.map((l) => l.assetId), ["presenter"]);
  assert.deepEqual(layers[0]!.laid, [0.3, 0.2, 0.4, 0.6]);
});

void test("a picture moved, grown, turned round or gone is reported; a small shift is not", () => {
  const golden: GoldenShot = {
    shot: "12/1",
    source: "test",
    capturedAt: "",
    layers: [{ assetId: "presenter", what: "Người dẫn", laid: [0.3, 0.2, 0.4, 0.6], flipped: false }],
  };
  assert.deepEqual(goldenDrift(golden, [{ ...golden.layers[0]!, laid: [0.31, 0.21, 0.4, 0.6] }]), []);
  const moved = goldenDrift(golden, [{ ...golden.layers[0]!, laid: [0.4, 0.3, 0.4, 0.45], flipped: true }]);
  assert.equal(moved.length, 1);
  assert.match(moved[0]!, /lệch 10% khung/);
  assert.match(moved[0]!, /cỡ ×0\.75/);
  assert.match(moved[0]!, /quay ngược hướng/);
  assert.match(goldenDrift(golden, [])[0]!, /mất "Người dẫn"/);
});
