import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  cardSeconds,
  tailOf,
  cleanCardText,
  type ThreadsMemePick,
  type ThreadsMomentPicks,
  type ThreadsSoundPick,
  type ThreadsVideo,
  type ThreadsVideoCard,
  type ThreadsVideoSettings,
} from "../../../shared/threads-video.js";
import type { LibraryAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { getFileForUser } from "../../services/storage/files.js";
import { searchLibrary } from "../assets/repo.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import {
  levelledSound,
  situationSounds,
  soundsForMemes,
  type SituationSound,
} from "./meme-sound.js";
import { pickMemesTask, type PickMemesResult } from "./tasks/pick-memes.js";

/**
 * Which meme goes on which card, by feeling: the AI reads each card and each meme's name, situation and tags
 * (`threadsVideo.pickMemes`). Its answer is kept by cards + memes, so a rebuild does not ask again. When no AI answers in
 * time (the desktop queue waiting for a worker, no key), the feeling words of each card are matched against the memes'
 * tags instead, so a build never stops for it.
 */

const AI_WAIT_MS = 120_000;
/**
 * How long a build (and the run after a capture) waits for the AI's picks: the queue (Claude Desktop or a VS Code
 * session) can take minutes, and a build that gave up after 2 minutes fell back to matching memes by words, with
 * almost no sounds (30/11/2026).
 */
const AI_WAIT_BUILD_MS = 15 * 60_000;

/** Feeling words of a card → the tags of the memes that answer it (the fallback when no AI answers). */
const FEELINGS: { words: RegExp; tags: string[] }[] = [
  {
    words: /sốc|trời ơi|vãi|ủa|wtf|không thể tin|kinh khủng|hết hồn/i,
    tags: ["soc", "bat-ngo", "giat-minh"],
  },
  {
    words: /tức|bực|điên|cay|ghét|khó chịu|bức xúc/i,
    tags: ["tuc", "kho-chiu", "buc", "noi-dien"],
  },
  {
    words: /buồn|khóc|tủi|thương|suy sụp|tuyệt vọng|cô đơn/i,
    tags: ["buon", "tui-than", "khoc"],
  },
  { words: /chán|mệt|nản|đuối|kiệt sức/i, tags: ["chan", "met", "guc-nga"] },
  {
    words: /=\)+|:\)+|haha|hihi|cười|hài|lol|vui/i,
    tags: ["cuoi-lon", "cuoi", "vui", "an-mung"],
  },
  {
    words: /khoe|giàu|xịn|đỉnh|ngầu|sang/i,
    tags: ["khinh", "phan-xet", "ngau"],
  },
  {
    words: /\?|sao lại|tại sao|là sao|hả\b|gì vậy/i,
    tags: ["ngo-ngac", "can-loi", "nghi-ngo", "thac-mac"],
  },
  { words: /xấu hổ|ngại|quê|nhục/i, tags: ["xau-ho", "ngai"] },
  {
    words: /chính (mày|bạn)|tại (mày|bạn)|lỗi của/i,
    tags: ["chi-tay", "do-loi"],
  },
];

function matchByWords(
  cards: readonly ThreadsVideoCard[],
  memes: readonly LibraryAsset[],
  wanted: number,
): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  let lastIndex = -2;
  cards.forEach((card, i) => {
    if (out.size >= wanted || i - lastIndex < 2 || cardSeconds(card) < 3)
      return;
    const text = cleanCardText(card.text);
    const feeling = FEELINGS.find((f) => f.words.test(text));
    if (!feeling) return;
    const pick =
      memes.find(
        (m) => !used.has(m.id) && m.tags.some((t) => feeling.tags.includes(t)),
      ) ?? memes.find((m) => m.tags.some((t) => feeling.tags.includes(t)));
    if (!pick) return;
    out.set(card.id, pick.id);
    used.add(pick.id);
    lastIndex = i;
  });
  return out;
}

