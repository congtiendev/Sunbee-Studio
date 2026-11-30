import assert from "node:assert/strict";
import test from "node:test";
import { DECOR_LAYER, transformAt, type VisualClip } from "../../../shared/timeline.js";
import { simulateSwarm, swarmFlightAt, swarmFlights, SWARM_MS } from "../../../shared/swarm-motion.js";
import { drawCursorShape } from "./swarm-cursors.js";

const canvas = { width: 1920, height: 1080 };

void test("the swarm starts and ends outside the frame, and gathers inside it", () => {
  const tracks = simulateSwarm(canvas, 14, SWARM_MS, "video|1");
  const outside = (p: { x: number; y: number }) => p.x < -20 || p.x > canvas.width + 20 || p.y < -20 || p.y > canvas.height + 20;
  for (const track of tracks) assert.ok(outside(track[0]!), "every cursor flies in from beyond the edge");
  const middle = Math.floor(tracks[0]!.length / 2);
  const inside = tracks.filter((track) => !outside(track[middle]!)).length;
  assert.ok(inside >= 12, `most cursors circle inside the frame mid-way (${inside}/14)`);
  const gone = tracks.filter((track) => outside(track.at(-1)!)).length;
  assert.ok(gone >= 10, `most cursors have left by the end (${gone}/14)`);
});

void test("the same video and scene give the same swarm", () => {
  assert.deepEqual(simulateSwarm(canvas, 6, 2000, "a|3"), simulateSwarm(canvas, 6, 2000, "a|3"));
  assert.notDeepEqual(simulateSwarm(canvas, 6, 2000, "a|3"), simulateSwarm(canvas, 6, 2000, "a|4"));
});

void test("a cursor picture is opaque on the pointer and the tag, clear around them", () => {
  const shape = drawCursorShape("Thảo", "#3B82F6", 90);
  const alpha = (x: number, y: number) => shape.rgba[(Math.round(y) * shape.width + Math.round(x)) * 4 + 3]!;
  const { tag } = shape;
  assert.equal(alpha(tag.left + tag.width / 2, tag.top + tag.height / 2), 255);
  assert.equal(alpha(shape.hotX + 2, shape.hotY + 20), 255, "inside the pointer");
  assert.equal(alpha(shape.width - 1, 0), 0, "top-right corner is clear");
});

void test("decoration layers sit above the shots and keep the cursor at its own size", () => {
  const clip: VisualClip = {
    id: "swarm-s1-1",
    mediaId: "m1",
    role: "cutout",
    startMs: 0,
    durationMs: 1000,
    layer: DECOR_LAYER,
    fit: "contain",
    transform: { x: -1.2, y: 0, scale: 0.07, rotation: 0, opacity: 1 },
    keyframes: [
      { atMs: 0, x: -1.2, y: 0, easing: "linear" },
      { atMs: 1000, x: 0, y: 0.5, easing: "linear" },
    ],
  };
  const half = transformAt(clip, 500);
  assert.ok(Math.abs(half.x + 0.6) < 1e-9 && Math.abs(half.y - 0.25) < 1e-9);
  assert.equal(half.scale, 0.07);
});

void test("the test page plays a flight the way the keyframes do: linear between samples, faded at the end", () => {
  const [flight] = swarmFlights(canvas, 3, 2000, "page");
  const f = flight!;
  assert.deepEqual(swarmFlightAt(f, 0, 2000), { ...f.points[0]!, opacity: 1 });
  const mid = swarmFlightAt(f, 40, 2000);
  assert.ok(Math.abs(mid.x - (f.points[0]!.x + f.points[1]!.x) / 2) < 1e-6);
  if (f.fadesOut) assert.equal(swarmFlightAt(f, 2000, 2000).opacity, 0);
  else assert.equal(swarmFlightAt(f, 2000, 2000).opacity, 1);
});
