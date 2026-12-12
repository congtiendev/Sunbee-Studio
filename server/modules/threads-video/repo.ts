import { randomUUID } from "node:crypto";
import type {
  ThreadsAutoSettings,
  ThreadsComment,
  ThreadsMedia,
  ThreadsCounts,
  ThreadsPost,
  ThreadsPostPage,
  ThreadsPostSort,
  ThreadsTopic,
  ThreadsTopicInput,
  VideoRating,
} from "../../../shared/threads-video.js";
import {
  doubtfulCounts,
  THREADS_MIN_LIKES,
  THREADS_VIDEO_SCORE_MIN,
  videoScore,
} from "../../../shared/threads-video.js";
import { getDb } from "../../services/db/client.js";
import type { PagePost } from "./extract.js";

interface TopicRow {
  id: string;
  user_id: string;
  name: string;
  tags_json: string;
  keywords_json: string;
  created_at: string;
  last_crawled_at: string | null;
  auto: number;
  trend_score: number;
  discovered_at: string | null;
  post_count: number;
}

interface PostRow {
  id: string;
  user_id: string;
  topic_id: string;
  code: string;
  url: string;
  username: string;
  text: string;
  posted_at: string | null;
  likes: number;
  replies: number;
  reposts: number;
  shares: number;
  source: string;
  rank: number;
  image_urls_json: string;
  crawled_at: string;
  comments_json: string | null;
  comments_crawled_at: string | null;
  saved: number;
  saved_at: string | null;
  topic_tag: string | null;
  avatar_url: string | null;
  media_json: string | null;
  video_score?: number | null;
  video_rating_json?: string | null;
}

const parseList = (json: string): string[] => {
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
};

/** Words the user typed → a clean list: trimmed, "#" dropped from tags, no empty or repeated ones. */
export function cleanWords(values: unknown, isTag: boolean): string[] {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const word = (isTag ? raw.trim().replace(/^#+/, "") : raw.trim()).replace(
      /\s+/g,
      isTag ? "" : " ",
    );
    if (word && !out.some((w) => w.toLowerCase() === word.toLowerCase()))
      out.push(word);
  }
  return out;
}

const rowToTopic = (row: TopicRow): ThreadsTopic => ({
  id: row.id,
  name: row.name,
  tags: parseList(row.tags_json),
  keywords: parseList(row.keywords_json),
  createdAt: row.created_at,
  ...(row.last_crawled_at ? { lastCrawledAt: row.last_crawled_at } : {}),
  postCount: row.post_count,
  ...(row.auto ? { auto: true } : {}),
  ...(row.trend_score ? { trendScore: row.trend_score } : {}),
  ...(row.discovered_at ? { discoveredAt: row.discovered_at } : {}),
});

const TOPIC_SELECT = `SELECT t.*, (SELECT COUNT(*) FROM threads_posts p WHERE p.user_id = t.user_id AND p.topic_id = t.id) AS post_count
                      FROM threads_topics t`;

/** The user's own topics first, then the ones the app found, the hottest first. */
export function listTopics(userId: string): ThreadsTopic[] {
  return (
    getDb()
      .prepare(
        `${TOPIC_SELECT} WHERE t.user_id = ? ORDER BY t.auto ASC, t.trend_score DESC, t.created_at DESC`,
      )
      .all(userId) as TopicRow[]
  ).map(rowToTopic);
}

export function getTopic(userId: string, id: string): ThreadsTopic | null {
  const row = getDb()
    .prepare(`${TOPIC_SELECT} WHERE t.user_id = ? AND t.id = ?`)
    .get(userId, id) as TopicRow | undefined;
  return row ? rowToTopic(row) : null;
}

export function createTopic(
  userId: string,
  input: ThreadsTopicInput,
  {
    auto = false,
    trendScore = 0,
  }: { auto?: boolean; trendScore?: number } = {},
): ThreadsTopic {
  const id = randomUUID();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO threads_topics (id, user_id, name, tags_json, keywords_json, created_at, auto, trend_score, discovered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      input.name,
      JSON.stringify(input.tags),
      JSON.stringify(input.keywords),
      now,
      auto ? 1 : 0,
      trendScore,
      auto ? now : null,
    );
  return getTopic(userId, id)!;
}

