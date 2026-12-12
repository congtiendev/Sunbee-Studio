import type { ThreadsPost } from "../../../shared/threads-video.js";
import { crawlPost } from "./crawl.js";
import { getPost, saveComments, updatePostFromPage } from "./repo.js";
import { rateVideosLater } from "./video-rating.js";

/**
 * Reads a kept post again and brings it up to date: its words and numbers, its pictures and the author's profile
 * picture, and its comments with theirs. A read that finds the post gone says so and leaves it as it was, and a read that comes
 * back without comments does not wipe the ones already kept (a page can fail to draw them).
 */
export async function refreshPost(
  userId: string,
  id: string,
  /** Keep quieter comments too until they read this many characters (to fill a video). */
  fillChars?: number,
): Promise<ThreadsPost | null> {
  const kept = getPost(userId, id);
  if (!kept) return null;
  const { post, comments } = await crawlPost(userId, kept.url, { fillChars });
  if (!post)
    throw new Error(
      "Không đọc được bài này lúc này (Threads chưa vẽ bài ra, bài đã bị xoá hoặc ở chế độ riêng tư). Dữ liệu cũ được giữ nguyên.",
    );
  updatePostFromPage(userId, id, post);
  if (comments.length > 0 || !kept.commentsCrawledAt)
    saveComments(userId, id, comments);
  // Its comments read: the AI rates it as a video (tier 2), in the background.
  if (comments.length > 0) rateVideosLater(userId, [id]);
  return getPost(userId, id);
}
