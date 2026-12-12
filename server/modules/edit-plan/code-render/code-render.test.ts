import { strict as assert } from "node:assert";
import { test } from "node:test";
import { IDENTITY_TRANSFORM, TIMELINE_VERSION, type Timeline, type VisualClip } from "../../../../shared/timeline.js";
import { capcutOnlyFeatures } from "../code-export.js";
import { exportRange, exportVersion } from "../review/export-files.js";
import { splitSegments } from "./segments.js";
import { wordItems } from "./text.js";

const clip = (id: string, startMs: number, durationMs: number, layer = 0): VisualClip => ({
  id,
  mediaId: "m1",
  role: layer === 0 ? "background" : "cutout",
  startMs,
  durationMs,
  layer,
  fit: "cover",
  transform: { ...IDENTITY_TRANSFORM },
});

const timeline = (visual: VisualClip[], durationMs = 20000): Timeline => ({
  version: TIMELINE_VERSION,
  videoId: "v",
  name: "t",
  canvas: { ratio: "16:9", width: 1920, height: 1080, fps: 30 },
  durationMs,
  media: [{ id: "m1", kind: "image", path: "a.png", width: 100, height: 100 }],
  visual,
  audio: [],
  subtitles: [],
  subtitleStyle: { size: 0.05, bold: true, color: "#ffffff", y: 0.82 },
});

void test("parts cut where the bottom picture changes, cover every frame once, in order", () => {
  const t = timeline([clip("a", 0, 4000), clip("b", 4000, 3000), clip("over", 1000, 5000, 1), clip("c", 7000, 3000)], 10000);
  const parts = splitSegments(t, 0, 10000);
  assert.deepEqual(
    parts.map((p) => [p.from, p.to]),
    [
      [0, 120],
      [120, 210],
      [210, 300],
    ],
  );
  // A cut on an upper layer does not start a part.
  assert.ok(!parts.some((p) => p.from === 30));
});

void test("no part is shorter than a second; a long shot is halved evenly", () => {
  const t = timeline([clip("a", 0, 3000), clip("blink", 3000, 400), clip("b", 3400, 25000)], 28400);
  const parts = splitSegments(t, 0, 28400);
  assert.equal(parts[0]!.from, 0);
  assert.equal(parts[0]!.to, 90);
  // The 0.4 s blink is no part of its own: it starts the part that runs on through the long shot (25.4 s → 3 parts).
  const rest = parts.slice(1);
  assert.equal(rest[0]!.from, 90);
  assert.equal(rest.length, 3);
  assert.ok(rest.every((p) => p.to - p.from <= 300));
  for (let i = 1; i < parts.length; i++) assert.equal(parts[i]!.from, parts[i - 1]!.to);
  assert.equal(parts.at(-1)!.to, 852);
});

void test("a stretch from the middle counts its frames from its own start", () => {
  const t = timeline([clip("a", 0, 5000), clip("b", 5000, 5000)], 10000);
  const parts = splitSegments(t, 2000, 8000);
  assert.deepEqual(
    parts.map((p) => [p.from, p.to]),
    [
      [0, 90],
      [90, 180],
    ],
  );
});

void test("the code renderer's MP4 is listed as an export of its video, with its version and scenes", () => {
  assert.equal(exportVersion("V7_canh1-5_neu-lich-su_code.mp4", "neu-lich-su"), 7);
  assert.deepEqual(exportRange("V7_canh1-5_neu-lich-su_code.mp4", "neu-lich-su"), { fromScene: 1, toScene: 5 });
  assert.equal(exportVersion("V7_neu-lich-su_code.mp4", "neu-lich-su"), 7);
  assert.equal(exportVersion("V7_neu-lich-su_codex.mp4", "neu-lich-su"), null);
  assert.equal(exportVersion("V7_canh1-5_neu-lich-su.mp4", "neu-lich-su"), 7);
});

void test("what only CapCut draws is counted; a plain timeline has none", () => {
  assert.deepEqual(capcutOnlyFeatures(timeline([clip("a", 0, 1000)])), []);
  const t = timeline([clip("a", 0, 1000), clip("b", 1000, 1000)]);
  t.transitions = [{ afterClipId: "a", ref: { key: "transition:x", name: "x", resourceId: "1", effectId: "1", durationMs: 200 } }];
  assert.deepEqual(capcutOnlyFeatures(t), ["1 chuyển cảnh CapCut"]);
});

void test("words: key-word ranges become their own runs, line breaks start a line, a shadow is turned into pixels", () => {
  const [item] = wordItems(
    [
      {
        id: "t",
        kind: "text",
        text: "AB\nCD",
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
        style: { size: 0.05, bold: false, color: "#ffffff", strokeColor: "#000000", strokeWidth: 0.04, shadow: { color: "#4a2c1a", distance: 10, angle: -45, smoothing: 0 } },
        ranges: [{ start: 1, end: 4, color: "#f2b705" }],
      },
    ],
    1080,
    { fileOf: () => undefined },
  );
  assert.deepEqual(
    item!.lines.map((line) => line.map((r) => [r.text, r.color])),
    [
      [
        ["A", "#ffffff"],
        ["B", "#f2b705"],
      ],
      [
        ["C", "#f2b705"],
        ["D", "#ffffff"],
      ],
    ],
  );
  // −45° points down-right on the screen; no smoothing = a hard shadow.
  assert.ok(item!.shadow!.dx > 0 && item!.shadow!.dy > 0);
  assert.equal(item!.shadow!.blur, 0);
});
