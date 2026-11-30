// Run: npx tsx --test server/modules/edit-plan/shot-layout/sizing.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { grownOverSitters, grownToMinimum, personMinHeight, underWords } from "./sizing.js";

void test("a lone person's minimum depends on framing, and is capped beside pictures", () => {
  assert.equal(personMinHeight("closeup", false), 0.85);
  assert.equal(personMinHeight("closeup", true), 0.72);
  assert.equal(personMinHeight(undefined, false), 0.62);
});

void test("growing keeps the feet, stays inside the frame and below the top", () => {
  const grown = grownToMinimum({ left: 0.4, top: 0.6, width: 0.2, height: 0.4 }, 0.85)!;
  assert.equal(grown.top + grown.height, 1);
  assert.ok(grown.top >= 0.04);
  assert.equal(grownToMinimum({ left: 0.4, top: 0.1, width: 0.2, height: 0.9 }, 0.85), null);
});

void test("a standing person ends at least 1.15 × the tallest sitter; the presenter shrinks under words", () => {
  const stand = grownOverSitters({ left: 0.1, top: 0.5, width: 0.1, height: 0.4 }, 0.5)!;
  assert.ok(Math.abs(stand.height - 0.575) < 0.002);
  const under = underWords({ left: 0.3, top: 0.1, width: 0.4, height: 0.8 }, 0.2);
  assert.ok(Math.abs(under.top - 0.22) < 1e-9);
  assert.equal(under.top + under.height, 0.9);
  assert.equal(underWords({ left: 0.3, top: 0.3, width: 0.4, height: 0.6 }, 0.2).top, 0.3);
});
