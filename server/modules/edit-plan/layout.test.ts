import { strict as assert } from "node:assert";
import { test } from "node:test";
import { IDENTITY_TRANSFORM } from "../../../shared/timeline.js";
import { fitInside, halfExtents, placementFromBox, placementScale, restOn } from "./layout.js";

const canvas = { width: 1920, height: 1080 };
const place = (box: Parameters<typeof placementFromBox>[0], image: { width: number; height: number }, rest?: "bottom" | "centre") => {
  const p = placementFromBox(box, image, canvas, rest);
  let base = fitInside({ ...IDENTITY_TRANSFORM, x: p.x, y: p.y, scale: placementScale(p, image, canvas) }, image, canvas);
  if (p.bottom !== null) base = restOn(base, p.bottom, image, canvas);
  const e = halfExtents(base, image, canvas);
  // Edges as shares of the frame (0–1 from the top-left).
  return { left: (base.x - e.hw + 1) / 2, right: (base.x + e.hw + 1) / 2, top: (base.y - e.hh + 1) / 2, bottom: (base.y + e.hh + 1) / 2 };
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.006, `${a} ≈ ${b}`);

void test("a tall figure fills its box's height, centred across it, standing on its bottom", () => {
  const r = place({ left: 0.55, top: 0.3, width: 0.3, height: 0.6 }, { width: 200, height: 400 });
  near(r.bottom, 0.9);
  near(r.top, 0.3);
  near((r.left + r.right) / 2, 0.7);
});

void test("a picture wider than its box fills the box's width and rests on the box's bottom (the desk top), not its middle", () => {
  // A 2:1 picture in a box 768×432 px (≈1.78:1): the width binds, the picture is shorter than the box.
  const r = place({ left: 0.3, top: 0.4, width: 0.4, height: 0.4 }, { width: 2000, height: 1000 });
  near(r.right - r.left, 0.4);
  near(r.bottom, 0.8);
  assert.ok(r.top > 0.4 + 0.02);
});

void test("a picture narrower than its box fills the box's height (contain)", () => {
  const r = place({ left: 0.3, top: 0.4, width: 0.4, height: 0.4 }, { width: 1400, height: 1000 });
  near(r.bottom - r.top, 0.4);
  near((r.left + r.right) / 2, 0.5);
});

void test("words sit in the middle of their box", () => {
  const r = place({ left: 0.1, top: 0.1, width: 0.4, height: 0.2 }, { width: 800, height: 100 }, "centre");
  near((r.top + r.bottom) / 2, 0.2);
});

void test("a whole-frame transition composes onto the shot's own camera and never uncovers the frame", async () => {
  const { composeKnots, wholeFrameLook } = await import("./layout.js");
  // No camera of its own: the transition's move as it is.
  const punch = wholeFrameLook("crashZoom", 1)!.camera!;
  assert.deepEqual(composeKnots([], punch).map((k) => [k.atMs, k.s]), punch.map((k) => [k.atMs, k.s]));
  // A slow push-in under it: scales multiply.
  const both = composeKnots([{ atMs: 0, s: 1, cx: 0, cy: 0 }, { atMs: 1000, s: 1.1, cx: 0, cy: 0 }], punch);
  assert.ok(both[0]!.s > 1.11 && both[0]!.s < 1.13, `punch starts at ${both[0]!.s}`);
  assert.ok(Math.abs(both.at(-1)!.s - 1.1) < 1e-9);
  // A whip pan slides at most as far as its scale covers, and alternates sides.
  for (const order of [1, 2]) {
    for (const k of wholeFrameLook("whipPan", order)!.camera!) assert.ok(Math.abs(k.cx) <= k.s - 1 + 1e-9, `edge shows at ${k.atMs} ms`);
  }
  assert.equal(Math.sign(wholeFrameLook("whipPan", 1)!.camera![0]!.cx), -Math.sign(wholeFrameLook("whipPan", 2)!.camera![0]!.cx));
  // The soft ones are fades; a plain cut has no whole-frame look.
  assert.ok(wholeFrameLook("dissolve", 1)!.fadeMs! >= 400);
  assert.equal(wholeFrameLook("cut", 1), null);
  assert.equal(wholeFrameLook("pushIn", 1), null);
});

