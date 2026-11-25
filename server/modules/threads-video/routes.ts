import { Router, type Request, type Response } from "express";
import {
  THREADS_PAGE_SIZE,
  type ThreadsAutoSettings,
  type ThreadsImportRequest,
  type ThreadsPost,
  type ThreadsPostPage,
  type ThreadsPostSort,
  type ThreadsTopicInput,
} from "../../../shared/threads-video.js";
import { requireAuth } from "../../middleware/require-auth.js";
import {
  ThreadsBrowserMissingError,
  ThreadsBusyError,
  cancelLogin,
  checkLogin,
  connectionOf,
  forgetLogin,
  startLogin,
} from "./browser.js";
import { crawlPost, parsePostUrl } from "./crawl.js";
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
    const topicId = (req.body as { topicId?: unknown }).topicId;
    return startLoad(uid(req), {
      ...(typeof topicId === "string" && topicId ? { topicId } : {}),
    });
  }),
);

/** GET /load — where the last or running load is. */
router.get(
  "/load",
  requireAuth,
  handle((req) => loadStatus(uid(req))),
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
    const sort: ThreadsPostSort =
      req.query.sort === "recent" ? "recent" : "engagement";
    const size = Number(req.query.pageSize);
    return listPostsPage(
      uid(req),
      {
        ...(topicId !== undefined ? { topicId } : {}),
        savedOnly: req.query.saved === "1",
      },
      sort,
      Number(req.query.page) || 1,
      Number.isFinite(size) && size >= 1
        ? Math.min(60, Math.floor(size))
        : THREADS_PAGE_SIZE,
    );
  }),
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

/** POST /posts/:id/comments — reads the comments of a kept post. */
router.post(
  "/posts/:id/comments",
  requireAuth,
  handle(async (req): Promise<ThreadsPost | null> => {
    const post = getPost(uid(req), idOf(req));
    if (!post) return null;
    const { comments } = await crawlPost(uid(req), post.url);
    saveComments(uid(req), post.id, comments);
    return getPost(uid(req), post.id);
  }),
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
    const { post, comments } = await crawlPost(uid(req), target.url, {
      withImages: true,
    });
    if (!post) {
      throw new Error(
        "Không đọc được bài này (đã xoá, ở chế độ riêng tư, hoặc Threads đòi đăng nhập).",
      );
    }
    savePosts(uid(req), "", "link", [post]);
    const saved = listPosts(uid(req), { topicId: "" }, "recent").find(
      (p) => p.code === target.code,
    )!;
    if (body.withComments !== false) saveComments(uid(req), saved.id, comments);
    return getPost(uid(req), saved.id)!;
  }),
);

router.delete(
  "/posts/:id",
  requireAuth,
  handle((req) => (deletePost(uid(req), idOf(req)) ? { ok: true } : null)),
);

export default router;
