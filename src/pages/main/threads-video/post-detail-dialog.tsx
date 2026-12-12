import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  ChatIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HeartIcon,
  LinkIcon,
  PlayIcon,
  StarFilledIcon,
  StarIcon,
} from "@/icons";
import { cn } from "@/utils";
import {
  cleanCardText,
  minCommentLikes,
  rankThreads,
  type ThreadsComment,
  type ThreadsMedia,
  type ThreadsPost,
} from "@shared/threads-video";
import { useEffect, useState } from "react";
import { MediaLightbox, PlayBadge } from "./media-lightbox";
import { Avatar, PostStats, sourceLabel, VideoFitBadge } from "./post-card";

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

/**
 * The window of one post: its pictures as a slide on the left, and on the right who wrote it, the numbers, the buttons
 * (make a video, save, open) and the comments once they are read.
 */
export function PostDetailDialog({
  post,
  topicName,
  readingComments,
  refreshError,
  onClose,
  onReadComments,
  onToggleSaved,
  onMakeVideo,
}: {
  /** The post to show; null = closed. */
  post: ThreadsPost | null;
  topicName?: string;
  readingComments: boolean;
  /** Why the post could not be read again just now (shown above the comments). */
  refreshError?: string | null;
  onClose: () => void;
  onReadComments: () => void;
  onToggleSaved: () => void;
  /** Opens the page that makes a video from this post. */
  onMakeVideo: () => void;
}) {
  return (
    <Dialog open={post !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[min(56rem,94vh)] max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,96rem)] lg:flex-row">
        {/* Keyed by the post, so the picture shown starts over for the next one. */}
        {post && (
          <Detail
            key={post.id}
            post={post}
            topicName={topicName}
            readingComments={readingComments}
            refreshError={refreshError}
            onReadComments={onReadComments}
            onToggleSaved={onToggleSaved}
            onMakeVideo={onMakeVideo}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What the post shows: its pictures and videos in order (an older read only has the pictures). */
function mediaOf(post: ThreadsPost): ThreadsMedia[] {
  if (post.media?.length) return post.media;
  return post.imageUrls.map((url) => ({ kind: "image" as const, url }));
}

/** The pictures and videos of a post, one at a time, with arrows (and the arrow keys), a counter and dots. */
function Slides({ post }: { post: ThreadsPost }) {
  const t = useTranslations("threadsVideo.posts");
  const media = mediaOf(post);
  const total = media.length;
  const words = cleanCardText(post.text);
  const [at, setAt] = useState(0);
  /** A picture opened large on the whole window. */
  const [viewing, setViewing] = useState(false);
  const go = (by: number) => setAt((n) => (n + by + total) % total);

  useEffect(() => {
    if (total < 2 || viewing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setAt((n) => (n - 1 + total) % total);
      else if (e.key === "ArrowRight") setAt((n) => (n + 1) % total);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total, viewing]);

  if (total === 0) {
    // No picture: the words are the face of the post.
    return (
      <div className="flex min-h-48 flex-1 items-center justify-center bg-gradient-to-br from-brand-500/20 via-gray-900 to-gray-950 p-8 lg:min-h-0">
        <p className="line-clamp-[12] max-w-md text-lg leading-relaxed font-medium break-words whitespace-pre-line text-white/90">
          {words || "…"}
        </p>
      </div>
    );
  }

  const item = media[at]!;
  return (
    <div className="relative flex h-72 flex-1 items-center justify-center bg-[#000] lg:h-auto">
      {item.kind === "video" && item.src ? (
        <video
          key={item.src}
          src={item.src}
          poster={item.url || undefined}
          controls
          playsInline
          className="size-full object-contain"
        />
      ) : (
        <button
          type="button"
          onClick={() => setViewing(true)}
          title={t("viewImage")}
          className="size-full cursor-zoom-in"
        >
          <img
            key={item.url}
            src={item.url}
            alt={t("imageOf", { n: at + 1, user: post.username })}
            referrerPolicy="no-referrer"
            className="size-full object-contain"
          />
        </button>
      )}
      {viewing && (
        <MediaLightbox
          items={media}
          start={at}
          title={`@${post.username}`}
          onClose={() => setViewing(false)}
        />
      )}
      {total > 1 && (
        <>
          {(["prev", "next"] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => go(side === "prev" ? -1 : 1)}
              aria-label={side === "prev" ? t("previousImage") : t("nextImage")}
              title={side === "prev" ? t("previousImage") : t("nextImage")}
              className={cn(
                "absolute top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80",
                side === "prev" ? "start-3" : "end-3",
              )}
            >
              {side === "prev" ? (
                <ChevronLeftIcon className="size-5 rtl:rotate-180" />
              ) : (
                <ChevronRightIcon className="size-5 rtl:rotate-180" />
              )}
            </button>
          ))}
          <span className="absolute start-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white tabular-nums">
            {at + 1} / {total}
          </span>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {media.map((m, n) => (
              <button
                key={m.src || m.url}
                type="button"
                onClick={() => setAt(n)}
                aria-label={t("imageOf", { n: n + 1, user: post.username })}
                className={cn(
                  "h-1.5 cursor-pointer rounded-full transition-all",
                  n === at
                    ? "w-5 bg-white"
                    : "w-1.5 bg-white/45 hover:bg-white/70",
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** The pictures and videos a comment carries: small tiles that open on the whole window (a video plays there). */
function CommentMedia({ comment }: { comment: ThreadsComment }) {
  const t = useTranslations("threadsVideo.posts");
  const [viewing, setViewing] = useState<number | null>(null);
  const media = comment.media ?? [];
  if (media.length === 0) return null;
  return (
    <>
      <div
        className={cn(
          "mt-2 grid gap-1.5",
          media.length > 1 ? "grid-cols-2" : "grid-cols-1",
        )}
      >
        {media.map((m, n) => (
          <button
            key={m.src || m.url}
            type="button"
            onClick={() => setViewing(n)}
            title={m.kind === "video" ? t("playVideo") : t("viewImage")}
            className="relative block min-h-24 cursor-pointer overflow-hidden rounded-lg bg-black/5 ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10"
          >
            {m.url ? (
              <img
                src={m.url}
                alt={t("commentImage", { user: comment.username })}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="max-h-72 w-full object-cover"
              />
            ) : (
              <span className="block h-40 w-full bg-black" />
            )}
            {m.kind === "video" && <PlayBadge />}
          </button>
        ))}
      </div>
      {viewing !== null && (
        <MediaLightbox
          items={media}
          start={viewing}
          title={t("commentImage", { user: comment.username })}
          onClose={() => setViewing(null)}
        />
      )}
    </>
  );
}

/** One comment with its profile picture, words, media and numbers; a line runs down to the next answer of its thread. */
function CommentRow({
  comment,
  more,
}: {
  comment: ThreadsComment;
  /** An answer follows in the same thread: the line under the picture goes on. */
  more: boolean;
}) {
  const t = useTranslations("threadsVideo.posts");
  const words = cleanCardText(comment.text);
  return (
    <div className="flex gap-3">
      <div className="flex shrink-0 flex-col items-center">
        <Avatar
          username={comment.username}
          src={comment.avatarUrl}
          className="size-9 text-[11px]"
        />
        {more && (
          <span className="mt-1.5 w-0.5 flex-1 rounded-full bg-gray-200 dark:bg-white/15" />
        )}
      </div>
      <div className={cn("min-w-0 flex-1", more ? "pb-4" : "pb-0.5")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">
            {comment.username}
          </span>
          {comment.isAuthor && (
            <Badge variant="light" color="primary" size="sm">
              {t("author")}
            </Badge>
          )}
          {comment.postedAt && (
            <span>{new Date(comment.postedAt).toLocaleDateString()}</span>
          )}
        </div>
        {words && (
          <p className="mt-0.5 text-sm leading-snug break-words whitespace-pre-line text-gray-700 dark:text-gray-200">
            {words}
          </p>
        )}
        <CommentMedia comment={comment} />
        <div className="mt-1.5 flex items-center gap-4 text-xs text-gray-500 tabular-nums dark:text-gray-400">
          <span className="flex items-center gap-1.5" title={t("likes")}>
            <HeartIcon className="size-4" />
            {compact.format(comment.likes)}
          </span>
          <span className="flex items-center gap-1.5" title={t("replies")}>
            <ChatIcon className="size-4" />
            {compact.format(comment.replies)}
          </span>
        </div>
      </div>
    </div>
  );
}

function Detail({
  post,
  topicName,
  readingComments,
  refreshError,
  onReadComments,
  onToggleSaved,
  onMakeVideo,
}: {
  post: ThreadsPost;
  topicName?: string;
  readingComments: boolean;
  refreshError?: string | null;
  onReadComments: () => void;
  onToggleSaved: () => void;
  onMakeVideo: () => void;
}) {
  const t = useTranslations("threadsVideo.posts");
  // The threads worth reading first: lively ones on top, a quiet parent kept when its answer is lively (see `rankThreads`).
  const threads = rankThreads(post.comments ?? [], {
    minLikes: minCommentLikes(post.likes),
  });
  const count = post.comments?.length ?? 0;

  return (
    <>
      <Slides post={post} />

      <aside className="flex min-h-0 flex-1 flex-col border-gray-200 lg:w-[32rem] lg:flex-none lg:border-s dark:border-gray-800">
        {/* Who wrote it, and the words */}
        <div className="flex flex-col gap-3 border-b border-gray-100 p-5 dark:border-white/5">
          <div className="flex items-center gap-3 pe-8">
            <Avatar
              username={post.username}
              src={post.avatarUrl}
              className="size-11 text-sm"
            />
            <div className="flex min-w-0 flex-col">
              <DialogTitle className="truncate text-base font-semibold">
                {post.username}
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-400 dark:text-gray-500">
                {post.postedAt
                  ? new Date(post.postedAt).toLocaleDateString()
                  : t("fromLink")}
              </DialogDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {topicName && (
              <Badge variant="light" color="primary" size="sm">
                {topicName}
              </Badge>
            )}
            <Badge variant="light" color="gray" size="sm">
              {sourceLabel(post.source, t("fromLink"), t("fromFeed"))}
            </Badge>
          </div>
          {post.text && post.imageUrls.length > 0 && (
            <p className="custom-scrollbar max-h-40 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-line text-gray-700 dark:text-gray-200">
              {cleanCardText(post.text)}
            </p>
          )}
        </div>

        {/* The numbers and the buttons */}
        <div className="flex flex-col gap-3 border-b border-gray-100 p-5 dark:border-white/5">
          <VideoFitBadge post={post} detail />
          <div className="flex items-center justify-between gap-3">
            <PostStats post={post} />
            {/* Read the post again from Threads: its numbers, pictures and comments as they are now */}
            <Button
              size="xs"
              variant="outline"
              disabled={readingComments}
              onClick={onReadComments}
              title={t("updateHint", {
                time: new Date(post.crawledAt).toLocaleString(),
              })}
            >
              {readingComments && <Spinner />}
              {readingComments ? t("updating") : t("update")}
            </Button>
          </div>
          <Button onClick={onMakeVideo} className="w-full">
            <PlayIcon />
            {t("makeVideo")}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onToggleSaved}
              aria-pressed={post.saved === true}
              className={
                post.saved ? "text-amber-600 dark:text-amber-400" : undefined
              }
            >
              {post.saved ? <StarFilledIcon /> : <StarIcon />}
              {post.saved ? t("unsave") : t("save")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={post.url} target="_blank" rel="noreferrer" />}
            >
              <LinkIcon />
              {t("open")}
            </Button>
          </div>
        </div>

        {/* The comments, the most hearted first, each thread with its answers */}
        <section className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {post.commentsCrawledAt
                ? t("comments", { count })
                : t("commentsTitle")}
            </h3>
            <Button
              size="xs"
              variant="outline"
              disabled={readingComments}
              onClick={onReadComments}
            >
              {readingComments && <Spinner />}
              {readingComments ? t("updating") : t("reloadComments")}
            </Button>
          </div>

          <div className="custom-scrollbar min-h-24 flex-1 overflow-y-auto px-5 pb-5">
            {refreshError && (
              <p className="mb-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                {refreshError}
              </p>
            )}
            {post.commentsCrawledAt && count === 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("noComments")}
              </p>
            )}
            {!post.commentsCrawledAt && !readingComments && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("commentsHint")}
              </p>
            )}
            {threads.length > 0 && (
              <ul className="flex flex-col gap-3">
                {threads.map((thread) => (
                  <li
                    key={thread[0]!.url}
                    className="rounded-xl bg-gray-50 p-3.5 dark:bg-white/5"
                  >
                    {thread.map((c, i) => (
                      <CommentRow
                        key={c.url}
                        comment={c}
                        more={i < thread.length - 1}
                      />
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </aside>
    </>
  );
}
