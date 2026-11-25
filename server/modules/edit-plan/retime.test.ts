// Keyframes of clips changed by hand. Run: npx tsx --test server/modules/edit-plan/retime.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { scaleKeyframes, trimKeyframes } from "./retime.js";

void test("a squeezed clip keeps its whole push-in, re-timed", () => {
  const keys = [
    { atMs: 0, scale: 1 },
    { atMs: 2000, scale: 1.1 },
  ];
  assert.deepEqual(scaleKeyframes(keys, 2000, 1500), [
    { atMs: 0, scale: 1 },
    { atMs: 1500, scale: 1.1 },
  ]);
});

void test("a trimmed end keeps the motion of what's left, its new edge interpolated", () => {
  const keys = [
    { atMs: 0, scale: 1 },
    { atMs: 2000, scale: 1.2 },
  ];
  const out = trimKeyframes(keys, 2000, 0, 1000)!;
  assert.equal(out[0]!.atMs, 0);
  assert.equal(out.at(-1)!.atMs, 1000);
  assert.ok(Math.abs((out.at(-1)!.scale as number) - 1.1) < 1e-9);
});

void test("a trimmed start shifts the keyframes and starts from the value at the cut", () => {
  const keys = [
    { atMs: 0, x: 0 },
    { atMs: 1000, x: 0.5 },
    { atMs: 2000, x: 1 },
  ];
  const out = trimKeyframes(keys, 2000, 500, 1500)!;
  assert.deepEqual(
    out.map((k) => [k.atMs, Math.round((k.x as number) * 100) / 100]),
    [
      [0, 0.25],
      [500, 0.5],
      [1500, 1],
    ],
  );
});

void test("a clip that faded out at its end still fades out at its new end", () => {
  const keys = [
    { atMs: 0, opacity: 1 },
    { atMs: 1830, opacity: 1 },
    { atMs: 2000, opacity: 0 },
  ];
  const out = trimKeyframes(keys, 2000, 0, 1200)!;
  assert.equal(out.at(-1)!.atMs, 1200);
  assert.equal(out.at(-1)!.opacity, 0);
  assert.equal(out.at(-2)!.opacity, 1);
  assert.equal(out.at(-2)!.atMs, 1030);
});
