// Run: npx tsx --test server/modules/edit-plan/act-sounds.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ScenePlan, SceneAct } from "../../../shared/code-video.js";
import { actSoundEvents } from "./act-sounds.js";

const words = ["Nếu", "lịch", "sử", "chuyện", "ấy", "thì", "sẽ", "ra", "sao"].map((word, i) => ({
  i,
  word,
  startMs: i * 400,
  endMs: i * 400 + 300,
}));
const plan = (acts: SceneAct[]): ScenePlan => ({ sceneId: "s1", durationMs: 5000, layers: [], camera: [], acts, texts: [] });
const what = new Map([
  ["dien_thoai", "Chiếc điện thoại"],
  ["man_hinh_sang", "Màn hình sáng"],
  ["dau_hoi", "Dấu chấm hỏi to"],
  ["mat_buon", "Mặt buồn"],
  ["mat_cuoi", "Mặt cười"],
]);
const scene = (acts: SceneAct[], startMs = 10_000) => ({ sceneIndex: 1, startMs, plan: plan(acts), words, what });

void test("a thing popping into the world sounds a small pop on its word, in the film's time", () => {
  const [e, ...rest] = actSoundEvents([scene([{ atWord: 6, layer: "dau_hoi", do: "pop" }])]);
  assert.equal(rest.length, 0);
  assert.deepEqual([e!.atMs, e!.kind, e!.meaning, e!.sceneIndex], [10_000 + 6 * 400, "appear", "pop", 1]);
  assert.match(e!.about, /Dấu chấm hỏi to/);
});

void test("a phone buzzing on a notification is one notification sound, however many of its layers buzz", () => {
  const acts: SceneAct[] = [
    { atWord: 1, layer: "dien_thoai", do: "buzz" },
    { atWord: 1, layer: "man_hinh_sang", do: "buzz" },
  ];
  const events = actSoundEvents([scene(acts)]);
  assert.equal(events.length, 1);
  assert.deepEqual([events[0]!.atMs, events[0]!.meaning], [10_400, "notify"]);
  assert.match(events[0]!.about, /Chiếc điện thoại/);
});

void test("a screen lighting up makes no sound of its own (an action that makes no sound has none)", () => {
  assert.deepEqual(actSoundEvents([scene([{ atWord: 3, layer: "man_hinh_sang", do: "light" }])]), []);
});

void test("a swap, move or blink is offered to the sound step with no meaning of its own: the sound of that very thing, or silence", () => {
  const acts: SceneAct[] = [
    { atWord: 2, layer: "mat_buon", do: "swap", args: { to: "mat_cuoi" } },
    { atWord: 5, layer: "dau_hoi", do: "move", args: { dx: 0.1 } },
    { atWord: 7, layer: "dau_hoi", do: "blink" },
  ];
  const events = actSoundEvents([scene(acts, 0)]);
  assert.deepEqual(events.map((e) => [e.atMs, e.meaning]), [[800, null], [2000, null], [2800, null]]);
  assert.match(events[0]!.about, /Mặt buồn.*Mặt cười/);
  // Weaker than a pop or a notification when they clash.
  assert.ok(events.every((e) => e.priority < actSoundEvents([scene([{ atWord: 6, layer: "dau_hoi", do: "pop" }])])[0]!.priority));
});

void test("an act past the scene's end, or on a word the scene does not have, makes no sound", () => {
  assert.deepEqual(actSoundEvents([{ ...scene([{ atWord: 6, layer: "dau_hoi", do: "pop" }]), plan: { ...plan([{ atWord: 6, layer: "dau_hoi", do: "pop" }]), durationMs: 2000 } }]), []);
  assert.deepEqual(actSoundEvents([scene([{ atWord: 40, layer: "dau_hoi", do: "pop" }])]), []);
});
