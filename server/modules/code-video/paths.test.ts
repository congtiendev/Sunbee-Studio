// Run: npx tsx --test server/modules/code-video/paths.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { codeVideoDir, coverFontsDir, textFontFile } from "./paths.js";

// A scratch data dir under data/scratch: never the real data/, nothing on C:.
mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "code-video-paths-"));
const before = process.env.SUNBEE_DATA_DIR;
after(() => {
  if (before === undefined) delete process.env.SUNBEE_DATA_DIR;
  else process.env.SUNBEE_DATA_DIR = before;
  rmSync(dir, { recursive: true, force: true });
});

void test("the machinery and fonts are found in the data folder the app runs on (prod runs from its release folder)", () => {
  const data = join(dir, "data");
  mkdirSync(join(data, "code-video", "node_modules"), { recursive: true });
  mkdirSync(join(data, "cache", "cover-fonts", "7267823191416902205"), { recursive: true });
  writeFileSync(join(data, "cache", "cover-fonts", "7267823191416902205", "ReadexPro-bold.ttf"), "");
  process.env.SUNBEE_DATA_DIR = data;
  assert.equal(codeVideoDir(), join(data, "code-video"));
  assert.equal(coverFontsDir(), join(data, "cache", "cover-fonts"));
  assert.equal(textFontFile(), join(data, "cache", "cover-fonts", "7267823191416902205", "ReadexPro-bold.ttf"));
});

void test("a data folder without them (a test's scratch data) falls back to the checkout's data folder", () => {
  // Painted worlds live in `code-video/worlds` of the data: that folder alone is not the machinery.
  mkdirSync(join(dir, "empty", "code-video", "worlds"), { recursive: true });
  process.env.SUNBEE_DATA_DIR = join(dir, "empty");
  assert.equal(codeVideoDir(), join(process.cwd(), "data", "code-video"));
  assert.equal(coverFontsDir(), join(process.cwd(), "data", "cache", "cover-fonts"));
});
