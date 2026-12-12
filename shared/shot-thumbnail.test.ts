// Run: npx tsx --test shared/shot-thumbnail.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  needsThumbnail,
  shotThumbnailId,
  thumbnailDescription,
  thumbnailsOf,
} from "./shot-thumbnail.js";
import type { RequiredAsset, SceneShot, ScriptScene } from "./types.js";

const shot = (order: number): SceneShot => ({
  order,
  shotSize: "medium",
  angle: "eyeLevel",
  cameraMovement: "static",
  subject: `shot ${order}`,
  purpose: "",
  durationSec: 3,
});
const picture = (
  id: string,
  shotOrder: number,
  layer: "scene" | "cutout",
  description = id,
): RequiredAsset => ({
  id,
  type: "image",
  description,
  source: "generate",
  layer,
  shot: shotOrder,
});
const scene = (assets: RequiredAsset[]): ScriptScene =>
  ({
    index: 4,
    content: "",
    narration: "",
    shots: [shot(1), shot(2)],
    requiredAssets: assets,
  }) as unknown as ScriptScene;

void test("a shot of two or more pictures gets a thumbnail; one picture alone or words don't count", () => {
  const s = scene([
    picture("bg1", 1, "scene"),
    picture("man", 1, "cutout"),
    picture("bg2", 2, "scene"),
    {
      id: "title",
      type: "graphic",
      description: "tiêu đề",
      source: "generate",
      layer: "cutout",
      shot: 2,
      text: "HẸN HÒ",
    },
  ]);
  assert.equal(needsThumbnail(s, { order: 1 }), true);
  assert.equal(needsThumbnail(s, { order: 2 }), false);
  assert.deepEqual(
    thumbnailsOf([s]).map((t) => t.shot.order),
    [1],
  );
});

void test("the thumbnail id follows the shot's pictures, not their order or words", () => {
  const a = scene([picture("bg1", 1, "scene"), picture("man", 1, "cutout")]);
  const b = scene([
    picture("man", 1, "cutout", "other words"),
    picture("bg1", 1, "scene"),
  ]);
  const c = scene([picture("bg1", 1, "scene"), picture("woman", 1, "cutout")]);
  assert.equal(
    shotThumbnailId(a, { order: 1 }),
    shotThumbnailId(b, { order: 1 }),
  );
  assert.notEqual(
    shotThumbnailId(a, { order: 1 }),
    shotThumbnailId(c, { order: 1 }),
  );
  assert.match(shotThumbnailId(a, { order: 1 }), /^thumb-[0-9a-f]{16}$/);
});

void test("the description lists every picture and word of the shot, so new words make it a picture to redo", () => {
  const s = scene([
    { ...picture("bg1", 1, "scene", "quán cà phê"), box: undefined },
    {
      ...picture("man", 1, "cutout", "chàng trai ngồi ghế"),
      box: { left: 0.1, top: 0.4, width: 0.2, height: 0.5 },
    },
    {
      id: "t",
      type: "graphic",
      description: "nhãn",
      source: "generate",
      layer: "cutout",
      shot: 1,
      text: "Anh chưa\nyêu ai",
    },
  ]);
  const words = thumbnailDescription(s, s.shots![0]!);
  assert.match(words, /cảnh 4 · shot 1/);
  assert.match(words, /\[nền\] quán cà phê/);
  assert.match(words, /chàng trai ngồi ghế \(vùng ngang 10–30%, dọc 40–90%\)/);
  assert.match(words, /\[chữ\] "Anh chưa yêu ai"/);
});
