// Run: npx tsx --test server/modules/edit-plan/review/sampling.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  biggest,
  clockLabel,
  cropAround,
  exportSampleTimes,
  extraFrames,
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
