import assert from "node:assert/strict";
import test from "node:test";
import {
  cuesWithinBudget,
  stripVoiceCues,
  voicePlanKey,
  voiceText,
  type SceneVoice,
} from "./voice-delivery.js";
import { spokenText } from "./voice-tones.js";

void test("notes that aren't cues are dropped, typed laughs and sighs become the sound", () => {
  assert.equal(voiceText("Mệt ghê [NHẠC NỀN VÀO] hết."), "Mệt ghê hết.");
  assert.equal(
    voiceText("Hahaha thôi nói tiếp nè."),
    "[cười] thôi nói tiếp nè.",
  );
  assert.equal(voiceText("Haizz, mệt ghê."), "[thở dài], mệt ghê.");
  assert.equal(
    voiceText("Xin chào [chuckle] các bạn"),
    "Xin chào [cười] các bạn",
  );
  // "ha" alone, "hành", "hihi" inside a word are words.
  assert.equal(voiceText("Ha Nội, hành lang."), "Ha Nội, hành lang.");
});

void test("a laugh sits after its words, before the punctuation; a throat-clear only before a sentence", () => {
  const line =
    "Ủa, vậy mà cũng tin hả. Thôi nói tiếp nè. Anh ấy nhìn tôi rồi bỏ đi.";
  assert.equal(
    voiceText(line, [{ cue: "cười", after: "cũng tin hả" }]),
    "Ủa, vậy mà cũng tin hả [cười]. Thôi nói tiếp nè. Anh ấy nhìn tôi rồi bỏ đi.",
  );
  assert.equal(
    voiceText(line, [{ cue: "hắng giọng", after: "nói tiếp nè" }]),
    "Ủa, vậy mà cũng tin hả. Thôi nói tiếp nè. [hắng giọng] Anh ấy nhìn tôi rồi bỏ đi.",
  );
  // Mid-sentence words: moved to the sentence end when it is close.
  assert.equal(
    voiceText(line, [{ cue: "thở dài", after: "nhìn tôi" }]),
    "Ủa, vậy mà cũng tin hả. Thôi nói tiếp nè. Anh ấy nhìn tôi rồi bỏ đi [thở dài].",
  );
  // A throat-clear after the last sentence has nowhere to go; words not in the line are not placed.
  assert.equal(voiceText(line, [{ cue: "hắng giọng", after: "bỏ đi" }]), line);
  assert.equal(voiceText(line, [{ cue: "cười", after: "không có đâu" }]), line);
});

void test("two cues too close: the later one goes", () => {
  assert.equal(
    voiceText("Tin hả, thật hả.", [
      { cue: "cười", after: "tin hả" },
      { cue: "thở dài", after: "thật hả" },
    ]),
    "Tin hả [cười], thật hả.",
  );
});

void test("the budget: kinds by genre, two per line, never the same cue in two lines in a row", () => {
  const v = (...cues: SceneVoice["cues"]): SceneVoice => ({
    mood: "neutral",
    pace: "normal",
    cues,
  });
  const lines = [
    {
      key: 1,
      text: "a".repeat(500),
      voice: v(
        { cue: "cười", after: "" },
        { cue: "thở dài", after: "" },
        { cue: "hắng giọng", after: "" },
      ),
    },
    {
      key: 2,
      text: "b".repeat(500),
      voice: v({ cue: "cười", after: "" }, { cue: "hắng giọng", after: "" }),
    },
  ];
  const comedy = cuesWithinBudget(lines, "comedy");
  assert.deepEqual(
    comedy.get(1)?.map((c) => c.cue),
    ["cười", "thở dài"],
  );
  assert.deepEqual(
    comedy.get(2)?.map((c) => c.cue),
    ["hắng giọng"],
  );
  const documentary = cuesWithinBudget(lines, "documentary");
  assert.deepEqual(
    documentary.get(1)?.map((c) => c.cue),
    ["thở dài"],
  );
  assert.deepEqual(
    documentary.get(2)?.map((c) => c.cue),
    [],
  );
});

void test("subtitles lose the cues; a plain plan keeps the old line hash", () => {
  assert.equal(
    stripVoiceCues("Tin hả [cười]. Đi thôi [NHẠC]."),
    "Tin hả. Đi thôi.",
  );
  assert.equal(voicePlanKey({ mood: "neutral", pace: "normal", cues: [] }), "");
  assert.equal(voicePlanKey(undefined), "");
  assert.notEqual(
    voicePlanKey({ mood: "excited", pace: "normal", cues: [] }),
    "",
  );
});

void test("the marks that show a feeling are not given to the engine to read", () => {
  assert.equal(spokenText('"Lịch...lịch sử gì cơ??" WTF!!!!?'), "Lịch... lịch sử gì cơ? what the fuck?");
  assert.equal(spokenText("Thôi!!! Được rồi…"), "Thôi! Được rồi...");
  // An apostrophe inside a word and a number's comma stay.
  assert.equal(spokenText("Don't, 1,5 triệu"), "Don't... 1,5 triệu");
});

void test("internet shorthand is said as its words, whole words only (14/12/2026)", () => {
  assert.equal(spokenText("\"Lịch sử gì cơ??\" WTF!!!!?"), "Lịch sử gì cơ? what the fuck?");
  assert.equal(spokenText("Omg, wth."), "oh my god... what the hell.");
  assert.equal(spokenText("Mã WTF2 và swtf"), "Mã WTF2 và swtf");
});
