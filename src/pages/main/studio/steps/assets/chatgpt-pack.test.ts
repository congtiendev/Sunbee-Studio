// Run: npx tsx --test src/pages/main/studio/steps/assets/chatgpt-pack.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatedInstructionsMarkdown, packFileList, promptsMarkdown, type PackGroup, type PackInput } from "./chatgpt-pack";
import type { SceneShot } from "@shared/types";

const shot: SceneShot = {
  order: 1,
  shotSize: "wide",
  angle: "eyeLevel",
  cameraMovement: "static",
  subject: "hai người ở quán cà phê",
  purpose: "",
  durationSec: 3,
};
const group = (key: string, extra: Partial<PackGroup>): PackGroup => ({
  key,
  description: key,
  sceneContext: "",
  scenes: [3],
  characters: [],
  shot,
  shotTotal: 1,
  ...extra,
});
const input = (groups: PackGroup[], extra: Partial<PackInput> = {}): PackInput => ({
  range: { from: 1, to: 5 },
  frameRatio: "16:9",
  groups,
  styleImages: [],
  characterImages: [],
  ...extra,
});

void test("the scene thumbnail comes first in its shot and the shot's pictures are drawn to match it", () => {
  const md = promptsMarkdown(
    input([
      group("p1", { thumbnail: true, layer: "scene", description: "Ảnh cảnh mẫu — cảnh 3 · shot 1" }),
      group("p2", { layer: "scene", description: "Nền quán cà phê không người", thumbnailKey: "p1" }),
      group("p3", { layer: "cutout", description: "Chàng trai sprite sheet 8 khung (4×2)", thumbnailKey: "p1" }),
    ]),
  );
  assert.ok(md.indexOf("#### p1") < md.indexOf("#### p2"), "thumbnail first");
  assert.match(md, /#### p1\n\n- Loại ảnh: ẢNH CẢNH MẪU/);
  assert.match(md, /#### p2[\s\S]*Vẽ theo ảnh cảnh mẫu \*\*p1\*\*[^\n]*bỏ người/);
  assert.match(md, /#### p3[\s\S]*Vẽ theo ảnh cảnh mẫu \*\*p1\*\*[^\n]*hướng quay/);
  assert.match(generatedInstructionsMarkdown(input([group("p1", { thumbnail: true, layer: "scene" })])), /ẢNH CẢNH MẪU/);
});

void test("a thumbnail made before the pack is attached and named by its file", () => {
  const pack = input([group("p3", { layer: "cutout", description: "Chàng trai", thumbnailKey: "p1" })], {
    thumbnailImages: [{ key: "p1", dataUrl: "data:image/png;base64," }],
  });
  assert.ok(packFileList(pack).includes("anh-mau-p1.png"));
  assert.match(promptsMarkdown(pack), /Vẽ theo ảnh cảnh mẫu ảnh `anh-mau-p1\.png`/);
  // Without it (nor in the pack), no line points at a picture ChatGPT doesn't have.
  assert.doesNotMatch(promptsMarkdown(input([group("p3", { layer: "cutout", thumbnailKey: "p1" })])), /ảnh cảnh mẫu/);
});

void test("a picture of a shot whose thumbnail is picked carries the thumbnail's measures as a mandatory line", () => {
  const sheet = "Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22% khung";
  const pack = input([group("p3", { layer: "cutout", description: "Ba cô gái", thumbnailKey: "p1", orderSheet: sheet })], {
    thumbnailImages: [{ key: "p1", dataUrl: "data:image/png;base64," }],
  });
  assert.match(promptsMarkdown(pack), /#### p3[\s\S]*- BẮT BUỘC đúng như ảnh cảnh mẫu — Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22% khung\./);
  // The thumbnail's own entry keeps readable things above the subtitles and hands on the frame's edge.
  const thumb = promptsMarkdown(input([group("p1", { thumbnail: true, layer: "scene" })]));
  assert.match(thumb, /phía trên dải đó/);
  assert.match(thumb, /cắt ĐÚNG mép khung/);
});
