// Run: npx tsx --test server/modules/edit-plan/review/review-store.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A scratch data dir: never the real data/.
const dir = mkdtempSync(join(tmpdir(), "sunbee-review-"));
process.env.SUNBEE_DATA_DIR = dir;
const {
  opKey,
  pictureView,
  proposalView,
  readReviewStore,
  reviewId,
  writeReviewStore,
} = await import("./review-store.js");
const { setPictureRedo } = await import("./review-loop.js");

const note = (id: string, assetId?: string) => ({
  id,
  sceneIndex: 5,
  shotOrder: 1,
  problem: "điện thoại phải hiện 12, không phải 47",
  severity: "high" as const,
  ...(assetId ? { assetId } : {}),
  redo: false,
  notedAt: "2026-11-23T00:00:00.000Z",
  picks: "a|b",
});

void test("a video with nothing kept reads as empty; what is written reads back", async () => {
  assert.deepEqual(await readReviewStore("v-none"), {
    pending: null,
    declined: [],
    pictures: [],
  });
  const op = { kind: "shot.drop" as const, sceneIndex: 2, shotOrder: 3 };
  await writeReviewStore("v1", {
    pending: {
      round: 1,
      range: { fromScene: 1, toScene: 10 },
      at: "2026-11-23T00:00:00.000Z",
      fixes: [
        {
          id: "f1",
          shot: "s2/3",
          problem: "lặp",
          severity: "low",
          fix: "Bỏ shot này",
          op,
          undo: [],
          history: "s2/3: lặp → shot.drop",
        },
      ],
    },
    declined: [{ text: "s1/1: x", op }],
    pictures: [note("n1", "asset-1")],
  });
  const back = await readReviewStore("v1");
  assert.equal(back.pending?.fixes[0]?.id, "f1");
  assert.equal(opKey(back.declined[0]!.op), opKey(op));
  // What the user is shown carries no edit internals.
  assert.deepEqual(Object.keys(proposalView(back.pending!.fixes[0]!)).sort(), [
    "fix",
    "id",
    "problem",
    "severity",
    "shot",
  ]);
  assert.equal("picks" in pictureView(back.pictures[0]!), false);
});

void test("only a note naming its picture can be sent to step 2; any can be taken back", async () => {
  await writeReviewStore("v2", {
    pending: null,
    declined: [],
    pictures: [note("named", "asset-1"), note("unnamed")],
  });
  const sent = await setPictureRedo("v2", ["named", "unnamed"], true);
  assert.deepEqual(
    sent.map((n) => [n.id, n.redo]),
    [
      ["named", true],
      ["unnamed", false],
    ],
  );
  const back = await setPictureRedo("v2", ["named"], false);
  assert.equal(back.find((n) => n.id === "named")?.redo, false);
});

void test("a no covers the same fix with other numbers, not another picture or sound", async () => {
  const { ideaKey } = await import("./review-store.js");
  const box = (top: number, assetId = "linh") => ({
    kind: "layer.box" as const,
    sceneIndex: 6,
    shotOrder: 1,
    assetId,
    box: { left: 0.4, top, width: 0.1, height: 0.4 },
  });
  assert.equal(ideaKey(box(0.12)), ideaKey(box(0.19)));
  assert.notEqual(ideaKey(box(0.12)), ideaKey(box(0.12, "tung")));
  const move = (path: string, offsetMs: number) => ({
    kind: "sfx.move" as const,
    target: { path, anchor: { cueId: "t8-3", offsetMs: 0 } },
    anchor: { cueId: "t8-4", offsetMs },
  });
  assert.equal(
    ideaKey(move("D:\\s\\anime-wow.mp3", 100)),
    ideaKey(move("d:/s/anime-wow.mp3", 400)),
  );
  assert.notEqual(
    ideaKey(move("d:/s/anime-wow.mp3", 100)),
    ideaKey(move("d:/s/sweat.mp3", 100)),
  );
  assert.equal(ideaKey(null), "");
});

void test("ids are stable for the same thing and differ for another", () => {
  assert.equal(reviewId("v", 5, 1, "x"), reviewId("v", 5, 1, "x"));
  assert.notEqual(reviewId("v", 5, 1, "x"), reviewId("v", 5, 2, "x"));
});

void test("cleanup", () => {
  rmSync(dir, { recursive: true, force: true });
});
