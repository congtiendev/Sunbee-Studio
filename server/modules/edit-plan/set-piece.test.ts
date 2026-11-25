// Run: npx tsx --test server/modules/edit-plan/set-piece.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSetPieceText } from "./set-piece.js";

void test("things set on a surface or held are set pieces; pictures placed beside the speaker are not", () => {
  // V4 scenes 6 and 10: the basket and the plate on the coffee table.
  assert.equal(
    isSetPieceText(
      "Đặt trên nửa trái mặt bàn nước, đáy giỏ tựa mặt bàn, nhìn từ trên cao chéo ~50°",
    ),
    true,
  );
  assert.equal(
    isSetPieceText(
      "Nằm phẳng trên nửa phải mặt bàn nước, gần cuối sofa chỗ Linh ngồi",
    ),
    true,
  );
  assert.equal(
    isSetPieceText("Điện thoại cầm trong tay phải, màn hình hướng về máy"),
    true,
  );
  assert.equal(isSetPieceText("nằm trên kệ sách phía sau"), true);
  // Illustrations of what is said.
  assert.equal(isSetPieceText("Bên phải người dẫn, ngang tầm vai"), false);
  assert.equal(isSetPieceText("Phía trên đầu nhân vật, giữa khung"), false);
  assert.equal(isSetPieceText(""), false);
});
