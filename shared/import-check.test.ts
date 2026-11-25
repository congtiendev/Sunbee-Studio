// Run: npx tsx --test shared/import-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importProblemOf } from "./import-check.js";

const wide = 16 / 9;

void test("a whole-frame background must have the video's frame shape; other pictures are not checked", () => {
  // The pack's own pictures: 1664 × 936 is a 16:9 frame.
  assert.equal(
    importProblemOf({ layer: "scene" }, { width: 1664, height: 936 }, wide),
    null,
  );
  // A 12-frame sprite sheet (1448 × 1086) or an icon grid (2172 × 724) is not a frame.
  assert.equal(
    importProblemOf({ layer: "scene" }, { width: 1448, height: 1086 }, wide),
    "not-frame-shape",
  );
  assert.equal(
    importProblemOf({ layer: "scene" }, { width: 2172, height: 724 }, wide),
    "not-frame-shape",
  );
  // A cutout (a sprite sheet, an item) can be any shape.
  assert.equal(
    importProblemOf({ layer: "cutout" }, { width: 1448, height: 1086 }, wide),
    null,
  );
  assert.equal(importProblemOf({}, { width: 100, height: 100 }, wide), null);
  // Nothing known about the frame or the image: no verdict.
  assert.equal(
    importProblemOf({ layer: "scene" }, { width: 100, height: 100 }, undefined),
    null,
  );
  assert.equal(
    importProblemOf({ layer: "scene" }, { width: 0, height: 0 }, wide),
    null,
  );
});
