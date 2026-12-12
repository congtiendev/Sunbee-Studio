import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import {
  THREADS_MIN_LIKES,
  minCommentLikes,
  relaxedCommentLikes,
  THREADS_VIDEO_LENGTHS,
  rankThreads,
  type ThreadsComment,
  type ThreadsCrawlStats,
  THREADS_VIDEO_SCORE_MIN,
  videoScore,
  type ThreadsSourceKind,
} from "../../../shared/threads-video.js";
import { dataDir } from "../../env.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { withBrowser } from "./browser.js";
import {
  EXTRACT_POSTS_SCRIPT,
  SIGN_IN_WALL_SCRIPT,
  TRENDING_SCRIPT,
  type PagePost,
} from "./extract.js";

/** A post's address as Threads writes it (`threads.com` or the older `threads.net`). */
const POST_URL =
  /^https?:\/\/(?:www\.)?threads\.(?:com|net)\/@([^/?#]+)\/post\/([A-Za-z0-9_-]+)/i;

export function parsePostUrl(
  raw: string,
): { username: string; code: string; url: string } | null {
  const m = raw.trim().match(POST_URL);
  if (!m) return null;
  const [, username, code] = m as unknown as [string, string, string];
  return {
    username,
    code,
    url: `https://www.threads.com/@${username}/post/${code}`,
  };
}

export function listingUrl(kind: ThreadsSourceKind, value: string): string {
  const word = value.trim().replace(/^#/, "");
  return kind === "tag"
    ? `https://www.threads.com/tag/${encodeURIComponent(word)}`
    : `https://www.threads.com/search?q=${encodeURIComponent(word)}&serp_type=default`;
}

const GOTO_TIMEOUT_MS = 45_000;
const SCROLL_PAUSE_MS = 1800;
/** How much further right an answer's name sits than the comment it answers, at the least (pixels). */
const INDENT_STEP_PX = 12;
/** Folded answers opened while a post's comments are read (each costs a click and a second or so). */
const MAX_OPENED_REPLIES = 60;

/** Waits until at least one post has drawn (or gives up quietly: an empty page is a result too). */
async function waitForPosts(page: Page): Promise<void> {
  await page
    .waitForSelector('a[href*="/post/"] time', { timeout: 15_000 })
    .catch(() => undefined);
  await page.waitForTimeout(1500);
}

/**
 * Scrolls the page and gathers the posts it draws, in page order. A page may unload what scrolled far away, so the
 * posts are collected after every scroll. Stops at `maxPosts`, at `maxScrolls`, or when two scrolls bring nothing new.
 */
async function collectPosts(
  page: Page,
  maxPosts: number,
  maxScrolls: number,
  /** On a post's page: open up to this many folded answers ("Show replies") on the way, so they are read too. */
  { openReplies = 0 }: { openReplies?: number } = {},
): Promise<PagePost[]> {
  const byCode = new Map<string, PagePost>();
  let stale = 0;
  let opened = 0;
  for (let i = 0; i <= maxScrolls; i++) {
    if (opened < openReplies)
      opened += await openFoldedReplies(page, openReplies - opened);
    const posts = (await page.evaluate(EXTRACT_POSTS_SCRIPT)) as PagePost[];
    const before = byCode.size;
    for (const p of posts) {
      const had = byCode.get(p.code);
      if (!had) byCode.set(p.code, p);
      else {
        // Whether the next post is its answer is known once that one is on the page too.
        if (p.linkedToNext) had.linkedToNext = true;
        // Read again: the lower count stands (a count only grows slowly; a misread one jumps far up).
        had.likes = Math.min(had.likes, p.likes);
      }
    }
    if (byCode.size >= maxPosts) break;
    stale = byCode.size === before ? stale + 1 : 0;
    if (stale >= 2) break;
    await scrollForMore(page);
  }
  return [...byCode.values()].slice(0, maxPosts);
}

/** The codes of the posts drawn on the page now (from their links). */
const POST_CODES_ON_PAGE = `[...new Set([...document.querySelectorAll('a[href*="/post/"]')]
  .map((a) => ((a.getAttribute("href") || "").split("/post/")[1] || "").split(/[/?#]/)[0])
  .filter(Boolean))]`;

/**
 * Scrolls down one step and waits for what it brings: until posts not on the page before have shown and nothing new
 * came for a moment, at most `SCROLL_PAUSE_MS` (30/11/2026: a fixed 1.8 s after every scroll made reading a post's
 * comments take two minutes, though Threads draws the next ones in about half a second). A scroll that brings
 * nothing still waits the whole pause, so a slow page is not taken for its end.
 */
async function scrollForMore(page: Page): Promise<void> {
  const before = new Set(
    (await page.evaluate(POST_CODES_ON_PAGE).catch(() => [])) as string[],
  );
  // The wheel scrolls what is under the pointer: it goes to the middle of the page first. The page is also scrolled
  // itself, to its last post (2/12/2026: the feed showed the same few posts on every pass — the wheel scrolled nothing).
  const size = page.viewportSize();
  if (size) await page.mouse.move(size.width / 2, size.height / 2);
  await page.mouse.wheel(0, 3200);
  await page.evaluate(SCROLL_TO_LAST_POST).catch(() => undefined);
  const start = Date.now();
  let count = before.size;
  let changedAt = 0;
  while (Date.now() - start < SCROLL_PAUSE_MS) {
    await page.waitForTimeout(150);
    const now = (await page
      .evaluate(POST_CODES_ON_PAGE)
      .catch(() => [])) as string[];
    if (!now.some((code) => !before.has(code))) continue;
    // New posts came: wait until a whole batch is drawn (no change for SETTLE_MS).
    if (now.length !== count) {
      count = now.length;
      changedAt = Date.now();
    } else if (Date.now() - changedAt >= SETTLE_MS) return;
  }
}

/** Brings the page's last post into view and a bit past it, so the page asks for the next ones. */
const SCROLL_TO_LAST_POST = `(() => {
  const links = document.querySelectorAll('a[href*="/post/"]');
  const last = links[links.length - 1];
  if (last) last.scrollIntoView({ block: "end" });
  window.scrollBy(0, 1200);
  const doc = document.scrollingElement || document.documentElement;
  doc.scrollTop = doc.scrollHeight;
})()`;

/** How long the page must stay unchanged after new posts came before the next scroll. */
const SETTLE_MS = 400;

/** The links that open a comment's folded answers in place ("Show replies", "View 3 more replies"). */
const SHOW_REPLIES =
  /^(show|view)( [0-9]+)?( more)? repl(y|ies)$|^xem( thêm)?( [0-9]+)?( câu)? trả lời$/i;

/**
 * Opens the folded answers on screen, at most `budget` of them, and says how many it opened. A comment's answers that
 * Threads folds away (the lively ones are often there) are otherwise never read. They open in place, on the same page.
 */
export async function openFoldedReplies(
  page: Page,
  budget: number,
): Promise<number> {
  // Only the links on screen, clicked where they are: clicking one off screen made the browser jump to it, and a walk
  // down the page looking for a card was thrown back and forth (29/11: 10 minutes for 2 cards).
  const findOnScreen = `(() => {
    const SHOW = ${SHOW_REPLIES.toString()};
    for (const el of document.querySelectorAll("div[role=button], span, a")) {
      if (el.dataset.sunbeeOpened || !SHOW.test((el.textContent || "").trim())) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.top < 60 || r.bottom > innerHeight - 60) continue;
      el.dataset.sunbeeOpened = "1";
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return null;
  })()`;
  let opened = 0;
  while (opened < budget) {
    const at = (await page.evaluate(findOnScreen).catch(() => null)) as {
      x: number;
      y: number;
    } | null;
    if (!at) break;
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(700);
    opened++;
  }
  return opened;
}

export interface ListingResult {
  posts: PagePost[];
  /** The page stopped before `maxPosts` while the "join Threads" wall was up: signing in would give more. */
  limitedBySignIn: boolean;
}

/** The top posts of a hashtag or a search phrase, in the order Threads shows them. */
export async function crawlListing(
  userId: string,
  kind: ThreadsSourceKind,
  value: string,
  {
    maxPosts = 60,
    maxScrolls = 8,
  }: { maxPosts?: number; maxScrolls?: number } = {},
): Promise<ListingResult> {
  return withBrowser(
    userId,
    `đọc ${kind === "tag" ? "#" : ""}${value}`,
    async (_context, page) => {
      await page.goto(listingUrl(kind, value), {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      await waitForPosts(page);
      const posts = await collectPosts(page, maxPosts, maxScrolls);
      const wall =
        ((await page
          .evaluate(SIGN_IN_WALL_SCRIPT)
          .catch(() => false)) as boolean) === true;
      return { posts, limitedBySignIn: wall && posts.length < maxPosts };
    },
  );
}

export interface PostResult {
  /** The post itself (null when the page showed nothing: gone, private, or a wall). */
  post: PagePost | null;
  comments: ThreadsComment[];
}

/**
 * Switches the comments of a post page to "Top" (Threads' own ranking by how much a comment is liked and answered),
 * which is what a page opens with; a page left on "Recent" is put back. Best effort: the page is read as it is when the
 * switch does not work.
 */
async function ensureTopSort(page: Page): Promise<void> {
  try {
    const sort = page
      .locator("span")
      .filter({ hasText: /^(Recent|Mới nhất|Gần đây)$/ })
      .first();
    if ((await sort.count()) === 0) return;
    await sort.click({ timeout: 3000 });
    await page
      .locator('[role="menuitem"], [role="menu"] *')
      .filter({ hasText: /^(Top|Hàng đầu)$/ })
      .first()
      .click({ timeout: 3000 });
    await page.waitForTimeout(1500);
  } catch {
    // Read the page as it is.
  }
}

/**
 * A post and what people answered. The comments worth reading are kept (see `rankThreads`: the lively threads, parents
 * first, each thread from its start so the story reads in order) in the order the page shows them. The page also draws
 * what the post replies to (above it): that is left out, only what comes after the post is kept.
 */
export async function crawlPost(
  userId: string,
  url: string,
  {
    // Deep enough for a viral post: the lively comments are often far down, or folded under "Show replies" (29/11:
    // 14 scrolls read 100 of a post's comments and missed one of 3.7K hearts; 40 read 295).
    maxScrolls = 40,
    maxRead = 400,
    maxKept = 100,
    minLikes,
    fillChars,
  }: {
    /** Keep quieter comments too (`relaxedCommentLikes`) until the kept ones read at least this many characters. */
    fillChars?: number;
    maxScrolls?: number;
    /** How many comments are read off the page (it lists the best first, so the first screens matter most). */
    maxRead?: number;
    /** How many of them are kept: the ones worth reading, see `rankThreads`. */
    maxKept?: number;
    /** Hearts a comment needs to be kept; default `minCommentLikes` of the post. */
    minLikes?: number;
  } = {},
): Promise<PostResult> {
  const target = parsePostUrl(url);
  if (!target)
    throw new Error(
      "Đây không phải địa chỉ một bài Threads (dạng threads.com/@tên/post/mã).",
    );
  return withBrowser(
    userId,
    `đọc bài của @${target.username}`,
    async (context, page) => {
      await page.goto(target.url, {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      await waitForPosts(page);
      await ensureTopSort(page);
      const all = await collectPosts(page, maxRead + 1 + 10, maxScrolls, {
        openReplies: MAX_OPENED_REPLIES,
      });
      const at = all.findIndex((p) => p.code === target.code);
      if (at < 0) return { post: null, comments: [] };
      const post = all[at]!;
      // What follows the post, each with the comment it answers when the page draws it as the next step of a thread.
      const after = all.slice(at + 1);
      const answers = new Map<string, string>();
      after.forEach((p, i) => {
        const before = after[i - 1];
        if (before?.linkedToNext) answers.set(p.code, before.url);
        // An answer is indented under the comment it answers: the nearest one above that sits less far right (a
        // comment on the post between them would sit further left still, and be that nearest one).
        if (p.indent === undefined) return;
        for (let j = i - 1; j >= 0; j--) {
          const up = after[j]!;
          if (up.indent === undefined) break;
          if (up.indent < p.indent - INDENT_STEP_PX) {
            answers.set(p.code, up.url);
            break;
          }
        }
      });
      const readable = after.filter(
        (p) => p.text.trim().length > 0 || p.media.length > 0,
      );
      // Of everything read, the comments worth keeping: the lively threads, parents first, each from its start.
      const drafts = readable.map((p): ThreadsComment => ({
        username: p.username,
        text: p.text,
        likes: p.likes,
        replies: p.replies,
        url: p.url,
        isAuthor: p.username === post.username,
        ...(answers.has(p.code) ? { replyTo: answers.get(p.code) } : {}),
      }));
      // To fill a video, quieter comments are kept too when the lively ones read shorter than `fillChars`.
      const keepAt = (least: number) =>
        rankThreads(drafts, { limit: maxKept, minLikes: least }).flat();
      let picked = keepAt(minLikes ?? minCommentLikes(post.likes));
      if (fillChars)
        // Kept for the longest video (the loosest bar): the capture chooses for the length the user wants.
        for (const least of relaxedCommentLikes(
          post.likes,
          Math.max(...THREADS_VIDEO_LENGTHS),
        )) {
          if (picked.reduce((n, c) => n + c.text.length, 0) >= fillChars) break;
          picked = keepAt(least);
        }
      const chosen = new Set(picked.map((c) => c.url));
      // They are kept in the order of the page, which is the order a screenshot walk down the page needs.
      const kept = readable.filter((p) => chosen.has(p.url));
      // An answer kept whose own parent was left out (a quieter comment between, skipped) answers the nearest kept
      // comment up its thread, so the thread still reads as one card (29/11: 400 → 19 → 504 kept 400 and 504 apart).
      const keptUrls = new Set(kept.map((p) => p.url));
      const keptParent = (code: string): string | undefined => {
        const seen = new Set<string>();
        let url = answers.get(code);
        while (url && !keptUrls.has(url) && !seen.has(url)) {
          seen.add(url);
          const up = url.match(/\/post\/([A-Za-z0-9_-]+)/)?.[1];
          url = up ? answers.get(up) : undefined;
        }
        return url && keptUrls.has(url) ? url : undefined;
      };
      // Pictures, videos' stills and profile pictures are kept on this computer: the page's links are signed and expire.
      await keepImages(context, userId, [post, ...kept], { videos: true });
      const comments = kept.map((p): ThreadsComment => ({
        username: p.username,
        ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
        text: p.text,
        likes: p.likes,
        replies: p.replies,
        ...(p.datetime ? { postedAt: p.datetime } : {}),
        url: p.url,
        isAuthor: p.username === post.username,
        ...(p.media.length
          ? {
              media: p.media.map((m) => ({
                kind: m.kind,
                url: m.url,
                ...(m.src ? { src: m.src } : {}),
              })),
            }
          : {}),
        ...(keptParent(p.code) ? { replyTo: keptParent(p.code) } : {}),
      }));
      return { post, comments };
    },
  );
}

/** A run's counts, filled in as it scrolls (`ThreadsCrawlStats`). */
export function emptyCrawlStats(): ThreadsCrawlStats {
  return {
    seen: 0,
    lowLikes: 0,
    known: 0,
    otherTag: 0,
    notVideo: 0,
    scrolls: 0,
    stop: "full",
  };
}

/**
 * Whether a post read from a page passes the filter its row meets once saved (`dropPostsUnderBar`: the video score
 * without the AI, from its words and numbers, at least `THREADS_VIDEO_SCORE_MIN`).
 */
function canBecomeVideo(p: PagePost): boolean {
  return (
    videoScore({
      text: p.text,
      likes: p.likes,
      replies: p.replies,
      imageUrls: p.imageUrls,
      media: p.media.map((m) => ({ kind: m.kind, url: m.url })),
    }).score >= THREADS_VIDEO_SCORE_MIN
  );
}

/** Scrolls with nothing new on the page at all before the page counts as ended (a feed that ended, a wall). */
const STALE_SCROLLS = 4;

/**
 * Scrolls until `want` posts that are not in `known` and have at least `THREADS_MIN_LIKES` hearts have been seen. A
 * page that keeps no more posts (a feed that ended, a wall for the signed-out) stops it after `STALE_SCROLLS` scrolls
 * with nothing new on the page at all. `stats` counts what was seen and why it stopped.
 */
async function collectFresh(
  page: Page,
  known: ReadonlySet<string>,
  want: number,
  maxScrolls: number,
  minLikes: number = THREADS_MIN_LIKES,
  /** Only posts this accepts count (a topic takes only posts with its own tag). */
  accept: (post: PagePost) => boolean = () => true,
  stats: ThreadsCrawlStats = emptyCrawlStats(),
): Promise<PagePost[]> {
  const fresh = new Map<string, PagePost>();
  const seen = new Set<string>();
  const bar = Math.max(THREADS_MIN_LIKES, minLikes);
  let stale = 0;
  stats.stop = "limit";
  for (let i = 0; i <= maxScrolls; i++) {
    const posts = (await page.evaluate(EXTRACT_POSTS_SCRIPT)) as PagePost[];
    const before = seen.size;
    for (const p of posts) {
      const first = !seen.has(p.code);
      seen.add(p.code);
      const had = fresh.get(p.code);
      if (had) had.likes = Math.min(had.likes, p.likes);
      if (!first) continue;
      stats.seen++;
      if (known.has(p.code)) stats.known++;
      else if (p.likes < bar) stats.lowLikes++;
      else if (!accept(p)) stats.otherTag++;
      // A post that can't become a video (foreign words, selling, too few comments…) would be dropped once saved:
      // it does not count, so the run looks on until `want` posts that stay (2/12/2026, the user: "20 after the
      // filter").
      else if (!canBecomeVideo(p)) stats.notVideo++;
      else fresh.set(p.code, p);
    }
    if (fresh.size >= want) {
      stats.stop = "full";
      break;
    }
    stale = seen.size === before ? stale + 1 : 0;
    if (stale >= STALE_SCROLLS) {
      stats.stop = "end";
      break;
    }
    await scrollForMore(page);
    stats.scrolls++;
  }
  return [...fresh.values()].slice(0, want);
}

const MAX_IMAGE_BYTES = 8_000_000;
const KEEP_AT_ONCE = 6;
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Fetches one picture (a link, or a `data:` URL from the page) and stores it; null when it can't be had. */
async function keepOne(
  context: BrowserContext,
  userId: string,
  url: string,
  name: string,
): Promise<string | null> {
  try {
    let mime = "";
    let body: Buffer | null = null;
    const data = url.match(/^data:([^;,]+);base64,(.*)$/s);
    if (data) {
      mime = data[1]!;
      body = Buffer.from(data[2]!, "base64");
    } else {
      const res = await context.request.get(url, { timeout: 15_000 });
      mime = (res.headers()["content-type"] ?? "").split(";")[0]!.trim();
      body = res.ok() ? await res.body() : null;
    }
    if (
      body &&
      body.length > 0 &&
      body.length <= MAX_IMAGE_BYTES &&
      mime.startsWith("image/")
    ) {
      const stored = await saveFile(
        userId,
        "threads-image",
        body,
        `${name}.${IMAGE_EXT[mime] ?? "img"}`,
        mime,
      );
      return `/api/files/${stored.id}`;
    }
  } catch {
    // The original link stays.
  }
  return null;
}

const MAX_VIDEO_BYTES = 120_000_000;
const KEEP_VIDEOS_AT_ONCE = 3;

/** One still frame of a video (a stored file's path, or a link ffmpeg opens itself), kept as a picture; null on failure. */
async function stillOf(
  userId: string,
  source: string,
  name: string,
): Promise<string | null> {
  try {
    const dir = join(dataDir(), "cache", "threads-stills");
    mkdirSync(dir, { recursive: true });
    const out = join(dir, `${randomUUID()}.jpg`);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-ss",
          "0.4",
          "-i",
          source,
          "-frames:v",
          "1",
          "-vf",
          "scale=720:-2",
          out,
        ],
        { timeout: 40_000 },
      );
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0
          ? resolve()
          : reject(new Error("ffmpeg could not take a still")),
      );
    });
    const body = await readFile(out);
    await rm(out, { force: true });
    const stored = await saveFile(
      userId,
      "threads-image",
      body,
      `${name}.jpg`,
      "image/jpeg",
    );
    return `/api/files/${stored.id}`;
  } catch {
    return null;
  }
}

/** Downloads a video file and stores it; null when it can't be had or is too big. */
async function keepVideo(
  context: BrowserContext,
  userId: string,
  url: string,
  name: string,
): Promise<{ link: string; path: string } | null> {
  try {
    const res = await context.request.get(url, { timeout: 90_000 });
    const mime = (res.headers()["content-type"] ?? "").split(";")[0]!.trim();
    const body = res.ok() ? await res.body() : null;
    if (!body || body.length === 0 || body.length > MAX_VIDEO_BYTES)
      return null;
    const stored = await saveFile(
      userId,
      "threads-image",
      body,
      `${name}.mp4`,
      mime.startsWith("video/") ? mime : "video/mp4",
    );
    const file = getFileForUser(userId, false, stored.id);
    return file
      ? { link: `/api/files/${stored.id}`, path: file.absolutePath }
      : null;
  } catch {
    return null;
  }
}

/**
 * Saves the pictures of these posts on this computer — their own pictures, the stills of their videos and the profile
 * pictures — and points them at the saved copies (`/api/files/<id>`). The links Instagram's servers give are signed and
 * stop working after a while, and a video made from a post needs the file. A picture that can't be fetched keeps its
 * original link. Each address is fetched once (a person who wrote ten comments has one profile picture).
 *
 * Videos: with `videos` the files are downloaded too (the post's window plays them); without it a video keeps the
 * page's own link (signed, it stops working later) and only gets a still frame, which ffmpeg takes from the link.
 */
async function keepImages(
  context: BrowserContext,
  userId: string,
  posts: PagePost[],
  { videos = false }: { videos?: boolean } = {},
): Promise<void> {
  // Videos first: each gets its still (when the page gave none) and, with `videos`, a copy of its file.
  const sources = new Set<string>();
  for (const post of posts)
    for (const m of post.media)
      if (m.kind === "video" && m.src) sources.add(m.src);
  const made = new Map<string, { src: string; url: string }>();
  const videoQueue = [...sources];
  const videoWorker = async () => {
    for (let src = videoQueue.shift(); src; src = videoQueue.shift()) {
      const n = made.size + 1;
      const copy = videos
        ? await keepVideo(context, userId, src, `threads-video-${n}`)
        : null;
      const url =
        (await stillOf(userId, copy?.path ?? src, `threads-still-${n}`)) ?? "";
      made.set(src, { src: copy?.link ?? src, url });
    }
  };
  await Promise.all(Array.from({ length: KEEP_VIDEOS_AT_ONCE }, videoWorker));
  for (const post of posts) {
    post.media = post.media.map((m) => {
      const video = m.kind === "video" ? made.get(m.src) : undefined;
      return video ? { ...m, src: video.src, url: m.url || video.url } : m;
    });
  }

  const wanted = new Set<string>();
  for (const post of posts) {
    for (const m of post.media) if (m.url) wanted.add(m.url);
    if (post.avatarUrl) wanted.add(post.avatarUrl);
  }
  const queue = [...wanted].filter((url) => !url.startsWith("/api/files/"));
  const stored = new Map<string, string>();
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const saved = await keepOne(
        context,
        userId,
        url,
        `threads-${stored.size + 1}`,
      );
      if (saved) stored.set(url, saved);
    }
  };
  await Promise.all(Array.from({ length: KEEP_AT_ONCE }, worker));
  const swap = (url: string) => stored.get(url) ?? url;
  for (const post of posts) {
    post.media = post.media.map((m) => ({ ...m, url: swap(m.url) }));
    post.imageUrls = post.media
      .map((m) => m.url)
      .filter(Boolean)
      .slice(0, 4);
    if (post.avatarUrl) post.avatarUrl = swap(post.avatarUrl);
  }
}