/** A topic of this user that already covers `word` (by its name, a hashtag or a keyword), whoever made it. */
export function findTopicByWord(
  userId: string,
  word: string,
): ThreadsTopic | null {
  const wanted = word.trim().toLowerCase();
  if (!wanted) return null;
  return (
    listTopics(userId).find(
      (t) =>
        t.name.toLowerCase() === wanted ||
        t.tags.some((w) => w.toLowerCase() === wanted) ||
        t.keywords.some((w) => w.toLowerCase() === wanted),
    ) ?? null
  );
}

/** Records that a topic is trending now: its score grows by `score` and the time it was seen moves up. */
export function noteTrend(userId: string, id: string, score: number): void {
  getDb()
    .prepare(
      "UPDATE threads_topics SET trend_score = trend_score + ?, discovered_at = ? WHERE user_id = ? AND id = ?",
    )
    .run(Math.round(score), new Date().toISOString(), userId, id);
}

export function updateTopic(
  userId: string,
  id: string,
  input: ThreadsTopicInput,
): ThreadsTopic | null {
  const result = getDb()
    .prepare(
      "UPDATE threads_topics SET name = ?, tags_json = ?, keywords_json = ? WHERE user_id = ? AND id = ?",
    )
    .run(
      input.name,
      JSON.stringify(input.tags),
      JSON.stringify(input.keywords),
      userId,
      id,
    );
  return result.changes > 0 ? getTopic(userId, id) : null;
}

/** Deletes the topic and its posts, except the ones the user saved: those stay, with no topic. */
export function deleteTopic(userId: string, id: string): boolean {
  const db = getDb();
  return db.transaction(() => {
    db.prepare(
      "UPDATE OR IGNORE threads_posts SET topic_id = '' WHERE user_id = ? AND topic_id = ? AND saved = 1",
    ).run(userId, id);
    db.prepare(
      "DELETE FROM threads_posts WHERE user_id = ? AND topic_id = ?",
    ).run(userId, id);
    return (
      db
        .prepare("DELETE FROM threads_topics WHERE user_id = ? AND id = ?")
        .run(userId, id).changes > 0
    );
  })();
}

export function touchTopicCrawled(userId: string, id: string): void {
  getDb()
    .prepare(
      "UPDATE threads_topics SET last_crawled_at = ? WHERE user_id = ? AND id = ?",
    )
    .run(new Date().toISOString(), userId, id);
}

const rowToPost = (row: PostRow): ThreadsPost => {
  let media: ThreadsMedia[] = [];
  if (row.media_json) {
    try {
      media = JSON.parse(row.media_json) as ThreadsMedia[];
    } catch {
      media = [];
    }
  }
  let comments: ThreadsComment[] | undefined;
  if (row.comments_json) {
    try {
      comments = JSON.parse(row.comments_json) as ThreadsComment[];
    } catch {
      comments = undefined;
    }
  }
  const post: ThreadsPost = {
    id: row.id,
    ...(row.topic_id ? { topicId: row.topic_id } : {}),
    code: row.code,
    url: row.url,
    username: row.username,
    text: row.text,
    ...(row.posted_at ? { postedAt: row.posted_at } : {}),
    likes: row.likes,
    replies: row.replies,
    reposts: row.reposts,
    shares: row.shares,
    source: row.source,
    rank: row.rank,
    imageUrls: parseList(row.image_urls_json),
    crawledAt: row.crawled_at,
    ...(row.saved ? { saved: true } : {}),
    ...(row.saved_at ? { savedAt: row.saved_at } : {}),
    ...(row.topic_tag ? { topicTag: row.topic_tag } : {}),
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    ...(media.length ? { media } : {}),
    ...(row.comments_crawled_at
      ? { commentsCrawledAt: row.comments_crawled_at }
      : {}),
    ...(comments ? { comments } : {}),
  };
  return { ...post, video: videoScore(post, ratingOf(row)) };
};

/** The AI's rating kept on a post row, if any. */
function ratingOf(row: PostRow): VideoRating | null {
  if (!row.video_rating_json) return null;
  try {
    return JSON.parse(row.video_rating_json) as VideoRating;
  } catch {
    return null;
  }
}

/**
 * Works out again the video score of the user's posts marked for it (`video_score` NULL: new, or their words, numbers
 * or comments changed), so the list can sort and filter by it in SQL.
 */
export function fillVideoScores(userId: string): void {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM threads_posts WHERE user_id = ? AND video_score IS NULL",
    )
    .all(userId) as PostRow[];
  if (rows.length === 0) return;
  const set = db.prepare(
    "UPDATE threads_posts SET video_score = ? WHERE id = ?",
  );
  db.transaction(() => {
    for (const row of rows) set.run(rowToPost(row).video!.score, row.id);
  })();
}

