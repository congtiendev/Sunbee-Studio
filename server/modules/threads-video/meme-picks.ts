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
  THREADS_MEME_SHARE,
  memesByAiOn,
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
  let run = 0;
  cards.forEach((card, i) => {
    // Never three cards in a row (2/12/2026: memes on about 60% of the cards, two in a row allowed).
    if (!out.has(cards[i - 1]?.id ?? "")) run = 0;
    if (out.size >= wanted || run >= 2 || cardSeconds(card) < 3) return;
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
    run++;
  });
  return out;
}

/** What one card gets for its moment: a meme (an asset id) and/or a sound effect (a system sound id). */
export interface CardPick {
  meme?: string;
  sound?: string;
}

/** Bump when what a pick holds changes (old answers are then asked again). */
const PICKS_VERSION = 9;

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
   * `videoId`: the video's picks are kept for it, card by card — a card that has its meme and sound keeps them
   * whatever else changes (2/12/2026, the user: "a change never picks again what was picked"); only cards new to the
   * video are asked for. `refresh` is kept for the callers; it no longer asks again.
   */
  options: {
    videoId?: string;
    refresh?: boolean;
    patient?: boolean;
    /**
     * "AI chọn lại meme cả video" (7/12/2026): every card is asked for again, whatever was kept — the one way past
     * "a change never picks again what was picked".
     */
    fresh?: boolean;
    /** The video is cut "fast": short cards, a meme right after each punchline, one on the first card. */
    fast?: boolean;
  } = {},
): Promise<Map<string, CardPick>> {
  // No memes (a video that is not a comedy): the AI still picks the sounds of the cards that show pictures.
  const wanted =
    memes.length > 0
      ? Math.max(1, Math.ceil(cards.length * THREADS_MEME_SHARE))
      : 0;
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
        options.fast ? "fast" : "story",
      ]),
    )
    .digest("hex")
    .slice(0, 32);
  const dir = join(dataDir(), "cache", "threads-meme-picks");
  const file = join(dir, `${key}.json`);
  const memeIds = new Set(memes.map((m) => m.id));
  const soundIds = new Set(sounds.map((x) => x.id));
  const cardIds = new Set(cards.map((c) => c.id));
  const memeSoundIds = new Set(sounds.filter((x) => x.meme).map((x) => x.id));
  // What is still there: a card left out, or a meme or sound gone from the library, loses its pick (a meme taken off
  // a video that is no longer a comedy takes its meme sound with it).
  const usable = (kept: readonly (readonly [string, CardPick])[]) => {
    const out = new Map<string, CardPick>();
    for (const [cardId, pick] of kept) {
      if (!cardIds.has(cardId)) continue;
      const meme = pick.meme && memeIds.has(pick.meme) ? pick.meme : undefined;
      const lostMeme = Boolean(pick.meme) && !meme;
      const sound =
        pick.sound &&
        soundIds.has(pick.sound) &&
        !(lostMeme && memeSoundIds.has(pick.sound))
          ? pick.sound
          : undefined;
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
      JSON.stringify({
        key,
        version: PICKS_VERSION,
        wanted,
        cardIds: [...cardIds],
        picks: [...picks],
      }),
      "utf8",
    ).catch(() => undefined);
  };

  if (videoFile && !options.fresh) {
    try {
      const kept = JSON.parse(await readFile(videoFile, "utf8")) as {
        key: string;
        /** The pick rules they were made under (absent before 2/12/2026). */
        version?: number;
        /** How many memes were wanted (absent before 2/12/2026): 0 for a video that was not a comedy then. */
        wanted?: number;
        /** The cards the picks were made for (absent on picks kept before 29/11). */
        cardIds?: string[];
        picks: [string, CardPick][];
      };
      // The AI's answer for these very cards, come after a wait (the kept picks were matched by words meanwhile), wins.
      if (kept.key === key)
        try {
          const answered = JSON.parse(await readFile(file, "utf8")) as [
            string,
            CardPick,
          ][];
          return usable(answered);
        } catch {
          // Not answered for these cards yet.
        }
      // Every card keeps what it was given; only cards new to the video are asked for, the AI told what the others
      // have. A video that turned into a comedy and has no meme at all is asked anew for every card (2/12/2026).
      const base = usable(kept.picks);
      const known = new Set(kept.cardIds ?? kept.picks.map(([id]) => id));
      const memesNow = wanted > 0 && ![...base.values()].some((p) => p.meme);
      const fresh = cards.filter((c) => !known.has(c.id));
      if (!memesNow) {
        if (fresh.length === 0) {
          if (kept.key !== key) keepForVideo(base);
          return base;
        }
        return askOnce({ base, only: fresh.map((c) => c.id) });
      }
    } catch {
      // Not kept for this video yet.
    }
  }
  if (!options.fresh)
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

  return askOnce({});

  /**
   * Asks the AI once at a time (the preview and the build may ask together): every card, or `only` the cards new to the
   * video with `base` (the others' picks) kept and shown to the AI.
   */
  async function askOnce(part: {
    base?: Map<string, CardPick>;
    only?: string[];
  }): Promise<Map<string, CardPick>> {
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
    // New cards get memes up to the video's share, less the memes the other cards have.
    const had = part.base
      ? [...part.base.values()].filter((p) => p.meme).length
      : 0;
    const want = part.only
      ? Math.min(part.only.length, Math.max(0, wanted - had))
      : wanted;
    const job = ask(
      userId,
      cards,
      memes,
      sounds,
      want,
      file,
      dir,
      options.patient ? AI_WAIT_BUILD_MS : AI_WAIT_MS,
      options.fast ?? false,
      part.only ? { only: part.only, base: part.base ?? new Map() } : undefined,
    )
      .then((picks) => {
        keepForVideo(picks);
        return picks;
      })
      .finally(() => asking.delete(key));
    asking.set(key, job);
    return job;
  }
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
  fast: boolean,
  /** Only these cards (ids) are picked for; `base` (the other cards' picks) is kept and told to the AI. */
  part?: { only: string[]; base: Map<string, CardPick> },
): Promise<Map<string, CardPick>> {
  const onlyIds = part ? new Set(part.only) : null;
  /** The picks of the asked cards added to the kept ones. */
  const merged = (found: Map<string, CardPick>) =>
    part ? new Map([...part.base, ...found]) : found;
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
      if (onlyIds && !onlyIds.has(card.id)) continue;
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
            const image =
              c.media && (!onlyIds || onlyIds.has(c.id))
                ? await cardLook(userId, c)
                : null;
            return image ? [{ card: index, image }] : [];
          }),
        )
      ).flat();
      const asked = runTask(
        pickMemesTask,
        {
          ...(images.length > 0 ? { images } : {}),
          ...taskLists(cards, memes, sounds, fast),
          wanted,
          ...(fast ? { fast: true } : {}),
          ...(part ? fixedOf(cards, memes, sounds, part) : {}),
          provider: provider ?? "claude",
        },
        ctx,
      );
      // An answer that comes after the wait is still kept: the next preview or build reads it.
      const kept = asked.then(async (answer) => {
        const found = merged(toPicks(answer));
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
  return merged(
    new Map(
      [
        ...matchByWords(
          onlyIds ? cards.filter((c) => onlyIds.has(c.id)) : cards,
          memes,
          wanted,
        ),
      ].map(([cardId, meme]) => [cardId, { meme }]),
    ),
  );
}

/** For a pick of only some cards: their indexes, and what every other card already has (by name). */
function fixedOf(
  cards: readonly ThreadsVideoCard[],
  memes: readonly LibraryAsset[],
  sounds: readonly SituationSound[],
  part: { only: string[]; base: Map<string, CardPick> },
) {
  const only = new Set(part.only);
  return {
    only: cards.flatMap((c, i) => (only.has(c.id) ? [i] : [])),
    fixed: cards.flatMap((c, i) => {
      const pick = part.base.get(c.id);
      if (!pick || only.has(c.id)) return [];
      const meme = memes.find((m) => m.id === pick.meme)?.name;
      const sound = sounds.find((x) => x.id === pick.sound)?.name;
      return [
        { card: i, ...(meme ? { meme } : {}), ...(sound ? { sound } : {}) },
      ];
    }),
  };
}

/** The cards, memes and sounds as the AI reads them (`threadsVideo.pickMemes`). */
function taskLists(
  cards: readonly ThreadsVideoCard[],
  memes: readonly LibraryAsset[],
  sounds: readonly SituationSound[],
  fast: boolean,
) {
  return {
    cards: cards.map((c, index) => ({
      index,
      text: cleanCardText(c.text),
      // How long it is on screen (its words, then its tail and the pause on its pictures), which is what a meme
      // needs: the post's card read in 2 s stays 3.5 s, and was refused a meme as "under 3 s" (30/11/2026).
      seconds: cardSeconds(c) + tailOf(c, fast ? "fast" : "story"),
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
      ...(x.meme ? { meme: true } : {}),
    })),
  };
}

/** The memes picked in a video's settings, or every library meme made to lay over a video. */
function overlayMemes(
  userId: string,
  chosen: readonly string[],
): LibraryAsset[] {
  return searchLibrary(userId, false, { query: "", limit: 5000 }).filter((a) =>
    chosen.length > 0
      ? chosen.includes(a.fileId)
      : a.tags.includes("meme-ghep") && a.mediaType !== "audio",
  );
}

/** The memes a video uses on its own: a comedy, or any video with "AI chọn meme cho cả video" on (`memesByAiOn`). */
export function memePool(
  userId: string,
  settings: ThreadsVideoSettings,
): LibraryAsset[] {
  if (!memesByAiOn(settings)) return [];
  return overlayMemes(userId, settings.memeFileIds);
}

/**
 * The AI's meme and sound for one card the user wants a meme on ("AI chọn meme", 2/12/2026), whatever the genre: it
 * reads the card with the cards around it and answers the meme's file and the sound's id (either may be missing).
 */
export async function pickMemeForCard(
  userId: string,
  video: ThreadsVideo,
  cardId: string,
): Promise<{ fileId?: string; soundId?: string }> {
  const cards = video.cards.filter((c) => c.included);
  const focus = cards.findIndex((c) => c.id === cardId);
  if (focus < 0) throw new Error("Thẻ này không có trong video.");
  const memes = overlayMemes(userId, video.settings.memeFileIds);
  if (memes.length === 0)
    throw new Error("Thư viện chưa có meme để ghép (nhãn meme-ghep).");
  const sounds = await situationSounds();
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop")
    throw new Error(
      "Chưa có AI để chọn meme (thêm khoá API hoặc bật hàng đợi).",
    );
  const card = cards[focus]!;
  const image = card.media ? await cardLook(userId, card) : null;
  const fast = video.settings.editStyle === "fast";
  const answer = await runTask(
    pickMemesTask,
    {
      ...taskLists(cards, memes, sounds, fast),
      wanted: 1,
      focus,
      ...(image ? { images: [{ card: focus, image }] } : {}),
      ...(fast ? { fast: true } : {}),
      provider: provider ?? "claude",
    },
    ctx,
  );
  const item = answer.items.find((i) => i.card === focus);
  const meme = item?.meme === undefined ? undefined : memes[item.meme];
  const sound = item?.sound === undefined ? undefined : sounds[item.sound];
  return {
    ...(meme ? { fileId: meme.fileId } : {}),
    ...(sound ? { soundId: sound.id } : {}),
  };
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
  /** `fresh`: every card asked for again ("AI chọn lại meme cả video"). */
  options: { refresh?: boolean; patient?: boolean; fresh?: boolean } = {},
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
      fresh: options.fresh ?? false,
      fast: video.settings.editStyle === "fast",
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
  const lengthOf = (id: string) => library2.find((x) => x.id === id)?.seconds;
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
        ...(lengthOf(soundId) ? { seconds: lengthOf(soundId) } : {}),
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
