import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type ThreadsBuildStatus,
  type ThreadsVideo,
  type ThreadsVideoCard,
} from "../../../shared/threads-video.js";
import { dataDir } from "../../env.js";
import { registerBusyCounter } from "../../services/busy.js";
import { logger } from "../../services/logger.js";
import {
  deleteFile,
  getFileForUser,
  saveFile,
} from "../../services/storage/files.js";
import { finishVoice } from "../voiceover/narration.js";
import {
  findSystemSound,
  systemSoundPath,
} from "../assets/sound-effects/system-catalog.js";
import { memePicksFor, memePool } from "./meme-picks.js";
import { cardPopSound } from "./meme-sound.js";
import {
  type BuildPlan,
  type MemeSource,
  partsOfCard,
  planBuild,
  speakable,
} from "./build-plan.js";
import { composition, runComposition } from "./compose.js";
import { readingKey, readingsOf, spokenLines } from "./speech-text.js";
import {
  takeHash,
  takeSeconds,
  voiceCacheDir,
  readersOf,
  type Reader,
  type Speak,
} from "./voice-takes.js";
import { getPost } from "./repo.js";
import { getVideo, updateVideo } from "./video-repo.js";

/**
 * "Dựng": reads each card aloud (one take per part of a card, kept so a rebuild reads only what changed), puts the
 * picture and sound together (`compose.ts`) and keeps the video as a file. Progress lives in memory, one build per video.
 */
const jobs = new Map<string, ThreadsBuildStatus>();
registerBusyCounter(
  () => [...jobs.values()].filter((job) => job.running).length,
);

const NO_JOB: ThreadsBuildStatus = { running: false, done: 0, total: 0 };

export function buildStatus(videoId: string): ThreadsBuildStatus {
  const job = jobs.get(videoId);
  return job ? { ...job } : { ...NO_JOB };
}

/** Reads some words aloud; the result is a WAV. Replaceable so a build can be tried without the voice engine. */
export type { Speak } from "./voice-takes.js";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** Rebuilds waiting for the settings to stop changing, by video. */
const rebuildTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** How long the settings must rest before a built video is built again on its own. */
const REBUILD_AFTER_MS = 4000;

/**
 * A built video whose settings changed is built again on its own (30/11/2026, the user: "changes that need no AI are
 * saved and the video is ready to download, no rebuild by hand"): once the settings rest a few seconds, so a slider
 * dragged around builds once. Nothing is asked of the AI again (the picks, the readings and the voice are kept), so
 * it is the picture and sound put together again. A build already running is waited for, then this one runs.
 */
export function scheduleRebuild(userId: string, videoId: string): void {
  const timer = rebuildTimers.get(videoId);
  if (timer) clearTimeout(timer);
  rebuildTimers.set(
    videoId,
    setTimeout(() => {
      rebuildTimers.delete(videoId);
      if (jobs.get(videoId)?.running) {
        scheduleRebuild(userId, videoId);
        return;
      }
      const video = getVideo(userId, videoId);
      if (!video?.result || video.status !== "ready") return;
      try {
        startBuild(userId, videoId);
      } catch (err) {
        logger.warn("threads auto rebuild failed", {
          videoId,
          error: errorMessage(err),
        });
      }
    }, REBUILD_AFTER_MS),
  );
}

