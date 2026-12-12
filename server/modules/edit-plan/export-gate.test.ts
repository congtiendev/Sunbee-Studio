import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { EditPlanScene, EditPlanWarning } from "../../../shared/edit-plan.js";
import { readyNote, readyRange } from "./export-gate.js";

const scenes = (unvoicedFrom: number): EditPlanScene[] =>
  [1, 2, 3, 4, 5].map((i) => ({
    sceneIndex: i,
    startMs: 0,
    durationMs: 1000,
    shots: 1,
    images: 1,
    imagesWanted: 1,
    subtitles: 0,
    ...(i >= unvoicedFrom ? { unvoiced: true as const } : {}),
  }));

void test("scenes with every picture are exported whether voiced or not, and the note says which have no voice", () => {
  const plan = { scenes: scenes(2), warnings: [] as EditPlanWarning[] };
  const range = readyRange(plan);
  assert.deepEqual(range, { fromScene: 1, toScene: 5 });
  const note = readyNote(plan, range!);
  assert.match(note, /Cảnh 2–5 chưa có giọng đọc/);
  assert.doesNotMatch(note, /bỏ qua/);
});

void test("a scene with a shot missing its picture ends the export", () => {
  const plan = { scenes: scenes(9), warnings: [{ code: "noBackground", sceneIndex: 4 }] as EditPlanWarning[] };
  const range = readyRange(plan);
  assert.deepEqual(range, { fromScene: 1, toScene: 3 });
  assert.match(readyNote(plan, range!), /bỏ qua cảnh 4–5/);
});

void test("a code video's export says at which scene its film stops, and why", () => {
  const plan = {
    scenes: scenes(9).slice(0, 2),
    warnings: [{ code: "notRendered", sceneIndex: 3, detail: "chưa có giọng đọc" }] as EditPlanWarning[],
  };
  const range = readyRange(plan);
  assert.deepEqual(range, { fromScene: 1, toScene: 2 });
  assert.match(readyNote(plan, range!), /Dừng trước cảnh 3: chưa có giọng đọc/);
});
