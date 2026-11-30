// What happens on its own once a video's cards are taken (the user's rule, 29/11/2026: "after the capture the video is
// built on its own — not when someone presses play"): the AI's genre, voice and music are awaited, the voice reads
// every part, the cards are weighed again with the voice's real lengths until the video lasts its length, the AI picks
// the sounds (and memes, for a comedy), and the build runs. It runs on the server, so leaving the page does not stop it.
import {
  THREADS_TIMING,
  autoSelectCards,
  previewTimeline,
  type ThreadsVideo,
  type ThreadsVideoCard,
} from "../../../shared/threads-video.js";
import { logger } from "../../services/logger.js";
import { buildStatus, startBuild } from "./build-job.js";
import { startCapture } from "./capture-job.js";
import { memePicksFor } from "./meme-picks.js";
import { getVideo, updateVideo } from "./video-repo.js";
import { startVoiceTakes, voiceTakes } from "./voice-takes.js";

/** How long the AI's choice of genre, voice and music is waited for (it may sit in the Claude Desktop queue). */
const STYLE_WAIT_MS = 15 * 60_000;
const POLL_MS = 2000;
/** Rounds of "read, weigh again, read the new cards" before the build goes ahead with what it has. */
const FILL_ROUNDS = 4;

const running = new Set<string>();
/** Videos that already had their comments read again for being short (once per video). */
const moreTries = new Map<string, number>();
/** A video shorter than this share of its length is not built (more comments are read first). */
const SHORT_SHARE = 0.9;

/** Where a video's run after its capture is (shown as "đang chuẩn bị"); absent when none runs. */
export function afterCaptureRunning(videoId: string): boolean {
  return running.has(videoId);
}

/** Starts the run after a capture, in the background (marked on the video while it runs). */
export function startAfterCapture(userId: string, videoId: string): void {
  if (running.has(videoId)) return;
  running.add(videoId);
  mark(userId, videoId, true);
  void run(userId, videoId)
    .catch((err) =>
      logger.warn("threads after-capture failed", {
        videoId,
        error: err instanceof Error ? err.message : String(err),
      }),
    )
    .finally(() => {
      running.delete(videoId);
      mark(userId, videoId, false);
    });
}

/** Sets or clears the video's "after capture running" mark (`settings.afterCapture`), keeping its other settings. */
function mark(userId: string, videoId: string, on: boolean): void {
  const video = getVideo(userId, videoId);
  if (!video || Boolean(video.settings.afterCapture) === on) return;
  const settings = { ...video.settings };
  if (on) settings.afterCapture = "running";
  else delete settings.afterCapture;
  updateVideo(userId, videoId, { settings });
}

/**
 * A run marked as going on but not running here (the server restarted under it, 30/11/2026: the page showed "Đang
 * ghép video" for minutes while nothing ran) is started again; it picks up where it was (the voice parts read are
 * kept). When it can't go on (no cards ready), the mark goes. Returns the video as it is now.
 */
export function resumeAfterCapture(
  userId: string,
  video: ThreadsVideo,
): ThreadsVideo {
  if (
    !video.settings.afterCapture ||
    running.has(video.id) ||
    buildStatus(video.id).running
  )
    return video;
  if (video.status === "ready" && video.cards.some((c) => c.included))
    startAfterCapture(userId, video.id);
  else mark(userId, video.id, false);
  return getVideo(userId, video.id) ?? video;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run(userId: string, videoId: string): Promise<void> {
  // 1. The AI's genre, voice and music (chosen when the video was made).
  const since = Date.now();
  let video = getVideo(userId, videoId);
  while (
    video?.settings.autoStyle?.status === "running" &&
    Date.now() - since < STYLE_WAIT_MS
  ) {
    await sleep(POLL_MS);
    video = getVideo(userId, videoId);
  }
  if (!video?.settings.voiceProfileId) return; // No voice to read with: the user picks one, then builds.

  // 2. The voice, and the cards weighed again with its real lengths until the video lasts its length.
  let current: ThreadsVideo = video;
  for (let round = 0; round < FILL_ROUNDS; round++) {
    await readAll(userId, current);
    const takes = await voiceTakes(userId, current);
    if (takes.error) throw new Error(takes.error);
    const secondsOf = (cardId: string, part: number) =>
      takes.parts.find((p) => p.cardId === cardId && p.part === part)?.seconds;
    const chosen = new Set(
      autoSelectCards(byPriority(current.cards), current.lengthSeconds, {
        outro: current.settings.outro,
        secondsOf,
      }),
    );
    if (current.cards.every((c) => c.included === chosen.has(c.id))) break;
    const cards = current.cards.map((c) => ({
      ...c,
      included: chosen.has(c.id),
    }));
    current =
      updateVideo(userId, videoId, {
        cards: [
          ...cards.filter((c) => c.included),
          ...cards.filter((c) => !c.included),
        ],
      }) ?? current;
  }

  // 2b. Still well short of its length (a post whose comments were read short): more comments are read and taken once
  // (the cards it has stay), and this run starts again when they are in. Still short after that, it is not built: the
  // video says why (30/11/2026: a 9 s video went on to the build of a 60 s one).
  const takes = await voiceTakes(userId, current);
  const secondsOf = (cardId: string, part: number) =>
    takes.parts.find((p) => p.cardId === cardId && p.part === part)?.seconds;
  const total =
    previewTimeline(
      current.cards.filter((c) => c.included),
      secondsOf,
    ).total + (current.settings.outro ? THREADS_TIMING.outro : 0);
  if (total < current.lengthSeconds * SHORT_SHARE) {
    const tries = moreTries.get(videoId) ?? 0;
    if (tries < 1) {
      moreTries.set(videoId, tries + 1);
      startCapture(userId, videoId, { more: true });
      return;
    }
    moreTries.delete(videoId);
    updateVideo(userId, videoId, {
      error: `Bài này chỉ đọc được đủ bình luận cho khoảng ${Math.round(total)} giây (cần ${current.lengthSeconds} giây), nên chưa dựng. Chọn độ dài ngắn hơn, hoặc bấm "Chụp thêm bình luận" để đọc lại.`,
    });
    return;
  }
  moreTries.delete(videoId);

  // 3. The sounds of the moments (and the memes, for a comedy): asked of the AI now, kept for the build.
  await memePicksFor(userId, current, { patient: true });

  // 4. The build.
  startBuild(userId, videoId);
}

/** Reads every part of the video's cards not read yet, and waits for it. */
async function readAll(userId: string, video: ThreadsVideo): Promise<void> {
  startVoiceTakes(userId, video);
  for (;;) {
    const status = await voiceTakes(userId, video);
    if (!status.running) return;
    await sleep(POLL_MS);
  }
}

/** The cards in the order they are worth keeping: the post, its author's parts, then the comments as they play. */
function byPriority(cards: readonly ThreadsVideoCard[]): ThreadsVideoCard[] {
  const rank = (c: ThreadsVideoCard) =>
    c.kind === "post" ? 0 : c.kind === "author" ? 1 : 2;
  return [...cards].sort((a, b) => rank(a) - rank(b) || b.likes - a.likes);
}
