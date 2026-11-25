// Run: npx tsx --test server/modules/edit-plan/review/export-media.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportSlug, exportVersion } from "./export-files.js";
import { parseAudioReport } from "./export-media.js";

void test("an export of the video is named like its CapCut project", () => {
  const slug = exportSlug("V4 Nếu lịch sử tình dục của mơ");
  assert.equal(exportVersion(`V17_canh1-10_${slug}.mp4`, slug), 17);
  assert.equal(exportVersion(`V3_${slug}.mp4`, slug), 3);
  assert.equal(exportVersion(`v8_CANH1-5_${slug}.MP4`, slug), 8);
});

void test("another video's export, another kind of file, or a path is not this video's", () => {
  const slug = exportSlug("Video A");
  assert.equal(exportVersion("V17_canh1-10_video-b.mp4", slug), null);
  assert.equal(exportVersion(`V17_canh1-10_${slug}.mov`, slug), null);
  assert.equal(exportVersion(`../V17_canh1-10_${slug}.mp4`, slug), null);
  assert.equal(exportVersion(`V17_canh1-10_${slug}-extra.mp4`, slug), null);
});

const REPORT = `
[silencedetect @ 0000] silence_start: 12.04
[silencedetect @ 0000] silence_end: 14.5 | silence_duration: 2.46
[silencedetect @ 0000] silence_start: 20
[silencedetect @ 0000] silence_end: 20.4 | silence_duration: 0.4
[silencedetect @ 0000] silence_start: 47.9
  Summary:

  Integrated loudness:
    I:         -16.8 LUFS
    Threshold: -27.1 LUFS

  Loudness range:
    LRA:         6.3 LU
`;

void test("silences and loudness are read out of ffmpeg's report", () => {
  const facts = parseAudioReport(REPORT, 49.4);
  assert.equal(facts.loudnessLufs, -16.8);
  // The 0.4 s one is too short; the one running to the end is counted.
  assert.deepEqual(facts.silences, [
    { fromSec: 12.04, toSec: 14.5 },
    { fromSec: 47.9, toSec: 49.4 },
  ]);
});

void test("a report with nothing in it has no facts", () => {
  assert.deepEqual(parseAudioReport("", 10), { silences: [] });
});
