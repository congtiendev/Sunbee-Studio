import { existsSync } from "node:fs";
import { join } from "node:path";
import { Router, type Request, type Response } from "express";
import {
  THREADS_POST_SORTS,
  THREADS_CARD_WIDTH_MAX,
  THREADS_CARD_WIDTH_MIN,
  THREADS_PAGE_SIZE,
  type ThreadsAutoSettings,
  type ThreadsVideo,
  type ThreadsVideoSelection,
  type ThreadsVideoSettings,
  type ThreadsImportRequest,
  type ThreadsPost,
  type ThreadsPostPage,
  type ThreadsPostSort,
  type ThreadsTopicInput,
  THREADS_MAX_BACKDROP_BLUR,
  THREADS_STYLE_FIELDS,
  THREADS_MAX_MUSIC_VOLUME,
  THREADS_MAX_VOICE_VOLUME,
} from "../../../shared/threads-video.js";
import { isVideoGenre } from "../../../shared/video-format.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { deleteFile, getFileForUser } from "../../services/storage/files.js";
import { getVoiceProfile } from "../voiceover/repo.js";
import {
  ThreadsBrowserMissingError,
  ThreadsBusyError,
  cancelLogin,
  checkLogin,
  connectionOf,
  forgetLogin,
  startLogin,
} from "./browser.js";
import { buildStatus, startBuild } from "./build-job.js";
import { exportThreadsCapcut } from "./capcut-export.js";
import { requireCapcut } from "../../services/capcut/support.js";
import { memePicksFor, pickMemeForCard } from "./meme-picks.js";
import { writeCaption } from "./caption.js";
import { resumeAutoStyle, startAutoStyle } from "./auto-style.js";
import { resumeAfterCapture } from "./after-capture.js";
import { rateVideosLater } from "./video-rating.js";
import { startVoiceTakes, voiceCacheDir, voiceTakes } from "./voice-takes.js";
import { cardPopSound, situationSounds } from "./meme-sound.js";
import { findSystemSound } from "../assets/sound-effects/system-catalog.js";
import {
  backdropOffers,
  backdropThumbPath,
  blockBackdrop,
  installBackdrop,
} from "./backdrop-catalog.js";
import { captureStatus, recaptureCard, startCapture } from "./capture-job.js";
import { crawlPost, parsePostUrl } from "./crawl.js";
import { refreshPost } from "./refresh.js";
import { refreshOldStatus, startRefreshOld } from "./refresh-job.js";
import { loadStatus, startLoad } from "./load-job.js";
import {
  cleanWords,
  countsOf,
  createTopic,
  deletePost,
  deleteTopic,
  getAutoSettings,
  getPost,
  listPosts,
  listPostsPage,
  listTopics,
  saveComments,
  savePosts,
  setAutoSettings,
  setSaved,
  updateTopic,
} from "./repo.js";
import {
  createVideo,
  deleteVideo,
  deleteVideosOfPost,
  getVideo,
  latestVideoOfPost,
  listBuiltVideos,
  updateVideo,
} from "./video-repo.js";

/** "Threads → Video": Threads sign-in, topics, the viral posts read for them. Mounted at /api/threads-video. */
const router = Router();

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** Runs a handler: a busy browser is 409, a missing record 404, anything else 400 with its reason. */
const handle =
  (fn: (req: Request) => unknown) => async (req: Request, res: Response) => {
    try {
      const result = await fn(req);
      if (result === null) {
        res.status(404).json({ error: "Không tìm thấy." });
        return;
      }
      res.json(result);
    } catch (err) {
      const status =
        err instanceof ThreadsBusyError
          ? 409
          : err instanceof ThreadsBrowserMissingError
            ? 424
            : 400;
      res.status(status).json({ error: errorMessage(err) });
    }
  };

const uid = (req: Request) => req.user!.id;
const idOf = (req: Request) => req.params.id as string;

/** GET /connection — the browser found, whether the sign-in works, whether something is running. */
router.get(
  "/connection",
  requireAuth,
  handle((req) => connectionOf(uid(req))),
);

/** POST /connection/login — opens the Threads sign-in window; the user types their password there. */
router.post(
  "/connection/login",
  requireAuth,
  handle(async (req) => {
    await startLogin(uid(req));
    return connectionOf(uid(req));
  }),
);