void test("the pictures that end at the cut fade out over its last part; the backdrop and later clips are left alone", async () => {
  const { fadeOutEndingAt } = await import("./layout.js");
  const clip = (id: string, layer: number, startMs: number, durationMs: number, keyframes?: { atMs: number; x: number; y: number; scale: number }[]) =>
    ({ id, mediaId: "m", role: layer ? "cutout" : "background", startMs, durationMs, layer, fit: "contain", transform: { ...IDENTITY_TRANSFORM }, ...(keyframes ? { keyframes } : {}) }) as never;
  const bg = clip("bg", 0, 0, 3000);
  const person = clip("p", 1, 0, 3000);
  const moving = clip("m", 2, 1000, 2000, [{ atMs: 0, x: 0, y: 0, scale: 1 }, { atMs: 2000, x: 0, y: 0, scale: 1.1 }]);
  const later = clip("later", 1, 3000, 2000);
  const early = clip("early", 1, 0, 1500);
  const faded = fadeOutEndingAt([bg, person, moving, later, early], 3000, 250);
  assert.equal(faded, 2);
  assert.equal((bg as { keyframes?: unknown }).keyframes, undefined);
  assert.equal((later as { keyframes?: unknown }).keyframes, undefined);
  assert.equal((early as { keyframes?: unknown }).keyframes, undefined);
  const p = (person as { keyframes: { atMs: number; opacity: number }[] }).keyframes;
  assert.deepEqual(p.map((k) => [k.atMs, k.opacity]), [[0, 1], [2750, 1], [3000, 0]]);
  // A moving clip keeps its own motion up to the fade, and its scale is carried through it.
  const m = (moving as { keyframes: { atMs: number; scale: number; opacity: number }[] }).keyframes;
  assert.deepEqual(m.map((k) => k.atMs), [0, 1750, 2000]);
  assert.ok(m[1]!.scale > 1.08 && m[1]!.scale < 1.1);
  assert.equal(m[0]!.opacity, 1);
  assert.equal(m.at(-1)!.opacity, 0);
});

void test("a cross-dissolve keeps the outgoing pictures on a layer of their own and fades them out over the next shot", async () => {
  const { crossfadeEndingAt, CROSSFADE_LIFT, wholeFrameLook } = await import("./layout.js");
  assert.equal(wholeFrameLook("dissolve", 1)!.cross, true);
  assert.equal(wholeFrameLook("fadeBlack", 1)!.cross, undefined);
  const clip = (id: string, layer: number, startMs: number, durationMs: number) =>
    ({ id, mediaId: "m", role: layer ? "cutout" : "background", startMs, durationMs, layer, fit: "contain", transform: { ...IDENTITY_TRANSFORM } }) as never;
  const bg = clip("bg", 0, 0, 3000);
  const person = clip("p", 1, 0, 3000);
  const later = clip("later", 1, 3000, 2000);
  assert.equal(crossfadeEndingAt([bg, person, later], 3000, 500), 1);
  const p = person as unknown as { layer: number; durationMs: number; keyframes: { atMs: number; opacity: number }[] };
  assert.equal(p.layer, 1 + CROSSFADE_LIFT);
  assert.equal(p.durationMs, 3500);
  assert.deepEqual(p.keyframes.map((k) => [k.atMs, k.opacity]), [[0, 1], [3000, 1], [3500, 0]]);
  // The new shot's clip on the old layer number no longer collides with it, and the backdrop is untouched.
  assert.equal((later as unknown as { layer: number }).layer, 1);
  assert.equal((bg as unknown as { durationMs: number }).durationMs, 3000);
});

void test("a slide intro starts to the side and lands on its place; a wipe alternates sides", async () => {
  const { animateLayer, wholeFrameLook } = await import("./layout.js");
  const base = { ...IDENTITY_TRANSFORM };
  const right = animateLayer([], base, 0, 2000, { kind: "slide", durationMs: 300, distance: 0.4 });
  assert.equal(right.transform.x, 0.4);
  const frames = right.keyframes!;
  assert.equal(frames.at(-1)!.x, 0);
  // Cubic out: most of the way is covered early, then it slows into its place.
  const early = frames.find((k) => k.atMs >= 100)!;
  assert.ok(early.x! < 0.4 * 0.4, `x at ${early.atMs} ms is ${early.x}`);
  // Opacity comes up with it.
  assert.ok(frames[0]!.opacity! < 0.2 && frames.at(-1)!.opacity === 1);
  const left = animateLayer([], base, 0, 2000, { kind: "slide", durationMs: 300, distance: -0.4 });
  assert.equal(left.transform.x, -0.4);
  // The wipes: a slide each, from opposite sides on neighbouring shots; the page turn is the shorter one.
  const a = wholeFrameLook("maskWipe", 1)!.slide!;
  const b = wholeFrameLook("maskWipe", 2)!.slide!;
  assert.equal(Math.sign(a.distance), -Math.sign(b.distance));
  assert.ok(wholeFrameLook("paperWipe", 1)!.slide!.ms < a.ms);
});

