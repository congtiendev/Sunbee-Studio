// Run: npx tsx --test server/modules/edit-plan/review/fix-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Timeline } from "../../../../shared/timeline.js";
import { boxOfClip, checkApplied, rulesAt } from "./fix-check.js";

// A 1000×500 frame; a 100×200 px picture "contained" fills it (0.25 × 1.0); at scale 0.4 it is 0.1 wide × 0.4 tall.
const clip = (
  id: string,
  x: number,
  y: number,
  extra: Record<string, unknown> = {},
) =>
  ({
    id,
    mediaId: "m1",
    layer: 3,
    startMs: 0,
    durationMs: 2000,
    fit: "contain",
    transform: { x, y, scale: 0.4, rotation: 0, opacity: 1 },
    origin: { sceneIndex: 6, shotOrder: 1, assetIndex: 3 },
    ...extra,
  }) as unknown as Timeline["visual"][number];
const timeline = (visual: Timeline["visual"]) =>
  ({
    canvas: { width: 1000, height: 500 },
    media: [{ id: "m1", width: 100, height: 200 }],
    visual,
  }) as unknown as Timeline;
const assetIdOf = (scene: number, index: number | undefined) =>
  scene === 6 && index === 3 ? "linh" : undefined;
const scenes = new Set([6]);
// Centred at (0.5, 0.5) the picture's box is [0.45, 0.3, 0.1, 0.4]; the op asks for left 0.75.
const ask = (left: number, top = 0.3) => ({
  kind: "layer.box" as const,
  sceneIndex: 6,
  shotOrder: 1,
  assetId: "linh",
  box: { left, top, width: 0.1, height: 0.4 },
});

void test("a clip's box as shares of the frame", () => {
  const [l, t, w, h] = boxOfClip(timeline([]), clip("c", 0, 0));
  assert.deepEqual(
    [l, t, w, h].map((v) => Math.round(v * 100) / 100),
    [0.45, 0.3, 0.1, 0.4],
  );
});

void test("a box the plan keeps is held", () => {
  const result = checkApplied(
    [ask(0.45)],
    timeline([clip("c", 0, 0)]),
    scenes,
    assetIdOf,
  );
  assert.equal(result.held.length, 1);
  assert.equal(result.ignored.length, 0);
});

void test("a box the builder put back is ignored, with what was asked and what is there", () => {
  // Plan holds the picture at left 0.45; the op asked for 0.75 (the V4 case).
  const result = checkApplied(
    [ask(0.75)],
    timeline([clip("c", 0, 0)]),
    scenes,
    assetIdOf,
  );
  assert.equal(result.ignored.length, 1);
  assert.match(result.ignored[0]!.tried, /trái 75%.*trái 45%/);
  assert.equal(result.ignored[0]!.key, `fix-ignored|box|6|1|linh`);
});

void test("a box the builder laid is judged by where it laid it, not by the clip's start transform", () => {
  // V4 scene 17 shot 3: the clip starts pushed in (×1.5, to the right) but the drawing was laid exactly where asked.
  const pushed = clip("c", 0.6, 0, {
    transform: { x: 0.6, y: 0, scale: 0.6, rotation: 0, opacity: 1 },
    origin: {
      sceneIndex: 6,
      shotOrder: 1,
      assetIndex: 3,
      laid: [0.74, 0.24, 0.1, 0.4],
    },
  });
  const held = checkApplied(
    [ask(0.74, 0.24)],
    timeline([pushed]),
    scenes,
    assetIdOf,
  );
  assert.equal(held.held.length, 1);
  assert.equal(held.ignored.length, 0);
  // …and when it was really laid somewhere else, the laid box is what is reported.
  const moved = checkApplied(
    [ask(0.3, 0.24)],
    timeline([pushed]),
    scenes,
    assetIdOf,
  );
  assert.equal(moved.ignored.length, 1);
  assert.match(moved.ignored[0]!.tried, /Bản dựng đang đặt: trái 74%/);
});

