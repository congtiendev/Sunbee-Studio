// Run: npx tsx --test server/env.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isInsideDir } from "./env.js";

void test("a file is inside a folder by its path, and on Windows whatever the case of the drive and folders", () => {
  assert.equal(isInsideDir("/data/system-sounds/a.mp3", "/data/system-sounds"), true);
  assert.equal(isInsideDir("/data/system-sounds-other/a.mp3", "/data/system-sounds"), false);
  assert.equal(isInsideDir("/data/system-sounds/../secret.txt", "/data/system-sounds"), false);
  if (process.platform === "win32") {
    assert.equal(isInsideDir("d:/Projects/Sunbee-Studio/data/system-sounds/a.mp3", "D:/Projects/Sunbee-Studio/data/system-sounds"), true);
  }
});
