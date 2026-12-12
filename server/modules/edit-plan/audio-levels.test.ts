import assert from "node:assert/strict";
import { test } from "node:test";
import { MIX_PEAK_CEILING_DB, VOICE_TARGET_LUFS } from "./audio-levels.js";

// audio-mix §8 / video-craft §2: YouTube plays everything at −14 LUFS, so a film made at −16 played ~2 dB quieter.
test("the voice and the mix aim at −14 LUFS with peaks under −1 dBTP", () => {
  assert.equal(VOICE_TARGET_LUFS, -14);
  assert.equal(MIX_PEAK_CEILING_DB, -1);
});

test("the export look flags peaks above the mix's own ceiling", async () => {
  const { HOT_PEAK_DB } = await import("./review/export-media.js");
  assert.equal(HOT_PEAK_DB, MIX_PEAK_CEILING_DB);
});
