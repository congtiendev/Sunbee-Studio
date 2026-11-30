// Run: npx tsx --test server/modules/edit-plan/seat-on-surface.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { seatOnSurfaces } from "./tasks/place-layers.js";

// V4 s10/1: the coffee table's top face is seen from 72% to 92% of the frame's height.
const table = { surface: "mặt bàn nước", surfaceTop: 0.72, surfaceBottom: 0.92 };

void test("a plate put above the table's far edge is moved down to lie wholly on its top", () => {
  const { boxes, moved } = seatOnSurfaces(
    [{ id: "plate", left: 0.51, top: 0.57, width: 0.1, height: 0.06 }],
    [{ id: "plate", ...table, flat: true }],
  );
  const plate = boxes[0]!;
  assert.ok(plate.top >= 0.72 && plate.top + plate.height <= 0.92, JSON.stringify(plate));
  assert.equal(plate.left, 0.51); // across: as the AI put it
  assert.equal(moved.length, 1);
});

void test("a basket standing on the table gets its foot inside the top face", () => {
  const { boxes } = seatOnSurfaces(
    [{ id: "basket", left: 0.38, top: 0.5, width: 0.11, height: 0.14 }],
    [{ id: "basket", ...table, flat: false }],
  );
  const foot = boxes[0]!.top + boxes[0]!.height;
  assert.ok(foot > 0.75 && foot <= 0.92, String(foot));
});

void test("things already on their surface, and things on none, stay where they are", () => {
  const on = { id: "cup", left: 0.3, top: 0.7, width: 0.05, height: 0.1 };
  const free = { id: "man", left: 0.5, top: 0.1, width: 0.3, height: 0.9 };
  const { boxes, moved } = seatOnSurfaces([on, free], [{ id: "cup", ...table, flat: false }]);
  assert.deepEqual(boxes, [on, free]);
  assert.deepEqual(moved, []);
});

// V25 s13/2: the presenter sprite (desk edge drawn with them) was put with its bottom on the frame's bottom while the
// backdrop's desk top ends at 93% — the presenter stood in front of the desk.
void test("a person sitting behind the backdrop's desk gets their bottom on its near edge", () => {
  const { boxes, moved } = seatOnSurfaces(
    [{ id: "presenter", left: 0.3, top: 0.18, width: 0.4, height: 0.82 }],
    [{ id: "presenter", surface: "mặt bàn thu âm", surfaceTop: 0.8, surfaceBottom: 0.93, flat: false, behind: true }],
  );
  const p = boxes[0]!;
  assert.ok(Math.abs(p.top + p.height - 0.93) < 0.002, JSON.stringify(p));
  assert.equal(p.height, 0.82);
  assert.equal(moved.length, 1);
});

void test("a person whose desk strip was erased sits with the cut on the desk's far edge", () => {
  // V4 s15/1, 27/11/2026: on the near edge, the torso covered the backdrop's desk top.
  const { boxes } = seatOnSurfaces(
    [{ id: "p", left: 0.3, top: 0.4, width: 0.4, height: 0.55 }],
    [{ id: "p", surface: "bàn", surfaceTop: 0.84, surfaceBottom: 1, flat: false, behind: true }],
    new Set(["p"]),
  );
  assert.equal(Math.round((boxes[0]!.top + boxes[0]!.height) * 100), 84);
});
