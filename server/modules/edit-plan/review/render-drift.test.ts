import assert from "node:assert/strict";
import { test } from "node:test";
import { driftingShots, parseSsim } from "./render-drift.js";

void test("the SSIM summary is read off ffmpeg's report", () => {
  assert.equal(parseSsim("[Parsed_ssim_4 @ 0x1] SSIM Y:0.871 (8.9) All:0.871234 (8.90)"), 0.871234);
  assert.equal(parseSsim("nothing measured"), null);
});

void test("a shot is off against the video's own level, or under the floor", () => {
  const at = (shot: string, ssim: number) => ({ shot, sec: 1, ssim });
  const { median, drifting } = driftingShots([at("s1/1", 0.82), at("s1/2", 0.8), at("s2/1", 0.78), at("s3/1", 0.55), at("s4/1", 0.79)]);
  assert.equal(median, 0.79);
  assert.deepEqual(drifting.map((d) => d.shot), ["s3/1"]);
  // A render far from its plan everywhere (another build exported): every shot under the whole-render floor is off.
  const low = driftingShots([at("a", 0.5), at("b", 0.52), at("c", 0.9), at("d", 0.3)]);
  assert.deepEqual(low.drifting.map((d) => d.shot), ["d", "a", "b"]);
  assert.deepEqual(driftingShots([]).drifting, []);
});
