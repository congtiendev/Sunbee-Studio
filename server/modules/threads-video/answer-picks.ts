import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  cleanCardText,
  type ThreadsPost,
} from "../../../shared/threads-video.js";
import { dataDir } from "../../env.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { answerChoices, type AnswerPicks } from "./cards.js";
import { pickAnswersTask } from "./tasks/pick-answers.js";

/**
 * Which answers join each thread's card, chosen by the AI for being funny or carrying the story
 * (`threadsVideo.pickAnswers`). Kept by post + the threads offered, so a capture again does not ask again. When no AI
 * answers in time (the desktop queue waiting for a worker, no key), the capture goes on with the rule of hearts
 * (`ANSWER_SHARE_OF_PARENT`) — an answer that comes later is still kept for the next capture.
 */

/** How long a capture waits for the AI's pick before going on with the rule of hearts. */
const AI_WAIT_MS = 90_000;
/** Bump to ask again for every post (a new prompt meaning). */
const PICKS_VERSION = 1;

export async function answerPicksFor(
  userId: string,
  post: ThreadsPost,
): Promise<AnswerPicks | undefined> {
  const threads = answerChoices(post);
  if (threads.length === 0) return undefined;
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        PICKS_VERSION,
        post.code,
        // The words, not the hearts: hearts change on every read, the choice does not need to.
        threads.map((t) => [
          t.head.code,
          t.head.text,
          t.answers.map((a) => [a.code, a.text, a.picture]),
        ]),
      ]),
    )
    .digest("hex")
    .slice(0, 32);
  const dir = join(dataDir(), "cache", "threads-answer-picks");
  const file = join(dir, `${key}.json`);
  if (existsSync(file)) {
    try {
      const kept = JSON.parse(await readFile(file, "utf8")) as [
        string,
        string[],
      ][];
      return new Map(kept);
    } catch {
      // A broken file is asked again.
    }
  }
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop") return undefined;
  try {
    const asked = runTask(
      pickAnswersTask,
      {
        post: cleanCardText(post.text),
        threads,
        provider: provider ?? "claude",
      },
      ctx,
    ).then(async (answer) => {
      const picks = answer.picks.map((p) => [p.head, p.answers] as const);
      mkdirSync(dir, { recursive: true });
      await writeFile(file, JSON.stringify(picks), "utf8").catch(
        () => undefined,
      );
      return new Map<string, readonly string[]>(picks);
    });
    // An answer that comes after the wait is still kept: the next capture reads it.
    asked.catch((err) =>
      logger.warn("threads answer picks failed", {
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    const picks = await Promise.race([
      asked,
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), AI_WAIT_MS),
      ),
    ]);
    if (!picks)
      logger.warn("threads answer picks: no AI answer in time, using hearts");
    return picks ?? undefined;
  } catch (err) {
    logger.warn("threads answer picks failed, using hearts", {
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}
