import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createFrameAt, frameAt } from "./frame-at.js";
import {
  DECOR_LAYER,
  IDENTITY_TRANSFORM,
  TIMELINE_VERSION,
  keyframeValue,
  transformAt,
  type Timeline,
  type VisualClip,
} from "./timeline.js";

const clip = (over: Partial<VisualClip> & { id: string }): VisualClip => ({
  mediaId: "m1",
  role: "background",
  startMs: 0,
  durationMs: 1000,
  layer: 0,
  fit: "cover",
  transform: { ...IDENTITY_TRANSFORM },
  ...over,
});

const timeline = (visual: VisualClip[]): Timeline => ({
  version: TIMELINE_VERSION,
  videoId: "v",
  name: "t",
  canvas: { ratio: "16:9", width: 1920, height: 1080, fps: 30 },
  durationMs: 2000,
  media: [
    { id: "m1", kind: "image", path: "a.png", width: 100, height: 100 },
    { id: "a1", kind: "audio", path: "a.wav", durationMs: 1000 },
  ],
  visual,
  audio: [],
  subtitles: [
    { id: "s1", startMs: 500, durationMs: 500, text: "xin chào" },
  ],
  subtitleStyle: { size: 0.05, bold: true, color: "#ffffff", y: 0.82 },
  texts: [
    {
      id: "t1",
      startMs: 0,
      durationMs: 1000,
      text: "TIÊU ĐỀ",
      transform: { ...IDENTITY_TRANSFORM, y: -0.8, opacity: 0 },
      keyframes: [
        { atMs: 0, opacity: 0 },
        { atMs: 200, opacity: 1 },
      ],
      style: { size: 0.055, bold: false, color: "#fff", alpha: 0.5 },
      maxWidth: 0.4,
    },
  ],
});

void test("a clip is on screen from its start up to, not including, its end", () => {
  const t = timeline([clip({ id: "c", startMs: 100, durationMs: 200 })]);
  const at = createFrameAt(t);
  assert.equal(at(99).layers.length, 0);
  assert.equal(at(100).layers.length, 1);
  assert.equal(at(299).layers.length, 1);
  assert.equal(at(300).layers.length, 0);
});

void test("layers come back bottom first, whatever the order in the timeline", () => {
  const t = timeline([
    clip({ id: "top", layer: 2 }),
    clip({ id: "bottom", layer: 0 }),
    clip({ id: "middle", layer: 1 }),
  ]);
  assert.deepEqual(
    frameAt(t, 0).layers.map((l) => l.clipId),
    ["bottom", "middle", "top"],
  );
});

void test("decoration layers and clips without a picture are left out unless asked for", () => {
  const t = timeline([
    clip({ id: "pic" }),
    clip({ id: "cursor", layer: DECOR_LAYER }),
    clip({ id: "sound", mediaId: "a1" }),
  ]);
  assert.deepEqual(
    frameAt(t, 0).layers.map((l) => l.clipId),
    ["pic"],
  );
  assert.deepEqual(
    frameAt(t, 0, { decor: true }).layers.map((l) => l.clipId),
    ["pic", "cursor"],
  );
});

void test("keyframes are read relative to the clip and keep their easing", () => {
  const t = timeline([
    clip({
      id: "c",
      startMs: 500,
      durationMs: 1000,
      keyframes: [
        { atMs: 0, scale: 1 },
        { atMs: 400, scale: 2, easing: "cubicOut" },
      ],
    }),
  ]);
  const at = createFrameAt(t);
  assert.equal(at(500).layers[0]!.scale, 1);
  assert.equal(at(900).layers[0]!.scale, 2);
  // Quarter of the way in, an ease-out is already well past a quarter of the way.
  assert.ok(at(600).layers[0]!.scale > 1.5);
  assert.equal(at(1400).layers[0]!.scale, 2);
});

void test("the shared interpolation agrees with transformAt and reads brightness too", () => {
  const frames = [
    { atMs: 0, x: -1, brightness: 0 },
    { atMs: 100, x: 1, brightness: -0.3 },
  ];
  assert.equal(keyframeValue(frames, "x", 50), 0);
  assert.ok(Math.abs(keyframeValue(frames, "brightness", 50)! + 0.15) < 1e-9);
  assert.equal(keyframeValue(frames, "scale", 50), undefined);
  assert.equal(
    transformAt({ transform: IDENTITY_TRANSFORM, keyframes: frames }, 50).x,
    0,
  );
  const t = timeline([clip({ id: "c", keyframes: frames })]);
  assert.ok(Math.abs(frameAt(t, 50).layers[0]!.brightness + 0.15) < 1e-9);
});

void test("flipped clips say so", () => {
  const t = timeline([clip({ id: "c", flip: { horizontal: true } })]);
  assert.equal(frameAt(t, 0).layers[0]!.flipH, true);
});

void test("words: a pop-up's opacity follows its keyframes and its own alpha; a subtitle sits at the style's place", () => {
  const t = timeline([clip({ id: "c" })]);
  const at = createFrameAt(t);
  const early = at(100).words.find((w) => w.kind === "text")!;
  assert.ok(Math.abs(early.opacity - 0.25) < 1e-9);
  assert.equal(at(300).words.find((w) => w.kind === "text")!.opacity, 0.5);
  const sub = at(600).words.find((w) => w.kind === "subtitle")!;
  assert.equal(sub.text, "xin chào");
  assert.equal(sub.y, 0.82);
  assert.equal(at(100).words.some((w) => w.kind === "subtitle"), false);
});
