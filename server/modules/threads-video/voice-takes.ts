import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  partsOfCard,
  speakable,
  type ThreadsVideo,
  type ThreadsVoiceStatus,
} from "../../../shared/threads-video.js";
import { fitsComedy, isLivelyVoice } from "../../../shared/voice-groups.js";
import { spelledOut } from "../../../shared/voice-tones.js";
import { dataDir } from "../../env.js";
import { registerBusyCounter } from "../../services/busy.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { logger } from "../../services/logger.js";
import type { VoiceMood } from "../../../shared/voice-delivery.js";
import { finishVoice } from "../voiceover/narration.js";
import type { VoiceProfile } from "../../../shared/types.js";
import { getVoiceProfile, listVoiceProfiles } from "../voiceover/repo.js";
import { speakerOf } from "../voiceover/speaker.js";
import { codeOfUrl } from "./cards.js";
import { getPost } from "./repo.js";
import { readingKey, readingsOf, spokenLines } from "./speech-text.js";

/**
 * The voice of a Threads video: one take per part of a card, read by the video's voice (or a commenter's own, see
 * `readersOf`) and kept by voice + words in
 * `cache/threads-voice`, so the preview and the build share them (a part read for the preview is not read again when the
 * video is built, and the other way round). Only the local voice engine reads: nothing costs credit.
 */

/** Words (cues placed) → a WAV; the mood picks the voice's mood variant and how lively it reads. */
export type Speak = (speech: string, mood?: VoiceMood) => Promise<Buffer>;

/** A voice that reads: a key for its takes, and a function from words to a WAV. */
export interface Reader {
  key: string;
  speak: Speak;
  /** The voice profile that reads (absent for a stand-in reader, e.g. a test's). */
  profileId?: string;
  /** Its name, shown on the timeline's voice clips. */
  name?: string;
}

/** The voice that reads: the video's chosen voice profile, as a function from words to a WAV. */
export function voiceOf(userId: string, video: ThreadsVideo): Reader {
  const id = video.settings.voiceProfileId;
  if (!id) throw new Error("Chưa chọn giọng đọc. Chọn ở cột Video.");
  const profile = getVoiceProfile(userId, id);
  if (!profile) throw new Error("Không tìm thấy giọng đọc đã chọn.");
  return readerOf(userId, profile);
}

function readerOf(userId: string, profile: VoiceProfile): Reader {
  const speaker = speakerOf(userId, false, profile);
  return {
    key: speaker.key,
    speak: (text, mood) => speaker.speak(text, { mood }),
    profileId: profile.id,
    name: profile.name,
  };
}

/**
 * Who reads each part of the video's cards (30/11/2026: "one voice for the author, other voices mixed in for the
 * commenters, as if many people were telling it"). The post and its author's own words are read by the video's voice;
 * with `commenterVoices` on, every other commenter gets one of the user's other voices — the same person always the
 * same voice, a new person the next voice in turn, so two new people one after the other never sound alike. Off, or no
 * other voice: the video's voice reads everything.
 */
export function readersOf(
  userId: string,
  video: ThreadsVideo,
): { main: Reader; of: (cardId: string, part: number) => Reader } {
  const auto = autoReadersOf(userId, video);
  // A part's voice chosen by hand on the timeline (`voiceChoices`, 30/11/2026) wins over the automatic one.
  const chosen = new Map<string, Reader>();
  for (const [key, id] of Object.entries(video.settings.voiceChoices ?? {})) {
    const profile = getVoiceProfile(userId, id);
    if (profile) chosen.set(key, readerOf(userId, profile));
  }
  return {
    main: auto.main,
    of: (cardId, part) =>
      chosen.get(`${cardId}:${part}`) ?? auto.of(cardId, part),
  };
}