/** Keeps the AI's rating of a post (tier 2); its score is worked out again. */
export function setVideoRating(
  userId: string,
  id: string,
  rating: VideoRating,
): void {
  getDb()
    .prepare(
      "UPDATE threads_posts SET video_rating_json = ?, video_score = NULL WHERE user_id = ? AND id = ?",
    )
    .run(JSON.stringify(rating), userId, id);
}

/** Every post code the user already has, under any topic: a post found again is not "new". */
export function knownCodes(userId: string): Set<string> {
  return new Set(
    (
      getDb()
        .prepare("SELECT code FROM threads_posts WHERE user_id = ?")
        .all(userId) as { code: string }[]
    ).map((r) => r.code),
  );
}

/**
 * Keeps the posts a crawl read: a new post is added, one already known gets its numbers and words refreshed (its
 * comments and its "saved" mark stay). Returns how many were new.
 */
export function savePosts(
  userId: string,
  topicId: string,
  source: string,
  posts: PagePost[],
): number {
  const db = getDb();
  const now = new Date().toISOString();
  const find = db.prepare(
    "SELECT id FROM threads_posts WHERE user_id = ? AND topic_id = ? AND code = ?",
  );
  const insert = db.prepare(
    `INSERT INTO threads_posts
       (id, user_id, topic_id, code, url, username, text, posted_at, likes, replies, reposts, shares, source, rank, image_urls_json, crawled_at, topic_tag, avatar_url, media_json)
     VALUES (@id, @user_id, @topic_id, @code, @url, @username, @text, @posted_at, @likes, @replies, @reposts, @shares, @source, @rank, @image_urls_json, @crawled_at, @topic_tag, @avatar_url, @media_json)`,
  );
  const update = db.prepare(
    `UPDATE threads_posts SET text = @text, posted_at = @posted_at, likes = @likes, replies = @replies, reposts = @reposts,
       shares = @shares, source = @source, rank = @rank, image_urls_json = @image_urls_json, crawled_at = @crawled_at,
       topic_tag = COALESCE(@topic_tag, topic_tag), avatar_url = COALESCE(@avatar_url, avatar_url), media_json = @media_json,
       video_score = NULL
     WHERE id = @id`,
  );
  let added = 0;
  db.transaction(() => {
    posts.forEach((p, index) => {
      const existing = find.get(userId, topicId, p.code) as
        { id: string } | undefined;
      const row = {
        id: existing?.id ?? randomUUID(),
        user_id: userId,
        topic_id: topicId,
        code: p.code,
        url: p.url,
        username: p.username,
        text: p.text,
        posted_at: p.datetime || null,
        likes: p.likes,
        replies: p.replies,
        reposts: p.reposts,
        shares: p.shares,
        source,
        rank: index + 1,
        image_urls_json: JSON.stringify(p.imageUrls),
        crawled_at: now,
        topic_tag: p.topicTag || null,
        avatar_url: p.avatarUrl || null,
        media_json: JSON.stringify(p.media),
      };
      if (existing) update.run(row);
      else {
        insert.run(row);
        added++;
      }
    });
  })();
  return added;
}

export interface PostFilter {
  /** One topic; "" = the posts that belong to no topic; omitted = all. */
  topicId?: string;
  /** Only the posts the user saved. */
  savedOnly?: boolean;
  /** Only posts with at least this many hearts. */
  minLikes?: number;
  /** Only posts that can become a video (level ok or good). */
  videoOnly?: boolean;
}

/** The WHERE of a filter and its parameters. */
function whereOf(userId: string, filter: PostFilter) {
  const where = ["user_id = @userId"];
  const params: Record<string, string | number> = { userId };
  if (filter.topicId !== undefined) {
    where.push("topic_id = @topicId");
    params.topicId = filter.topicId;
  }
  if (filter.savedOnly) where.push("saved = 1");
  if (filter.videoOnly) where.push(`video_score >= ${THREADS_VIDEO_SCORE_MIN}`);
  if (filter.minLikes) {
    where.push("likes >= @minLikes");
    params.minLikes = filter.minLikes;
  }
  return { where: where.join(" AND "), params };
}