void test("no whole-frame move goes past the house limit of 12% zoom", async () => {
  const { wholeFrameLook } = await import("./layout.js");
  for (const type of ["crashZoom", "whipPan"]) for (const order of [1, 2]) for (const k of wholeFrameLook(type, order)!.camera!) assert.ok(k.s <= 1.12 + 1e-9, `${type}: ${k.s}`);
});

void test("a walk-in starts beyond the edge at full opacity and slows into its place", async () => {
  const { animateLayer } = await import("./layout.js");
  const base = { ...IDENTITY_TRANSFORM, x: 0.3 };
  const walked = animateLayer([], base, 0, 3000, { kind: "walk", durationMs: 900, distance: 1.1 });
  assert.equal(walked.transform.x, 1.4);
  assert.equal(walked.transform.opacity, 1);
  const frames = walked.keyframes!;
  assert.equal(frames.find((k) => k.atMs === 900)!.x, 0.3);
  // Decelerating: the first half of the time covers more than half of the way.
  const half = frames.find((k) => k.atMs >= 450)!;
  assert.ok(1.4 - half.x! > 0.55 * 1.1, `x at ${half.atMs} ms is ${half.x}`);
  // No fade on the way: it is fully there from the first frame.
  assert.ok(frames.every((k) => k.opacity === 1));
});

void test("a walk-out takes the figure past the edge over the last of the shot, and only the clips in that window", async () => {
  const { walkOutEnding } = await import("./layout.js");
  const clip = (id: string, startMs: number, durationMs: number) =>
    ({ id, mediaId: "m", role: "cutout", startMs, durationMs, layer: 1, fit: "contain", transform: { ...IDENTITY_TRANSFORM, x: 0.4 } }) as never;
  const early = clip("a", 0, 1000);
  const late = clip("b", 1000, 1000);
  const moved = walkOutEnding([early, late], 2000, 900, 1);
  assert.equal(moved, 1);
  assert.equal((early as { keyframes?: unknown }).keyframes, undefined);
  const k = (late as unknown as { keyframes: { atMs: number; x: number }[] }).keyframes;
  assert.equal(k.at(-1)!.atMs, 1000);
  assert.ok(Math.abs(k.at(-1)!.x - 1.4) < 1e-6);
  // The window starts at 1100 ms (100 ms into this clip): the figure is still in place there, and accelerates away.
  assert.ok(Math.abs(k[0]!.x - 0.4) < 1e-6 && k[1]!.atMs === 100 && Math.abs(k[1]!.x - 0.4) < 1e-6);
  const mid = k.find((f) => f.atMs >= 550)!;
  assert.ok(mid.x - 0.4 < 0.5 * 1, `x at ${mid.atMs} ms is ${mid.x}`);
});

void test("detail shots keep their real size: the camera move shrinks with the shot size", async () => {
  const { cameraGainFor, cameraKnots } = await import("./layout.js");
  assert.ok(cameraGainFor("extremeCloseUp") < cameraGainFor("closeUp") && cameraGainFor("closeUp") < cameraGainFor("wide"));
  assert.equal(cameraGainFor("wide"), 1);
  const full = cameraKnots("zoom", 3000, 1, 1).at(-1)!.s;
  const detail = cameraKnots("zoom", 3000, 1, cameraGainFor("extremeCloseUp")).at(-1)!.s;
  assert.ok(detail - 1 < (full - 1) * 0.5);
});

void test("two dissolves in a row lift their pictures to different layers, never onto one another", async () => {
  const { crossfadeEndingAt, CROSSFADE_LIFT } = await import("./layout.js");
  const clip = (id: string, layer: number, startMs: number, durationMs: number) =>
    ({ id, mediaId: "m", role: "cutout", startMs, durationMs, layer, fit: "contain", transform: { ...IDENTITY_TRANSFORM } }) as never;
  // Shot A (0–3 s), a one-shot scene B (3–6 s) that dissolves out too, then C: B is lifted first, then A's tail needs a layer.
  const a = clip("a", 1, 0, 3000);
  const b = clip("b", 1, 3000, 3000);
  const c = clip("c", 1, 6000, 3000);
  const all = [a, b, c];
  crossfadeEndingAt(all, 6000, 300);
  crossfadeEndingAt(all, 3000, 300);
  const layerOf = (x: unknown) => (x as { layer: number }).layer;
  assert.equal(layerOf(b), 1 + CROSSFADE_LIFT);
  assert.equal(layerOf(a), 1 + 2 * CROSSFADE_LIFT);
});