export interface FeedResult {
  /** New posts from the home feed, in feed order. */
  posts: PagePost[];
  /** The trending topics of the search page (empty when signed out or the page shows none). */
  trending: string[];
}

/**
 * The home feed (Threads' "For you", the posts people are reacting to) until `want` posts the app doesn't have yet,
 * plus the trending topics of the search page.
 */
export async function loadFeed(
  userId: string,
  known: ReadonlySet<string>,
  want: number,
  {
    maxScrolls = 80,
    minLikes,
    stats,
  }: { maxScrolls?: number; minLikes?: number; stats?: ThreadsCrawlStats } = {},
): Promise<FeedResult> {
  return withBrowser(userId, "đọc bảng tin Threads", async (context, page) => {
    let trending: string[] = [];
    try {
      await page.goto("https://www.threads.com/search", {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      await page.waitForTimeout(3500);
      trending = (await page.evaluate(TRENDING_SCRIPT)) as string[];
    } catch {
      // The trending list is a bonus: the feed below is what counts.
    }
    // Threads has posts without end (2/12/2026, the user: "there's no such thing as not enough posts"): when one pass
    // of the feed ends short, the feed is opened again (it serves new posts each time) until there are `want`, for as
    // long as a run may take.
    const posts: PagePost[] = [];
    const have = new Set(known);
    const until = Date.now() + LOAD_BUDGET_MS;
    for (let pass = 0; pass < LOAD_PASSES; pass++) {
      if (posts.length >= want || (pass > 0 && Date.now() > until)) break;
      await page.goto("https://www.threads.com/", {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      await waitForPosts(page);
      const one = emptyCrawlStats();
      const more = await collectFresh(
        page,
        have,
        want - posts.length,
        maxScrolls,
        minLikes,
        undefined,
        one,
      );
      addStats(stats, one);
      for (const p of more) have.add(p.code);
      posts.push(...more);
    }
    await keepImages(context, userId, posts);
    return { posts, trending };
  });
}

/** How long a run keeps looking for posts, and the most times it opens its pages again, before it stops short. */
const LOAD_BUDGET_MS = 6 * 60_000;
const LOAD_PASSES = 8;

/** Adds one pass's counts to a run's. */
function addStats(
  into: ThreadsCrawlStats | undefined,
  one: ThreadsCrawlStats,
): void {
  if (!into) return;
  into.seen += one.seen;
  into.lowLikes += one.lowLikes;
  into.known += one.known;
  into.otherTag += one.otherTag;
  into.notVideo += one.notVideo;
  into.scrolls += one.scrolls;
  into.stop = one.stop;
}

/**
 * The pages of a topic's source, one per pass: its tag page or search, then the newest posts of a search for it, then
 * its first page again (Threads serves it anew).
 */
function sourceUrl(source: TopicSource, pass: number): string {
  const word = source.value.trim().replace(/^#/, "");
  return pass % 2 === 1
    ? `https://www.threads.com/search?q=${encodeURIComponent(word)}&serp_type=default&filter=recent`
    : listingUrl(source.kind, source.value);
}

export interface TopicSource {
  kind: ThreadsSourceKind;
  value: string;
}

/**
 * New posts of one topic: its hashtags and phrases one after the other, each scrolled deeper than the first screen,
 * until `want` posts the app doesn't have yet. `onSource` reports each source as it is opened.
 */
export async function loadTopic(
  userId: string,
  sources: TopicSource[],
  known: ReadonlySet<string>,
  want: number,
  onSource: (source: TopicSource, n: number, total: number) => void,
  {
    maxScrolls = 60,
    minLikes,
    accept,
    stats,
  }: {
    maxScrolls?: number;
    minLikes?: number;
    accept?: (post: PagePost) => boolean;
    /** Filled in across every source. */
    stats?: ThreadsCrawlStats;
  } = {},
): Promise<{ posts: PagePost[]; source: string }[]> {
  return withBrowser(userId, "đọc bài của chủ đề", async (context, page) => {
    const have = new Set(known);
    const out: { posts: PagePost[]; source: string }[] = [];
    let got = 0;
    // Every source, then every source again by its newest posts, and so on until `want` posts are in (2/12/2026: a run
    // stopped short while Threads had plenty), for as long as a run may take.
    const until = Date.now() + LOAD_BUDGET_MS;
    for (let pass = 0; pass < LOAD_PASSES; pass++) {
      if (got >= want || (pass > 0 && Date.now() > until)) break;
      for (const [i, source] of sources.entries()) {
        if (got >= want || (pass > 0 && Date.now() > until)) break;
        onSource(source, i + 1, sources.length);
        await page.goto(sourceUrl(source, pass), {
          waitUntil: "domcontentloaded",
          timeout: GOTO_TIMEOUT_MS,
        });
        await waitForPosts(page);
        const one = emptyCrawlStats();
        const posts = await collectFresh(
          page,
          have,
          want - got,
          maxScrolls,
          minLikes,
          accept,
          one,
        );
        addStats(stats, one);
        await keepImages(context, userId, posts);
        for (const p of posts) have.add(p.code);
        got += posts.length;
        if (posts.length > 0)
          out.push({
            posts,
            source: `${source.kind === "tag" ? "tag" : "search"}:${source.value}`,
          });
      }
    }
    return out;
  });
}
