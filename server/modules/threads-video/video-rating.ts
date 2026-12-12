// Tier 2 of "can this post become a video" (01/12/2026): the AI rates the posts whose comments were read and that the
// words alone already find workable (tier 1 level ok or good), a few per call, in the background. A rating is kept on
// the post with the words it was made from (`videoRatingKey`), so it is asked again only when they change.
import {
  cleanCardText,
  videoRatingKey,
  type ThreadsPost,
} from "../../../shared/threads-video.js";
import { logger } from "../../services/logger.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { getDb } from "../../services/db/client.js";
import { getPost, setVideoRating } from "./repo.js";
import { rateVideoTask, type RateVideoPost } from "./tasks/rate-video.js";

/** Posts rated in one AI call, and at most in one run. */
const PER_CALL = 5;
const PER_RUN = 20;
/** The most liked comments the AI reads per post. */
const COMMENTS = 12;

const running = new Set<string>();

/** Whether a post wants the AI's rating: workable by its words, comments read, no rating for these words yet. */
function wantsRating(post: ThreadsPost): boolean {
  if (!post.comments?.length || !post.video) return false;
  if (post.video.ai) return false;
  return post.video.level !== "hard";
}

/** The input of one post for the AI. */
export function ratingInputOf(post: ThreadsPost, index: number): RateVideoPost {
  return {
    index,
    text: cleanCardText(post.text),
    likes: post.likes,
    replies: post.replies,
    comments: [...(post.comments ?? [])]
      .filter((c) => !c.replyTo)
      .sort((a, b) => b.likes - a.likes)
      .slice(0, COMMENTS)
      .map((c) => ({ text: cleanCardText(c.text), likes: c.likes })),
  };
}

/**
 * Rates, in the background, the given posts (or, without ids, the user's posts that want a rating), at most
 * `PER_RUN` of them. One run at a time per user; a run asked while one goes is skipped (the next run picks them up).
 */
export function rateVideosLater(userId: string, ids?: string[]): void {
  if (running.has(userId)) return;
  running.add(userId);
  void rate(userId, ids)
    .catch((err) =>
      logger.warn("threads video rating failed", {
        error: err instanceof Error ? err.message : String(err),
      }),
    )
    .finally(() => running.delete(userId));
}

async function rate(userId: string, ids?: string[]): Promise<void> {
  const candidates = (
    ids ??
    (
      getDb()
        .prepare(
          "SELECT id FROM threads_posts WHERE user_id = ? AND comments_json IS NOT NULL AND (video_score IS NULL OR video_score >= 45) ORDER BY likes DESC",
        )
        .all(userId) as { id: string }[]
    ).map((r) => r.id)
  )
    .map((id) => getPost(userId, id))
    .filter((p): p is ThreadsPost => !!p && wantsRating(p))
    .slice(0, PER_RUN);
  if (candidates.length === 0) return;
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop") return;
  for (let at = 0; at < candidates.length; at += PER_CALL) {
    const batch = candidates.slice(at, at + PER_CALL);
    const answer = await runTask(
      rateVideoTask,
      {
        posts: batch.map((p, i) => ratingInputOf(p, i)),
        provider: provider ?? "claude",
      },
      ctx,
    );
    for (const item of answer.items) {
      const post = batch[item.index];
      if (!post) continue;
      setVideoRating(userId, post.id, {
        fun: item.fun,
        hook: item.hook,
        fit: item.fit,
        style: item.style,
        reason: item.reason,
        key: videoRatingKey(post),
      });
    }
  }
}
