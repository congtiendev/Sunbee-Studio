// Run: npx tsx --test server/modules/edit-plan/approved-scenes.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { stillApproved } from "./build-inputs.js";

void test("a scene stays approved while what it is made from is the same", () => {
  assert.deepEqual([...stillApproved({ 1: "a", 2: "b" }, { 1: "a", 2: "b", 3: "c" })].sort(), [1, 2]);
});

void test("a scene whose pictures, script or voice changed is no longer approved", () => {
  assert.deepEqual([...stillApproved({ 1: "a", 2: "b" }, { 1: "a", 2: "CHANGED" })], [1]);
});

void test("a scene that no longer exists, or never was approved, is not approved", () => {
  assert.deepEqual([...stillApproved({ 7: "x" }, { 1: "a" })], []);
  assert.deepEqual([...stillApproved({}, { 1: "a" })], []);
});