/** What readers did (the same weights as `engagement`), or when the app read the post — newest and first-ranked first. */
const ORDER: Record<ThreadsPostSort, string> = {
  engagement:
    "(likes + replies * 2 + reposts * 2) DESC, crawled_at DESC, rank ASC",
  // By the day it was posted (one read without a date falls back on when it was read).
  recent: "COALESCE(NULLIF(posted_at, ''), crawled_at) DESC, rank ASC",
  likes: "likes DESC, crawled_at DESC",
  comments: "replies DESC, likes DESC",
  video: "video_score DESC, likes DESC",
};

export function listPosts(
  userId: string,
  filter: PostFilter,
  sort: ThreadsPostSort,
): ThreadsPost[] {
  const { where, params } = whereOf(userId, filter);
  return (
    getDb()
      .prepare(
        `SELECT * FROM threads_posts WHERE ${where} ORDER BY ${ORDER[sort]}`,
      )
      .all(params) as PostRow[]
  ).map(rowToPost);
}

/** One page of the posts (ordered by the database, so a long list is never loaded whole). */
export function listPostsPage(
  userId: string,
  filter: PostFilter,
  sort: ThreadsPostSort,
  page: number,
  pageSize: number,
): ThreadsPostPage {
  fillVideoScores(userId);
  const { where, params } = whereOf(userId, filter);
  const db = getDb();
  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM threads_posts WHERE ${where}`)
    .get(params) as { total: number };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = db
    .prepare(
      `SELECT * FROM threads_posts WHERE ${where} ORDER BY ${ORDER[sort]} LIMIT @limit OFFSET @offset`,
    )
    .all({
      ...params,
      limit: pageSize,
      offset: (at - 1) * pageSize,
    }) as PostRow[];
  return { items: rows.map(rowToPost), total, page: at, pageSize };
}

export function countsOf(userId: string): ThreadsCounts {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(saved), 0) AS saved,
              COALESCE(SUM(CASE WHEN topic_id = '' THEN 1 ELSE 0 END), 0) AS unsorted
       FROM threads_posts WHERE user_id = ?`,
    )
    .get(userId) as Omit<ThreadsCounts, "built">;
  const { built } = getDb()
    .prepare(
      "SELECT COUNT(*) AS built FROM threads_videos WHERE user_id = ? AND result_json IS NOT NULL",
    )
    .get(userId) as { built: number };
  return { total: row.total, saved: row.saved, unsorted: row.unsorted, built };
}

export function getPost(userId: string, id: string): ThreadsPost | null {
  const row = getDb()
    .prepare("SELECT * FROM threads_posts WHERE user_id = ? AND id = ?")
    .get(userId, id) as PostRow | undefined;
  return row ? rowToPost(row) : null;
}

export function setSaved(
  userId: string,
  id: string,
  saved: boolean,
): ThreadsPost | null {
  const result = getDb()
    .prepare(
      "UPDATE threads_posts SET saved = ?, saved_at = ? WHERE user_id = ? AND id = ?",
    )
    .run(saved ? 1 : 0, saved ? new Date().toISOString() : null, userId, id);
  return result.changes > 0 ? getPost(userId, id) : null;
}

export function saveComments(
  userId: string,
  id: string,
  comments: ThreadsComment[],
): void {
  getDb()
    .prepare(
      "UPDATE threads_posts SET comments_json = ?, comments_crawled_at = ?, video_score = NULL WHERE user_id = ? AND id = ?",
    )
    .run(JSON.stringify(comments), new Date().toISOString(), userId, id);
}

/**
 * Brings a kept post up to date with what the page shows now: its words, numbers, pictures and the author's picture.
 * Where it was found, its topic and its "saved" mark stay.
 */
export function updatePostFromPage(
  userId: string,
  id: string,
  p: PagePost,
): void {
  getDb()
    .prepare(
      `UPDATE threads_posts SET text = @text, posted_at = COALESCE(@posted_at, posted_at), likes = @likes, replies = @replies,
         reposts = @reposts, shares = @shares, image_urls_json = @image_urls_json, crawled_at = @crawled_at,
         topic_tag = COALESCE(@topic_tag, topic_tag), avatar_url = COALESCE(@avatar_url, avatar_url), media_json = @media_json,
         video_score = NULL
       WHERE user_id = @user_id AND id = @id`,
    )
    .run({
      id,
      user_id: userId,
      text: p.text,
      posted_at: p.datetime || null,
      likes: p.likes,
      replies: p.replies,
      reposts: p.reposts,
      shares: p.shares,
      image_urls_json: JSON.stringify(p.imageUrls),
      crawled_at: new Date().toISOString(),
      topic_tag: p.topicTag || null,
      avatar_url: p.avatarUrl || null,
      media_json: JSON.stringify(p.media),
    });
}

