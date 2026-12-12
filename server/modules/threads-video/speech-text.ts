import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeSpeech } from "../../../shared/vi-speech.js";
import {
  cuesWithinBudget,
  sceneVoiceOf,
  voiceText,
  type PlannedVoiceCue,
  type VoiceMood,
} from "../../../shared/voice-delivery.js";
import { autoVoice, mergeVoices } from "../../../shared/voice-rules.js";
import { dataDir } from "../../env.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { speechTextTask } from "./tasks/speech-text.js";

/**
 * What the voice reads for each line of a Threads video: the dictionary's reading (`normalizeSpeech`, at once) and, on
 * top of it, the AI's reading of the whole sentence for what only its meaning decides (`threadsVideo.speechText`) — the
 * words, the line's mood and a laugh/sigh cue. The AI's answer is kept per line, so a line is asked about once; until it
 * answers (or when none answers in time) the dictionary's reading is used, plain.
 */

/** Bump when the reading rules change (lines are read again). 2: mood and cues (30/11/2026). */
const SPEECH_VERSION = 2;
const AI_WAIT_MS = 120_000;
/** A line asked about and not answered is not waited for again before this (2/12/2026: a voice changed on the timeline
 * waited two minutes each time for the same unanswered lines). */
const ASK_AGAIN_MS = 30 * 60_000;
/** When each line not read by the AI yet was last asked about. */
const askedAt = new Map<string, number>();

/** How one line is read: its words (cues not placed yet), its mood, the cues the AI proposed. */
export interface SpokenLine {
  words: string;
  mood?: VoiceMood;
  cues: PlannedVoiceCue[];
  /** Read by the AI (else the dictionary's words, and the feeling comes from the rules alone). */
  ai?: boolean;
}

const cacheDir = () => join(dataDir(), "cache", "threads-speech");
const fileOf = (line: string) =>
  join(
    cacheDir(),
    `${createHash("sha256").update(`${SPEECH_VERSION}|${line}`).digest("hex").slice(0, 32)}.json`,
  );

/** A reading that cannot be right (empty, or far longer than the line) is not kept. */
const sane = (line: string, spoken: string) =>
  spoken.trim().length > 0 && spoken.length <= line.length * 3 + 40;

async function cached(line: string): Promise<SpokenLine | null> {
  try {
    const raw = JSON.parse(await readFile(fileOf(line), "utf8")) as {
      words?: unknown;
    };
    if (typeof raw.words !== "string" || !raw.words) return null;
    const voice = sceneVoiceOf(raw);
    return {
      words: raw.words,
      mood: voice?.mood,
      cues: voice?.cues ?? [],
      ai: true,
    };
  } catch {
    return null;
  }
}

/**
 * How each line is read (by the line as written): the AI's reading when it answered before, else the dictionary's.
 * With `ai`, the lines not read by the AI yet are asked about (waiting up to two minutes; a later answer is kept).
 */
export async function spokenLines(
  userId: string,
  lines: readonly string[],
  { ai }: { ai: boolean },
): Promise<Map<string, SpokenLine>> {
  const out = new Map<string, SpokenLine>();
  const todo: string[] = [];
  for (const line of new Set(lines)) {
    const known = await cached(line);
    if (known) {
      out.set(line, known);
    } else {
      out.set(line, { words: normalizeSpeech(line), cues: [] });
      todo.push(line);
    }
  }
  if (!ai || todo.length === 0) return out;
  // Lines asked about a short while ago are not waited for again: their answer is kept when it comes.
  const now = Date.now();
  for (let i = todo.length - 1; i >= 0; i--)
    if (now - (askedAt.get(todo[i]!) ?? 0) < ASK_AGAIN_MS) todo.splice(i, 1);
  if (todo.length === 0) return out;
  for (const line of todo) askedAt.set(line, now);

  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop") return out;
  const skillRules = editSkillRules("voice");
  const asked = runTask(
    speechTextTask,
    {
      lines: todo.map((text, index) => ({
        index,
        text,
        draft: normalizeSpeech(text),
      })),
      ...(skillRules ? { skillRules } : {}),
      provider: provider ?? "claude",
    },
    ctx,
  ).then(async (answer) => {
    mkdirSync(cacheDir(), { recursive: true });
    const read = new Map<string, SpokenLine>();
    for (const item of answer.items) {
      const line = todo[item.index];
      const words = item.spoken.replace(/\s+/g, " ").trim();
      if (!line || !sane(line, words)) continue;
      const spoken: SpokenLine = { words, mood: item.mood, cues: item.cues };
      read.set(line, { ...spoken, ai: true });
      askedAt.delete(line);
      await writeFile(fileOf(line), JSON.stringify(spoken), "utf8").catch(
        () => undefined,
      );
    }
    return read;
  });
  asked.catch((err: unknown) =>
    logger.warn("threads speech text failed, the dictionary reads", {
      error: err instanceof Error ? err.message : String(err),
    }),
  );
  const read = await Promise.race([
    asked.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), AI_WAIT_MS)),
  ]);
  if (read) for (const [line, spoken] of read) out.set(line, spoken);
  return out;
}

/** What the engine reads for a line: its words with the cues placed, and its mood. */
export interface Reading {
  words: string;
  mood?: VoiceMood;
}

/**
 * The readings of a video's lines, in the order they are read: the cues kept to a comedy video's budget over the whole
 * video (never the same cue on two lines in a row) and placed in the words (`shared/voice-delivery.ts`).
 */
export function readingsOf(
  lines: readonly string[],
  spoken: Map<string, SpokenLine>,
): Map<string, Reading> {
  const order = [...new Set(lines)];
  // The feeling of each line: the rules' from its words, with the AI's on top when it read the line.
  const voices = new Map(
    order.map((line) => {
      const s = spoken.get(line);
      const words = s?.words ?? line;
      const rules = autoVoice(words, { genre: "comedy" });
      const voice = s?.ai
        ? mergeVoices(
            { mood: s.mood ?? "neutral", pace: "normal", cues: s.cues },
            rules,
          )
        : rules;
      return [line, { words, voice }] as const;
    }),
  );
  const kept = cuesWithinBudget(
    order.map((line) => ({
      key: line,
      text: voices.get(line)!.words,
      voice: voices.get(line)!.voice,
    })),
    "comedy",
  );
  return new Map(
    order.map((line) => {
      const { words, voice } = voices.get(line)!;
      return [
        line,
        {
          words: voiceText(words, kept.get(line) ?? []),
          ...(voice.mood !== "neutral" ? { mood: voice.mood } : {}),
        },
      ];
    }),
  );
}

/** The name of a reading in a take's hash: the words, and the mood when it isn't plain (old takes keep their name). */
export const readingKey = (reading: Reading) =>
  reading.mood ? `${reading.words}|${reading.mood}` : reading.words;
