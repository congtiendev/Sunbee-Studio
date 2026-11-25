// Hand edits: what a CapCut project change looks like (diffDraft) and how it's put back (applyEdits).
// Run: npx tsx --test server/modules/edit-plan/edit-sync.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EditOp, StoredEditOp } from "../../../shared/edit-overrides.js";
import { TIMELINE_VERSION, type Timeline } from "../../../shared/timeline.js";
import type { DraftRead, DraftSegment } from "../../services/capcut/reader.js";
import { anchorAt, snapshotOf, timeOfAnchor } from "../../services/capcut/sync.js";
import { applyEdits } from "./apply-edits.js";
import { diffDraft } from "./pull-changes.js";

const SFX = "C:/sounds/pop.mp3";
const timeline = (): Timeline => ({
  version: TIMELINE_VERSION,
  videoId: "v",
  name: "t",
  canvas: { ratio: "16:9", width: 1920, height: 1080, fps: 30 },
  durationMs: 20_000,
  media: [
    { id: "m1", kind: "audio", path: "C:/voice.mp3", durationMs: 20_000 },
    { id: "m2", kind: "audio", path: SFX, durationMs: 600 },
    { id: "m3", kind: "image", path: "C:/a.png", width: 10, height: 10 },
  ],
  visual: [
    { id: "s1-1-bg-1", mediaId: "m3", role: "background", startMs: 0, durationMs: 5000, layer: 0, fit: "cover", transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
    { id: "s1-2-bg-1", mediaId: "m3", role: "background", startMs: 5000, durationMs: 5000, layer: 0, fit: "cover", transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
  ],
  audio: [
    { id: "vo-1", mediaId: "m1", role: "voice", startMs: 0, durationMs: 9000, sourceStartMs: 0, volume: 1 },
    { id: "vo-2", mediaId: "m1", role: "voice", startMs: 10_000, durationMs: 9000, sourceStartMs: 0, volume: 1 },
    { id: "sfx-1", mediaId: "m2", role: "sfx", startMs: 2500, durationMs: 600, sourceStartMs: 0, volume: 0.5 },
    { id: "sfx-2", mediaId: "m2", role: "sfx", startMs: 12_300, durationMs: 600, sourceStartMs: 0, volume: 0.5 },
  ],
  subtitles: [
    { id: "t1-1", startMs: 0, durationMs: 4000, text: "Một" },
    { id: "t1-2", startMs: 4000, durationMs: 5000, text: "Hai" },
    { id: "t2-1", startMs: 10_000, durationMs: 4000, text: "Ba" },
  ],
  subtitleStyle: { size: 0.05, bold: true, color: "#fff", y: 0.8 },
});

/** The draft as CapCut would hold it: every segment unchanged, then `edit` applied. */
function draftOf(t: Timeline, edit: (segments: Map<string, DraftSegment>) => void): { snapshot: ReturnType<typeof snapshotOf>; draft: DraftRead } {
  const ids = new Map<string, string>();
  for (const c of [...t.visual, ...t.audio, ...t.subtitles]) ids.set(c.id, `seg-${c.id}`);
  const snapshot = snapshotOf(t, ids, "d");
  const segments = new Map<string, DraftSegment>();
  const track = (clipId: string) => (clipId.startsWith("vo") ? "voice" : clipId.startsWith("sfx") ? "sfx" : clipId.startsWith("t") ? "subtitles" : "sunbee_background");
  for (const s of snapshot.segments) {
    segments.set(s.segmentId, {
      id: s.segmentId,
      trackName: track(s.clipId),
      trackType: s.kind === "visual" ? "video" : s.kind === "subtitle" ? "text" : "audio",
      startMs: s.startMs,
      durationMs: s.durationMs,
      volume: s.volume ?? 1,
      materialId: `mat-${s.clipId}`,
    });
  }
  edit(segments);
  const texts = new Map(snapshot.segments.filter((s) => s.text !== undefined).map((s) => [`mat-${s.clipId}`, s.text!]));
  return { snapshot, draft: { file: "x", savedAt: new Date(), segments, audios: new Map(), texts } };
}

void test("an unedited project has no changes, whatever CapCut's frame rounding does", () => {
  const { snapshot, draft } = draftOf(timeline(), (segments) => {
    for (const s of segments.values()) {
      s.startMs += 20;
      s.durationMs -= 15;
    }
  });
  assert.deepEqual(diffDraft(snapshot, draft), []);
});

void test("a removed, moved and quieter sound, an edited line and a trimmed picture are all found", () => {
  const { snapshot, draft } = draftOf(timeline(), (segments) => {
    segments.delete("seg-sfx-1");
    segments.get("seg-sfx-2")!.startMs += 700;
    segments.get("seg-sfx-2")!.volume = 0.2;
    segments.get("seg-s1-1-bg-1")!.durationMs -= 500;
  });
  draft.texts.set("mat-t1-2", "Hai (sửa)");
  const kinds = diffDraft(snapshot, draft).map((c) => c.op.kind).sort();
  assert.deepEqual(kinds, ["sfx.move", "sfx.remove", "sfx.volume", "text.edit", "visual.trim"]);
});

void test("a cut silence is one gap change, and what rode along with it is not an edit", () => {
  const { snapshot, draft } = draftOf(timeline(), (segments) => {
    // vo-2 and everything after it moves 800 ms earlier.
    for (const s of segments.values()) if (s.startMs >= 10_000) s.startMs -= 800;
  });
  const changes = diffDraft(snapshot, draft);
  assert.equal(changes.length, 1);
  assert.equal(changes[0]!.op.kind, "gap.set");
  assert.equal(changes[0]!.supported, true);
});

void test("a sound anchors to its subtitle line and follows it", () => {
  const t = timeline();
  const anchor = anchorAt(t.subtitles, 12_300)!;
  assert.deepEqual(anchor, { cueId: "t2-1", offsetMs: 2300 });
  const later = timeline();
  later.subtitles[2]!.startMs = 11_000;
  assert.equal(timeOfAnchor(later.subtitles, anchor), 13_300);
});

const stored = (op: EditOp): StoredEditOp => ({ ...op, id: "e", createdAt: "", source: "sunbee" });

void test("saved edits are put back on a rebuilt timeline, and a target that is gone is reported, not guessed", () => {
  const t = timeline();
  // The rebuild moved the whole second scene 1 s later: the sound edits still land on their lines.
  t.subtitles[2]!.startMs = 11_000;
  t.audio.find((c) => c.id === "sfx-2")!.startMs = 13_300;
  const { timeline: out, report } = applyEdits(t, [
    stored({ kind: "sfx.remove", target: { path: SFX, anchor: { cueId: "t1-1", offsetMs: 2500 } } }),
    stored({ kind: "sfx.volume", target: { path: SFX, anchor: { cueId: "t2-1", offsetMs: 2300 } }, volume: 0.9 }),
    stored({ kind: "visual.trim", clipId: "s1-1-bg-1", startDeltaMs: 0, durationDeltaMs: -500 }),
    stored({ kind: "text.edit", clipId: "t1-2", text: "Hai (sửa)" }),
    stored({ kind: "visual.remove", clipId: "s9-9-bg-1" }),
    stored({ kind: "sfx.add", sound: { path: "C:/sounds/new.mp3", name: "new", durationMs: 900 }, anchor: { cueId: "t1-2", offsetMs: 500 }, volume: 0.7 }),
    stored({ kind: "gap.set", afterVoiceClip: "vo-1", ms: 300 }),
  ]);
  assert.equal(report.applied, 6);
  assert.deepEqual(report.orphaned.map((o) => o.kind), ["visual.remove"]);
  assert.deepEqual(report.unsupported, []);
  assert.equal(out.audio.some((c) => c.id === "sfx-1"), false);
  assert.equal(out.audio.find((c) => c.id === "sfx-2")!.volume, 0.9);
  assert.equal(out.visual[0]!.durationMs, 4500);
  assert.equal(out.subtitles[1]!.text, "Hai (sửa)");
  const added = out.audio.find((c) => c.id === "sfx-edit-1")!;
  assert.equal(added.startMs, 4500);
  assert.equal(out.media.find((m) => m.id === added.mediaId)!.path, "C:/sounds/new.mp3");
});

void test("cutting a silence moves everything after it and shortens what spans it", () => {
  const t = timeline();
  t.audio.push({ id: "mus-1", mediaId: "m1", role: "music", startMs: 0, durationMs: 20_000, sourceStartMs: 0, volume: 0.1 });
  t.musicBed = { name: "bed", path: "C:/voice.mp3", durationMs: 40_000, lufs: -20, targetLufs: -30 };
  // vo-1 ends at 9000, vo-2 starts at 10000: a 1 s silence cut to 0.2 s.
  const { timeline: out, report } = applyEdits(t, [stored({ kind: "gap.set", afterVoiceClip: "vo-1", ms: 200 })]);
  assert.equal(report.applied, 1);
  assert.equal(out.audio.find((c) => c.id === "vo-2")!.startMs, 9200);
  assert.equal(out.audio.find((c) => c.id === "sfx-2")!.startMs, 11_500);
  assert.equal(out.subtitles.find((c) => c.id === "t2-1")!.startMs, 9200);
  // The second picture (5000–10000) spans the silence: it ends where the next voice now starts.
  assert.equal(out.visual[1]!.startMs + out.visual[1]!.durationMs, 9200);
  assert.equal(out.durationMs, 19_200);
  // The music bed is laid out again over the shorter video.
  const music = out.audio.filter((c) => c.role === "music");
  assert.equal(music.at(-1)!.startMs + music.at(-1)!.durationMs, 19_200);
});

void test("the music bed can be turned off or swapped", () => {
  const t = timeline();
  t.audio.push({ id: "music-1", mediaId: "m1", role: "music", startMs: 0, durationMs: 20_000, sourceStartMs: 0, volume: 0.1 });
  t.musicBed = { name: "bed", path: "C:/voice.mp3", durationMs: 40_000, lufs: -20, targetLufs: -30 };
  assert.equal(applyEdits(t, [stored({ kind: "music.set", off: true })]).timeline.audio.some((c) => c.role === "music"), false);
  const swapped = applyEdits(t, [stored({ kind: "music.set", sound: { path: "C:/other.mp3", name: "other", durationMs: 60_000, lufs: -25 } })]).timeline;
  const clips = swapped.audio.filter((c) => c.role === "music");
  assert.ok(clips.length > 0);
  assert.equal(swapped.media.find((m) => m.id === clips[0]!.mediaId)!.path, "C:/other.mp3");
});
