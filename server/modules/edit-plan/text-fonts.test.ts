// Run: npx tsx --test server/modules/edit-plan/text-fonts.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultTextFonts } from "./text-fonts.js";

void test("the house fonts, asked of no one: a video with no words of its own on screen (a code video) never queues the font pick", async () => {
  const fonts = await defaultTextFonts("Video code: chữ trên hình đã vẽ trong phim.");
  assert.equal(fonts.chosenBy, "default");
  assert.equal(fonts.reason, "Video code: chữ trên hình đã vẽ trong phim.");
  assert.equal(fonts.title.key, "font:Grandstander_Regular");
  assert.equal(fonts.body.key, "font:Nunito");
});