/** Who reads each part when nobody chose by hand: the video's voice, or a commenter's own (see `readersOf`). */
function autoReadersOf(
  userId: string,
  video: ThreadsVideo,
): { main: Reader; of: (cardId: string, part: number) => Reader } {
  const main = voiceOf(userId, video);
  const own = () => main;
  if (!video.settings.commenterVoices) return { main, of: own };
  const picked = video.settings.commenterVoiceIds?.length
    ? new Set(video.settings.commenterVoiceIds)
    : null;
  const others = listVoiceProfiles(userId).filter(
    (p) =>
      p.id !== video.settings.voiceProfileId &&
      (p.presetVoiceId || p.sampleFileId) &&
      (!picked || picked.has(p.id)) &&
      // A comedy never reads with a deep or slow voice (2/12/2026, `fitsComedy`).
      (video.settings.videoGenre !== "comedy" || fitsComedy(p)),
  );
  // A comedy's commenters get the liveliest voices first.
  if (video.settings.videoGenre === "comedy")
    others.sort((a, b) => Number(isLivelyVoice(b)) - Number(isLivelyVoice(a)));
  if (others.length === 0) return { main, of: own };
  const post = getPost(userId, video.postId);
  const byCode = new Map(
    (post?.comments ?? []).flatMap((c) => {
      const code = codeOfUrl(c.url);
      return code ? [[code, c] as const] : [];
    }),
  );
  const author = post?.username;
  const voiceOfPerson = new Map<string, number>();
  const readers = new Map<string, Reader>();
  const made = new Map<number, Reader>();
  for (const card of video.cards.filter((c) => c.included)) {
    if (card.kind !== "comment") continue;
    const parts = partsOfCard(card);
    for (let k = 0; k < parts.length; k++) {
      const comment = byCode.get(
        k === 0 ? card.code : (card.replyCodes?.[k - 1] ?? ""),
      );
      // An answer not found in the post is somebody of its own.
      const who =
        k === 0 ? card.username : (comment?.username ?? `${card.code}#${k}`);
      if (comment?.isAuthor || (author && who === author)) continue;
      let n = voiceOfPerson.get(who);
      if (n === undefined) {
        n = voiceOfPerson.size % others.length;
        voiceOfPerson.set(who, n);
      }
      if (!made.has(n)) made.set(n, readerOf(userId, others[n]!));
      readers.set(`${card.id}:${k}`, made.get(n)!);
    }
  }
  return {
    main,
    of: (cardId, part) => readers.get(`${cardId}:${part}`) ?? main,
  };
}

export const voiceCacheDir = () => join(dataDir(), "cache", "threads-voice");

/**
 * How the engine is given the words: 2 = commas inside a line read as "..." (`spokenText`, 8/12/2026 — it paused at
 * each and stopped stumbling); takes read before are read again.
 */
const SPOKEN_VERSION = 2;

/** The name of the take of `speech` read by the voice `key`. */
export const takeHash = (key: string, speech: string) =>
  createHash("sha256")
    .update(`${key}|${speech}|spoken${SPOKEN_VERSION}${spelledOut(speech) === speech ? "" : "|spelled"}`)
    .digest("hex")
    .slice(0, 32);

/** A take's length (seconds), measured once per run of the server. */
const lengths = new Map<string, number>();
export async function takeSeconds(path: string): Promise<number> {
  const known = lengths.get(path);
  if (known !== undefined) return known;
  const info = await probeMedia(path);
  const seconds = (info.durationMs ?? 0) / 1000;
  lengths.set(path, seconds);
  return seconds;
}

