import assert from "node:assert/strict";
import { test } from "node:test";
import { ENABLED_VIDEO_FORMATS, isVideoFormat, STUDIO_STEP_KEYS, VIDEO_FORMATS } from "./video-format.js";

void test("a code video is filmed in pop-up paper: its step, then the film edited and shown; the clip format isn't made yet", () => {
  assert.deepEqual(STUDIO_STEP_KEYS.code, ["script", "world", "editPlan", "film"]);
  assert.ok(isVideoFormat("code"));
  assert.deepEqual(VIDEO_FORMATS, ["image", "code", "clip"]);
  assert.ok(ENABLED_VIDEO_FORMATS.includes("code"));
  assert.ok(ENABLED_VIDEO_FORMATS.includes("image"));
  assert.ok(!ENABLED_VIDEO_FORMATS.includes("clip"));
});
