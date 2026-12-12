import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { BOIL_SCREEN_PX, CAMERA_ZOOM_MAX } from "../../../shared/code-video.js";
import { boilDrawingsFor, checkPainterScript, PAINT_TIMEOUT_MS, paintTimeoutMs, painterFonts, paintScript, textFontFor } from "./paint.js";

const python = join(process.cwd(), "data", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const ready = existsSync(python) && Object.values(painterFonts()).every((f) => existsSync(f));

void test("a painter run may take longer for each layer: every layer is the whole picture painted again", () => {
  assert.equal(paintTimeoutMs(0), PAINT_TIMEOUT_MS);
  assert.equal(paintTimeoutMs(7) - paintTimeoutMs(6), paintTimeoutMs(1) - paintTimeoutMs(0));
  assert.ok(paintTimeoutMs(7) >= PAINT_TIMEOUT_MS + 7 * 25_000);
});

void test("a painter script gives the whole picture and each element cut out on its own", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  try {
    const script = join(import.meta.dirname, "__fixtures__", "sun-on-paper.py");
    const got = await paintScript(script, out, { layers: ["sun", "sign"] });
    assert.ok(existsSync(got.full));
    assert.deepEqual(Object.keys(got.layers).sort(), ["sign", "sun"]);
    for (const file of Object.values(got.layers)) assert.ok(existsSync(file), file);
    assert.ok(existsSync(got.base) && got.base !== got.full, "the plate without the layers");
    await assert.rejects(paintScript(script, out, { layers: ["moon"] }), /moon/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("an element hidden behind another is cut whole, so moving the front one leaves no hole", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-overlap");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "overlap.py"), out, { layers: ["disc", "square"] });
    // The disc's alpha in the middle, where the square hides it in the full picture.
    const r = spawnSync(python, ["-c", "import sys; from PIL import Image; print(Image.open(sys.argv[1]).getpixel((100, 100)))", got.layers.disc!], { encoding: "utf8" });
    assert.match(r.stdout.trim(), /^\(40, 60, 200, 255\)$/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("a script is read by the guard before it runs, helpers beside it too", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-guard");
  try {
    await assert.rejects(paintScript(join(import.meta.dirname, "__fixtures__", "sneaky", "world.py"), out), /bị chặn.*helper\.py line 1.*import os/);
    assert.deepEqual(checkPainterScript("import os\n", []), ["line 1: không được import os"]);
    assert.deepEqual(checkPainterScript("from figures import person\n", ["figures"]), []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("a script that paints too long is stopped", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-slow");
  try {
    await assert.rejects(paintScript(join(import.meta.dirname, "__fixtures__", "slow", "forever.py"), out, { timeoutMs: 2000 }), /quá lâu/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("the painter says where each layer and each painted word is", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-texts");
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "texts", "world.py"), out, { layers: ["badge"] });
    assert.deepEqual(
      got.texts.map((t) => t.words),
      ["GIẢM 70%".normalize("NFC"), "7"],
    );
    const sign = got.texts[0]!.box;
    assert.ok(sign.x <= 400 / 1920 && sign.x + sign.w >= 400 / 1920, `sign x ${sign.x}..${sign.x + sign.w}`);
    assert.ok(sign.y <= 300 / 1080 && sign.y + sign.h >= 280 / 1080, `sign y ${sign.y}..${sign.y + sign.h}`);
    for (const t of got.texts) assert.ok(t.box.w > 0 && t.box.h > 0);
    const badge = got.boxes.badge!;
    assert.ok(Math.abs(badge.x * 1920 - 860) < 12 && Math.abs((badge.x + badge.w) * 1920 - 940) < 12, JSON.stringify(badge));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("a layer's box is its opaque area", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-boxes");
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "overlap.py"), out, { layers: ["disc", "square"] });
    const disc = got.boxes.disc!;
    const px = (v: number) => Math.round(v * 200);
    assert.ok(Math.abs(px(disc.x) - 40) <= 2 && Math.abs(px(disc.x + disc.w) - 160) <= 2, JSON.stringify(disc));
    assert.ok(Math.abs(px(disc.y) - 40) <= 2 && Math.abs(px(disc.y + disc.h) - 160) <= 2, JSON.stringify(disc));
    assert.deepEqual(got.texts, []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("each drawing style writes in fonts of its own look; a style without its own gets the house fonts", () => {
  const name = (f: string | undefined) => (f ?? "").split(/[\\/]/).at(-1);
  const cartoon = painterFonts("cartoon");
  assert.equal(name(cartoon.comic), "Coiny-Regular.ttf");
  assert.equal(name(cartoon.vi_sign), "Coiny-Regular.ttf");
  assert.equal(name(cartoon.vi_note), "Grandstander-Regular.ttf");
  const storybook = painterFonts("storybook");
  assert.equal(name(storybook.vi_sign), "Fraunces-SemiBold.ttf");
  assert.equal(name(storybook.script), "Carattere-Regular.ttf");
  const other = painterFonts("anime");
  assert.equal(name(other.vi_sign), "Anton-Regular.ttf");
  assert.equal(name(other.vi_note), "ReadexPro-bold.ttf");
  assert.deepEqual(painterFonts(), other);
  // The scene's words on screen are written in the style's sign font.
  assert.equal(textFontFor("cartoon"), cartoon.vi_sign);
  assert.equal(name(textFontFor("anime")), "ReadexPro-bold.ttf");
});

void test("a hand-drawn style is traced again: every picture and layer has its other drawings (its lines boil)", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-boil");
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "texts", "world.py"), out, { layers: ["badge"], boil: 2 });
    assert.equal(got.boil?.full.length, 2);
    assert.equal(got.boil?.base.length, 2);
    assert.equal(got.boil?.layers.badge?.length, 2);
    const bytes = (f: string) => readFileSync(f).toString("base64");
    for (const f of [...got.boil!.full, ...got.boil!.base, ...got.boil!.layers.badge!]) assert.ok(existsSync(f), f);
    assert.notEqual(bytes(got.boil!.full[0]!), bytes(got.full));
    assert.notEqual(bytes(got.boil!.full[0]!), bytes(got.boil!.full[1]!));
    // A painter with no boil (no hand-traced ink) gives no other drawings.
    const flat = await paintScript(join(import.meta.dirname, "__fixtures__", "overlap.py"), out, { layers: ["disc"], boil: 2 });
    assert.equal(flat.boil, undefined);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("only the hand-drawn cartoon style boils", () => {
  assert.equal(boilDrawingsFor("cartoon"), 3);
  assert.equal(boilDrawingsFor("storybook"), 1);
  assert.equal(boilDrawingsFor("pixelart"), 1);
});

/** How far the ink of `b` lies from the ink of `a`, in pixels of the picture (95th percentile over b's ink). */
function inkShift(a: string, b: string): number {
  const code = [
    "import sys, cv2, numpy as np",
    "a = cv2.imread(sys.argv[1], 0) < 70",
    "b = cv2.imread(sys.argv[2], 0) < 70",
    "d = cv2.distanceTransform((~a).astype(np.uint8), cv2.DIST_L2, 5)",
    "print(float(np.percentile(d[b], 95)))",
  ].join("\n");
  const r = spawnSync(python, ["-c", code, a, b], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return Number(r.stdout.trim());
}

void test("a boiling line moves no more than the house's pixels on screen even at the camera's closest (code-video §2)", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-boil-px");
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "texts", "world.py"), out, { boil: 2 });
    for (const other of got.boil!.full) {
      const shift = inkShift(got.full, other);
      assert.ok(shift > 0, "the lines do not boil at all");
      assert.ok(shift * CAMERA_ZOOM_MAX <= BOIL_SCREEN_PX, `${shift.toFixed(2)} px on the picture = ${(shift * CAMERA_ZOOM_MAX).toFixed(2)} px on screen at ${CAMERA_ZOOM_MAX}`);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("the painter says where each layer's people have their heads, from what the figure functions returned", { skip: !ready }, async () => {
  const out = join(process.cwd(), "data", "scratch", "paint-test-heads");
  try {
    const got = await paintScript(join(import.meta.dirname, "__fixtures__", "heads", "world.py"), out, { layers: ["lan", "hung"] });
    const unit = 420 / 330;
    // lan(c, 240, 330, s=0.6): head at (240, 330 − 280·u·0.6), height 76·u·0.6, in fractions of the 640×360 picture.
    const lan = got.heads.lan!;
    assert.equal(lan.length, 1);
    assert.ok(Math.abs(lan[0]!.x - 240 / 640) < 1e-3, JSON.stringify(lan));
    assert.ok(Math.abs(lan[0]!.y - (330 - 280 * unit * 0.6) / 360) < 1e-3, JSON.stringify(lan));
    assert.ok(Math.abs(lan[0]!.h - (76 * unit * 0.6) / 360) < 1e-3, JSON.stringify(lan));
    assert.equal(got.heads.hung!.length, 1);
    assert.ok(Math.abs(got.heads.hung![0]!.x - 460 / 640) < 1e-3);
    // The one painted in the plate belongs to no layer.
    assert.deepEqual(Object.keys(got.heads).sort(), ["hung", "lan"]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
