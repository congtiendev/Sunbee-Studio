import { strict as assert } from "node:assert";
import { test } from "node:test";
import { acceptsBackgroundPhoto } from "./real-background-finder.js";

const canvas = { width: 1920, height: 1080 };

void test("a wide photo shaped like the frame is accepted", () => {
  assert.deepEqual(acceptsBackgroundPhoto({ width: 1920, height: 1080 }, canvas), { ok: true });
  assert.deepEqual(acceptsBackgroundPhoto({ width: 2400, height: 1500 }, canvas), { ok: true });
  assert.deepEqual(acceptsBackgroundPhoto({ width: 1600, height: 1000 }, canvas), { ok: true });
});

void test("a small photo is refused, with the reason", () => {
  const small = acceptsBackgroundPhoto({ width: 800, height: 450 }, canvas);
  assert.equal(small.ok, false);
  if (!small.ok) assert.match(small.reason, /quá nhỏ/);
});

void test("a portrait or strip-shaped photo is refused: it can't cover the frame", () => {
  const portrait = acceptsBackgroundPhoto({ width: 1400, height: 2100 }, canvas);
  const strip = acceptsBackgroundPhoto({ width: 3000, height: 900 }, canvas);
  assert.equal(portrait.ok, false);
  assert.equal(strip.ok, false);
  if (!portrait.ok) assert.match(portrait.reason, /sai tỉ lệ/);
});

void test("an unreadable size is refused", () => {
  assert.equal(acceptsBackgroundPhoto({ width: 0, height: 0 }, canvas).ok, false);
});
