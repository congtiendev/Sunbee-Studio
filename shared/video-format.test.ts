import assert from "node:assert/strict";
import { test } from "node:test";
import { ENABLED_VIDEO_FORMATS, isVideoFormat, STUDIO_STEP_KEYS, VIDEO_FORMATS } from "./video-format.js";

void test("the code format is taken out of the app (12/12/2026): no storyboard, world or film step, and no new code video", () => {
  assert.deepEqual(STUDIO_STEP_KEYS.code, ["script"]);
  assert.ok(isVideoFormat("code"));
  assert.deepEqual(VIDEO_FORMATS, ["image", "code", "clip"]);
  assert.ok(!ENABLED_VIDEO_FORMATS.includes("code"));
  assert.ok(ENABLED_VIDEO_FORMATS.includes("image"));
  assert.ok(!ENABLED_VIDEO_FORMATS.includes("clip"));
});
