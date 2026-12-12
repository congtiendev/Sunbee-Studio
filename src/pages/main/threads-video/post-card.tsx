import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTranslations } from "@/i18n";
import {
  ChatIcon,
  HeartIcon,
  StarFilledIcon,
  StarIcon,
  TrashBinIcon,
} from "@/icons";
import { cn } from "@/utils";
import { cleanCardText, type ThreadsPost } from "@shared/threads-video";
import { PlayBadge } from "./media-lightbox";
import { useState } from "react";

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

/** One colour per person, the same every time, so the cards of one author look alike. */
const TINTS = [
  {
    avatar: "from-sky-400 to-indigo-500",
    quote:
      "from-sky-50 to-indigo-50 dark:from-sky-500/10 dark:to-indigo-500/10",
  },
  {
    avatar: "from-violet-400 to-fuchsia-500",
    quote:
      "from-violet-50 to-fuchsia-50 dark:from-violet-500/10 dark:to-fuchsia-500/10",
  },
  {
    avatar: "from-orange-400 to-red-500",
    quote:
      "from-orange-50 to-red-50 dark:from-orange-500/10 dark:to-red-500/10",
  },
  {
    avatar: "from-emerald-400 to-teal-500",
    quote:
      "from-emerald-50 to-teal-50 dark:from-emerald-500/10 dark:to-teal-500/10",
  },
  {
    avatar: "from-amber-300 to-orange-400",
    quote:
      "from-amber-50 to-orange-50 dark:from-amber-500/10 dark:to-orange-500/10",
  },
  {
    avatar: "from-pink-400 to-rose-500",
    quote: "from-pink-50 to-rose-50 dark:from-pink-500/10 dark:to-rose-500/10",
  },
];

export function tintOf(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length]!;
}

/** The first letters of a @username, for its round avatar. */
export function initialsOf(username: string): string {
  const letters = username.replace(/[^\p{L}\p{N}]/gu, "");
  return (letters.slice(0, 2) || "?").toUpperCase();
}

/** What is said about where a post was found: `tag:skincare` → "#skincare", `search:trị mụn` → "trị mụn". */
export function sourceLabel(
  source: string,
  fromLink: string,
  fromFeed: string,
): string {
  if (source === "link") return fromLink;
  if (source === "feed") return fromFeed;
  if (source.startsWith("tag:")) return `#${source.slice(4)}`;
  if (source.startsWith("search:")) return source.slice(7);
  return source;
}

export function Avatar({
  username,
  src,
  className,
}: {
  username: string;
  /** The profile picture; the initials on a colour stand in until it loads, and when there is none. */
  src?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br text-xs font-semibold text-white",
        tintOf(username).avatar,
        className,
      )}
      aria-hidden="true"
    >
      {initialsOf(username)}
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-sm text-gray-500 tabular-nums dark:text-gray-400"
      title={`${label}: ${value.toLocaleString()}`}
    >
      {icon}
      {compact.format(value)}
    </span>
  );
}

/** The two numbers that count on Threads: hearts and comments. */
/**
 * Whether the post can become a video (`post.video`): "Làm video: Tốt / Được / Khó", its reasons, the style and the
 * length it suits in the tip, and (with `detail`) the AI's sentence under it.
 */
export function VideoFitBadge({
  post,
  detail = false,
}: {
  post: ThreadsPost;
  detail?: boolean;
}) {
  const t = useTranslations("threadsVideo.posts.videoFit");
  const fit = post.video;
  if (!fit) return null;
  const tip = [
    ...fit.reasons,
    t("suggest", {
      style: t(`styles.${fit.style}`),
      seconds: fit.suggestedLength,
    }),
    ...(fit.ai ? [t("ai", { fun: fit.ai.fun, hook: fit.ai.hook })] : []),
  ].join("\n");
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span
        title={tip}
        className={cn(
          "inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
          fit.level === "good"
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
            : fit.level === "ok"
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : "bg-gray-500/15 text-gray-600 dark:text-gray-400",
        )}
      >
        {t(`levels.${fit.level}`)}
        {fit.ai && <span aria-hidden>· AI</span>}
      </span>
      {detail && (
        <span className="text-xs leading-snug text-gray-600 dark:text-gray-400">
          {fit.ai?.reason ?? fit.reasons.join(" · ")}
          {" · "}
          {t("suggest", {
            style: t(`styles.${fit.style}`),
            seconds: fit.suggestedLength,
          })}
        </span>
      )}
    </span>
  );
}

export function PostStats({ post }: { post: ThreadsPost }) {
  const t = useTranslations("threadsVideo.posts");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Stat
        icon={<HeartIcon className="size-[18px]" />}
        label={t("likes")}
        value={post.likes}
      />
      <Stat
        icon={<ChatIcon className="size-[18px]" />}
        label={t("replies")}
        value={post.replies}
      />
    </div>
  );
}

