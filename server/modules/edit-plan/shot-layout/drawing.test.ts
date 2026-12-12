// Run: npx tsx --test server/modules/edit-plan/shot-layout/drawing.test.ts
// The scene thumbnail is the drawing (2/12/2026, "ghép cảnh ảnh phải chính xác như ảnh mẫu"): a layer measured on it is laid
// at exactly its numbers, nothing — not an edit — moves or mirrors it, and the held reaction after a punchline is kept.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { holdReactionOrder, isHoldReaction } from "../../../../shared/hold-reaction.js";
import { shotsToKeep } from "../shot-trim.js";
import { decideBox } from "./decide.js";
import { boxOfTransform, DRAWING_TOLERANCE, drawingBoxIn, offDrawing, pictureBoxFromDrawing, transformForBox } from "./drawing.js";
import { decideFacing } from "./facing.js";

const canvas = { width: 1920, height: 1080 };

void test("a measured drawing is laid exactly: picture box → transform → back to the drawing, mirrored or not", () => {
  // A sprite whose first frame's drawing is the middle-left part of the cut picture.
  const media = { width: 600, height: 900 };
  const frame = { left: 0.1, top: 0.05, width: 0.7, height: 0.9 };
  // (Measured with the drawing's own proportions, as `locate` does: its width follows from its height.)
  const height = 0.55;
  const width = (height * canvas.height * ((frame.width * media.width) / (frame.height * media.height))) / canvas.width;
  const drawn = { left: 0.31, top: 0.12, width, height };
  for (const flipped of [false, true]) {
    const picture = pictureBoxFromDrawing(drawn, frame, flipped);
    const base = transformForBox(picture, media, canvas);
    const laid = drawingBoxIn(boxOfTransform(base, media, canvas), frame, flipped);
    assert.ok(offDrawing(laid, drawn) < 0.001, `${flipped ? "lật" : "không lật"}: lệch ${offDrawing(laid, drawn)}`);
  }
});

void test("a layer moved off its measurement is caught", () => {
  const drawn = { left: 0.3, top: 0.1, width: 0.2, height: 0.5 };
  assert.ok(offDrawing({ ...drawn, left: 0.33 }, drawn) > DRAWING_TOLERANCE);
  assert.ok(offDrawing({ ...drawn, width: 0.2 * 1.05 }, drawn) <= DRAWING_TOLERANCE);
  assert.ok(offDrawing({ ...drawn, height: 0.5 * 1.1 }, drawn) > DRAWING_TOLERANCE);
});

void test("the drawing beats an edit's box (reported as overruled), and locks the layer", () => {
  const drawing = { left: 0.3, top: 0.1, width: 0.2, height: 0.5 };
  const edit = { left: 0.1, top: 0.2, width: 0.3, height: 0.6 };
  const d = decideBox({ drawingBox: drawing, editBox: edit, aiBox: edit, fromThumbnail: true });
  assert.deepEqual(d.box, drawing);
  assert.equal(d.source, "thumbnail");
  assert.equal(d.locked, true);
  assert.equal(d.exact, true);
  assert.deepEqual(d.overruledEdit, edit);
  // Not measured: the edit wins as before.
  assert.deepEqual(decideBox({ editBox: edit, fromThumbnail: true }).box, edit);
});

void test("a measured layer faces exactly as drawn: an edit's flip and the pair rule don't turn it", async () => {
  const input = (mirrored: boolean) => ({
    assetId: "a",
    person: true,
    x: 0.5,
    editFlip: !mirrored,
    mirrored,
    measured: true,
    thumbnailFacing: "left" as const,
    measure: async () => 1 as const,
    measureWeak: async () => 1 as const,
  });
  assert.equal((await decideFacing([input(false)]))[0]!.flip, false);
  assert.equal((await decideFacing([input(true)]))[0]!.flip, true);
});

const s43 = [
  { order: 1, purpose: "Hành động — cắt khi tay cô dâu đang vung dở", subject: "Trung cảnh sân khấu cưới" },
  { order: 2, purpose: "Hậu quả — bó hoa bay sai hướng, cả rạp thành khán giả", subject: "Toàn cảnh rạp cưới" },
  { order: 3, purpose: "Phản ứng — giữ câu đùa 2 giây, không thêm gì", subject: "Cận ba cô gái hạ tay ngơ ngác" },
];

void test("the held reaction after a punchline is read off the plan's words, the last shot only", () => {
  const scene = { narrativeRole: "emotionalBeat", heroMoment: true };
  assert.equal(holdReactionOrder(scene, s43), 3);
  assert.equal(isHoldReaction(scene, s43, s43[1]!), false);
  // Not the last shot, or no beat to answer: not a hold.
  assert.equal(holdReactionOrder(scene, [s43[2]!, { order: 4, purpose: "Thiết lập", subject: "Toàn cảnh" }]), undefined);
  assert.equal(holdReactionOrder({ narrativeRole: "context" }, [s43[0]!, { order: 2, purpose: "Phản ứng — giữ", subject: "" }]), undefined);
  // Marked by the planner: always.
  assert.equal(holdReactionOrder({ narrativeRole: "context" }, [s43[0]!, { order: 2, holdReaction: true }]), 2);
});

void test("the builder keeps the held reaction after the words; a plain silent shot at the end still goes", () => {
  const trim = (hold: boolean) =>
    shotsToKeep(
      s43.map((s) => ({ order: s.order, signature: `p${s.order}`, subject: s.subject, shotSize: "medium", hold: hold && s.order === 3 })),
      5500,
      2200,
      [2600],
    );
  const kept = trim(true);
  assert.deepEqual(kept.keep, [1, 2, 3]);
  assert.equal(kept.held, 3);
  const dropped = trim(false);
  assert.deepEqual(dropped.keep, [1, 2]);
  assert.equal(dropped.held, undefined);
});
