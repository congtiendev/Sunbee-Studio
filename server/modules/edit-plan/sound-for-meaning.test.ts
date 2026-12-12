// Run: npx tsx --test server/modules/edit-plan/sound-for-meaning.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { soundForMeaning, type LibrarySound } from "./sound-library.js";

const sound = (id: string, name: string, meanings: LibrarySound["meanings"], meme = false): LibrarySound => ({
  id,
  name,
  path: `${id}.mp3`,
  durationMs: 400,
  meanings,
  startMs: 0,
  activeMs: 300,
  peakDb: -10,
  centroidHz: 3000,
  trend: "flat",
  ...(meme ? { meme: true as const } : {}),
});

const library = [sound("mario", "Mario nhảy", ["pop"], true), sound("pop", "Pop nhỏ", ["pop"]), sound("boom", "Vine boom", ["gag"], true)];

void test("a plain meaning picked by the builder takes a plain sound before a meme of the same meaning (audio-mix §7: a meme only on a comic beat)", () => {
  assert.equal(soundForMeaning(library, "pop", new Set())?.id, "pop");
});

void test("a meme is still the sound when it is the only one of that meaning", () => {
  assert.equal(soundForMeaning(library, "gag", new Set())?.id, "boom");
  assert.equal(soundForMeaning(library, "pop", new Set(["pop"]))?.id, "mario");
});

void test("a sound another meaning already owns is never taken", () => {
  assert.equal(soundForMeaning(library, "pop", new Set(["pop", "mario"])), undefined);
});