/** POST /connection/cancel — closes the sign-in window. */
router.post(
  "/connection/cancel",
  requireAuth,
  handle(async (req) => {
    await cancelLogin(uid(req));
    return connectionOf(uid(req));
  }),
);

/** POST /connection/check — opens Threads with the saved sign-in and records whether it still works. */
router.post(
  "/connection/check",
  requireAuth,
  handle(async (req) => {
    await checkLogin(uid(req));
    return connectionOf(uid(req));
  }),
);

/** DELETE /connection — forgets the sign-in (deletes the browser profile of this user). */
router.delete(
  "/connection",
  requireAuth,
  handle((req) => {
    forgetLogin(uid(req));
    return connectionOf(uid(req));
  }),
);

function topicInput(body: Partial<ThreadsTopicInput>): ThreadsTopicInput {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw new Error("Thiếu tên chủ đề.");
  const tags = cleanWords(body.tags, true);
  const keywords = cleanWords(body.keywords, false);
  if (tags.length + keywords.length === 0)
    throw new Error("Thêm ít nhất một hashtag hoặc một từ khoá.");
  return { name, tags, keywords };
}

router.get(
  "/topics",
  requireAuth,
  handle((req) => listTopics(uid(req))),
);

router.post(
  "/topics",
  requireAuth,
  handle((req) =>
    createTopic(uid(req), topicInput(req.body as Partial<ThreadsTopicInput>)),
  ),
);

router.put(
  "/topics/:id",
  requireAuth,
  handle((req) =>
    updateTopic(
      uid(req),
      idOf(req),
      topicInput(req.body as Partial<ThreadsTopicInput>),
    ),
  ),
);

/** DELETE /topics/:id — the topic and its posts; posts the user saved stay, with no topic. */
router.delete(
  "/topics/:id",
  requireAuth,
  handle((req) => (deleteTopic(uid(req), idOf(req)) ? { ok: true } : null)),
);

/**
 * POST /load { topicId? } — starts loading 20 more new posts in the background: from the home feed, sorted into
 * topics by itself (no topicId), or from one topic's own sources. Answers at once; follow it with GET /load.
 */
router.post(
  "/load",
  requireAuth,
  handle((req) => {
    const body = req.body as { topicId?: unknown; minLikes?: unknown };
    const topicId = body.topicId;
    const minLikes = Number(body.minLikes);
    return startLoad(uid(req), {
      ...(typeof topicId === "string" && topicId ? { topicId } : {}),
      ...(Number.isFinite(minLikes) && minLikes > 0 ? { minLikes } : {}),
    });
  }),
);

/** GET /load — where the last or running load is. */
router.get(
  "/load",
  requireAuth,
  handle((req) => loadStatus(uid(req))),
);

/** POST /refresh-old — reads every post no video was made from again, in the background; follow it with GET /refresh-old. */
router.post(
  "/refresh-old",
  requireAuth,
  handle((req) => startRefreshOld(uid(req))),
);

router.get(
  "/refresh-old",
  requireAuth,
  handle((req) => refreshOldStatus(uid(req))),
);

/** GET /auto, PUT /auto — the automatic refresh (on/off, every how many hours, how many topics). */
router.get(
  "/auto",
  requireAuth,
  handle((req) => getAutoSettings(uid(req))),
);

router.put(
  "/auto",
  requireAuth,
  handle((req) => {
    const body = req.body as Partial<ThreadsAutoSettings>;
    const hours = Number(body.intervalHours);
    return setAutoSettings(uid(req), {
      ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
      ...(Number.isFinite(hours) && hours >= 1 && hours <= 168
        ? { intervalHours: Math.round(hours) }
        : {}),
    });
  }),
);

/** GET /counts — how many posts in all, saved, and under no topic (for the list of topics). */
router.get(
  "/counts",
  requireAuth,
  handle((req) => countsOf(uid(req))),
);

/**
 * GET /posts?topicId=&saved=1&sort=&page=&pageSize= — one page of the posts kept: of one topic (`topicId=` empty = under
 * no topic), only the saved ones, or all; by what readers did or by when they were read.
 */
