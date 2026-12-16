// Run: npx tsx --test server/modules/edit-plan/code-film/checks.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AudioClip } from "../../../../shared/timeline.js";
import { filmSoundChecks } from "./checks.js";

const clip = (id: string, role: AudioClip["role"], mediaId: string, startMs: number, durationMs: number): AudioClip => ({
  id,
  role,
  mediaId,
  startMs,
  durationMs,
  sourceStartMs: 0,
  volume: 1,
  origin: { sceneIndex: 1 },
});
const media = [
  { id: "v", kind: "audio" as const, path: "data/voice.wav", durationMs: 4000 },
  { id: "meme", kind: "audio" as const, path: "D:\\data\\system-sounds\\comedy\\mi-vine-boom.mp3", durationMs: 800 },
  { id: "beep", kind: "audio" as const, path: "D:/data/system-sounds/comedy/mi-bip-kiem-duyet.mp3", durationMs: 300 },
];
const subtitles = [{ id: "s1", startMs: 0, durationMs: 3000, text: "Một câu đang đọc", origin: { sceneIndex: 1 } }];

void test("a meme over the words and a silent stretch are reported; a meme after the line and the censor beep are not", () => {
  const audio = [
    clip("voice-1-1", "voice", "v", 0, 3000),
    clip("sfx-1-1", "sfx", "meme", 1200, 800),
    clip("sfx-1-2", "sfx", "beep", 1500, 300),
    clip("sfx-1-3", "sfx", "meme", 3000, 800),
    clip("amb-1-1", "sfx", "v", 0, 8000),
  ];
  const found = filmSoundChecks({ audio, media, subtitles, durationMs: 8000 });
  assert.deepEqual(
    found.map((d) => [d.ruleId, d.atMs, d.sceneIndex]),
    [
      ["AUD_DEAD_AIR", 3800, 1],
      ["AUD_MEME_OVER_VOICE", 1200, 1],
    ],
  );
});
