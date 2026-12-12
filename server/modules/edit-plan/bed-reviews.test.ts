// The look-back after music stretches and place sounds are chosen: the sound skill's rules applied to what the AI picked.
// Run: npx tsx --test server/modules/edit-plan/bed-reviews.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { reviewAmbiencePicks } from "./ambience-picks-review.js";
import { reviewMusicPicks, type MusicPickLike } from "./music-picks-review.js";

// Ten scenes of 12 s: a 120 s video.
const scenes = Array.from({ length: 10 }, (_, i) => ({ index: i + 1, startMs: i * 12_000, durationMs: 12_000 }));
const pick = (fromScene: number, toScene: number): MusicPickLike => ({ need: "n", fromScene, toScene, mood: "m", track: "t" });

void test("the script's own music stretches stand exactly as written", () => {
  const picks = [pick(1, 8), pick(2, 3), pick(4, 4)];
  assert.deepEqual(reviewMusicPicks(picks, scenes, 120_000, true).picks, picks);
});

void test("an AI-picked music plan: nothing short, nothing overlapping, at most two, under 40% of the video", () => {
  // 12 s scenes: a one-scene stretch is 12 s (long enough). Overlap: the earlier stays.
  const overlap = reviewMusicPicks([pick(1, 2), pick(2, 3)], scenes, 120_000, false);
  assert.deepEqual(overlap.picks.map((p) => [p.fromScene, p.toScene]), [[1, 2]]);
  // Three stretches: the two longest stay (in time order).
  const three = reviewMusicPicks([pick(1, 1), pick(3, 4), pick(6, 7)], scenes, 120_000, false);
  assert.deepEqual(three.picks.map((p) => [p.fromScene, p.toScene]), [[3, 4], [6, 7]]);
  // 40% of 120 s is 48 s: 1–2 (24 s) + 4–5 (24 s) = 48 s fits; 1–3 (36 s) + 5–6 (24 s) = 60 s does not: the shorter goes.
  const share = reviewMusicPicks([pick(1, 3), pick(5, 6)], scenes, 120_000, false);
  assert.deepEqual(share.picks.map((p) => [p.fromScene, p.toScene]), [[1, 3]]);
  assert.equal(share.dropped.length, 1);
  // A stretch pointing at a scene that is not there, and one shorter than 8 s.
  const bad = reviewMusicPicks([pick(1, 99)], scenes, 120_000, false);
  assert.equal(bad.picks.length, 0);
  const short = reviewMusicPicks([pick(1, 1)], [{ index: 1, startMs: 0, durationMs: 5000 }], 120_000, false);
  assert.equal(short.picks.length, 0);
});

void test("one place keeps one recording: no flicker between two, no gap inside a stretch of the same place", () => {
  const short = (index: number, startMs: number) => ({ index, startMs, durationMs: 5000 });
  const long = (index: number, startMs: number) => ({ index, startMs, durationMs: 20_000 });
  const flicker = reviewAmbiencePicks(new Map([[1, "room"], [2, "street"], [3, "room"]]), [long(1, 0), short(2, 20_000), long(3, 25_000)]);
  assert.equal(flicker.chosen.get(2), "room");
  const gap = reviewAmbiencePicks(new Map([[1, "room"], [2, "none"], [3, "room"]]), [long(1, 0), short(2, 20_000), long(3, 25_000)]);
  assert.equal(gap.chosen.get(2), "room");
  assert.equal(gap.changes.length, 1);
  // A long scene is a place of its own; neighbours that differ are left alone; the input is not changed.
  const own = new Map([[1, "room"], [2, "street"], [3, "room"]]);
  const kept = reviewAmbiencePicks(own, [long(1, 0), long(2, 20_000), long(3, 40_000)]);
  assert.equal(kept.chosen.get(2), "street");
  const diff = reviewAmbiencePicks(new Map([[1, "room"], [2, "street"], [3, "rain"]]), [long(1, 0), short(2, 20_000), long(3, 25_000)]);
  assert.equal(diff.changes.length, 0);
  assert.equal(own.get(2), "street");
});

void test("music and ambience each read their own part of the skill", () => {
  const music = editSkillRules("music")!;
  const place = editSkillRules("ambience")!;
  // (video-craft §2 + the format's §2 + audio-mix: music §8, 9; ambience §8, 10.)
  assert.ok(music.includes("## 9. Nhạc nền") && !music.includes("## 10. Âm nền"));
  assert.ok(place.includes("## 10. Âm nền") && !place.includes("## 9. Nhạc nền"));
  assert.ok(music.includes("## 2. Số chung của nhà") && place.includes("## 2. Số chung của nhà"));
});