router.get(
  "/posts",
  requireAuth,
  handle((req): ThreadsPostPage => {
    const topicId =
      typeof req.query.topicId === "string" ? req.query.topicId : undefined;
    const sort: ThreadsPostSort = THREADS_POST_SORTS.includes(
      req.query.sort as ThreadsPostSort,
    )
      ? (req.query.sort as ThreadsPostSort)
      : "recent";
    const minLikes = Number(req.query.minLikes);
    const size = Number(req.query.pageSize);
    return listPostsPage(
      uid(req),
      {
        ...(topicId !== undefined ? { topicId } : {}),
        savedOnly: req.query.saved === "1",
        ...(Number.isFinite(minLikes) && minLikes > 0 ? { minLikes } : {}),
        ...(req.query.video === "1" ? { videoOnly: true } : {}),
      },
      sort,
      Number(req.query.page) || 1,
      Number.isFinite(size) && size >= 1
        ? Math.min(60, Math.floor(size))
        : THREADS_PAGE_SIZE,
    );
  }),
);

/** GET /posts/:id — one kept post, with its comments when they were read. */
router.get(
  "/posts/:id",
  requireAuth,
  handle((req) => getPost(uid(req), idOf(req))),
);

/** POST /posts/:id/saved { saved } — saves a post (it stays under "Đã lưu") or lets it go. */
router.post(
  "/posts/:id/saved",
  requireAuth,
  handle((req) =>
    setSaved(
      uid(req),
      idOf(req),
      (req.body as { saved?: unknown }).saved !== false,
    ),
  ),
);

/**
 * POST /posts/:id/comments — reads a kept post again: its words and numbers as they are now, its pictures and profile
 * picture, and its comments (with theirs). Opening the post's window does this.
 */
router.post(
  "/posts/:id/comments",
  requireAuth,
  handle((req): Promise<ThreadsPost | null> =>
    refreshPost(uid(req), idOf(req)),
  ),
);

/** POST /posts/import { url, withComments } — a post from its address (no topic), with its comments. */
router.post(
  "/posts/import",
  requireAuth,
  handle(async (req): Promise<ThreadsPost> => {
    const body = req.body as Partial<ThreadsImportRequest>;
    const target = typeof body.url === "string" ? parsePostUrl(body.url) : null;
    if (!target)
      throw new Error(
        "Đây không phải địa chỉ một bài Threads (dạng threads.com/@tên/post/mã).",
      );
    const { post, comments } = await crawlPost(uid(req), target.url);
    if (!post) {
      throw new Error(
        "Không đọc được bài này (đã xoá, ở chế độ riêng tư, hoặc Threads đòi đăng nhập).",
      );
    }
    savePosts(uid(req), "", "link", [post]);
    const saved = listPosts(uid(req), { topicId: "" }, "recent").find(
      (p) => p.code === target.code,
    )!;
    if (body.withComments !== false) {
      saveComments(uid(req), saved.id, comments);
      if (comments.length > 0) rateVideosLater(uid(req), [saved.id]);
    }
    return getPost(uid(req), saved.id)!;
  }),
);

router.delete(
  "/posts/:id",
  requireAuth,
  handle(async (req) => {
    const fileIds = deleteVideosOfPost(uid(req), idOf(req));
    for (const id of fileIds) await deleteFile(uid(req), false, id);
    return deletePost(uid(req), idOf(req)) ? { ok: true } : null;
  }),
);

// ---------- making a video from a post ----------

/** A video whose pictures were being taken when the server stopped is failed, not forever "capturing". */
function liveVideo(userId: string, id: string): ThreadsVideo | null {
  const found = getVideo(userId, id);
  // The genre, voice and music being chosen when the server stopped are asked again.
  const video = found && resumeAutoStyle(userId, found);
  // The mark of the old run after a capture goes (nothing is built on its own any more).
  if (video?.status === "ready") return resumeAfterCapture(userId, video);
  if (video?.status === "capturing" && !captureStatus(id).running) {
    return updateVideo(userId, id, {
      status: video.cards.length > 0 ? "ready" : "failed",
      error:
        "Việc chụp thẻ bị gián đoạn (máy chủ khởi động lại). Chụp lại nhé.",
    });
  }
  return video;
}

