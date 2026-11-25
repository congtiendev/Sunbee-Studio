import { strict as assert } from "node:assert";
import { test } from "node:test";
import { acceptsItemPng, alphaStatsOf } from "./real-item-finder.js";

const GRID = 16;
/** A GRID×GRID RGBA raster: `alpha(x, y)` for each pixel. */
const raster = (alpha: (x: number, y: number) => number) => {
  const buffer = Buffer.alloc(GRID * GRID * 4);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = (y * GRID + x) * 4;
      buffer[i] = 200;
      buffer[i + 1] = 120;
      buffer[i + 2] = 60;
      buffer[i + 3] = alpha(x, y);
    }
  }
  return buffer;
};
const size = { width: 800, height: 600 };

void test("an object on a transparent background is accepted and its box is read", () => {
  const stats = alphaStatsOf(raster((x, y) => (x >= 4 && x <= 11 && y >= 3 && y <= 12 ? 255 : 0)), GRID);
  assert.equal(stats.clearCorners, 4);
  assert.deepEqual(stats.box, { left: 4, top: 3, right: 11, bottom: 12 });
  assert.deepEqual(acceptsItemPng(size, stats), { ok: true });
});

void test("a picture with no transparency (a white box saved as PNG) is refused", () => {
  const stats = alphaStatsOf(raster(() => 255), GRID);
  const result = acceptsItemPng(size, stats);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /chưa tách nền/);
});

void test("an object cut out but filling a transparent edge on the corners is refused as not cleanly cut", () => {
  // Opaque in the corners (a frame), see-through in the middle: not an object on a clear background.
  const stats = alphaStatsOf(raster((x, y) => (x < 3 || y < 3 || x > 12 || y > 12 ? 255 : 0)), GRID);
  assert.equal(acceptsItemPng(size, stats).ok, false);
});

void test("a tiny or empty picture is refused", () => {
  const object = alphaStatsOf(raster((x, y) => (x >= 4 && x <= 11 && y >= 3 && y <= 12 ? 255 : 0)), GRID);
  assert.equal(acceptsItemPng({ width: 200, height: 150 }, object).ok, false);
  assert.equal(acceptsItemPng(size, alphaStatsOf(raster(() => 0), GRID)).ok, false);
  assert.equal(acceptsItemPng({ width: 0, height: 0 }, object).ok, false);
});
