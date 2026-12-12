import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ease } from "./timeline.js";

void test("cubic out starts fast, slows into its mark, and never passes it", () => {
  assert.equal(ease("cubicOut", 0), 0);
  assert.equal(ease("cubicOut", 1), 1);
  // Fast at the start: well past half-way a quarter of the way in (linear would be 0.25).
  assert.ok(ease("cubicOut", 0.25) > 0.55);
  let before = 0;
  for (let i = 1; i <= 100; i++) {
    const v = ease("cubicOut", i / 100);
    assert.ok(v >= before && v <= 1);
    before = v;
  }
});

void test("back out passes its mark by about 3% and settles back on it", () => {
  assert.ok(Math.abs(ease("backOut", 0)) < 1e-12);
  assert.ok(Math.abs(ease("backOut", 1) - 1) < 1e-12);
  let peak = 0;
  for (let i = 0; i <= 1000; i++)
    peak = Math.max(peak, ease("backOut", i / 1000));
  assert.ok(peak > 1.02 && peak <= 1.031, `peak ${peak}`);
});

void test("the older easings are unchanged", () => {
  assert.equal(ease("linear", 0.3), 0.3);
  assert.equal(ease("easeIn", 0.5), 0.25);
  assert.equal(ease("easeOut", 0.5), 0.75);
  assert.equal(ease("easeInOut", 0.5), 0.5);
});