/** POST /videos { postId } — the video being made from a kept post (the one already started, or a new one). */
router.post(
  "/videos",
  requireAuth,
  handle((req): ThreadsVideo | null => {
    const postId = (req.body as { postId?: unknown }).postId;
    const post = typeof postId === "string" ? getPost(uid(req), postId) : null;
    if (typeof postId !== "string" || !post) return null;
    const existing = latestVideoOfPost(uid(req), postId);
    if (!existing) {
      // A new video starts at the length and edit style the post suits (`post.video`); the AI's choice of style may
      // still change it, the user's always wins.
      const fit = post.video;
      const made = createVideo(uid(req), postId, fit?.suggestedLength ?? 60);
      const started =
        fit?.style === "fast"
          ? (updateVideo(uid(req), made.id, {
              settings: { ...made.settings, editStyle: "fast", outro: false },
            }) ?? made)
          : made;
      return startAutoStyle(uid(req), started);
    }
    const video = liveVideo(uid(req), existing.id);
    if (!video || video.settings.autoStyle) return video;
    // A video made before the automatic choice: what it has picked already counts as the user's (its genre doesn't,
    // it was the default for every post).
    const userSet = [
      ...(video.settings.voiceProfileId ? (["voiceProfileId"] as const) : []),
      ...(video.settings.musicFileId ? (["musicFileId"] as const) : []),
    ];
    return startAutoStyle(uid(req), {
      ...video,
      settings: { ...video.settings, userSet },
    });
  }),
);

router.get(
  "/videos/:id",
  requireAuth,
  handle((req) => liveVideo(uid(req), idOf(req))),
);

/** POST /videos/:id/capture — starts taking the screenshots of the cards (reads the comments first if needed). */
router.post(
  "/videos/:id/capture",
  requireAuth,
  handle((req) => {
    if (!getVideo(uid(req), idOf(req))) return null;
    return startCapture(uid(req), idOf(req), {
      more: (req.body as { more?: unknown } | undefined)?.more === true,
    });
  }),
);

/** POST /videos/:id/cards/:cardId/capture — takes the picture of one card again (the others stay); answers the video. */
router.post(
  "/videos/:id/cards/:cardId/capture",
  requireAuth,
  handle((req) =>
    recaptureCard(uid(req), idOf(req), String(req.params.cardId ?? "")),
  ),
);

/** GET /videos/:id/capture — where the run of screenshots is. */
router.get(
  "/videos/:id/capture",
  requireAuth,
  handle((req) =>
    getVideo(uid(req), idOf(req)) ? captureStatus(idOf(req)) : null,
  ),
);

/** PUT /videos/:id/selection { lengthSeconds, order, included } — the length and which cards play, in what order. */
router.put(
  "/videos/:id/selection",
  requireAuth,
  handle((req): ThreadsVideo | null => {
    const video = getVideo(uid(req), idOf(req));
    if (!video) return null;
    const body = req.body as Partial<ThreadsVideoSelection>;
    const seconds = Number(body.lengthSeconds);
    const lengthSeconds =
      Number.isFinite(seconds) && seconds >= 10 && seconds <= 600
        ? Math.round(seconds)
        : video.lengthSeconds;
    const byId = new Map(video.cards.map((c) => [c.id, c]));
    const order = Array.isArray(body.order)
      ? body.order.filter((id): id is string => typeof id === "string")
      : [];
    // The cards in the order asked for; any the request forgot keep their place at the end.
    const seen = new Set<string>();
    const sorted = [...order, ...video.cards.map((c) => c.id)]
      .filter((id) => byId.has(id) && !seen.has(id) && seen.add(id))
      .map((id) => byId.get(id)!);
    const included = new Set(
      Array.isArray(body.included)
        ? body.included.filter((id): id is string => typeof id === "string")
        : sorted.filter((c) => c.included).map((c) => c.id),
    );
    const width = Number(body.cardWidth);
    const cardWidth =
      Number.isFinite(width) &&
      width >= THREADS_CARD_WIDTH_MIN &&
      width <= THREADS_CARD_WIDTH_MAX
        ? Math.round(width * 10) / 10
        : video.cardWidth;
    const places =
      body.positions && typeof body.positions === "object"
        ? body.positions
        : {};
    const share = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.min(1, Math.max(0, v))
        : undefined;
    return updateVideo(uid(req), video.id, {
      lengthSeconds,
      cardWidth,
      cards: sorted.map((c) => {
        const at = places[c.id];
        const x = share(at?.x);
        const y = share(at?.y);
        return {
          ...c,
          included: included.has(c.id),
          ...(x !== undefined && y !== undefined ? { x, y } : {}),
        };
      }),
    });
  }),
);

