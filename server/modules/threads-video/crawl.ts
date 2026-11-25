import type { BrowserContext, Page } from "playwright-core";
import type {
  ThreadsComment,
  ThreadsSourceKind,
} from "../../../shared/threads-video.js";
import { saveFile } from "../../services/storage/files.js";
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
): Promise<PagePost[]> {
  const byCode = new Map<string, PagePost>();
  let stale = 0;
  for (let i = 0; i <= maxScrolls; i++) {
    const posts = (await page.evaluate(EXTRACT_POSTS_SCRIPT)) as PagePost[];
    const before = byCode.size;
    for (const p of posts) if (!byCode.has(p.code)) byCode.set(p.code, p);
    if (byCode.size >= maxPosts) break;
    stale = byCode.size === before ? stale + 1 : 0;
    if (stale >= 2) break;
    await page.mouse.wheel(0, 3200);
    await page.waitForTimeout(SCROLL_PAUSE_MS);
  }
  return [...byCode.values()].slice(0, maxPosts);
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
 * A post and what people answered, kept in the order the page shows them (so a story the author tells in parts reads
 * in order; sort by likes where the most liked answers are wanted). The page also draws what the post replies to
 * (above it): that is left out, only what comes after the post is kept.
 */
export async function crawlPost(
  userId: string,
  url: string,
  {
    maxScrolls = 6,
    maxComments = 80,
    withImages = false,
  }: {
    maxScrolls?: number;
    maxComments?: number;
    /** Save the post's pictures on this computer (a post added from a link needs them; reading comments doesn't). */
    withImages?: boolean;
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
      const all = await collectPosts(page, maxComments + 1 + 10, maxScrolls);
      const at = all.findIndex((p) => p.code === target.code);
      if (at < 0) return { post: null, comments: [] };
      const post = all[at]!;
      if (withImages) await keepImages(context, userId, [post]);
      const comments = all
        .slice(at + 1)
        .filter((p) => p.text.trim().length > 0)
        .map((p): ThreadsComment => ({
          username: p.username,
          text: p.text,
          likes: p.likes,
          replies: p.replies,
          ...(p.datetime ? { postedAt: p.datetime } : {}),
          url: p.url,
          isAuthor: p.username === post.username,
        }))
        .slice(0, maxComments);
      return { post, comments };
    },
  );
}

/**
 * Scrolls until `want` posts that are not in `known` have been seen. A page that keeps no more posts (a feed that
 * ended, a wall for the signed-out) stops it after three scrolls with nothing new on the page at all.
 */
async function collectFresh(
  page: Page,
  known: ReadonlySet<string>,
  want: number,
  maxScrolls: number,
): Promise<PagePost[]> {
  const fresh = new Map<string, PagePost>();
  const seen = new Set<string>();
  let stale = 0;
  for (let i = 0; i <= maxScrolls; i++) {
    const posts = (await page.evaluate(EXTRACT_POSTS_SCRIPT)) as PagePost[];
    const before = seen.size;
    for (const p of posts) {
      seen.add(p.code);
      if (!known.has(p.code) && !fresh.has(p.code)) fresh.set(p.code, p);
    }
    if (fresh.size >= want) break;
    stale = seen.size === before ? stale + 1 : 0;
    if (stale >= 3) break;
    await page.mouse.wheel(0, 3200);
    await page.waitForTimeout(SCROLL_PAUSE_MS);
  }
  return [...fresh.values()].slice(0, want);
}

const MAX_IMAGE_BYTES = 8_000_000;
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * Saves each post's pictures on this computer and points the post at the saved copies (`/api/files/<id>`). The links
 * Instagram's servers give are signed and stop working after a while, and a video made from a post needs the file.
 * A picture that can't be fetched keeps its original link.
 */
async function keepImages(
  context: BrowserContext,
  userId: string,
  posts: PagePost[],
): Promise<void> {
  for (const post of posts) {
    post.imageUrls = await Promise.all(
      post.imageUrls.map(async (url, n) => {
        try {
          const res = await context.request.get(url, { timeout: 15_000 });
          const mime = (res.headers()["content-type"] ?? "")
            .split(";")[0]!
            .trim();
          const body = res.ok() ? await res.body() : null;
          if (
            body &&
            body.length > 0 &&
            body.length <= MAX_IMAGE_BYTES &&
            mime.startsWith("image/")
          ) {
            const ext = IMAGE_EXT[mime] ?? "img";
            const stored = await saveFile(
              userId,
              "threads-image",
              body,
              `${post.code}-${n + 1}.${ext}`,
              mime,
            );
            return `/api/files/${stored.id}`;
          }
        } catch {
          // Keep the link below.
        }
        return url;
      }),
    );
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
  { maxScrolls = 30 }: { maxScrolls?: number } = {},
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
    await page.goto("https://www.threads.com/", {
      waitUntil: "domcontentloaded",
      timeout: GOTO_TIMEOUT_MS,
    });
    await waitForPosts(page);
    const posts = await collectFresh(page, known, want, maxScrolls);
    await keepImages(context, userId, posts);
    return { posts, trending };
  });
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
  { maxScrolls = 25 }: { maxScrolls?: number } = {},
): Promise<{ posts: PagePost[]; source: string }[]> {
  return withBrowser(userId, "đọc bài của chủ đề", async (context, page) => {
    const have = new Set(known);
    const out: { posts: PagePost[]; source: string }[] = [];
    let got = 0;
    for (const [i, source] of sources.entries()) {
      if (got >= want) break;
      onSource(source, i + 1, sources.length);
      await page.goto(listingUrl(source.kind, source.value), {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      await waitForPosts(page);
      const posts = await collectFresh(page, have, want - got, maxScrolls);
      await keepImages(context, userId, posts);
      for (const p of posts) have.add(p.code);
      got += posts.length;
      out.push({
        posts,
        source: `${source.kind === "tag" ? "tag" : "search"}:${source.value}`,
      });
    }
    return out;
  });
}