/** Laid over the bottom of a card's picture: who wrote the post and when, and (top left) the topic it is filed under. */
function PictureInfo({
  post,
  topicName,
}: {
  post: ThreadsPost;
  topicName?: string;
}) {
  const t = useTranslations("threadsVideo.posts");
  return (
    <>
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
      {topicName && (
        <span className="absolute start-2 top-2 max-w-[70%] truncate rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
          {topicName}
        </span>
      )}
      <span className="absolute inset-x-3 bottom-2.5 flex items-center gap-2.5 text-start">
        <Avatar
          username={post.username}
          src={post.avatarUrl}
          className="size-8 ring-2 ring-white/70"
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-white drop-shadow">
            @{post.username}
          </span>
          <span className="truncate text-xs text-white/75">
            {post.postedAt
              ? new Date(post.postedAt).toLocaleDateString()
              : t("fromLink")}
            {post.source !== "link" && ` · ${t("rank", { n: post.rank })}`}
          </span>
        </span>
      </span>
    </>
  );
}

/**
 * A post as a card in the grid: a picture (or the words themselves, big, when there is none), who wrote it, a few
 * lines, the numbers, and the buttons. The full text, every picture and the comments open in the detail window.
 */
export function PostCard({
  post,
  topicName,
  onOpen,
  onToggleSaved,
  onDelete,
}: {
  post: ThreadsPost;
  /** The topic the post is filed under (shown when the list mixes topics). */
  topicName?: string;
  onOpen: () => void;
  onToggleSaved: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("threadsVideo.posts");
  const cover = post.imageUrls[0];
  /** The words without the page's labels and the photo counter ("1", "/", "2") that a read leaves among them. */
  const words = cleanCardText(post.text);
  const tint = tintOf(post.username);

  return (
    <Card
      // A click anywhere on the card opens the post; its own buttons and links (save, open, delete) do their own thing.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, a")) return;
        onOpen();
      }}
      className={cn(
        "group/post h-full cursor-pointer gap-0 overflow-hidden p-0 transition-shadow hover:shadow-theme-md sm:p-0",
        post.saved && "ring-2 ring-amber-300/70 dark:ring-amber-400/40",
      )}
    >
      {/* The picture of the post, or its words as a quote when it has none. */}
      {cover ? (
        <button
          type="button"
          onClick={onOpen}
          title={t("viewDetail")}
          className="relative block aspect-[4/3] w-full cursor-pointer overflow-hidden bg-gray-100 dark:bg-white/5"
        >
          <img
            src={cover}
            alt={t("imageOf", { n: 1, user: post.username })}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-full object-cover transition-transform duration-300 group-hover/post:scale-105"
          />
          {post.media?.[0]?.kind === "video" && (
            <PlayBadge className="bg-transparent" />
          )}
          <PictureInfo post={post} topicName={topicName} />
          {post.imageUrls.length > 1 && (
            <span className="absolute end-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
              +{post.imageUrls.length - 1}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          title={t("viewDetail")}
          className={cn(
            "relative flex aspect-[4/3] w-full cursor-pointer items-center overflow-hidden bg-gradient-to-br p-5 pt-9 pb-16 text-start",
            tint.quote,
          )}
        >
          <span className="line-clamp-5 text-base leading-relaxed font-medium break-words whitespace-pre-line text-gray-800 dark:text-gray-100">
            {words || "…"}
          </span>
          <PictureInfo post={post} topicName={topicName} />
        </button>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* With a picture the words are the caption; without one they are already the card's face. */}
        {cover && words && (
          <p className="line-clamp-3 text-sm break-words whitespace-pre-line text-gray-700 dark:text-gray-300">
            {words}
          </p>
        )}

        <VideoFitBadge post={post} />
        <div className="mt-auto flex items-center justify-between gap-2">
          <PostStats post={post} />
          <div className="flex items-center gap-1.5">
            <span className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-xs"
                title={post.saved ? t("unsave") : t("save")}
                aria-pressed={post.saved === true}
                onClick={onToggleSaved}
                className={
                  post.saved
                    ? "text-amber-500 hover:text-amber-600 dark:text-amber-400"
                    : undefined
                }
              >
                {post.saved ? (
                  <StarFilledIcon className="size-[18px]" />
                ) : (
                  <StarIcon className="size-[18px]" />
                )}
                <span className="sr-only">
                  {post.saved ? t("unsave") : t("save")}
                </span>
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title={t("delete")}
                onClick={onDelete}
              >
                <TrashBinIcon className="size-[18px]" />
                <span className="sr-only">{t("delete")}</span>
              </Button>
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
