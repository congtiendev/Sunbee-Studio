// Hand edits of situational background music: one stretch off / another track / louder, and a new stretch between two lines.
// Run: npx tsx --test server/modules/edit-plan/music-cue-edits.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EditOp, StoredEditOp } from "../../../shared/edit-overrides.js";
import { TIMELINE_VERSION, type MusicCue, type Timeline } from "../../../shared/timeline.js";
import { applyEdits } from "./apply-edits.js";

const cue = (startMs: number, endMs: number, name = "calm"): MusicCue => ({
  name,
  path: `C:/music/${name}.mp3`,
  durationMs: 120_000,
  lufs: -14,
  targetLufs: -30,
  startMs,
  endMs,
  sourceStartMs: 0,
  fadeInMs: 800,
  fadeOutMs: 1200,
  need: "căng thẳng",
  mood: "tense",
});

const timeline = (cues: MusicCue[]): Timeline => ({
  version: TIMELINE_VERSION,
  videoId: "v",
  name: "t",
  canvas: { ratio: "16:9", width: 1920, height: 1080, fps: 30 },
  durationMs: 30_000,
  media: [{ id: "m1", kind: "audio", path: "C:/voice.mp3", durationMs: 30_000 }],
  visual: [],
  audio: [
    { id: "vo-1", mediaId: "m1", role: "voice", startMs: 0, durationMs: 9000, sourceStartMs: 0, volume: 1 },
    { id: "vo-2", mediaId: "m1", role: "voice", startMs: 10_000, durationMs: 9000, sourceStartMs: 0, volume: 1 },
    { id: "vo-3", mediaId: "m1", role: "voice", startMs: 20_000, durationMs: 9000, sourceStartMs: 0, volume: 1 },
  ],
  subtitles: [
    { id: "t1-1", startMs: 0, durationMs: 9000, text: "Một" },
    { id: "t2-1", startMs: 10_000, durationMs: 9000, text: "Hai" },
    { id: "t3-1", startMs: 20_000, durationMs: 9000, text: "Ba" },
  ],
  subtitleStyle: { size: 0.05, bold: true, color: "#fff", y: 0.8 },
  musicCues: cues,
});

const stored = (op: EditOp): StoredEditOp => ({ ...op, id: "e1", createdAt: "x", source: "sunbee" });
const NEW_TRACK = { path: "C:/music/epic.mp3", name: "epic", durationMs: 90_000, lufs: -12 };

void test("a music stretch can be turned off, and its clips go", () => {
  const { timeline: out, report } = applyEdits(timeline([cue(10_000, 19_000)]), [stored({ kind: "music.cue", anchor: { cueId: "t2-1", offsetMs: 0 }, off: true })]);
  assert.equal(report.applied, 1);
  assert.equal(out.musicCues?.length, 0);
  assert.equal(out.audio.filter((c) => c.role === "music").length, 0);
});

void test("a stretch takes another track and its own level; the others stay", () => {
  const { timeline: out, report } = applyEdits(timeline([cue(0, 9000, "calm"), cue(10_000, 19_000, "tense")]), [
    stored({ kind: "music.cue", anchor: { cueId: "t2-1", offsetMs: 0 }, sound: NEW_TRACK, volume: 0.5 }),
  ]);
  assert.equal(report.applied, 1);
  const [first, second] = out.musicCues!;
  assert.equal(first!.name, "calm");
  assert.equal(second!.name, "epic");
  assert.equal(second!.gain, 0.5);
  const clips = out.audio.filter((c) => c.role === "music");
  assert.ok(clips.some((c) => c.startMs >= 10_000 && c.startMs < 19_000), "the edited stretch is laid again");
  assert.ok(clips.some((c) => c.startMs < 9000), "the other stretch is still there");
});

void test("a new stretch is put between two lines, in order, and its clips are laid", () => {
  const { timeline: out, report } = applyEdits(timeline([cue(0, 9000)]), [
    stored({ kind: "music.add", from: { cueId: "t3-1", offsetMs: 0 }, to: { cueId: "t3-1", offsetMs: 8000 }, sound: NEW_TRACK, volume: 0.8 }),
  ]);
  assert.equal(report.applied, 1);
  assert.deepEqual(out.musicCues!.map((c) => [c.name, c.startMs, c.endMs]), [["calm", 0, 9000], ["epic", 20_000, 28_000]]);
  assert.equal(out.musicCues![1]!.gain, 0.8);
  assert.ok(out.audio.some((c) => c.role === "music" && c.startMs >= 20_000));
});

void test("an edit whose stretch or lines are gone is reported, never guessed at", () => {
  const { report } = applyEdits(timeline([cue(0, 9000)]), [
    stored({ kind: "music.cue", anchor: { cueId: "t9-9", offsetMs: 0 }, off: true }),
    stored({ kind: "music.add", from: { cueId: "t3-1", offsetMs: 5000 }, to: { cueId: "t3-1", offsetMs: 1000 }, sound: NEW_TRACK }),
  ]);
  assert.equal(report.applied, 0);
  assert.equal(report.orphaned.length, 2);
});
