import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CODE_STYLE_FAMILIES, CODE_STYLES, codeStyleOf, codeStyleProblem, DEFAULT_CODE_STYLE, isPaperStyle, paperEditionOf } from "./code-styles.js";

const PAINTER = join(process.cwd(), "server", "modules", "code-video", "painter");
/** Painter files that are not a style: shared helpers and Sunbee's own additions. */
const NOT_STYLES = new Set(["core", "layers", "layers_test", "paint_runner", "sunbee_fonts", "sunbee_pixel_font", "guard", "guard_test"]);
const PREVIEWS = process.env.SUNBEE_CODE_VIDEO_DIR
  ? join(process.env.SUNBEE_CODE_VIDEO_DIR, "style-previews")
  : join(process.cwd(), "data", "code-video", "style-previews");

void test("every painter style module is in exactly one family", () => {
  const modules = readdirSync(PAINTER)
    .filter((f) => f.endsWith(".py"))
    .map((f) => f.slice(0, -3))
    .filter((n) => !NOT_STYLES.has(n))
    .sort();
  // A style with its own engine (pop-up paper) has no painter module.
  const listed = CODE_STYLES.filter((s) => !s.engine).map((s) => s.painter).sort();
  assert.deepEqual(listed, [...new Set(listed)], "a style listed twice");
  assert.deepEqual(listed, modules);
  for (const family of CODE_STYLE_FAMILIES) assert.ok(CODE_STYLES.some((s) => s.family === family), `${family} is empty`);
});

void test("every style has its still on disk", { skip: !existsSync(PREVIEWS) && "style previews not set up (scripts/setup-code-video.ts)" }, () => {
  for (const s of CODE_STYLES.filter((s) => !s.engine)) assert.ok(existsSync(join(PREVIEWS, `${s.preview}.webp`)), `${s.id}: ${s.preview}.webp`);
});

void test("an unknown style is the default, and only tried styles are enabled", () => {
  assert.equal(codeStyleOf("nope").id, DEFAULT_CODE_STYLE);
  assert.equal(codeStyleOf(undefined).id, "cartoon");
  assert.deepEqual(
    CODE_STYLES.filter((s) => s.enabled).map((s) => s.id),
    ["cartoon", "storybook", "papercraft", "pixelart"],
  );
});

void test("only pop-up paper is filmed by the paper engine, and its still ships with the code", () => {
  assert.deepEqual(CODE_STYLES.filter((s) => isPaperStyle(s.id)).map((s) => s.id), ["papercraft"]);
  // "Giấy pop-up v2" was merged into "Giấy pop-up": a video saved with the old id is drawn in the new one.
  assert.equal(paperEditionOf("papercraft"), 2);
  assert.equal(codeStyleOf("papercraft2").id, "papercraft");
  assert.equal(isPaperStyle("papercraft2"), true);
  assert.equal(isPaperStyle("cartoon"), false);
  assert.equal(isPaperStyle(null), false);
  for (const ext of ["webp", "mp4"]) assert.ok(existsSync(join(process.cwd(), "server", "modules", "code-video", "paper", "preview", `papercraft.${ext}`)));
  for (const ext of ["webp", "mp4"]) assert.ok(existsSync(join(process.cwd(), "server", "modules", "code-video", "paper", "preview", `papercraft2.${ext}`)));
});

void test("a style can be set only on a code video, and only a style that is enabled", () => {
  assert.equal(codeStyleProblem("code", "cartoon"), null);
  assert.match(codeStyleProblem("code", "watercolor") ?? "", /chưa dùng được/);
  assert.match(codeStyleProblem("code", "nope") ?? "", /Không có/);
  assert.match(codeStyleProblem("image", "cartoon") ?? "", /chỉ video vẽ bằng code/);
});