/** PUT /videos/:id/settings — what the "Cài đặt" step chose (voice, backdrop, memes, music, closing). Only fields given change. */
router.put(
  "/videos/:id/settings",
  requireAuth,
  handle((req): ThreadsVideo | null => {
    const video = getVideo(uid(req), idOf(req));
    if (!video) return null;
    const body = req.body as Partial<ThreadsVideoSettings> &
      Record<string, unknown>;
    const next: ThreadsVideoSettings = { ...video.settings };
    // The genre, voice or music set by hand: the automatic choice from the post leaves them alone from now on.
    const mine = THREADS_STYLE_FIELDS.filter((field) => field in body);
    if (mine.length > 0)
      next.userSet = [...new Set([...(next.userSet ?? []), ...mine])];
    const ownFile = (id: unknown): string | undefined =>
      typeof id === "string" && getFileForUser(uid(req), false, id)
        ? id
        : undefined;
    if ("voiceProfileId" in body) {
      const id = body.voiceProfileId;
      if (typeof id === "string" && id) {
        if (!getVoiceProfile(uid(req), id))
          throw new Error("Không tìm thấy giọng đọc.");
        next.voiceProfileId = id;
      } else delete next.voiceProfileId;
    }
    for (const key of ["backgroundFileId", "musicFileId"] as const) {
      if (!(key in body)) continue;
      const id = ownFile(body[key]);
      if (body[key] && !id) throw new Error("Không tìm thấy file đã chọn.");
      if (id) next[key] = id;
      else delete next[key];
    }
    // The user's meme per card: a file of their library, or null for none. A card missing from the object keeps the AI's.
    if (body.memeChoices && typeof body.memeChoices === "object") {
      const choices: Record<string, string | null> = {};
      for (const [cardId, fileId] of Object.entries(
        body.memeChoices as Record<string, unknown>,
      ).slice(0, 200)) {
        if (!video.cards.some((c) => c.id === cardId)) continue;
        if (fileId === null) choices[cardId] = null;
        else {
          const id = ownFile(fileId);
          if (id) choices[cardId] = id;
        }
      }
      next.memeChoices = choices;
    }
    // The user's sound effect per card: a system sound, or null for none. A card missing from the object keeps the AI's.
    if (body.soundChoices && typeof body.soundChoices === "object") {
      const choices: Record<string, string | null> = {};
      for (const [cardId, soundId] of Object.entries(
        body.soundChoices as Record<string, unknown>,
      ).slice(0, 200)) {
        if (!video.cards.some((c) => c.id === cardId)) continue;
        if (soundId === null) choices[cardId] = null;
        else if (typeof soundId === "string" && findSystemSound(soundId))
          choices[cardId] = soundId;
      }
      next.soundChoices = choices;
    }
    if (Array.isArray(body.removedCodes))
      next.removedCodes = [
        ...new Set(
          body.removedCodes.filter(
            (code): code is string =>
              typeof code === "string" && code.length > 0 && code.length < 80,
          ),
        ),
      ].slice(0, 1000);
    if (Array.isArray(body.memeFileIds)) {
      next.memeFileIds = body.memeFileIds
        .map((id) => ownFile(id))
        .filter((id): id is string => id !== undefined)
        .slice(0, 60);
    }
    const num = (v: unknown, lo: number, hi: number) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.min(hi, Math.max(lo, Math.round(v)))
        : undefined;
    next.backdropBlur =
      num(body.backdropBlur, 0, THREADS_MAX_BACKDROP_BLUR) ?? next.backdropBlur;
    next.voiceVolume =
      num(body.voiceVolume, 0, THREADS_MAX_VOICE_VOLUME) ?? next.voiceVolume;
    next.musicVolume =
      num(body.musicVolume, 0, THREADS_MAX_MUSIC_VOLUME) ?? next.musicVolume;
    next.memeEverySeconds =
      num(body.memeEverySeconds, 5, 60) ?? next.memeEverySeconds;
    next.cardRadius = num(body.cardRadius, 0, 80) ?? next.cardRadius;
    if (isVideoGenre(body.videoGenre)) next.videoGenre = body.videoGenre;
    if (typeof body.outro === "boolean") {
      next.outro = body.outro;
      next.outroByHand = true;
    }
    if (typeof body.cardSound === "boolean") next.cardSound = body.cardSound;
    if (body.editStyle === "story" || body.editStyle === "fast")
      next.editStyle = body.editStyle;
    if (typeof body.authorBadge === "boolean")
      next.authorBadge = body.authorBadge;
    if (typeof body.memesByAi === "boolean") next.memesByAi = body.memesByAi;
    if (typeof body.commenterVoices === "boolean")
      next.commenterVoices = body.commenterVoices;
    if ("voiceChoices" in body) {
      // The whole map comes each time; a part not in it reads with the automatic voice.
      const choices: Record<string, string> = {};
      const raw = body.voiceChoices;
      if (raw && typeof raw === "object")
        for (const [key, id] of Object.entries(raw as Record<string, unknown>))
          if (
            /^[\w-]+:\d+$/.test(key) &&
            typeof id === "string" &&
            getVoiceProfile(uid(req), id)
          )
            choices[key] = id;
      if (Object.keys(choices).length > 0) next.voiceChoices = choices;
      else delete next.voiceChoices;
    }
    if ("commenterVoiceIds" in body) {
      const ids = Array.isArray(body.commenterVoiceIds)
        ? [...new Set(body.commenterVoiceIds)].filter(
            (id): id is string =>
              typeof id === "string" && !!getVoiceProfile(uid(req), id),
          )
        : [];
      if (ids.length > 0) next.commenterVoiceIds = ids;
      else delete next.commenterVoiceIds;
    }
    if (typeof body.centerVertical === "boolean")
      next.centerVertical = body.centerVertical;
    if (typeof body.blurNames === "boolean") next.blurNames = body.blurNames;
    if (typeof body.channel === "string")
      next.channel = body.channel.trim().replace(/^@/, "").slice(0, 60);
    const saved = updateVideo(uid(req), video.id, { settings: next });
    return saved;
  }),
);

