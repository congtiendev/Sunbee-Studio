// Run: npx tsx --test server/services/capcut/fonts.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { googleFamilyOf, readFontInfo } from "./fonts.js";

void test("catalog names map to Google Fonts family names", () => {
  assert.equal(googleFamilyOf("Coiny-Regular"), "Coiny");
  assert.equal(googleFamilyOf("PlayfairDisplay_Bold"), "Playfair Display");
  assert.equal(googleFamilyOf("OldStandardTT_Regular"), "Old Standard TT");
  assert.equal(googleFamilyOf("SansitaSwashed-Regular"), "Sansita Swashed");
});

void test("a file that isn't a font reads as none", () => {
  assert.equal(readFontInfo(Buffer.from("not a font at all")), null);
});
