import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, LinkIcon, StarFilledIcon, StarIcon } from "@/icons";
import type { ThreadsPost } from "@shared/threads-video";
import { useState } from "react";
import { Avatar, PostStats, sourceLabel } from "./post-card";

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });
const SHOWN_COMMENTS = 6;

/** The window of one post: all its words and pictures, its numbers, and its comments once they are read. */
export function PostDetailDialog({
  post,
  topicName,
  readingComments,
  onClose,
  onReadComments,
  onToggleSaved,
}: {
  /** The post to show; null = closed. */
  post: ThreadsPost | null;
  topicName?: string;
  readingComments: boolean;
  onClose: () => void;
  onReadComments: () => void;
  onToggleSaved: () => void;
}) {
  return (
    <Dialog open={post !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 overflow-y-auto sm:max-w-3xl">
        {/* Keyed by the post, so the picture opened and the comments shown start over for the next one. */}
        {post && (
          <Detail
            key={post.id}
            post={post}
            topicName={topicName}
            readingComments={readingComments}
            onReadComments={onReadComments}
            onToggleSaved={onToggleSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Detail({
  post,
  topicName,
  readingComments,
  onReadComments,
  onToggleSaved,
}: {
  post: ThreadsPost;
  topicName?: string;
  readingComments: boolean;
  onReadComments: () => void;
  onToggleSaved: () => void;
}) {
  const t = useTranslations("threadsVideo.posts");
  /** A picture opened large inside the window (the post itself is hidden meanwhile). */
  const [viewing, setViewing] = useState<string | null>(null);
  const [allComments, setAllComments] = useState(false);

  const byLikes = [...(post.comments ?? [])].sort((a, b) => b.likes - a.likes);
  const shown = allComments ? byLikes : byLikes.slice(0, SHOWN_COMMENTS);

  if (viewing) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>@{post.username}</DialogTitle>
        </DialogHeader>
        <img
          src={viewing}
          alt=""
          referrerPolicy="no-referrer"
          className="max-h-[68vh] w-full rounded-lg bg-black/5 object-contain dark:bg-white/5"
        />
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => setViewing(null)}
        >
          <ArrowLeftIcon />
          {t("backToPost")}
        </Button>
      </>
    );
  }

  return (
    <>
      <DialogHeader className="pe-10">
        <DialogTitle className="flex flex-wrap items-center gap-3">
          <Avatar username={post.username} className="size-10" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate">@{post.username}</span>
            <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
              {post.postedAt
                ? new Date(post.postedAt).toLocaleDateString()
                : t("fromLink")}
            </span>
          </span>
          {topicName && (
            <Badge variant="light" color="primary" size="sm">
              {topicName}
            </Badge>
          )}
          <Badge variant="light" color="gray" size="sm">
            {sourceLabel(post.source, t("fromLink"), t("fromFeed"))}
          </Badge>
        </DialogTitle>
      </DialogHeader>

      {post.text && (
        <p className="text-sm leading-relaxed break-words whitespace-pre-line text-gray-700 dark:text-gray-200">
          {post.text}
        </p>
      )}

      {post.imageUrls.length > 0 && (
        <div
          className={
            post.imageUrls.length === 1
              ? "grid grid-cols-1"
              : "grid grid-cols-2 gap-2"
          }
        >
          {post.imageUrls.map((src, n) => (
            <button
              key={src}
              type="button"
              onClick={() => setViewing(src)}
              title={t("viewImage")}
              className="cursor-zoom-in overflow-hidden rounded-lg bg-gray-100 ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10"
            >
              <img
                src={src}
                alt={t("imageOf", { n: n + 1, user: post.username })}
                loading="lazy"
                referrerPolicy="no-referrer"
                className={
                  post.imageUrls.length === 1
                    ? "max-h-[28rem] w-full object-cover"
                    : "aspect-square w-full object-cover"
                }
              />
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-gray-100 py-3 dark:border-white/5">
        <PostStats post={post} />
        <div className="flex items-center gap-2">
          <Button
            size="xs"
            variant="outline"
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
            size="xs"
            variant="outline"
            nativeButton={false}
            render={<a href={post.url} target="_blank" rel="noreferrer" />}
          >
            <LinkIcon />
            {t("open")}
          </Button>
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="xs" disabled={readingComments} onClick={onReadComments}>
            {readingComments && <Spinner />}
            {readingComments
              ? t("readingComments")
              : post.commentsCrawledAt
                ? t("reloadComments")
                : t("readComments")}
          </Button>
          {post.commentsCrawledAt && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {t("comments", { count: byLikes.length })}
            </span>
          )}
        </div>

        {post.commentsCrawledAt && byLikes.length === 0 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("noComments")}
          </p>
        )}
        {shown.length > 0 && (
          <ul className="flex flex-col gap-3">
            {shown.map((c) => (
              <li
                key={c.url}
                className="flex gap-2.5 rounded-xl bg-gray-50 p-3 dark:bg-white/5"
              >
                <Avatar username={c.username} className="size-8" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span className="font-medium text-gray-700 dark:text-gray-200">
                      @{c.username}
                    </span>
                    {c.isAuthor && (
                      <Badge variant="light" color="primary" size="sm">
                        {t("author")}
                      </Badge>
                    )}
                    <span className="tabular-nums">
                      {t("likes")} {compact.format(c.likes)}
                    </span>
                  </div>
                  <p className="text-sm break-words whitespace-pre-line text-gray-700 dark:text-gray-300">
                    {c.text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {byLikes.length > SHOWN_COMMENTS && (
          <button
            type="button"
            className="w-fit text-xs font-medium text-brand-500 hover:underline dark:text-brand-400"
            onClick={() => setAllComments((v) => !v)}
          >
            {allComments ? t("showLess") : t("showMore")}
          </button>
        )}
      </section>
    </>
  );
}
