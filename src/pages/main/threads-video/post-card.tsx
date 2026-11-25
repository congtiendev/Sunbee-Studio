import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTranslations } from "@/i18n";
import {
  ArrowLeftRightIcon,
  ChatIcon,
  LikeIcon,
  LinkIcon,
  ShareIcon,
  StarFilledIcon,
  StarIcon,
  TrashBinIcon,
} from "@/icons";
import { cn } from "@/utils";
import type { ThreadsPost } from "@shared/threads-video";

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
  className,
}: {
  username: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-semibold text-white",
        tintOf(username).avatar,
        className,
      )}
      aria-hidden="true"
    >
      {initialsOf(username)}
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
      className="inline-flex items-center gap-1 text-xs text-gray-500 tabular-nums dark:text-gray-400"
      title={`${label}: ${value.toLocaleString()}`}
    >
      {icon}
      {compact.format(value)}
    </span>
  );
}

/** The four numbers of a post, with their icons. */
export function PostStats({ post }: { post: ThreadsPost }) {
  const t = useTranslations("threadsVideo.posts");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Stat
        icon={<LikeIcon className="size-4" />}
        label={t("likes")}
        value={post.likes}
      />
      <Stat
        icon={<ChatIcon className="size-4" />}
        label={t("replies")}
        value={post.replies}
      />
      <Stat
        icon={<ArrowLeftRightIcon className="size-4" />}
        label={t("reposts")}
        value={post.reposts}
      />
      <Stat
        icon={<ShareIcon className="size-4" />}
        label={t("shares")}
        value={post.shares}
      />
    </div>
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
  const tint = tintOf(post.username);

  return (
    <Card
      className={cn(
        "group/post h-full gap-0 overflow-hidden p-0 transition-shadow hover:shadow-theme-md sm:p-0",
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
          <span className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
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
            "flex aspect-[4/3] w-full cursor-pointer items-center bg-gradient-to-br p-5 text-start",
            tint.quote,
          )}
        >
          <span className="line-clamp-6 text-base leading-relaxed font-medium break-words whitespace-pre-line text-gray-800 dark:text-gray-100">
            {post.text || "…"}
          </span>
        </button>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <Avatar username={post.username} className="size-9" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">
              @{post.username}
            </span>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              {post.postedAt
                ? new Date(post.postedAt).toLocaleDateString()
                : t("fromLink")}
              {post.source !== "link" && ` · ${t("rank", { n: post.rank })}`}
            </span>
          </div>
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
            {post.saved ? <StarFilledIcon /> : <StarIcon />}
            <span className="sr-only">
              {post.saved ? t("unsave") : t("save")}
            </span>
          </Button>
        </div>

        {topicName && (
          <Badge variant="light" color="primary" size="sm" className="w-fit">
            {topicName}
          </Badge>
        )}

        {/* With a picture the words are the caption; without one they are already the card's face. */}
        {cover && post.text && (
          <p className="line-clamp-3 text-sm break-words whitespace-pre-line text-gray-700 dark:text-gray-300">
            {post.text}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-3">
          <PostStats post={post} />
          <div className="flex items-center gap-1.5 border-t border-gray-100 pt-3 dark:border-white/5">
            <Button
              size="xs"
              variant="outline"
              className="flex-1"
              onClick={onOpen}
            >
              {t("viewDetail")}
              {post.commentsCrawledAt && (
                <span className="text-gray-400 tabular-nums">
                  · {post.comments?.length ?? 0}
                </span>
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              title={t("open")}
              nativeButton={false}
              render={<a href={post.url} target="_blank" rel="noreferrer" />}
            >
              <LinkIcon />
              <span className="sr-only">{t("open")}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              title={t("delete")}
              onClick={onDelete}
            >
              <TrashBinIcon />
              <span className="sr-only">{t("delete")}</span>
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
