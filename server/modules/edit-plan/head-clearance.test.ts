// Run: npx tsx --test server/modules/edit-plan/head-clearance.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  headClearanceDrop,
  headClearanceSlide,
  headTouchesBackdrop,
  type Pixels,
} from "./head-clearance.js";

/** A 100×100 beige wall with a yellow lamp hanging at the top between x 42..58 down to y 22. */
function wallWithLamp(): Pixels {
  const data = new Uint8Array(100 * 100 * 4);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const lamp = x >= 42 && x <= 58 && y <= 22;
      const i = (y * 100 + x) * 4;
      data.set(lamp ? [240, 170, 40, 255] : [238, 200, 150, 255], i);
    }
  }
  return { width: 100, height: 100, data };
}

void test("a head under the lamp touches the backdrop; a head clear of it does not", () => {
  const img = wallWithLamp();
  assert.equal(
    headTouchesBackdrop(img, { left: 0.3, top: 0.2, width: 0.4, height: 0.8 }),
    true,
  );
  assert.equal(
    headTouchesBackdrop(img, { left: 0.55, top: 0.2, width: 0.4, height: 0.8 }),
    false,
  );
  // Lower than the lamp's bottom, with room: nothing over the head.
  assert.equal(
    headTouchesBackdrop(img, {
      left: 0.3,
      top: 0.45,
      width: 0.4,
      height: 0.55,
    }),
    false,
  );
});

void test("the person slides to the nearest clear spot, and not at all when already clear", () => {
  const img = wallWithLamp();
  const slide = headClearanceSlide(img, {
    left: 0.3,
    top: 0.2,
    width: 0.4,
    height: 0.8,
  });
  assert.ok(slide !== null && slide !== 0 && Math.abs(slide) <= 0.28);
  assert.equal(
    headClearanceSlide(img, { left: 0.55, top: 0.2, width: 0.4, height: 0.8 }),
    0,
  );
});

void test("a thin line across the strip (the ceiling's trim) is not something on the head", () => {
  const data = new Uint8Array(100 * 100 * 4);
  for (let y = 0; y < 100; y++)
    for (let x = 0; x < 100; x++)
      data.set(
        y === 18 || y === 19 ? [90, 50, 30, 255] : [238, 200, 150, 255],
        (y * 100 + x) * 4,
      );
  const img = { width: 100, height: 100, data };
  assert.equal(
    headTouchesBackdrop(img, { left: 0.3, top: 0.2, width: 0.4, height: 0.8 }),
    false,
  );
  assert.equal(
    headClearanceSlide(img, { left: 0.3, top: 0.2, width: 0.4, height: 0.8 }),
    0,
  );
});

void test("a slanting line across the strip (the trim in perspective) is not something on the head either", () => {
  const data = new Uint8Array(100 * 100 * 4);
  for (let y = 0; y < 100; y++)
    for (let x = 0; x < 100; x++) {
      const onLine = Math.abs(y - (10 + x * 0.25)) <= 1;
      data.set(
        onLine ? [90, 50, 30, 255] : [238, 200, 150, 255],
        (y * 100 + x) * 4,
      );
    }
  const img = { width: 100, height: 100, data };
  assert.equal(
    headTouchesBackdrop(img, { left: 0.3, top: 0.2, width: 0.4, height: 0.8 }),
    false,
  );
});

void test("a person who must stay in the middle is lowered under the lamp instead", () => {
  const img = wallWithLamp();
  const drop = headClearanceDrop(img, {
    left: 0.3,
    top: 0.2,
    width: 0.4,
    height: 0.8,
  });
  assert.ok(drop !== null && drop > 0 && drop <= 0.15, `drop ${drop}`);
  assert.equal(
    headClearanceDrop(img, { left: 0.3, top: 0.45, width: 0.4, height: 0.55 }),
    0,
  );
});

void test("a plain wall never needs a slide", () => {
  const data = new Uint8Array(50 * 50 * 4).fill(200);
  assert.equal(
    headClearanceSlide(
      { width: 50, height: 50, data },
      { left: 0.3, top: 0.2, width: 0.4, height: 0.8 },
    ),
    0,
  );
});
