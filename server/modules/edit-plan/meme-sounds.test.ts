// Run: npx tsx --test server/modules/edit-plan/meme-sounds.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { memeMeaningFor } from "./meme-sounds.js";

void test("a character's reaction takes the meme of its feeling; a plain object sound stays real", () => {
  assert.equal(memeMeaningFor({ what: "Tùng nuốt nước bọt, giọt mồ hôi", fn: "hài/meme", emotion: "ngượng" }), "nervous");
  assert.equal(memeMeaningFor({ what: "ghế gỗ khẽ cọt kẹt khi Tùng ngồi thẳng đơ", fn: "di chuyển", emotion: "ngượng" }), "awkward");
  assert.equal(memeMeaningFor({ what: "Bố Linh nhướng mày, liếc sang con gái", fn: "hài/meme", emotion: "hài" }), "alert");
  assert.equal(memeMeaningFor({ what: "Tùng thở phào, vai hạ xuống", fn: "phản ứng", emotion: "ngượng" }), "awkward");
  assert.equal(memeMeaningFor({ what: "ngón cái vuốt màn hình điện thoại", fn: "chạm UI", emotion: "trung tính" }), null);
  assert.equal(memeMeaningFor({ what: "tay áo sột soạt khi chìa tay", fn: "di chuyển", emotion: "trung tính" }), null);
});

void test("feeling words match whole words: a lens flash (loé) is not worry (lo)", () => {
  assert.equal(memeMeaningFor({ what: "kính gọng đen của Bố Linh loé sáng", fn: "phản ứng", emotion: "hài" }), "gag");
  assert.equal(memeMeaningFor({ what: "Tùng lo lắng nhìn quanh", fn: "phản ứng", emotion: "lo" }), "nervous");
  assert.equal(memeMeaningFor({ what: "dấu ??? hiện trên đầu", fn: "hài", emotion: "bối rối" }), "confused");
});