void test("the longest clip of a sprite decides, other scenes and unknown pictures are not judged", () => {
  const sprite = [
    clip("a", 0, 0, { durationMs: 100 }),
    clip("b", 0.5, 0, { durationMs: 2000 }),
  ];
  // 'b' is at x 0.5 → left 0.7: the op asking for 0.7 holds even though the short clip is elsewhere.
  assert.equal(
    checkApplied([ask(0.7)], timeline(sprite), scenes, assetIdOf).held.length,
    1,
  );
  assert.deepEqual(
    checkApplied([ask(0.7)], timeline(sprite), new Set([7]), assetIdOf),
    { held: [], ignored: [] },
  );
  assert.deepEqual(
    checkApplied(
      [{ ...ask(0.7), assetId: "someone-else" }],
      timeline(sprite),
      scenes,
      assetIdOf,
    ),
    { held: [], ignored: [] },
  );
});

void test("a dropped shot that is still on the timeline is ignored", () => {
  const drop = { kind: "shot.drop" as const, sceneIndex: 6, shotOrder: 1 };
  assert.equal(
    checkApplied([drop], timeline([clip("c", 0, 0)]), scenes, assetIdOf).ignored
      .length,
    1,
  );
  assert.equal(
    checkApplied([drop], timeline([]), scenes, assetIdOf).held.length,
    1,
  );
});

void test("the rules that touched a shot, without the review's own notes", () => {
  const diagnostics = [
    { ruleId: "LAY_REACTION_CLEAR", sceneIndex: 6, shotOrder: 1 },
    { ruleId: "LAY_REVIEW_BOX", sceneIndex: 6, shotOrder: 1 },
    { ruleId: "LAY_PEOPLE_SPREAD", sceneIndex: 6, shotOrder: 1 },
    { ruleId: "LAY_PEOPLE_SPREAD", sceneIndex: 6, shotOrder: 1 },
    { ruleId: "LAY_X", sceneIndex: 6, shotOrder: 2 },
    { ruleId: "REVIEW_ROUND", sceneIndex: 6 },
    { ruleId: "AUD_OTHER", sceneIndex: 7, shotOrder: 1 },
  ];
  assert.deepEqual(rulesAt(diagnostics, 6, 1), [
    "LAY_REACTION_CLEAR",
    "LAY_PEOPLE_SPREAD",
  ]);
});

void test("an older box edit replaced by a newer one of another shot of the carried picture is not ignored", () => {
  // V4 s17/3: the picture runs on from shot 1 into shot 2; shot 2's own (older) edit gave way to shot 1's newer one.
  const inShot2 = clip("c2", 0, 0, {
    origin: { sceneIndex: 6, shotOrder: 2, assetIndex: 3 },
  });
  const older = { ...ask(0.75), shotOrder: 2 };
  const newer = ask(0.45);
  const result = checkApplied(
    [older, newer],
    timeline([clip("c1", 0, 0), inShot2]),
    scenes,
    assetIdOf,
  );
  assert.equal(result.ignored.length, 0);
  assert.equal(result.held.length, 2);
  // The other way round (shot 2's edit is the newer one) it IS ignored: the builder should have moved the picture.
  const flipped = checkApplied(
    [newer, older],
    timeline([clip("c1", 0, 0), inShot2]),
    scenes,
    assetIdOf,
  );
  assert.equal(flipped.ignored.length, 1);
});

void test("a hand slid down to keep its cut on the frame's edge is not an ignored fix", () => {
  // V4 s23/1: asked for top 3%, built at the same left and size with its wrist on the bottom edge.
  // The clip sits at [0.45, 0.6, 0.1, 0.4]: its bottom on the frame's bottom.
  const atBottom = clip("c", 0, 0.6);
  const asked = { ...ask(0.45, 0.3) };
  const limb = checkApplied([asked], timeline([atBottom]), scenes, assetIdOf, (id) => id === "linh");
  assert.equal(limb.ignored.length, 0);
  // The same for a picture that is not a hand: ignored.
  const other = checkApplied([asked], timeline([atBottom]), scenes, assetIdOf);
  assert.equal(other.ignored.length, 1);
});