/** Every part of the video's cards and its take when it was read already (the voice key absent: no voice picked). */
export async function voiceTakes(
  userId: string,
  video: ThreadsVideo,
): Promise<ThreadsVoiceStatus> {
  const status = voiceJobs.get(video.id);
  const base = {
    running: status?.running === true,
    done: status?.done ?? 0,
    total: status?.total ?? 0,
    ...(status?.error ? { error: status.error } : {}),
  };
  let readers: ReturnType<typeof readersOf>;
  try {
    readers = readersOf(userId, video);
  } catch {
    return { ...base, parts: [] };
  }
  // What the voice reads for each line: the AI's reading when it was asked before, else the dictionary's.
  const lines = linesOf(video);
  const readings = readingsOf(
    lines,
    await spokenLines(userId, lines, { ai: false }),
  );
  const parts: ThreadsVoiceStatus["parts"] = [];
  for (const card of video.cards.filter((c) => c.included)) {
    const texts = partsOfCard(card);
    for (let k = 0; k < texts.length; k++) {
      const speech = speakable(texts[k]!);
      if (!speech) continue;
      const reading = readings.get(speech) ?? { words: speech };
      const words = reading.words;
      const reader = readers.of(card.id, k);
      const hash = takeHash(reader.key, readingKey(reading));
      const path = join(voiceCacheDir(), `${hash}.wav`);
      const who = {
        ...(reader.profileId ? { voiceId: reader.profileId } : {}),
        ...(reader.name ? { voice: reader.name } : {}),
      };
      parts.push(
        existsSync(path)
          ? {
              cardId: card.id,
              part: k,
              hash,
              seconds: await takeSeconds(path),
              spoken: words,
              ...who,
            }
          : {
              cardId: card.id,
              part: k,
              hash: null,
              seconds: null,
              spoken: words,
              ...who,
            },
      );
    }
  }
  return { ...base, parts };
}

/** The lines of a video's cards the voice reads (each part, as written; empty ones left out). */
export const linesOf = (video: ThreadsVideo): string[] => [
  ...new Set(
    video.cards
      .filter((c) => c.included)
      .flatMap((c) => partsOfCard(c).map((p) => speakable(p)))
      .filter(Boolean),
  ),
];

const voiceJobs = new Map<
  string,
  { running: boolean; done: number; total: number; error?: string }
>();
registerBusyCounter(
  () => [...voiceJobs.values()].filter((job) => job.running).length,
);

/** Reads the parts not read yet, in the background (the preview asks for it; the build reads what is still missing). */
export function startVoiceTakes(userId: string, video: ThreadsVideo): void {
  if (voiceJobs.get(video.id)?.running) return;
  const readers = readersOf(userId, video);
  const lines = linesOf(video);
  const job = { running: true, done: 0, total: lines.length } as {
    running: boolean;
    done: number;
    total: number;
    error?: string;
  };
  voiceJobs.set(video.id, job);
  void (async () => {
    // First what each line is read as (the AI reads abbreviations by their meaning), then the takes not read yet, each
    // by the voice of whoever wrote that part.
    const readings = readingsOf(
      lines,
      await spokenLines(userId, lines, { ai: true }),
    );
    const todo = new Map<
      string,
      { reader: Reader; words: string; mood?: VoiceMood }
    >();
    for (const card of video.cards.filter((c) => c.included)) {
      const parts = partsOfCard(card);
      for (let k = 0; k < parts.length; k++) {
        const speech = speakable(parts[k]!);
        if (!speech) continue;
        const reading = readings.get(speech) ?? { words: speech };
        const reader = readers.of(card.id, k);
        const hash = takeHash(reader.key, readingKey(reading));
        if (!existsSync(join(voiceCacheDir(), `${hash}.wav`)))
          todo.set(hash, { reader, words: reading.words, mood: reading.mood });
      }
    }
    job.total = todo.size;
    mkdirSync(voiceCacheDir(), { recursive: true });
    for (const [hash, { reader, words, mood }] of todo) {
      const path = join(voiceCacheDir(), `${hash}.wav`);
      if (!existsSync(path))
        await writeFile(
          path,
          await finishVoice(await reader.speak(words, mood)),
        );
      job.done++;
    }
  })()
    .catch((err) => {
      job.error = err instanceof Error ? err.message : String(err);
      logger.warn("threads voice takes failed", {
        videoId: video.id,
        error: job.error,
      });
    })
    .finally(() => {
      job.running = false;
    });
}
