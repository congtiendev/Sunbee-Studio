import {
  THREADS_LOAD_STEP,
  type ThreadsLoadResult,
  type ThreadsLoadStatus,
  type ThreadsTopic,
} from "../../../shared/threads-video.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { ThreadsBusyError, connectionOf } from "./browser.js";
import {
  emptyCrawlStats,
  loadFeed,
  loadTopic,
  type TopicSource,
} from "./crawl.js";
import type { PagePost } from "./extract.js";
import { classifyPostsTask } from "./tasks/classify.js";
import { registerBusyCounter } from "../../services/busy.js";
import {
  createTopic,
  findTopicByWord,
  getTopic,
  knownCodes,
  listTopics,
  noteTrend,
  savePosts,
  touchTopicCrawled,
  dropPostsUnderBar,
  postsWithDoubtfulCounts,
  refileByTag,
  dropEmptyTopics,
  tagKey,
} from "./repo.js";
import { refreshPost } from "./refresh.js";
import { rateVideosLater } from "./video-rating.js";

/**
 * "Load more posts": reads new viral posts from Threads in the background and files them under their topics. A run is
 * either the home feed (sorted into topics by the topic tag Threads puts on each post, a topic made when it is new),
 * or one topic's own hashtags and phrases. Progress lives in memory, one run per user; the page asks for it.
 */
const jobs = new Map<string, ThreadsLoadStatus>();
registerBusyCounter(
  () => [...jobs.values()].filter((job) => job.running).length,
);

