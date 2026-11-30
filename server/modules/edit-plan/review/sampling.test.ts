// Run: npx tsx --test server/modules/edit-plan/review/sampling.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  biggest,
  clockLabel,
  cropAround,
  exportSampleTimes,
  extraFrames,
  movingWindows,
  settledMs,
  secOfLabel,
  shotAt,
} from "./sampling.js";

void test("a short shot gets only its main frame", () => {
  assert.deepEqual(extraFrames(10_000, 11_500, 10_900), []);
});

void test("a long shot also gets a frame near its start and its end", () => {
  const frames = extraFrames(10_000, 13_000, 11_800);
  assert.equal(frames.length, 2);
  assert.match(frames[0]!.label, /^đầu shot/);
  assert.match(frames[1]!.label, /^cuối shot/);
  assert.ok(frames[0]!.ms > 10_000 && frames[0]!.ms < 11_800);
  assert.ok(frames[1]!.ms > 11_800 && frames[1]!.ms < 13_000);
});

void test("an extra frame that would repeat the main one is left out", () => {
  // Main frame right at the start: the early frame is within 400 ms of it.
  const frames = extraFrames(10_000, 12_000, 10_300);
  assert.deepEqual(
    frames.map((f) => f.label.split(" ")[0]),
    ["cuối"],
  );
});

void test("a crop has room around the picture and stays inside the frame", () => {
  const [l, t, w, h] = cropAround([0.4, 0.3, 0.12, 0.46]);
  // The picture is [0.4–0.52] × [0.3–0.76]: the crop holds all of it with room around.
  assert.ok(l < 0.4 && t < 0.3 && l + w > 0.52 && t + h > 0.76);
  assert.ok(l >= 0 && t >= 0 && l + w <= 1 + 1e-9 && t + h <= 1 + 1e-9);
});

void test("a picture at the frame edge gives a crop that is moved in, not cut off", () => {
  const [l, , w] = cropAround([0, 0.2, 0.1, 0.4]);
  assert.equal(l, 0);
  assert.ok(w >= 0.24);
  const [l2, , w2] = cropAround([0.92, 0.2, 0.08, 0.4]);
  assert.ok(l2 + w2 <= 1 + 1e-9);
});

void test("a small picture is enlarged to at least the minimum part of the frame", () => {
  const [, , w, h] = cropAround([0.5, 0.5, 0.02, 0.02]);
  assert.ok(w >= 0.24 && h >= 0.24);
});

void test("the biggest few, in their own order", () => {
  const items = [
    { id: "a", box: [0, 0, 0.1, 0.1] as const },
    { id: "b", box: [0, 0, 0.3, 0.3] as const },
    { id: "c", box: [0, 0, 0.2, 0.2] as const },
    { id: "d", box: [0, 0, 0.25, 0.25] as const },
  ].map((i) => ({ ...i, box: [...i.box] as [number, number, number, number] }));
  assert.deepEqual(
    biggest(items, 3).map((i) => i.id),
    ["b", "c", "d"],
  );
});

const shot = (id: string, startMs: number, endMs: number) => ({
  id,
  startMs,
  endMs,
});

void test("an exported video is sampled more where shots are long", () => {
  const times = exportSampleTimes(
    [
      shot("s1/1", 0, 2000),
      shot("s1/2", 2000, 5000),
      shot("s2/1", 5000, 11000),
    ],
    11,
  );
  assert.deepEqual(times.filter((t) => t.shot === "s1/1").length, 1);
  assert.deepEqual(times.filter((t) => t.shot === "s1/2").length, 2);
  assert.deepEqual(times.filter((t) => t.shot === "s2/1").length, 3);
  assert.deepEqual(
    times.map((t) => t.sec),
    [...times.map((t) => t.sec)].sort((a, b) => a - b),
  );
});

void test("too many frames: one per shot, then evenly thinned; nothing past the end of the video", () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    shot(`s${i}/1`, i * 5000, i * 5000 + 5000),
  );
  const one = exportSampleTimes(many, 200, 48);
  assert.equal(one.length, 40);
  assert.ok(one.every((t, i) => t.shot === `s${i}/1`));
  assert.equal(exportSampleTimes(many, 200, 10).length, 10);
  assert.ok(
    exportSampleTimes([shot("a", 0, 10_000)], 5).every((t) => t.sec <= 4.8),
  );
});

void test("a caption names a moment and the moment finds its caption back", () => {
  assert.equal(clockLabel(29.6), "00:29.6");
  assert.equal(clockLabel(65.04), "01:05.0");
  assert.equal(clockLabel(59.97), "01:00.0");
  assert.equal(secOfLabel("00:29.6 · s6/1"), 29.6);
  assert.equal(secOfLabel("01:05.0"), 65);
  assert.equal(secOfLabel("không phải giờ"), null);
});

void test("the shot a moment falls in", () => {
  const shots = [shot("a", 0, 2000), shot("b", 2000, 4000)];
  assert.equal(shotAt(shots, 1.9)?.id, "a");
  assert.equal(shotAt(shots, 2)?.id, "b");
  assert.equal(shotAt(shots, 4), null);
});

void test("frames are taken when nothing is mid-animation (user 26/11/2026)", () => {
  const timeline = {
    visual: [
      { id: "bg", layer: 0, startMs: 0, durationMs: 6000, keyframes: [{ atMs: 0, scale: 1 }, { atMs: 6000, scale: 1.08 }] },
      // An item popping in at 2 s (0.2 s).
      { id: "item", layer: 2, startMs: 2000, durationMs: 3000, keyframes: [{ atMs: 0, opacity: 0, scale: 0.96 }, { atMs: 200, opacity: 1, scale: 1 }] },
      // The cursors' swarm (decoration) moves all the time: not counted.
      { id: "swarm", layer: 300, startMs: 0, durationMs: 6000, keyframes: [{ atMs: 0, x: 0 }, { atMs: 300, x: 1 }] },
    ],
    // Words typing in from 3 s: steps of 100 ms.
    texts: [0, 1, 2, 3].map((i) => ({ startMs: 3000 + i * 100, durationMs: i === 3 ? 2000 : 100 })),
  };
  const moving = movingWindows(timeline);
  // The slow push of the background (6 s) and the swarm are how the shot looks, not an animation.
  assert.ok(!moving.some(([a, b]) => a <= 1000 && 1000 <= b));
  assert.equal(settledMs(moving, 1000, 0, 6000), 1000);
  // Mid-pop and mid-typing: moved to the nearest still moment, inside the shot.
  const pop = settledMs(moving, 2100, 0, 6000);
  assert.ok(pop < 2000 - 0 || pop > 2200, `pop ${pop}`);
  const typing = settledMs(moving, 3150, 0, 6000);
  assert.ok(typing < 3000 || typing > 3300, `typing ${typing}`);
  assert.ok(typing >= 50 && typing <= 5950);
});
