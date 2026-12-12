// Run: npx tsx --test shared/scene-ranges.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatSceneRanges,
  inSceneRanges,
  parseSceneRanges,
} from "./scene-ranges.js";

void test("singles, ranges and mixes", () => {
  assert.deepEqual(parseSceneRanges("1-5, 8, 12-20"), [
    [1, 5],
    [8, 8],
    [12, 20],
  ]);
  assert.deepEqual(parseSceneRanges("3"), [[3, 3]]);
});

void test("spaces around the dash, other separators and dashes, backwards ranges", () => {
  assert.deepEqual(parseSceneRanges("1 - 5 ; 8   10"), [
    [1, 5],
    [8, 8],
    [10, 10],
  ]);
  assert.deepEqual(parseSceneRanges("1–5, 7—9, 12..14"), [
    [1, 5],
    [7, 9],
    [12, 14],
  ]);
  assert.deepEqual(parseSceneRanges("5-1"), [[1, 5]]);
});

void test("what can't be read is left out", () => {
  assert.deepEqual(parseSceneRanges(""), []);
  assert.deepEqual(parseSceneRanges("abc, 2-x, -, 4"), [[4, 4]]);
});

void test("scene numbers are written the short way", () => {
  assert.equal(formatSceneRanges([1, 2, 3, 4, 5, 8, 12, 13]), "1–5, 8, 12–13");
  assert.equal(formatSceneRanges([5, 1, 3, 2, 3]), "1–3, 5");
  assert.equal(formatSceneRanges([]), "");
});

void test("a scene is in when any range holds it", () => {
  const ranges = parseSceneRanges("1-5, 8");
  assert.equal(inSceneRanges(5, ranges), true);
  assert.equal(inSceneRanges(8, ranges), true);
  assert.equal(inSceneRanges(6, ranges), false);
});