export function loadStatus(userId: string): ThreadsLoadStatus {
  const job = jobs.get(userId);
  return job ? { ...job } : { running: false, done: 0, total: 0 };
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** What a post's reactions are worth when a topic's heat is added up. */
const heat = (p: PagePost) => p.likes + p.replies * 2 + p.reposts * 2;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Posts a classification call takes at once. */
const CLASSIFY_BATCH = 25;

/**
 * The topic the AI files each post under, for the posts Threads gave no topic tag (by post code). Best effort: with no
 * AI available, or when a call fails, those posts simply stay unsorted.
 */
async function classifyUntagged(
  userId: string,
  posts: PagePost[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const untagged = posts.filter((p) => !p.topicTag.trim() && p.text.trim());
  if (untagged.length === 0) return out;
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider) return out;
  for (let i = 0; i < untagged.length; i += CLASSIFY_BATCH) {
    const batch = untagged.slice(i, i + CLASSIFY_BATCH);
    try {
      const { items } = await runTask(
        classifyPostsTask,
        {
          posts: batch.map((p, n) => ({ index: n, text: p.text })),
          topics: listTopics(userId).map((t) => t.name),
          provider,
        },
        ctx,
      );
      for (const item of items) {
        const post = batch[item.index];
        if (post && item.topic) out.set(post.code, item.topic);
      }
    } catch (err) {
      logger.warn("threads classify failed", { error: errorMessage(err) });
    }
  }
  return out;
}

/** Files the feed's new posts under their topics (making the topics that are new) and the trending list as topics. */
async function keepFeed(
  userId: string,
  posts: PagePost[],
  trending: string[],
): Promise<ThreadsLoadResult> {
  const filed = await classifyUntagged(userId, posts);
  const groups = new Map<string, PagePost[]>();
  for (const p of posts) {
    const key = p.topicTag.trim() || filed.get(p.code) || "";
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }
  let postsAdded = 0;
  let topicsAdded = 0;
  let unsorted = 0;
  for (const [tag, group] of groups) {
    if (!tag) {
      postsAdded += savePosts(userId, "", "feed", group);
      unsorted += group.length;
      continue;
    }
    let topic = findTopicByWord(userId, tag);
    if (!topic) {
      topic = createTopic(
        userId,
        { name: tag, tags: [], keywords: [tag] },
        { auto: true },
      );
      topicsAdded++;
    }
    noteTrend(
      userId,
      topic.id,
      group.reduce((sum, p) => sum + heat(p), 0),
    );
    postsAdded += savePosts(userId, topic.id, "feed", group);
    touchTopicCrawled(userId, topic.id);
  }
  // The search page's own trending list: topics to follow, their posts come with the next "load more".
  trending.forEach((word, i) => {
    const known = findTopicByWord(userId, word);
    const score = (trending.length - i) * 100;
    if (known) noteTrend(userId, known.id, score);
    else {
      createTopic(
        userId,
        { name: word, tags: [], keywords: [word] },
        { auto: true, trendScore: score },
      );
      topicsAdded++;
    }
  });
  return {
    fromSearchPage: trending.length,
    postsAdded,
    topicsAdded,
    unsorted,
  };
}

const sourcesOf = (topic: ThreadsTopic): TopicSource[] => [
  ...topic.tags.map((value) => ({ kind: "tag" as const, value })),
  ...topic.keywords.map((value) => ({ kind: "keyword" as const, value })),
];

async function runTopic(
  userId: string,
  topicId: string,
  want: number,
  report: (patch: Partial<ThreadsLoadStatus>) => void,
  minLikes?: number,
): Promise<ThreadsLoadResult> {
  const topic = getTopic(userId, topicId);
  if (!topic) throw new Error("Không tìm thấy chủ đề.");
  const sources = sourcesOf(topic);
  const names = new Set(
    [topic.name, ...topic.tags].map(tagKey).filter(Boolean),
  );
  if (sources.length === 0)
    throw new Error("Chủ đề này chưa có hashtag hay từ khoá để đọc.");
  const stats = emptyCrawlStats();
  const out = await loadTopic(
    userId,
    sources,
    knownCodes(userId),
    want,
    (source, n, total) =>
      report({
        step: `Đang đọc ${source.kind === "tag" ? "#" : ""}${source.value} của "${topic.name}" (${n}/${total})…`,
      }),
    {
      minLikes,
      // Only the posts Threads files under this topic's own tag (1/12/2026, the user: "loading a category takes only
      // the posts tagged with it, then filters"): a search also shows posts of other tags, or none.
      accept: (post) => names.has(tagKey(post.topicTag ?? "")),
      stats,
    },
  );
  let postsAdded = 0;
  for (const { posts, source } of out)
    postsAdded += savePosts(userId, topic.id, source, posts);
  touchTopicCrawled(userId, topic.id);
  return {
    fromSearchPage: 0,
    postsAdded,
    topicsAdded: 0,
    unsorted: 0,
    crawl: { ...stats, wanted: want },
  };
}

async function runFeed(
  userId: string,
  want: number,
  report: (patch: Partial<ThreadsLoadStatus>) => void,
  minLikes?: number,
): Promise<ThreadsLoadResult> {
  report({ step: "Đang đọc bảng tin Threads…" });
  const stats = emptyCrawlStats();
  const { posts, trending } = await loadFeed(userId, knownCodes(userId), want, {
    minLikes,
    stats,
  });
  report({ step: "Đang chia chủ đề…" });
  return {
    ...(await keepFeed(userId, posts, trending)),
    crawl: { ...stats, wanted: want },
  };
}

export interface StartLoadOptions {
  /** A topic to load more posts for; omitted = the home feed. */
  topicId?: string;
  /** New posts wanted. */
  want?: number;
  /** Started by the timer: after the feed, the hottest topics that have few posts are read too. */
  scheduled?: { maxTopics: number };
  /** Only posts with at least this many hearts are taken (the list's "tối thiểu" choice; never under the bar). */
  minLikes?: number;
}

/** Starts a run and returns at once; the page follows it with `loadStatus`. */
export function startLoad(
  userId: string,
  {
    topicId,
    want = THREADS_LOAD_STEP,
    scheduled,
    minLikes,
  }: StartLoadOptions = {},
): ThreadsLoadStatus {
  if (jobs.get(userId)?.running)
    throw new ThreadsBusyError("Đang tải bài, đợi xong rồi bấm lại.");
  const connection = connectionOf(userId);
  if (!connection.loggedIn)
    throw new Error("Cần đăng nhập Threads trước khi tải bài.");
  if (connection.busy)
    throw new ThreadsBusyError(
      `Trình duyệt Threads đang bận (${connection.busyWith ?? ""}). Đợi xong rồi thử lại.`,
    );

  const status: ThreadsLoadStatus = {
    running: true,
    step: "Đang mở Chrome…",
    done: 0,
    total: 1,
    startedAt: new Date().toISOString(),
    ...(topicId ? { topicId } : {}),
    ...(scheduled ? { scheduled: true } : {}),
  };
  jobs.set(userId, status);
  const report = (patch: Partial<ThreadsLoadStatus>) =>
    Object.assign(status, patch);

  void (async () => {
    try {
      // Posts under the bar of hearts (kept from before it, or read again lower) leave before new ones come.
      dropPostsUnderBar(userId);
      let result: ThreadsLoadResult;
      if (topicId) {
        result = await runTopic(userId, topicId, want, report, minLikes);
      } else {
        result = await runFeed(userId, want, report, minLikes);
        if (scheduled) {
          // The hottest topics the app found that still have few posts get their first batch now.
          const thin = listTopics(userId)
            .filter((t) => t.auto && t.postCount < THREADS_LOAD_STEP)
            .slice(0, scheduled.maxTopics);
          report({ total: 1 + thin.length, done: 1 });
          for (const [i, topic] of thin.entries()) {
            await sleep(2000 + Math.random() * 3000);
            const more = await runTopic(
              userId,
              topic.id,
              THREADS_LOAD_STEP,
              report,
            );
            result.postsAdded += more.postsAdded;
            report({ done: 2 + i });
          }
        }
      }
      // Counts that can't be right are read again from the post's own page, then the bar applies to what was read.
      const doubtful = postsWithDoubtfulCounts(
        userId,
        status.startedAt ?? new Date(0).toISOString(),
      );
      for (const [i, id] of doubtful.slice(0, 10).entries()) {
        report({
          step: `Đọc lại số tim bị nghi sai (${i + 1}/${Math.min(10, doubtful.length)})…`,
        });
        await refreshPost(userId, id).catch((err: unknown) =>
          logger.warn("threads recount failed", {
            id,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
      // Posts under the bar of hearts or that can't become a video leave once the run is in.
      dropPostsUnderBar(userId);
      // Posts kept under a topic that isn't their own tag move to it.
      refileByTag(userId);
      // A topic left with no post goes.
      dropEmptyTopics(userId);
      // Posts with comments read and no AI rating yet are rated as videos (tier 2), in the background.
      rateVideosLater(userId);
      report({
        running: false,
        step: undefined,
        done: status.total,
        finishedAt: new Date().toISOString(),
        result,
      });
    } catch (err) {
      logger.warn("threads load failed", { error: errorMessage(err) });
      report({
        running: false,
        step: undefined,
        finishedAt: new Date().toISOString(),
        error: errorMessage(err),
      });
    }
  })();
  return { ...status };
}