/** GET /backdrops/catalog — the backdrop clips offered online that the user has not downloaded yet. */
router.get(
  "/backdrops/catalog",
  requireAuth,
  handle((req) => backdropOffers(uid(req))),
);

/** GET /backdrops/catalog/:id/thumb — a catalog clip's thumbnail (kept on this machine). */
router.get("/backdrops/catalog/:id/thumb", requireAuth, (req, res) => {
  const path = backdropThumbPath(String(req.params.id));
  if (!path) {
    res.status(404).end();
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(path);
});

/** DELETE /backdrops/catalog/:id — takes a clip out of the catalog for good (not offered again, nor found by later scans). */
router.delete(
  "/backdrops/catalog/:id",
  requireAuth,
  handle((req) => (blockBackdrop(String(req.params.id)) ? { ok: true } : null)),
);

/** POST /backdrops/catalog/:id/install — downloads a catalog clip into the "Video nền" folder; answers its library item. */
router.post(
  "/backdrops/catalog/:id/install",
  requireAuth,
  handle((req) => installBackdrop(uid(req), String(req.params.id))),
);

/** GET /situation-sounds — the sound effects a moment can get (what the AI chooses from), to pick one by hand. */
router.get(
  "/situation-sounds",
  requireAuth,
  handle(async () =>
    (await situationSounds()).map(({ id, name, use }) => ({ id, name, use })),
  ),
);

/** GET /card-sound — the pop a card makes as it comes on (and a thread's next answer, softer), as the build mixes it. */
router.get(
  "/card-sound",
  requireAuth,
  handle(async () => {
    const pop = await cardPopSound();
    return pop
      ? { id: pop.id, volume: pop.volume, partVolume: pop.partVolume }
      : { id: null };
  }),
);

/** GET /built — the videos that were built, newest first. */
router.get(
  "/built",
  requireAuth,
  handle((req) => listBuiltVideos(uid(req))),
);

/** DELETE /videos/:id/result — throws the built video away (the cards and settings stay, so it can be built again). */
router.delete(
  "/videos/:id/result",
  requireAuth,
  handle(async (req) => {
    const video = getVideo(uid(req), idOf(req));
    if (!video) return null;
    if (video.result) await deleteFile(uid(req), false, video.result.fileId);
    return updateVideo(uid(req), video.id, { result: null });
  }),
);

/** POST /videos/:id/build — reads the cards aloud and puts the video together, in the background. */
router.post(
  "/videos/:id/build",
  requireAuth,
  handle((req) =>
    getVideo(uid(req), idOf(req)) ? startBuild(uid(req), idOf(req)) : null,
  ),
);

/**
 * POST /videos/:id/capcut — the video as a new CapCut project (the build's plan, pictures and sounds, laid on CapCut's
 * tracks to finish by hand). Reads the parts not read yet first; answers the project's folder and length.
 */
router.post(
  "/videos/:id/capcut",
  requireCapcut,
  requireAuth,
  handle((req) =>
    getVideo(uid(req), idOf(req))
      ? exportThreadsCapcut(uid(req), idOf(req))
      : null,
  ),
);

/** GET /videos/:id/meme-picks — the meme each card gets by its feeling (the AI's pick is kept; the build reuses it). */
router.get(
  "/videos/:id/meme-picks",
  requireAuth,
  handle(async (req) => {
    const video = getVideo(uid(req), idOf(req));
    return video ? memePicksFor(uid(req), video) : null;
  }),
);

/**
 * POST /videos/:id/meme-picks/repick — "AI chọn lại meme cả video": the AI picks the memes and sounds of every card
 * again (the picks kept so far are left aside; memes and sounds the user put on cards by hand stay theirs).
 */
router.post(
  "/videos/:id/meme-picks/repick",
  requireAuth,
  handle(async (req) => {
    const video = getVideo(uid(req), idOf(req));
    return video
      ? memePicksFor(uid(req), video, { fresh: true, patient: true })
      : null;
  }),
);

/** POST /videos/:id/caption — the AI writes (again) the caption to post the video with; it is kept on the video. */
router.post(
  "/videos/:id/caption",
  requireAuth,
  handle((req) => writeCaption(uid(req), idOf(req))),
);

/**
 * POST /videos/:id/cards/:cardId/ai-meme — the AI picks a meme and a sound for this one card (any genre) and they are
 * put on it as the user's choice; answers the video with its settings.
 */
router.post(
  "/videos/:id/cards/:cardId/ai-meme",
  requireAuth,
  handle(async (req) => {
    const userId = uid(req);
    const video = getVideo(userId, idOf(req));
    if (!video) return null;
    const cardId = String(req.params.cardId ?? "");
    const pick = await pickMemeForCard(userId, video, cardId);
    if (!pick.fileId && !pick.soundId)
      throw new Error("AI không tìm được meme hợp với thẻ này.");
    // The settings as they are now (the AI may have taken a while).
    const now = getVideo(userId, video.id);
    if (!now) return null;
    return updateVideo(userId, video.id, {
      settings: {
        ...now.settings,
        ...(pick.fileId
          ? {
              memeChoices: {
                ...(now.settings.memeChoices ?? {}),
                [cardId]: pick.fileId,
              },
            }
          : {}),
        ...(pick.soundId
          ? {
              soundChoices: {
                ...(now.settings.soundChoices ?? {}),
                [cardId]: pick.soundId,
              },
            }
          : {}),
      },
    });
  }),
);

/** GET /videos/:id/voice — every part of the video's cards with its take once read, and the reading under way. */
router.get(
  "/videos/:id/voice",
  requireAuth,
  handle(async (req) => {
    const video = getVideo(uid(req), idOf(req));
    return video ? voiceTakes(uid(req), video) : null;
  }),
);

/** POST /videos/:id/voice — reads the parts not read yet (local voice engine), in the background. */
router.post(
  "/videos/:id/voice",
  requireAuth,
  handle(async (req) => {
    const video = getVideo(uid(req), idOf(req));
    if (!video) return null;
    startVoiceTakes(uid(req), video);
    return voiceTakes(uid(req), video);
  }),
);

/** GET /videos/:id/voice/:hash — one take (a WAV), for the preview. */
router.get("/videos/:id/voice/:hash", requireAuth, (req, res) => {
  const hash = String(req.params.hash ?? "");
  if (!getVideo(uid(req), idOf(req)) || !/^[0-9a-f]{32}$/.test(hash)) {
    res.status(404).end();
    return;
  }
  const path = join(voiceCacheDir(), `${hash}.wav`);
  if (!existsSync(path)) {
    res.status(404).end();
    return;
  }
  res.sendFile(path, { maxAge: "7d" });
});

/** GET /videos/:id/build — where the build is. */
router.get(
  "/videos/:id/build",
  requireAuth,
  handle((req) =>
    getVideo(uid(req), idOf(req)) ? buildStatus(idOf(req)) : null,
  ),
);

router.delete(
  "/videos/:id",
  requireAuth,
  handle(async (req) => {
    const fileIds = deleteVideo(uid(req), idOf(req));
    if (!fileIds) return null;
    for (const id of fileIds) await deleteFile(uid(req), false, id);
    return { ok: true };
  }),
);

export default router;
