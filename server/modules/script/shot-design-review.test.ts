// Run: npx tsx --test server/modules/script/shot-design-review.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { extraOddAngles, longWideShots, monotonousRuns, oddOpenerWithoutPerson, shotDesignProblems, type ReviewShot } from "./shot-design-review.js";

const shot = (order: number, shotSize: string, angle: string, durationSec: number, technique?: string): ReviewShot => ({ order, shotSize, angle, durationSec, ...(technique ? { technique } : {}) });

void test("a wide shot is held at most 4 s", () => {
  assert.deepEqual(longWideShots([shot(1, "wide", "eyeLevel", 4), shot(2, "wide", "eyeLevel", 4.5), shot(3, "closeUp", "eyeLevel", 6)]).map((s) => s.order), [2]);
});

void test("three shots alike in size, angle and length in a row are found; a change of any of them breaks the run", () => {
  const runs = monotonousRuns([shot(1, "medium", "eyeLevel", 2), shot(2, "medium", "eyeLevel", 2.2), shot(3, "medium", "eyeLevel", 1.9), shot(4, "closeUp", "eyeLevel", 2)]);
  assert.deepEqual(runs, [{ from: 1, to: 3 }]);
  assert.deepEqual(monotonousRuns([shot(1, "medium", "eyeLevel", 2), shot(2, "medium", "lowAngle", 2), shot(3, "medium", "eyeLevel", 2)]), []);
  // Same size and angle but very different lengths: the rhythm varies, so it is fine.
  assert.deepEqual(monotonousRuns([shot(1, "medium", "eyeLevel", 1), shot(2, "medium", "eyeLevel", 2), shot(3, "medium", "eyeLevel", 3.5)]), []);
  // Two alike are not a run.
  assert.deepEqual(monotonousRuns([shot(1, "medium", "eyeLevel", 2), shot(2, "medium", "eyeLevel", 2)]), []);
});

void test("only one odd angle per scene", () => {
  const odd = "GÓC LẠ: máy đặt ở đáy ly";
  assert.deepEqual(extraOddAngles([shot(1, "closeUp", "lowAngle", 1.2, odd), shot(2, "wide", "eyeLevel", 2), shot(3, "closeUp", "topDown", 1, odd)]).map((s) => s.order), [3]);
  assert.deepEqual(extraOddAngles([shot(1, "wide", "eyeLevel", 2)]), []);
});

void test("an odd opener needs a person or words in its frame", () => {
  const shots = [shot(1, "closeUp", "lowAngle", 1.2, "GÓC LẠ: máy đặt ở đáy ly nhìn lên"), shot(2, "wide", "eyeLevel", 2)];
  assert.equal(oddOpenerWithoutPerson(shots, [{ shot: 1, layer: "scene", description: "trần bếp" }], ["Linh"])!.order, 1);
  assert.equal(oddOpenerWithoutPerson(shots, [{ shot: 1, layer: "cutout", description: "Linh nhìn xuống" }], ["Linh"]), null);
  assert.equal(oddOpenerWithoutPerson(shots, [{ shot: 1, layer: "cutout", description: "bảng", text: "SÁNG NÀO" }], ["Linh"]), null);
  assert.equal(oddOpenerWithoutPerson([shot(1, "wide", "eyeLevel", 2)], [], ["Linh"]), null);
});

void test("the hook rule applies to the video's first scene only; a clean scene has no problems", () => {
  const odd = "GÓC LẠ: máy đặt ở đáy ly";
  const bare = [shot(1, "closeUp", "lowAngle", 1.2, odd)];
  assert.equal(shotDesignProblems({ index: 1, shots: bare, requiredAssets: [] }, ["Linh"]).length, 1);
  assert.equal(shotDesignProblems({ index: 4, shots: bare, requiredAssets: [] }, ["Linh"]).length, 0);
  const good = [shot(1, "wide", "eyeLevel", 2.5), shot(2, "closeUp", "topDown", 2.2), shot(3, "medium", "eyeLevel", 2.8)];
  assert.deepEqual(shotDesignProblems({ index: 2, shots: good, requiredAssets: [] }, []), []);
});

void test("a scene cut into shots too short for the viewer is flagged; slow-enough scenes and single shots are not", async () => {
  const { tooFastShots } = await import("./shot-design-review.js");
  const shot = (order: number, durationSec: number) => ({ order, durationSec });
  assert.equal(tooFastShots([shot(1, 1.2), shot(2, 1.0), shot(3, 1.4)]).length, 3);
  assert.deepEqual(tooFastShots([shot(1, 3), shot(2, 1.5)]).map((s) => s.order), [2]);
  assert.equal(tooFastShots([shot(1, 1.9), shot(2, 1.9)]).length, 2); // average under 2
  assert.equal(tooFastShots([shot(1, 2.4), shot(2, 3)]).length, 0);
  assert.equal(tooFastShots([shot(1, 1.2)]).length, 0);
});

void test("the narration's length decides how many shots it carries", async () => {
  const { shotsVoiceCarries } = await import("./shot-design-review.js");
  assert.equal(shotsVoiceCarries("Linh là con gái ông. Cả nhà quay sang.", 17.7), 1);
  assert.equal(shotsVoiceCarries("Bà mẹ từ từ quay sang nhìn ông.", 17.7), 1);
  assert.equal(shotsVoiceCarries("Ông bố đặt điện thoại xuống: \"Thôi, cưới đi. Con bé này ghen y hệt mẹ nó.\"", 17.7), 3);
});
