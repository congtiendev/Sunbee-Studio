// The caption a Threads video is posted with (2/12/2026, the user: "the AI thinks up the post's caption with hashtags
// for me to copy"): the AI reads the post and the comments the video reads (`threadsVideo.caption`); the answer is kept
// on the video (`settings.caption`) so the page shows it again without asking.
import {
  cleanCardText,
  type ThreadsPostCaption,
} from "../../../shared/threads-video.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { getPost, getTopic } from "./repo.js";
import { captionTask } from "./tasks/caption.js";
import { getVideo, updateVideo } from "./video-repo.js";

/** Writes (again) the caption of a video and keeps it; null when the video is not the user's. */
export async function writeCaption(
  userId: string,
  videoId: string,
): Promise<ThreadsPostCaption | null> {
  const video = getVideo(userId, videoId);
  if (!video) return null;
  const post = getPost(userId, video.postId);
  const topic = post?.topicId
    ? getTopic(userId, post.topicId)?.name
    : undefined;
  const cards = video.cards.filter((c) => c.included);
  const postText = cleanCardText(
    post?.text ?? cards.find((c) => c.kind === "post")?.text ?? "",
  );
  // The comments the video reads, in the order it reads them.
  const comments = cards
    .filter((c) => c.kind !== "post")
    .map((c) => cleanCardText(c.text))
    .filter(Boolean);
  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop")
    throw new Error(
      "Chưa có AI để viết caption (thêm khoá API hoặc bật hàng đợi).",
    );
  const answer = await runTask(
    captionTask,
    {
      post: postText,
      ...(topic ? { topic } : {}),
      comments,
      ...(video.settings.videoGenre
        ? { videoGenre: video.settings.videoGenre }
        : {}),
      provider: provider ?? "claude",
    },
    ctx,
  );
  const caption: ThreadsPostCaption = {
    text: answer.caption,
    hashtags: answer.hashtags,
    madeAt: new Date().toISOString(),
  };
  // The settings as they are now (the AI may have taken a while).
  const now = getVideo(userId, videoId);
  if (now)
    updateVideo(userId, videoId, { settings: { ...now.settings, caption } });
  return caption;
}
