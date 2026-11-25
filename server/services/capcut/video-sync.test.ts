import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { copyNewVideos } from "./video-sync.js";

void test("new finished videos are copied, once, never the originals moved; old ones wait for the backfill", async () => {
  const root = mkdtempSync(join(tmpdir(), "sunbee-vsync-"));
  const source = join(root, "capcut");
  const target = join(root, "videos");
  mkdirSync(source);
  writeFileSync(join(source, "V1_new.mp4"), "new-video");
  writeFileSync(join(source, "notes.txt"), "not a video");
  writeFileSync(join(source, "old.mp4"), "old-video");
  const longAgo = new Date(Date.now() - 3 * 86_400_000);
  utimesSync(join(source, "old.mp4"), longAgo, longAgo);

  const first = await copyNewVideos(source, target, 20, Date.now() - 60_000);
  assert.deepEqual(first, ["V1_new.mp4"]);
  assert.equal(readFileSync(join(target, "V1_new.mp4"), "utf8"), "new-video");
  assert.ok(existsSync(join(source, "V1_new.mp4")), "the original stays");
  assert.ok(!existsSync(join(target, "old.mp4")) && !existsSync(join(target, "notes.txt")));
  assert.ok(!existsSync(join(target, "V1_new.mp4.part")));

  // Nothing new: nothing copied. A file with another size is copied again.
  assert.deepEqual(await copyNewVideos(source, target, 20, Date.now() - 60_000), []);
  writeFileSync(join(source, "V1_new.mp4"), "new-video-longer");
  assert.deepEqual(await copyNewVideos(source, target, 20, Date.now() - 60_000), ["V1_new.mp4"]);
  // The backfill takes the old one too.
  assert.deepEqual((await copyNewVideos(source, target, 20, 0)).sort(), ["old.mp4"]);
});
