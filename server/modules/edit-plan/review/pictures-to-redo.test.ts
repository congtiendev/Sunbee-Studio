// Run: npx tsx --test server/modules/edit-plan/review/pictures-to-redo.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RequiredAsset, ScriptScene } from "../../../../shared/types.js";
import { picturesToRedo, sceneHasMissing } from "./pictures-to-redo.js";

const asset = (id: string, extra: Partial<RequiredAsset>): RequiredAsset =>
  ({
    id,
    type: "image",
    description: "x",
    layer: "scene",
    shot: 1,
    ...extra,
  }) as RequiredAsset;
const picks = (...ids: string[]) =>
  new Map(ids.map((id) => [id, `/api/files/${id}`] as const));
const scene = (index: number, requiredAssets: RequiredAsset[]) =>
  ({ index, requiredAssets, shots: [] }) as unknown as ScriptScene;

void test("a drawn picture with no pick is missing; a picked one is not", () => {
  const scenes = [
    scene(6, [
      asset("a", { description: "Phòng khách" }),
      asset("b", { layer: "cutout", description: "Item: giỏ" }),
    ]),
  ];
  const out = picturesToRedo(scenes, picks("a"), []);
  assert.deepEqual(
    out.map((i) => [i.sceneIndex, i.reason]),
    [[6, "missing"]],
  );
});

void test("a person sat on the background's own sofa is a hint; a chair drawn with the sprite (V4 s29/1) is not", () => {
  const names = ["Mẹ Linh", "Chàng trai hẹn hò"];
  const mom = asset("s", { layer: "cutout", description: "Sprite sheet 8 khung (4×2): Mẹ Linh ngồi trên đệm sofa, nói" });
  const room = asset("r", { description: "Phòng khách có bộ sofa dài gỗ. Không người" });
  const picked = picks("s", "r", "c", "b");
  const hints = picturesToRedo([scene(8, [room, mom])], picked, [], [], new Map(), new Set(), names);
  assert.deepEqual(hints.map((i) => i.reason), ["seated"]);
  assert.equal(hints[0]!.imageUrl, "/api/files/s");
  // Only "ngồi" in the sprite and "phòng" in the background: no longer a hint by itself.
  const upright = asset("s", { layer: "cutout", description: "Sprite sheet 8 khung: Mẹ Linh ngồi thẳng" });
  assert.deepEqual(picturesToRedo([scene(8, [room, upright])], picked, [], [], new Map(), new Set(), names), []);
  // V4 s29/1: the chair is the sprite's, the background's chairs are pulled out of the frame.
  const cafe = asset("b", {
    description:
      "Quán cà phê, bàn gỗ nhỏ hai chỗ, ghế gỗ hai bên. Trạng thái: không người, hai ghế đã kéo ra khỏi khung nên khoảng sàn hai bên bàn trống",
  });
  const boy = asset("c", {
    layer: "cutout",
    description:
      "Sprite sheet 8 khung (4×2): Chàng trai hẹn hò toàn thân ngồi trên mặt ghế gỗ (ghế gỗ vẽ cùng sprite, chân ghế chạm sàn), nói",
  });
  assert.deepEqual(picturesToRedo([scene(29, [cafe, boy])], picked, [], [], new Map(), new Set(), names), []);
});

void test("an item made twice and still wrong is offered to be left out; a background never is", () => {
  const check = (assetId: string) => ({ assetId, sceneIndex: 1, shotOrder: 2, description: "", imageUrl: "", problems: ["cổ tay áo kẻ ô"], checkedAt: "" });
  const hand = asset("hand", { layer: "cutout", shot: 2, description: "Bàn tay của Bố Linh" });
  const room = asset("room", { shot: 2, description: "Phòng khách" });
  const out = picturesToRedo([scene(1, [room, hand])], picks("hand", "room"), [], [check("hand"), check("room")], new Map([["hand", 2], ["room", 4]]));
  const of = (id: string) => out.find((i) => i.assetId === id)!;
  assert.deepEqual([of("hand").tries, of("hand").dropAdvised], [3, true]);
  assert.deepEqual([of("room").tries, of("room").dropAdvised], [5, undefined]);
  // Made twice: offered. Made once: made again, nothing offered.
  const twice = picturesToRedo([scene(1, [hand])], picks("hand"), [], [check("hand")], new Map([["hand", 1]]));
  assert.deepEqual([twice[0]!.tries, twice[0]!.dropAdvised], [2, true]);
  const once = picturesToRedo([scene(1, [hand])], picks("hand"), [], [check("hand")]);
  assert.deepEqual([once[0]!.tries, once[0]!.dropAdvised], [undefined, undefined]);
});

void test("review notes are listed once per picture, and not where that shot's picture is missing anyway", () => {
  const same = { sceneIndex: 3, shotOrder: 1, assetId: "a", redo: true };
  const twice = picturesToRedo(
    [scene(3, [asset("a", { layer: "cutout" })])],
    picks("a"),
    [
      { ...same, problem: "số nhảy" },
      { ...same, problem: "số nhảy 8 → 4 → 8" },
    ],
  );
  assert.equal(twice.length, 1);
  assert.equal(twice[0]!.imageUrl, "/api/files/a");
  const missing = picturesToRedo(
    [scene(5, [asset("m", { layer: "cutout" })])],
    new Map(),
    [{ sceneIndex: 5, shotOrder: 1, assetId: "m", problem: "x", redo: true }],
  );
  assert.deepEqual(
    missing.map((i) => i.reason),
    ["missing"],
  );
});

void test("review notes sent to step 2 are listed once each; real photos are never missing", () => {
  const note = {
    sceneIndex: 10,
    shotOrder: 2,
    problem: "Số trên điện thoại nhảy",
    redo: true,
  };
  const real = asset("real", { description: "Ảnh thật (nền): sân bay" });
  const out = picturesToRedo([scene(10, [real])], new Map(), [
    note,
    { ...note },
    { ...note, problem: "khác", redo: false },
  ]);
  assert.deepEqual(
    out.map((i) => [i.sceneIndex, i.shotOrder, i.reason]),
    [[10, 2, "review"]],
  );
});

void test("a scene has nothing missing once every drawn picture has an image (real photos don't count)", () => {
  const s = scene(6, [
    asset("a", {}),
    asset("b", { layer: "cutout" }),
    asset("r", { description: "Ảnh thật (nền): sân bay" }),
  ]);
  assert.equal(sceneHasMissing(s, picks("a")), true);
  assert.equal(sceneHasMissing(s, picks("a", "b")), false);
});
