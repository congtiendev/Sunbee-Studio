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
