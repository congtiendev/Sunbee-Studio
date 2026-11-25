// Run: npx tsx --test server/modules/edit-plan/dim.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ASKS_DIM, dimFactor, lightMatch, meanLuminance } from "./dim.js";

void test("a bright thing on a dark backdrop is darkened toward its light; on a lit backdrop it is left", () => {
  // The moonlit room (~0.2) and the daylight basket (~0.6): darkened, not to black.
  const f = dimFactor(0.2, 0.6)!;
  assert.ok(f > 0.35 && f < 0.85, `factor ${f}`);
  // A lit room: nothing to do.
  assert.equal(dimFactor(0.55, 0.6), null);
  // A dark thing on a dark backdrop: nothing to do.
  assert.equal(dimFactor(0.2, 0.3), null);
  // The plan asks for it: done even when the gap is small, on a dark backdrop.
  assert.ok(dimFactor(0.25, 0.35, true)! < 0.95);
});

void test("a warm daylight thing under blue moonlight takes the backdrop's cast, not only its brightness", () => {
  const moonlit: [number, number, number] = [0.25, 0.28, 0.36];
  const basket: [number, number, number] = [0.72, 0.5, 0.33];
  const [r, g, b] = lightMatch(moonlit, basket)!;
  // Cast toward blue (red cut most, blue least), and darker overall.
  assert.ok(r < g && g < b, `r ${r} g ${g} b ${b}`);
  assert.ok(r < 0.75 && b <= 0.95, `r ${r} b ${b}`);
  // A lit, warm room leaves it as drawn.
  assert.equal(lightMatch([0.8, 0.65, 0.5], basket), null);
});

void test("the plan's words that ask for darkening are recognised", () => {
  assert.ok(
    ASKS_DIM.test(
      "Đặt trên nửa trái mặt bàn; được phủ tối nhẹ lúc dựng cho khớp ánh sáng",
    ),
  );
  assert.ok(!ASKS_DIM.test("Đặt trên nửa trái mặt bàn nước"));
});

void test("luminance counts the opaque pixels of a cutout only", () => {
  // Two pixels: an opaque white one and a transparent black one.
  const px = {
    width: 2,
    height: 1,
    data: new Uint8Array([255, 255, 255, 255, 0, 0, 0, 0]),
  };
  assert.ok(Math.abs(meanLuminance(px, true) - 1) < 1e-9);
  assert.ok(Math.abs(meanLuminance(px, false) - 0.5) < 1e-9);
});
