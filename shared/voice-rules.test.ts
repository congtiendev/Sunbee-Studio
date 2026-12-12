import assert from "node:assert/strict";
import test from "node:test";
import { voiceText } from "./voice-delivery.js";
import {
  autoVoice,
  endsOnFeeling,
  mergeVoices,
  moodOfWords,
} from "./voice-rules.js";

void test("the mood comes from the words", () => {
  assert.equal(moodOfWords("Trời ơi, không thể tin được luôn!"), "excited");
  assert.equal(moodOfWords("Buồn lắm, tiếc cả một đời."), "sad");
  assert.equal(moodOfWords("Cẩn thận, đây là lừa đảo."), "tense");
  assert.equal(moodOfWords("Thật là vô lý, tức ghê!"), "angry");
  assert.equal(moodOfWords("Hôm nay mình đi chợ mua rau."), null);
  // "mất" inside another word is not loss.
  assert.equal(moodOfWords("Chiếc máy tính mới."), null);
});

void test("cues from the sentences: joke → laugh after, giving up → sigh before, turning serious → throat-clear before", () => {
  const line =
    "Ủa, cái vụ đó mà cũng tin được hả trời. Thôi được rồi, giờ mình nói chuyện nghiêm túc nè. Biết làm sao được, ai cũng từng dại.";
  const voice = autoVoice(line);
  assert.deepEqual(
    voice.cues.map((c) => c.cue),
    ["cười", "hắng giọng", "thở dài"],
  );
  // The throat-clear would follow the laugh within 40 characters: dropped. The sigh sits at the break before its sentence.
  assert.equal(
    voiceText(line, voice.cues),
    "Ủa, cái vụ đó mà cũng tin được hả trời [cười]. Thôi được rồi, giờ mình nói chuyện nghiêm túc nè [thở dài]. Biết làm sao được, ai cũng từng dại.",
  );
});

void test("plain words read plain; a warning or a sad line reads slow; comedy's big moment ends on a laugh", () => {
  assert.deepEqual(autoVoice("Hôm nay mình đi chợ mua rau."), {
    mood: "neutral",
    pace: "normal",
    cues: [],
    by: "rules",
  });
  assert.equal(
    autoVoice("Lưu ý: đừng bao giờ chuyển tiền cho người lạ.").pace,
    "slow",
  );
  assert.equal(autoVoice("Buồn thật, mất hết rồi.").pace, "slow");
  assert.equal(
    autoVoice("Hôm nay trời đẹp.", { role: "emotionalBeat" }).mood,
    "calm",
  );
  assert.deepEqual(
    autoVoice("Và thế là anh ấy cưới luôn cô bán bánh mì.", {
      genre: "comedy",
      hero: true,
    }).cues,
    [{ cue: "cười", after: "cô bán bánh mì" }],
  );
});

void test("the AI's plan wins, the rules add the cue kinds it missed", () => {
  const rules = autoVoice("Đùa thôi. Thôi được rồi, nói tiếp.");
  const merged = mergeVoices(
    {
      mood: "excited",
      pace: "normal",
      cues: [{ cue: "cười", after: "nói tiếp" }],
    },
    rules,
  );
  assert.equal(merged.mood, "excited");
  assert.deepEqual(
    merged.cues.map((c) => c.cue),
    ["cười", "hắng giọng"],
  );
  assert.equal(merged.by, "ai");
  assert.equal(mergeVoices(undefined, rules), rules);
});

void test("a last line that ends on a feeling holds the picture longer", () => {
  assert.equal(endsOnFeeling("Vậy mà cũng tin được hả?!"), true);
  assert.equal(endsOnFeeling("Ba tháng lương bay sạch…"), true);
  assert.equal(endsOnFeeling("Thôi kệ, đùa thôi."), true);
  assert.equal(endsOnFeeling("Anh ấy về nhà lúc tám giờ."), false);
  assert.equal(
    endsOnFeeling("Anh ấy về nhà lúc tám giờ.", {
      mood: "neutral",
      pace: "normal",
      cues: [{ cue: "cười", after: "tám giờ" }],
    }),
    true,
  );
  assert.equal(
    endsOnFeeling("Và thế là anh ấy cưới luôn cô bán bánh mì.", undefined, {
      genre: "comedy",
      hero: true,
    }),
    true,
  );
});