/** Keeps the author's profile picture of a post (read again together with its comments). */
export function setPostAvatar(
  userId: string,
  id: string,
  avatarUrl: string,
): void {
  getDb()
    .prepare(
      "UPDATE threads_posts SET avatar_url = ? WHERE user_id = ? AND id = ?",
    )
    .run(avatarUrl, userId, id);
}

/** The posts no video was made from yet, the least recently read first. */
export function postIdsWithoutVideo(userId: string): string[] {
  return (
    getDb()
      .prepare(
        `SELECT p.id FROM threads_posts p
         WHERE p.user_id = ?
           AND NOT EXISTS (SELECT 1 FROM threads_videos v WHERE v.post_id = p.id AND v.user_id = p.user_id)
         ORDER BY p.crawled_at ASC`,
      )
      .all(userId) as { id: string }[]
  ).map((r) => r.id);
}

/**
 * Drops the posts that have fewer hearts than the bar (`THREADS_MIN_LIKES`): kept from before the bar, or let in by a
 * misread count and read again since. A saved post, or one a video was made from, stays. Returns how many went.
 */
/** The user's posts read since `since` whose counts can't be right (`doubtfulCounts`), to read again. */
export function postsWithDoubtfulCounts(
  userId: string,
  since: string,
): string[] {
  return (
    getDb()
      .prepare(
        "SELECT id, likes, replies, reposts, shares FROM threads_posts WHERE user_id = ? AND crawled_at >= ?",
      )
      .all(userId, since) as {
      id: string;
      likes: number;
      replies: number;
      reposts: number;
      shares: number;
    }[]
  )
    .filter((r) => doubtfulCounts(r))
    .map((r) => r.id);
}

export function dropPostsUnderBar(userId: string): number {
  // The posts that can't become a video ("Khó": video score under 45) go too (1/12/2026, the user turned it on),
  // except one added from a link (the user chose it): the scores are worked out first.
  fillVideoScores(userId);
  return getDb()
    .prepare(
      `DELETE FROM threads_posts
       WHERE user_id = ? AND saved = 0
         AND (likes < ? OR (video_score IS NOT NULL AND video_score < ${THREADS_VIDEO_SCORE_MIN} AND source <> 'link'))
         AND NOT EXISTS (SELECT 1 FROM threads_videos v WHERE v.post_id = threads_posts.id AND v.user_id = threads_posts.user_id)`,
    )
    .run(userId, THREADS_MIN_LIKES).changes;
}

export function deletePost(userId: string, id: string): boolean {
  return (
    getDb()
      .prepare("DELETE FROM threads_posts WHERE user_id = ? AND id = ?")
      .run(userId, id).changes > 0
  );
}

interface SettingsRow {
  user_id: string;
  auto_enabled: number;
  interval_hours: number;
  max_topics: number;
  last_run_at: string | null;
}

const rowToSettings = (row: SettingsRow | undefined): ThreadsAutoSettings => ({
  enabled: row ? row.auto_enabled === 1 : false,
  intervalHours: row?.interval_hours ?? 6,
  maxTopics: row?.max_topics ?? 8,
  ...(row?.last_run_at ? { lastRunAt: row.last_run_at } : {}),
});

export function getAutoSettings(userId: string): ThreadsAutoSettings {
  return rowToSettings(
    getDb()
      .prepare("SELECT * FROM threads_settings WHERE user_id = ?")
      .get(userId) as SettingsRow | undefined,
  );
}

export function setAutoSettings(
  userId: string,
  patch: Partial<
    Pick<ThreadsAutoSettings, "enabled" | "intervalHours" | "maxTopics">
  >,
): ThreadsAutoSettings {
  const now = getAutoSettings(userId);
  const next = { ...now, ...patch };
  getDb()
    .prepare(
      `INSERT INTO threads_settings (user_id, auto_enabled, interval_hours, max_topics, last_run_at)
       VALUES (@user_id, @auto_enabled, @interval_hours, @max_topics, @last_run_at)
       ON CONFLICT (user_id) DO UPDATE SET auto_enabled = @auto_enabled, interval_hours = @interval_hours, max_topics = @max_topics`,
    )
    .run({
      user_id: userId,
      auto_enabled: next.enabled ? 1 : 0,
      interval_hours: next.intervalHours,
      max_topics: next.maxTopics,
      last_run_at: now.lastRunAt ?? null,
    });
  return getAutoSettings(userId);
}