/** What one card gets for its moment: a meme (an asset id) and/or a sound effect (a system sound id). */
export interface CardPick {
  meme?: string;
  sound?: string;
}

/** Bump when what a pick holds changes (old answers are then asked again). */
const PICKS_VERSION = 7;

/**
 * The meme and the sound effect of each card that gets one, by card id. They go where the moment calls for one, not by
 * the clock: the AI decides how many — at most one meme for every two cards (never two cards in a row).
 */
export async function pickMemesByFeeling(
  userId: string,
  cards: readonly ThreadsVideoCard[],
  memes: readonly LibraryAsset[],
  /** The memes the person chose for the video (file ids; empty = all of the folder): another choice is asked anew. */
  chosen: readonly string[] = [],
  /**
   * `videoId`: the video's picks are kept for it, as they were last picked — editing, adding or moving cards never
   * makes the AI pick again; a card without a kept pick has none. `refresh` (the build): the cards changed since the
   * kept picks → the AI picks again for the cards as they are now.
   */
  options: { videoId?: string; refresh?: boolean; patient?: boolean } = {},
): Promise<Map<string, CardPick>> {
  // No memes (a video that is not a comedy): the AI still picks the sounds of the cards that show pictures.
  const wanted =
    memes.length > 0 ? Math.max(1, Math.ceil(cards.length / 2)) : 0;
  if (cards.length === 0 || (wanted === 0 && !cards.some((c) => c.media)))
    return new Map();
  const sounds = await situationSounds();

  // Kept by the cards alone (not their order: a card moved keeps its meme and sound). The library is left out of the
  // key: a meme or sound added to it, renamed or described anew never makes the AI pick everything again — a pick
  // whose meme or sound has left the library is dropped when read.
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        PICKS_VERSION,
        "cards",
        cards.map((c) => `${c.id}|${c.text}|${c.media ?? 0}`).sort(),
        wanted,
        [...chosen].sort(),
      ]),
    )
    .digest("hex")
    .slice(0, 32);
  const dir = join(dataDir(), "cache", "threads-meme-picks");
  const file = join(dir, `${key}.json`);
  const memeIds = new Set(memes.map((m) => m.id));
  const soundIds = new Set(sounds.map((x) => x.id));
  const cardIds = new Set(cards.map((c) => c.id));
  // What is still there: a card left out, or a meme or sound gone from the library, loses its pick.
  const usable = (kept: readonly (readonly [string, CardPick])[]) => {
    const out = new Map<string, CardPick>();
    for (const [cardId, pick] of kept) {
      if (!cardIds.has(cardId)) continue;
      const meme = pick.meme && memeIds.has(pick.meme) ? pick.meme : undefined;
      const sound =
        pick.sound && soundIds.has(pick.sound) ? pick.sound : undefined;
      if (meme || sound)
        out.set(cardId, {
          ...(meme ? { meme } : {}),
          ...(sound ? { sound } : {}),
        });
    }
    return out;
  };
  const videoFile = options.videoId
    ? join(dir, `video-${options.videoId}.json`)
    : null;
  const keepForVideo = (picks: Map<string, CardPick>) => {
    if (!videoFile) return;
    mkdirSync(dir, { recursive: true });
    void writeFile(
      videoFile,
      JSON.stringify({ key, cardIds: [...cardIds], picks: [...picks] }),
      "utf8",
    ).catch(() => undefined);
  };

  if (videoFile) {
    try {
      const kept = JSON.parse(await readFile(videoFile, "utf8")) as {
        key: string;
        /** The cards the picks were made for (absent on picks kept before 29/11). */
        cardIds?: string[];
        picks: [string, CardPick][];
      };
      // Cards taken again ("Chụp lại" makes every card anew) are not the cards the picks were made for: most of them
      // unknown to the kept picks, the AI is asked for them now, not only at the next build (29/11: a comedy had none).
      const known = new Set(kept.cardIds ?? kept.picks.map(([id]) => id));
      const fresh = cards.filter((c) => !known.has(c.id)).length;
      const recaptured = fresh > cards.length / 2;
      if (kept.key === key || (!options.refresh && !recaptured)) {
        // The AI's own answer for these very cards wins over what is kept: a build that stopped waiting kept the
        // picks matched by words, and the AI answered later (30/11/2026).
        if (kept.key === key) {
          try {
            const answered = JSON.parse(await readFile(file, "utf8")) as [
              string,
              CardPick,
            ][];
            keepForVideo(new Map(answered));
            return usable(answered);
          } catch {
            // Not answered by the AI (yet).
          }
        }
        return usable(kept.picks);
      }
    } catch {
      // Not kept for this video yet.
    }
  }
  try {
    const kept = JSON.parse(await readFile(file, "utf8")) as [
      string,
      CardPick,
    ][];
    keepForVideo(new Map(kept));
    return usable(kept);
  } catch {
    // Not picked yet.
  }

  // The same question is asked once at a time (the preview and the build may ask together).
  const running = asking.get(key);
  if (running) {
    const got = await running;
    if (!options.patient) return got;
    // The preview asked first and stopped waiting after 2 minutes: a build waits on for the AI's own answer (kept in
    // `file` when it comes), up to AI_WAIT_BUILD_MS.
    const until = Date.now() + AI_WAIT_BUILD_MS;
    while (Date.now() < until) {
      try {
        const kept = JSON.parse(await readFile(file, "utf8")) as [
          string,
          CardPick,
        ][];
        keepForVideo(new Map(kept));
        return usable(kept);
      } catch {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    return got;
  }
  const job = ask(
    userId,
    cards,
    memes,
    sounds,
    wanted,
    file,
    dir,
    options.patient ? AI_WAIT_BUILD_MS : AI_WAIT_MS,
  )
    .then((picks) => {
      keepForVideo(picks);
      return picks;
    })
    .finally(() => asking.delete(key));
  asking.set(key, job);
  return job;
}

const asking = new Map<string, Promise<Map<string, CardPick>>>();

async function ask(
  userId: string,
  cards: readonly ThreadsVideoCard[],
  memes: readonly LibraryAsset[],
  sounds: readonly SituationSound[],
  wanted: number,
  file: string,
  dir: string,
  waitMs: number,
): Promise<Map<string, CardPick>> {
  const save = (picks: Map<string, CardPick>) => {
    mkdirSync(dir, { recursive: true });
    return writeFile(file, JSON.stringify([...picks]), "utf8").catch(
      () => undefined,
    );
  };
  const toPicks = (answer: PickMemesResult) => {
    const picks = new Map<string, CardPick>();
    for (const item of answer.items) {
      const card = cards[item.card];
      if (!card || picks.has(card.id)) continue;
      const meme = item.meme === undefined ? undefined : memes[item.meme];
      const sound = item.sound === undefined ? undefined : sounds[item.sound];
      if (!meme && !sound) continue;
      picks.set(card.id, {
        ...(meme ? { meme: meme.id } : {}),
        ...(sound ? { sound: sound.id } : {}),
      });
    }
    return picks;
  };
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  let picks: Map<string, CardPick> | null = null;
  if (provider || ctx.aiSource === "desktop") {
    try {
      // The pictures of the cards that show some: the AI looks at them to pick their sounds.
      const images = (
        await Promise.all(
          cards.map(async (c, index) => {
            const image = c.media ? await cardLook(userId, c) : null;
            return image ? [{ card: index, image }] : [];
          }),
        )
      ).flat();
      const asked = runTask(
        pickMemesTask,
        {
          ...(images.length > 0 ? { images } : {}),
          cards: cards.map((c, index) => ({
            index,
            text: cleanCardText(c.text),
            // How long it is on screen (its words, then its tail and the pause on its pictures), which is what a meme
            // needs: the post's card read in 2 s stays 3.5 s, and was refused a meme as "under 3 s" (30/11/2026).
            seconds: cardSeconds(c) + tailOf(c),
            ...(c.media ? { pictures: c.media } : {}),
            hearts: c.likes,
          })),
          memes: memes.map((m, index) => ({
            index,
            name: m.name,
            description: m.description,
            tags: m.tags,
          })),
          sounds: sounds.map((x, index) => ({
            index,
            name: x.name,
            use: x.use,
            seconds: x.seconds,
          })),
          wanted,
          provider: provider ?? "claude",
        },
        ctx,
      );
      // An answer that comes after the wait is still kept: the next preview or build reads it.
      const kept = asked.then(async (answer) => {
        const found = toPicks(answer);
        await save(found);
        return found;
      });
      kept.catch(() => undefined);
      picks = await Promise.race([
        kept,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs)),
      ]);
      if (!picks)
        logger.warn(
          "threads meme picks: no AI answer in time, matching by words",
        );
    } catch (err) {
      logger.warn("threads meme picks failed, matching by words", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (picks) return picks;
  // Without the AI: memes by the feeling words of the cards (their sounds then follow the memes' tags).
  return new Map(
    [...matchByWords(cards, memes, wanted)].map(([cardId, meme]) => [
      cardId,
      { meme },
    ]),
  );
}

/** The memes a video may use: the ones picked in its settings, or every library meme made to lay over a video. */
export function memePool(
  userId: string,
  settings: ThreadsVideoSettings,
): LibraryAsset[] {
  if (settings.videoGenre !== "comedy") return [];
  const chosen = settings.memeFileIds;
  return searchLibrary(userId, false, { query: "", limit: 5000 }).filter((a) =>
    chosen.length > 0
      ? chosen.includes(a.fileId)
      : a.tags.includes("meme-ghep") && a.mediaType !== "audio",
  );
}

/**
 * The memes and the sound effects of a video's moments (the preview shows and plays them; the build uses them). A meme
 * with no sound of its own takes the AI's sound for that card, else the sound of its feeling tags; a card with a sound
 * and no meme (or whose meme has its own sound) keeps the sound on its own, played as its words end.
 */
export async function memePicksFor(
  userId: string,
  video: ThreadsVideo,
  /** The build ("Dựng lại video"): the AI picks again when the cards changed since the kept picks. */
  /** `patient`: wait for the AI as long as a build does (`AI_WAIT_BUILD_MS`), not the preview's 2 minutes. */
  options: { refresh?: boolean; patient?: boolean } = {},
): Promise<ThreadsMomentPicks> {
  const cards = video.cards.filter((c) => c.included);
  const pool = memePool(userId, video.settings);
  if (cards.length === 0) return { picks: [], sounds: [] };
  const found = await pickMemesByFeeling(
    userId,
    cards,
    pool,
    video.settings.memeFileIds,
    {
      videoId: video.id,
      refresh: options.refresh ?? false,
      patient: options.patient ?? options.refresh ?? false,
    },
  );
  const memeOf = new Map(
    [...found].flatMap(([cardId, pick]) =>
      pick.meme ? [[cardId, pick.meme] as const] : [],
    ),
  );
  // The user's own choices win over the AI's: a meme they put on a card (any meme of the library), or none.
  const choices = video.settings.memeChoices ?? {};
  const library = Object.values(choices).some(Boolean)
    ? searchLibrary(userId, false, { query: "", limit: 5000 })
    : [];
  const chosen = new Set<string>();
  for (const card of cards) {
    if (!(card.id in choices)) continue;
    const fileId = choices[card.id];
    const asset = fileId ? library.find((a) => a.fileId === fileId) : null;
    if (asset) {
      memeOf.set(card.id, asset.id);
      chosen.add(card.id);
    } else memeOf.delete(card.id);
  }
  const assetOf = (id: string) =>
    pool.find((a) => a.id === id) ?? library.find((a) => a.id === id);
  const out: ThreadsMemePick[] = [];
  for (const [cardId, assetId] of memeOf) {
    const asset = assetOf(assetId);
    const file = asset ? getFileForUser(userId, false, asset.fileId) : null;
    if (!asset || !file) continue;
    const video = file.mime.startsWith("video/");
    const info = video
      ? await probeMedia(file.absolutePath).catch(() => null)
      : null;
    out.push({
      cardId,
      assetId,
      fileId: asset.fileId,
      name: asset.name,
      video,
      clipSeconds: info?.durationMs ? info.durationMs / 1000 : undefined,
      audio: video && (await hasSound(file.absolutePath)),
      ...(chosen.has(cardId) ? { chosen: true } : {}),
    });
  }
  const order = new Map(cards.map((c, i) => [c.id, i]));
  out.sort((a, b) => order.get(a.cardId)! - order.get(b.cardId)!);

  // Each card's sound: the user's choice (a sound, or none), else the AI's. A silent meme with neither sounds by its
  // feeling tags.
  const sounds: ThreadsSoundPick[] = [];
  const library2 = await situationSounds();
  const nameOf = (id: string) => library2.find((x) => x.id === id)?.name ?? id;
  const soundChoices = video.settings.soundChoices ?? {};
  const soundOf = (cardId: string): string | null | undefined =>
    cardId in soundChoices ? soundChoices[cardId] : found.get(cardId)?.sound;
  const ruled = out.filter((p) => !p.audio && soundOf(p.cardId) === undefined);
  const byTags = await soundsForMemes(ruled.map((p) => assetOf(p.assetId)!));
  ruled.forEach((pick, i) => {
    const sound = byTags[i];
    if (!sound) return;
    pick.soundId = sound.id;
    pick.soundVolume = sound.volume;
  });
  for (const card of cards) {
    const soundId = soundOf(card.id);
    if (!soundId) continue;
    const byUser = card.id in soundChoices;
    const level = await levelledSound(soundId);
    if (!level) continue;
    const meme = out.find((p) => p.cardId === card.id);
    if (meme && !meme.audio) {
      meme.soundId = soundId;
      meme.soundVolume = level.volume;
    } else
      sounds.push({
        cardId: card.id,
        soundId,
        name: nameOf(soundId),
        volume: level.volume,
        ...(byUser ? { chosen: true } : {}),
      });
  }
  return { picks: out, sounds };
}

/**
 * A card's picture made small for the AI to look at (a JPEG data URL, kept in the cache by picture), or null when it
 * can't be read.
 */
async function cardLook(
  userId: string,
  card: ThreadsVideoCard,
): Promise<string | null> {
  const file = getFileForUser(userId, false, card.fileId);
  if (!file) return null;
  const out = join(
    dataDir(),
    "cache",
    "threads-card-looks",
    `${card.fileId}_${LOOK_PX}.jpg`,
  );
  if (!existsSync(out)) {
    mkdirSync(dirname(out), { recursive: true });
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-i",
        file.absolutePath,
        "-vf",
        `scale=${LOOK_PX}:${LOOK_PX}:force_original_aspect_ratio=decrease`,
        "-frames:v",
        "1",
        "-q:v",
        "4",
        out,
      ]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (!ok) return null;
  }
  const bytes = await readFile(out).catch(() => null);
  return bytes ? `data:image/jpeg;base64,${bytes.toString("base64")}` : null;
}

/** How big (longest side, pixels) a card's picture is sent to the AI. */
const LOOK_PX = 640;

/** Whether a clip carries a sound track (ffprobe lists an audio stream). */
export function hasSound(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "stream=index",
      "-of",
      "csv=p=0",
      path,
    ]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.on("error", () => resolve(false));
    child.on("close", () => resolve(out.trim().length > 0));
  });
}
