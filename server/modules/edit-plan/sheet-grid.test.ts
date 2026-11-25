// Run: npx tsx --test server/modules/edit-plan/sheet-grid.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { sheetGridOfAlpha } from "./sprites.js";

/** An alpha map of figures (ellipses: centre x/y, radius rx/ry), 255 inside, 0 around. */
const figures = (list: { cx: number; cy: number; rx: number; ry: number }[]) => (x: number, y: number) =>
  list.some((f) => ((x - f.cx) / f.rx) ** 2 + ((y - f.cy) / f.ry) ** 2 <= 1) ? 255 : 0;

/** A sheet of `cols`×`rows` cells, the first `frames` holding one figure each (a little off-centre, like an AI's). */
function sheet(cols: number, rows: number, frames: number, width = 1600, height = 1200) {
  const list = [];
  for (let i = 0; i < frames; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const wobble = (i % 3) * 6;
    list.push({ cx: (c + 0.5) * (width / cols) + wobble, cy: (r + 0.55) * (height / rows), rx: width / cols / 3, ry: height / rows / 2.6 });
  }
  return { alpha: figures(list), width, height };
}

void test("a picture drawn as a grid of one figure is read as that grid, whatever its words said", () => {
  const s = sheet(4, 3, 12);
  assert.deepEqual(sheetGridOfAlpha(s.alpha, s.width, s.height), { cols: 4, rows: 3, frames: 12 });
  const eight = sheet(4, 2, 8, 1600, 800);
  assert.deepEqual(sheetGridOfAlpha(eight.alpha, eight.width, eight.height), { cols: 4, rows: 2, frames: 8 });
  // The last row partly empty: the frames drawn.
  const ten = sheet(4, 3, 10);
  assert.deepEqual(sheetGridOfAlpha(ten.alpha, ten.width, ten.height), { cols: 4, rows: 3, frames: 10 });
});

void test("one figure, two people or items of different sizes are not a sheet", () => {
  // One big figure crosses every line.
  assert.equal(sheetGridOfAlpha(figures([{ cx: 800, cy: 640, rx: 420, ry: 560 }]), 1600, 1200), null);
  // Two people side by side: under 4 cells.
  assert.equal(sheetGridOfAlpha(figures([{ cx: 400, cy: 600, rx: 250, ry: 500 }, { cx: 1200, cy: 600, rx: 250, ry: 500 }]), 1600, 1200), null);
  // Four things of very different sizes in the corners: not one subject drawn again.
  const mixed = figures([
    { cx: 400, cy: 300, rx: 300, ry: 250 },
    { cx: 1200, cy: 300, rx: 60, ry: 60 },
    { cx: 400, cy: 900, rx: 300, ry: 250 },
    { cx: 1200, cy: 900, rx: 300, ry: 250 },
  ]);
  assert.equal(sheetGridOfAlpha(mixed, 1600, 1200), null);
  // An opaque picture (no transparency): nothing to go by.
  assert.equal(sheetGridOfAlpha(() => 255, 1600, 1200), null);
});
