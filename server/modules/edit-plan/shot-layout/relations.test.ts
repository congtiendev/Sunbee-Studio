// Run: npx tsx --test server/modules/edit-plan/shot-layout/relations.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { coverage, followHosts } from "./relations.js";

void test("a cross stays on its paper when the paper is moved and grown", () => {
  const decided = new Map([
    ["paper", { left: 0.1, top: 0.3, width: 0.2, height: 0.3 }],
    ["cross", { left: 0.15, top: 0.35, width: 0.1, height: 0.15 }],
  ]);
  const laid = new Map([
    ["paper", { left: 0.3, top: 0.3, width: 0.4, height: 0.6 }],
    ["cross", { left: 0.15, top: 0.35, width: 0.1, height: 0.15 }],
  ]);
  const [move] = followHosts([{ kind: "markOn", dependent: "cross", host: "paper" }], decided, laid, () => false);
  assert.ok(move);
  // The paper's middle went from (0.2, 0.45) to (0.5, 0.6), twice as tall: the cross keeps its place on it.
  assert.ok(Math.abs(move.box.left + move.box.width / 2 - 0.5) < 0.002);
  assert.ok(Math.abs(move.box.top + move.box.height / 2 - (0.6 - 0.025 * 2)) < 0.002);
  assert.ok(Math.abs(move.box.height - 0.3) < 0.002);
});

void test("nothing moves when the host stayed, or when an edit placed the dependent", () => {
  const box = { left: 0.1, top: 0.1, width: 0.2, height: 0.2 };
  const same = new Map([["h", box], ["d", box]]);
  assert.deepEqual(followHosts([{ kind: "bubbleOf", dependent: "d", host: "h" }], same, same, () => false), []);
  const moved = new Map([["h", { ...box, left: 0.5 }], ["d", box]]);
  assert.deepEqual(followHosts([{ kind: "bubbleOf", dependent: "d", host: "h" }], same, moved, () => true), []);
});

void test("coverage is the share of the inner box inside the outer", () => {
  assert.equal(coverage({ left: 0, top: 0, width: 1, height: 1 }, { left: 0, top: 0, width: 0.5, height: 1 }), 0.5);
});