export function startBuild(
  userId: string,
  videoId: string,
  speakWith?: Speak,
): ThreadsBuildStatus {
  if (jobs.get(videoId)?.running) return buildStatus(videoId);
  const video = getVideo(userId, videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  const status: ThreadsBuildStatus = {
    running: true,
    phase: "voice",
    step: "Chuẩn bị",
    done: 0,
    total: 0,
    startedAt: new Date().toISOString(),
  };
  jobs.set(videoId, status);
  void run(userId, video, status, speakWith)
    .catch((err) => {
      status.error = errorMessage(err);
      logger.warn("threads build failed", { videoId, error: status.error });
    })
    .finally(() => {
      status.running = false;
    });
  return { ...status };
}

/**
 * Everything a build needs before the picture is put together: the memes and sounds picked, every part read aloud
 * (kept takes reused), and the plan of when everything happens. Shared by the MP4 build and the CapCut export
 * (`capcut-export.ts`), so both show the same video.
 */
export async function prepareBuild(
  userId: string,
  video: ThreadsVideo,
  status: ThreadsBuildStatus,
  speakWith?: Speak,
): Promise<{
  plan: BuildPlan;
  background: string | null;
  music: string | null;
}> {
  const cards = video.cards.filter((c) => c.included);
  if (cards.length === 0)
    throw new Error("Chưa có thẻ nào trong video. Chọn thẻ ở bước Thẻ.");
  const fileOf = (id: string | undefined, what: string): string | null => {
    if (!id) return null;
    const file = getFileForUser(userId, false, id);
    if (!file)
      throw new Error(
        `Không tìm thấy ${what} đã chọn (có thể đã bị xoá khỏi thư viện).`,
      );
    return file.absolutePath;
  };
  const image = (card: ThreadsVideoCard) => {
    const file = getFileForUser(userId, false, card.fileId);
    if (!file)
      throw new Error(
        `Không tìm thấy ảnh thẻ của @${card.username}. Chụp lại thẻ.`,
      );
    return file.absolutePath;
  };
  const background = fileOf(video.settings.backgroundFileId, "video nền");
  const music = fileOf(video.settings.musicFileId, "nhạc nền");
  // Only a funny video gets memes. The ones picked in the settings, or (none picked) every meme of the library made to lay
  // over a video (tag meme-ghep); which card gets which is picked by feeling.
  const memes: MemeSource[] = [];
  let memeFor: Map<string, MemeSource> | undefined;
  /** The sound effect the AI put on a card's moment (a card with no meme, or whose meme has its own sound). */
  const cardSounds = new Map<string, { path: string; volume: number }>();
  // Every video asks: a comedy for its memes and sounds, any video for the sounds on its pictures' pauses.
  {
    status.step = "Chọn meme và tiếng hiệu ứng theo tình huống";
    if (memePool(userId, video.settings).length > 0) memeFor = new Map();
    const moments = await memePicksFor(userId, video, { refresh: true });
    for (const pick of moments.sounds) {
      const sfx = findSystemSound(pick.soundId);
      if (sfx)
        cardSounds.set(pick.cardId, {
          path: systemSoundPath(sfx),
          volume: pick.volume,
        });
    }
    for (const pick of moments.picks) {
      const file = getFileForUser(userId, false, pick.fileId);
      if (!file || !memeFor) continue;
      const sfx = pick.soundId ? findSystemSound(pick.soundId) : null;
      memeFor.set(pick.cardId, {
        chosen: pick.chosen,
        path: file.absolutePath,
        video: pick.video,
        clipSeconds: pick.clipSeconds,
        audio: pick.audio,
        webm: file.mime === "video/webm",
        sound: sfx
          ? { path: systemSoundPath(sfx), volume: pick.soundVolume ?? 0.5 }
          : undefined,
      });
    }
  }
  for (const card of cards) image(card);

  // ---- the voice: one take per part, kept by its words and voice (shared with the preview, `voice-takes.ts`)
  const custom: Reader | null = speakWith
    ? { key: "custom", speak: speakWith }
    : null;
  const readers = custom ? { of: () => custom } : readersOf(userId, video);
  const cache = voiceCacheDir();
  mkdirSync(cache, { recursive: true });
  const takes = new Map<string, { audio: string; seconds: number }>();
  const lines = cards
    .flatMap((c) => partsOfCard(c).map((p) => speakable(p)))
    .filter(Boolean);
  // What each line is read as: abbreviations and teencode by their meaning (the AI, kept per line; the dictionary
  // when it does not answer in time).
  status.step = "Chuẩn bị lời đọc (viết tắt theo ngữ cảnh)";
  const readings = readingsOf(
    lines,
    await spokenLines(userId, lines, { ai: true }),
  );
  status.step = "Đọc lời cho từng thẻ";
  const readingOf = (speech: string) =>
    readings.get(speech) ?? { words: speech };
  /** Every part to read, with the voice of whoever wrote it. */
  const todo = cards.flatMap((card) =>
    partsOfCard(card).flatMap((p, k) => {
      const speech = speakable(p);
      const reader = readers.of(card.id, k);
      return speech
        ? [
            {
              hash: takeHash(reader.key, readingKey(readingOf(speech))),
              reader,
              speech,
            },
          ]
        : [];
    }),
  );
  status.total = todo.length;
  for (const { hash, reader, speech } of todo) {
    if (!takes.has(hash)) {
      const path = join(cache, `${hash}.wav`);
      if (!existsSync(path))
        await writeFile(
          path,
          await finishVoice(
            await reader.speak(readingOf(speech).words, readingOf(speech).mood),
          ),
        );
      takes.set(hash, { audio: path, seconds: await takeSeconds(path) });
    }
    status.done++;
  }
  const takeOf = (cardId: string, k: number, speech: string) =>
    takes.get(
      takeHash(readers.of(cardId, k).key, readingKey(readingOf(speech))),
    );

  // ---- the plan and the picture
  status.phase = "compose";
  status.step = "Ghép hình và tiếng";
  status.progress = 0;
  const plan = planBuild({
    cards,
    cardWidthPercent: video.cardWidth,
    settings: video.settings,
    imageOf: (fileId) => getFileForUser(userId, false, fileId)!.absolutePath,
    memes,
    memeFor,
    cardSounds,
    cardSound: video.settings.cardSound
      ? ((await cardPopSound()) ?? undefined)
      : undefined,
    // The post's author credited in a corner (the post's own card, else the post as it was read).
    author: video.settings.authorBadge
      ? (video.cards.find((c) => c.kind === "post")?.username ??
        getPost(userId, video.postId)?.username)
      : undefined,
    voice: (card, k) => {
      const speech = speakable(partsOfCard(card)[k] ?? "");
      const take = speech ? takeOf(card.id, k, speech) : undefined;
      return take
        ? { audio: take.audio, seconds: take.seconds }
        : { audio: null, seconds: 0 };
    },
  });
  return { plan, background, music };
}

async function run(
  userId: string,
  video: ThreadsVideo,
  status: ThreadsBuildStatus,
  speakWith?: Speak,
): Promise<void> {
  const { plan, background, music } = await prepareBuild(
    userId,
    video,
    status,
    speakWith,
  );
  const work = join(dataDir(), "cache", "threads-build", randomUUID());
  await mkdir(work, { recursive: true });
  try {
    const files = {
      background,
      music,
      workDir: work,
      output: join(work, "video.mp4"),
    };
    const comp = await composition(plan, video.settings, files);
    await runComposition(comp, plan.duration, (share) => {
      status.progress = share;
    });

    status.phase = "saving";
    status.step = "Lưu video";
    const bytes = await readFile(files.output);
    const stored = await saveFile(
      userId,
      "threads-video",
      bytes,
      "threads-video.mp4",
      "video/mp4",
    );
    const before = getVideo(userId, video.id)?.result;
    updateVideo(userId, video.id, {
      result: {
        fileId: stored.id,
        durationSeconds: Math.round(plan.duration * 10) / 10,
        builtAt: new Date().toISOString(),
      },
    });
    if (before) await deleteFile(userId, false, before.fileId);
    status.phase = "done";
    status.step = "Xong";
    status.progress = 1;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
