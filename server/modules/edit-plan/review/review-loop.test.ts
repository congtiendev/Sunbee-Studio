// Run: npx tsx --test server/modules/edit-plan/review/review-loop.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { StoredEditOp } from "../../../../shared/edit-overrides.js";
import { against } from "./review-loop.js";

const stored = (op: object, id: string): StoredEditOp => ({
  ...(op as StoredEditOp),
  id,
  createdAt: "",
  source: "ai-review",
});
const sound = {
  path: "D:/x/comedy/twitch.mp3",
  name: "twitch",
  durationMs: 400,
};

void test("removing a sound the review itself added takes the addition back", () => {
  const added = stored(
    {
      kind: "sfx.add",
      sound,
      anchor: { cueId: "t4-2", offsetMs: 1823 },
      volume: 0.5,
    },
    "a1",
  );
  const verdict = against(
    {
      kind: "sfx.remove",
      target: {
        path: "d:/X/Comedy/twitch.mp3",
        anchor: { cueId: "t4-2", offsetMs: 1900 },
      },
    },
    [added],
  );
  assert.deepEqual(verdict, { kind: "undo", id: "a1" });
});

void test("adding back a sound the review removed takes the removal back; the same fix twice is skipped", () => {
  const removed = stored(
    {
      kind: "sfx.remove",
      target: { path: sound.path, anchor: { cueId: "t8-1", offsetMs: 0 } },
    },
    "r1",
  );
  assert.deepEqual(
    against(
      {
        kind: "sfx.add",
        sound,
        anchor: { cueId: "t8-1", offsetMs: 200 },
        volume: 0.5,
      },
      [removed],
    ),
    { kind: "undo", id: "r1" },
  );
  const drop = stored({ kind: "shot.drop", sceneIndex: 2, shotOrder: 2 }, "d1");
  assert.deepEqual(
    against({ kind: "shot.drop", sceneIndex: 2, shotOrder: 2 }, [drop]),
    { kind: "skip" },
  );
  assert.deepEqual(
    against({ kind: "shot.drop", sceneIndex: 3, shotOrder: 1 }, [drop]),
    { kind: "add" },
  );
});

void test("a new box for a picture the review boxed before replaces that box", () => {
  const box = stored(
    {
      kind: "layer.box",
      sceneIndex: 6,
      shotOrder: 1,
      assetId: "linh",
      box: { left: 0.4, top: 0.12, width: 0.1, height: 0.2 },
    },
    "b1",
  );
  assert.deepEqual(
    against(
      {
        kind: "layer.box",
        sceneIndex: 6,
        shotOrder: 1,
        assetId: "linh",
        box: { left: 0.4, top: 0.2, width: 0.1, height: 0.2 },
      },
      [box],
    ),
    { kind: "replace", id: "b1" },
  );
  assert.deepEqual(
    against(
      {
        kind: "layer.box",
        sceneIndex: 6,
        shotOrder: 1,
        assetId: "tung",
        box: { left: 0.1, top: 0.3, width: 0.1, height: 0.2 },
      },
      [box],
    ),
    { kind: "add" },
  );
});