export function markAutoRun(userId: string): void {
  getDb()
    .prepare(
      `INSERT INTO threads_settings (user_id, last_run_at) VALUES (?, ?)
       ON CONFLICT (user_id) DO UPDATE SET last_run_at = excluded.last_run_at`,
    )
    .run(userId, new Date().toISOString());
}

/** Users whose automatic refresh is on, with their settings. */
export function autoUsers(): {
  userId: string;
  settings: ThreadsAutoSettings;
}[] {
  return (
    getDb()
      .prepare("SELECT * FROM threads_settings WHERE auto_enabled = 1")
      .all() as SettingsRow[]
  ).map((row) => ({ userId: row.user_id, settings: rowToSettings(row) }));
}

/** A topic tag as compared: no "#", no case, no marks, no spaces ("Học Sinh" = "#hocsinh"). */
export const tagKey = (tag: string) =>
  tag
    .replace(/^#/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .replace(/\s+/g, "")
    .toLowerCase();

/**
 * Posts filed under a topic that isn't their own Threads tag (a topic search shows posts of other tags) move to the
 * topic of their tag, made when it is new (1/12/2026, the user). A post already kept under that topic leaves instead,
 * unless it is saved or has a video. Answers how many moved.
 */
export function refileByTag(userId: string): number {
  const db = getDb();
  const topics = listTopics(userId);
  const byKey = new Map<string, ThreadsTopic>();
  for (const t of topics)
    for (const word of [t.name, ...t.tags, ...t.keywords]) {
      const key = tagKey(word);
      if (key && !byKey.has(key)) byKey.set(key, t);
    }
  const owns = (t: ThreadsTopic | undefined, key: string) =>
    !!t && [t.name, ...t.tags, ...t.keywords].some((w) => tagKey(w) === key);
  const topicOf = new Map(topics.map((t) => [t.id, t]));
  const rows = db
    .prepare(
      `SELECT p.id, p.code, p.topic_id, p.topic_tag, p.saved,
              EXISTS (SELECT 1 FROM threads_videos v WHERE v.post_id = p.id AND v.user_id = p.user_id) AS has_video
       FROM threads_posts p WHERE p.user_id = ? AND COALESCE(p.topic_tag, '') <> ''`,
    )
    .all(userId) as {
    id: string;
    code: string;
    topic_id: string;
    topic_tag: string;
    saved: number;
    has_video: number;
  }[];
  const taken = db.prepare(
    "SELECT 1 FROM threads_posts WHERE user_id = ? AND topic_id = ? AND code = ?",
  );
  const move = db.prepare("UPDATE threads_posts SET topic_id = ? WHERE id = ?");
  const drop = db.prepare("DELETE FROM threads_posts WHERE id = ?");
  let moved = 0;
  db.transaction(() => {
    for (const row of rows) {
      const key = tagKey(row.topic_tag);
      if (!key || owns(topicOf.get(row.topic_id), key)) continue;
      let topic = byKey.get(key);
      if (!topic) {
        topic = createTopic(
          userId,
          {
            name: row.topic_tag.replace(/^#/, "").trim(),
            tags: [],
            keywords: [row.topic_tag.replace(/^#/, "").trim()],
          },
          { auto: true },
        );
        byKey.set(key, topic);
        topicOf.set(topic.id, topic);
      }
      if (taken.get(userId, topic.id, row.code)) {
        if (!row.saved && !row.has_video) drop.run(row.id);
        continue;
      }
      move.run(topic.id, row.id);
      moved++;
    }
  })();
  return moved;
}

/**
 * Topics with no post left are deleted (1/12/2026, the user: "a category with 0 posts goes by itself"), except one the
 * user made in the last day (made to load it, not loaded yet). Answers how many went.
 */
export function dropEmptyTopics(userId: string): number {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  return getDb()
    .prepare(
      `DELETE FROM threads_topics
       WHERE user_id = ? AND (auto = 1 OR created_at < ?)
         AND NOT EXISTS (SELECT 1 FROM threads_posts p WHERE p.user_id = threads_topics.user_id AND p.topic_id = threads_topics.id)`,
    )
    .run(userId, since).changes;
}
