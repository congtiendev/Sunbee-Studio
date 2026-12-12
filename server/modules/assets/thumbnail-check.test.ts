// Run: npx tsx --test server/modules/assets/thumbnail-check.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RequiredAsset } from "../../../shared/types.js";
import type { ThumbnailLayerReading } from "./tasks/read-thumbnail.js";
import { orderSheetOf, thumbnailProblems } from "./thumbnail-check.js";

const asset = (id: string, description: string): RequiredAsset =>
  ({ id, type: "image", layer: "cutout", description, shot: 1 }) as RequiredAsset;
const reading = (id: string, extra: Partial<ThumbnailLayerReading>): ThumbnailLayerReading => ({
  id,
  found: true,
  left: 0.3,
  top: 0.2,
  width: 0.3,
  height: 0.5,
  crop: "waist",
  headShare: 0.22,
  pose: "hai tay giơ ngang vai",
  expression: "mắt mở, lo lắng",
  facing: "left",
  entersFrom: "bottom",
  cutOnEdge: true,
  readable: false,
  readableBottom: 0,
  ...extra,
});

void test("the order sheet says the crop, head size, pose, expression and facing measured on the thumbnail", () => {
  const girls = asset("g", "Ba cô gái sprite sheet 8 khung (4×2), hai tay giơ lên");
  const line = orderSheetOf(girls, reading("g", {}), { left: 0.3, top: 0.2, width: 0.3, height: 0.8 });
  assert.match(line ?? "", /^Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22% khung; tư thế: hai tay giơ ngang vai; nét mặt: mắt mở, lo lắng; quay sang trái khung/);
  assert.match(line ?? "", /mọi khung của sprite/);
  // A hand: where its cut goes and where the held thing goes.
  const hand = asset("h", "Bàn tay phải cầm điện thoại, màn hình hiện tin nhắn");
  const handLine = orderSheetOf(hand, reading("h", { crop: "hand", headShare: 0, expression: "" }), { left: 0.6, top: 0.4, width: 0.3, height: 0.6 });
  assert.match(handLine ?? "", /tay\/ống tay vào từ mép dưới — đầu cắt nằm ĐÚNG mép dưới của ảnh, vật cầm ở 3\/4 trên của ảnh/);
  // Not on the thumbnail: no sheet.
  assert.equal(orderSheetOf(girls, reading("g", { found: false }), null), null);
});

void test("a thumbnail with a readable thing in the subtitle band or a floating hand is found wrong", () => {
  const phone = asset("p", "Bàn tay cầm điện thoại, màn hình hiện tin nhắn");
  const read = new Map([["p", reading("p", { crop: "hand", readable: true })]]);
  // Bottom at 109% of the frame, cut on the bottom edge: the subtitle band only.
  const low = thumbnailProblems([phone], read, new Map([["p", { left: 0.5, top: 0.6, width: 0.3, height: 0.49 }]]), new Map());
  assert.equal(low.length, 1);
  assert.match(low[0]!, /dải phụ đề \(đáy ở 109% khung/);
  // High enough, but its wrist ends at 74% of the frame: floating.
  const floating = thumbnailProblems([phone], read, new Map([["p", { left: 0.5, top: 0.2, width: 0.3, height: 0.54 }]]), new Map());
  assert.equal(floating.length, 1);
  assert.match(floating[0]!, /lơ lửng: đầu cắt cổ tay\/ống tay cách mép dưới 26% khung/);
  // On the edge and above the band: fine. A person is never a "readable" fault.
  assert.deepEqual(thumbnailProblems([phone], new Map([["p", reading("p", { crop: "hand", readable: false })]]), new Map([["p", { left: 0.5, top: 0.4, width: 0.3, height: 0.6 }]]), new Map()), []);
  const girl = asset("g", "Cô gái cầm điện thoại");
  assert.deepEqual(thumbnailProblems([girl], new Map([["g", reading("g", { readable: true })]]), new Map([["g", { left: 0.3, top: 0.3, width: 0.3, height: 0.7 }]]), new Map()), []);
});
