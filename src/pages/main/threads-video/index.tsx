import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  THREADS_LOAD_STEP,
  THREADS_PAGE_SIZE,
  type ThreadsAutoSettings,
  type ThreadsConnection,
  type ThreadsCounts,
  type ThreadsLoadStatus,
  type ThreadsPost,
  type ThreadsPostSort,
  type ThreadsTopic,
  type ThreadsTopicInput,
} from "@shared/threads-video";
import { useCallback, useEffect, useState } from "react";
import { AccountBar, LoginGate } from "./connection-card";
import { PaginationBar } from "./pagination-bar";
import { PostCard } from "./post-card";
import { PostDetailDialog } from "./post-detail-dialog";
import { TopicDialog } from "./topic-dialog";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** The lists that are not one topic. Anything else in `selected` is a topic's id. */
const ALL = "all";
const SAVED = "saved";
const UNSORTED = "unsorted";

const NO_JOB: ThreadsLoadStatus = { running: false, done: 0, total: 0 };
const NO_COUNTS: ThreadsCounts = { total: 0, saved: 0, unsorted: 0 };
const AUTO_HOURS = [3, 6, 12, 24];
const JOB_POLL_MS = 2000;

/** One entry of the list on the left: a list or a topic, with how many posts it holds. */
function ListEntry({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-start text-sm font-medium transition-colors",
        active
          ? "border-brand-300 bg-brand-50 text-brand-600 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300"
          : "border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5",
      )}
    >
      <span className="truncate">{label}</span>
      <span className="text-xs tabular-nums opacity-70">{count}</span>
    </button>
  );
}

/**
 * "Threads → Video": the Threads sign-in first, then the viral posts. The posts are filed under topics (the ones the
 * user typed and the ones the app found in Threads' own topic tags); "Tải thêm" reads 20 more new posts, and a star
 * keeps a post. Making a video from a post comes in a later step.
 */
export default function ThreadsVideoPage() {
  const t = useTranslations("threadsVideo");
  const tNav = useTranslations("sidebar.items");

  const [connection, setConnection] = useState<ThreadsConnection | null>(null);
  const [topics, setTopics] = useState<ThreadsTopic[]>([]);
  const [counts, setCounts] = useState<ThreadsCounts>(NO_COUNTS);
  const [posts, setPosts] = useState<ThreadsPost[]>([]);
  /** The page of the list shown (from 1), and how many posts the list holds in all. */
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  /** The post whose detail window is open. */
  const [detailId, setDetailId] = useState<string | null>(null);
  const [auto, setAuto] = useState<ThreadsAutoSettings | null>(null);
  /** ALL, SAVED, UNSORTED, or a topic's id. */
  const [selected, setSelected] = useState<string>(ALL);
  const [sort, setSort] = useState<ThreadsPostSort>("engagement");
  const [job, setJob] = useState<ThreadsLoadStatus>(NO_JOB);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Bumped to read the list of posts again after something changed it. */
  const [version, setVersion] = useState(0);

  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [topicDialog, setTopicDialog] = useState<{
    open: boolean;
    topic?: ThreadsTopic;
  }>({ open: false });
  const [deleteTopic, setDeleteTopic] = useState<ThreadsTopic | null>(null);

  const refreshLists = useCallback(async () => {
    const [list, count] = await Promise.all([
      apiClient.threadsVideo.topics.list(),
      apiClient.threadsVideo.counts(),
    ]);
    setTopics(list);
    setCounts(count);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    Promise.all([
      apiClient.threadsVideo.connection.get(),
      apiClient.threadsVideo.topics.list(),
      apiClient.threadsVideo.counts(),
      apiClient.threadsVideo.load.status(),
      apiClient.threadsVideo.auto.get(),
    ])
      .then(([conn, list, count, status, settings]) => {
        setConnection(conn);
        setTopics(list);
        setCounts(count);
        setJob(status);
        setAuto(settings);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  // The posts of the list or topic that is open.
  useEffect(() => {
    let cancelled = false;
    const filter =
      selected === ALL
        ? {}
        : selected === SAVED
          ? { savedOnly: true }
          : selected === UNSORTED
            ? { topicId: "" }
            : { topicId: selected };
    apiClient.threadsVideo.posts
      .list({ ...filter, sort, page, pageSize: THREADS_PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        setPosts(res.items);
        setTotal(res.total);
        // A page past the end (posts were deleted) comes back as the last one.
        if (res.page !== page) setPage(res.page);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selected, sort, page, version]);

  // While a load runs, ask how far it is; when it ends, say what it did and show the new posts.
  const finishJob = useCallback(
    (done: ThreadsLoadStatus) => {
      if (done.error) setError(done.error);
      else if (done.result) {
        setNotice(
          done.result.postsAdded > 0
            ? t("posts.loadDone", {
                added: done.result.postsAdded,
                topics: done.result.topicsAdded,
                unsorted: done.result.unsorted,
              })
            : t("posts.loadNone"),
        );
      }
      void refreshLists().catch(() => undefined);
    },
    [t, refreshLists],
  );
  useEffect(() => {
    if (!job.running) return;
    const timer = setInterval(() => {
      apiClient.threadsVideo.load.status().then(
        (next) => {
          setJob(next);
          if (!next.running) finishJob(next);
        },
        () => undefined,
      );
    }, JOB_POLL_MS);
    return () => clearInterval(timer);
  }, [job.running, finishJob]);

  const handleConnection = useCallback(
    (next: ThreadsConnection) => setConnection(next),
    [],
  );

  const isTopic = ![ALL, SAVED, UNSORTED].includes(selected);
  const busy = connection?.busy === true || job.running;
  const topicName = (post: ThreadsPost) =>
    selected === ALL || selected === SAVED || selected === UNSORTED
      ? topics.find((x) => x.id === post.topicId)?.name
      : undefined;

  const select = (id: string) => {
    setSelected(id);
    setPage(1);
  };
  const chooseSort = (key: ThreadsPostSort) => {
    setSort(key);
    setPage(1);
  };
  const detail = posts.find((p) => p.id === detailId) ?? null;

  const saveTopic = async (input: ThreadsTopicInput) => {
    if (topicDialog.topic) {
      await apiClient.threadsVideo.topics.update(topicDialog.topic.id, input);
    } else {
      const created = await apiClient.threadsVideo.topics.create(input);
      select(created.id);
    }
    await refreshLists();
  };

  const loadMore = async () => {
    setError(null);
    setNotice(null);
    try {
      setJob(
        await apiClient.threadsVideo.load.start(isTopic ? selected : undefined),
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const toggleSaved = async (post: ThreadsPost) => {
    try {
      const updated = await apiClient.threadsVideo.posts.setSaved(
        post.id,
        !post.saved,
      );
      setPosts((list) =>
        selected === SAVED && !updated.saved
          ? list.filter((p) => p.id !== updated.id)
          : list.map((p) => (p.id === updated.id ? updated : p)),
      );
      setCounts(await apiClient.threadsVideo.counts());
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const readComments = async (post: ThreadsPost) => {
    setCommentsFor(post.id);
    setError(null);
    try {
      const updated = await apiClient.threadsVideo.posts.comments(post.id);
      setPosts((list) => list.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCommentsFor(null);
    }
  };

  const importLink = async () => {
    const url = importUrl.trim();
    if (!url || importing) return;
    setImporting(true);
    setError(null);
    try {
      await apiClient.threadsVideo.posts.importLink({ url });
      setImportUrl("");
      select(UNSORTED);
      chooseSort("recent");
      await refreshLists();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const removePost = async (post: ThreadsPost) => {
    try {
      await apiClient.threadsVideo.posts.remove(post.id);
      setPosts((list) => list.filter((p) => p.id !== post.id));
      await refreshLists();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const updateAuto = async (
    patch: Partial<Pick<ThreadsAutoSettings, "enabled" | "intervalHours">>,
  ) => {
    try {
      setAuto(await apiClient.threadsVideo.auto.update(patch));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <PageMeta
        title={tNav("threadsVideo")}
        description={t("pageDescription")}
      />
      <PageBreadcrumb pageTitle={t("pageTitle")} />

      <div className="flex flex-col gap-5">
        {connection === null ? (
          <Skeleton className="mx-auto h-96 w-full max-w-xl rounded-2xl" />
        ) : connection.loggedIn ? (
          <AccountBar connection={connection} onChange={handleConnection} />
        ) : (
          <LoginGate connection={connection} onChange={handleConnection} />
        )}

        {error && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-lg bg-brand-50 p-3 text-sm text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
            {notice}
          </p>
        )}

        {/* The topics and posts need the Threads sign-in: before it, only the sign-in screen above shows. */}
        {connection?.loggedIn && (
          <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
            {/* Topics: stays in view while the posts scroll (below the page header), and scrolls by itself when longer. */}
            <section className="flex custom-scrollbar flex-col gap-3 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:pe-1">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
                  {t("topics.title")}
                </h2>
                <Button
                  size="xs"
                  onClick={() => setTopicDialog({ open: true })}
                >
                  <PlusIcon />
                  {t("topics.add")}
                </Button>
              </div>

              <ListEntry
                active={selected === ALL}
                onClick={() => select(ALL)}
                label={t("topics.all")}
                count={counts.total}
              />
              <ListEntry
                active={selected === SAVED}
                onClick={() => select(SAVED)}
                label={t("topics.saved")}
                count={counts.saved}
              />
              <ListEntry
                active={selected === UNSORTED}
                onClick={() => select(UNSORTED)}
                label={t("topics.unsorted")}
                count={counts.unsorted}
              />

              {loading ? (
                <Skeleton className="h-28 w-full rounded-2xl" />
              ) : topics.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t("topics.empty")}
                </p>
              ) : (
                topics.map((topic) => (
                  <Card
                    key={topic.id}
                    size="sm"
                    onClick={() => select(topic.id)}
                    aria-current={selected === topic.id}
                    className={cn(
                      "cursor-pointer gap-2 transition-colors hover:border-brand-300 dark:hover:border-brand-500/40",
                      selected === topic.id &&
                        "ring-2 ring-brand-300 dark:ring-brand-500/40",
                    )}
                  >
                    <button
                      type="button"
                      className="flex flex-col gap-1 text-start"
                      onClick={() => select(topic.id)}
                    >
                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                        {topic.name}
                        {topic.auto && (
                          <Badge variant="light" color="info" size="sm">
                            {t("topics.autoBadge")}
                          </Badge>
                        )}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {t("topics.posts", { count: topic.postCount })} ·{" "}
                        {topic.lastCrawledAt
                          ? t("topics.lastRead", {
                              time: new Date(
                                topic.lastCrawledAt,
                              ).toLocaleString(),
                            })
                          : t("topics.never")}
                      </span>
                    </button>
                    {!topic.auto && (
                      <div className="flex flex-wrap gap-1.5">
                        {topic.tags.map((tag) => (
                          <Badge
                            key={`t-${tag}`}
                            variant="light"
                            color="primary"
                            size="sm"
                          >
                            #{tag}
                          </Badge>
                        ))}
                        {topic.keywords.map((word) => (
                          <Badge
                            key={`k-${word}`}
                            variant="light"
                            color="gray"
                            size="sm"
                          >
                            {word}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title={t("topics.edit")}
                        disabled={busy}
                        onClick={() => setTopicDialog({ open: true, topic })}
                      >
                        <PencilIcon />
                        <span className="sr-only">{t("topics.edit")}</span>
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title={t("topics.delete")}
                        disabled={busy}
                        onClick={() => setDeleteTopic(topic)}
                      >
                        <TrashBinIcon />
                        <span className="sr-only">{t("topics.delete")}</span>
                      </Button>
                    </div>
                  </Card>
                ))
              )}

              {/* The automatic refresh */}
              <Card size="sm" className="gap-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    {t("auto.title")}
                  </h3>
                  <Switch
                    size="sm"
                    checked={auto?.enabled ?? false}
                    disabled={auto === null}
                    onCheckedChange={(enabled) => void updateAuto({ enabled })}
                    aria-label={t("auto.title")}
                  />
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("auto.hint")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {AUTO_HOURS.map((hours) => (
                    <Button
                      key={hours}
                      size="xs"
                      variant={
                        auto?.intervalHours === hours ? "default" : "outline"
                      }
                      disabled={auto === null}
                      onClick={() => void updateAuto({ intervalHours: hours })}
                    >
                      {t("auto.every", { hours })}
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  {auto?.lastRunAt
                    ? t("auto.lastRun", {
                        time: new Date(auto.lastRunAt).toLocaleString(),
                      })
                    : t("auto.never")}
                </p>
              </Card>
            </section>

            {/* Posts */}
            <section className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="me-auto text-base font-semibold text-gray-800 dark:text-white/90">
                  {t("posts.title")}
                  <span className="ms-2 text-sm font-normal text-gray-400 tabular-nums dark:text-gray-500">
                    {total}
                  </span>
                </h2>
                {(["engagement", "recent"] as const).map((key) => (
                  <Button
                    key={key}
                    size="xs"
                    variant={sort === key ? "default" : "outline"}
                    onClick={() => chooseSort(key)}
                  >
                    {key === "engagement"
                      ? t("posts.sortEngagement")
                      : t("posts.sortRecent")}
                  </Button>
                ))}
              </div>

              {selected !== SAVED && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    disabled={busy}
                    onClick={() => void loadMore()}
                    title={
                      isTopic
                        ? t("posts.loadMoreTopicHint")
                        : t("posts.loadMoreFeedHint")
                    }
                  >
                    {job.running && <Spinner />}
                    {t("posts.loadMore", { count: THREADS_LOAD_STEP })}
                  </Button>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {job.running
                      ? job.total > 1
                        ? t("posts.loadProgress", {
                            step: job.step ?? "",
                            done: job.done,
                            total: job.total,
                          })
                        : (job.step ?? "")
                      : isTopic
                        ? t("posts.loadMoreTopicHint")
                        : t("posts.loadMoreFeedHint")}
                  </span>
                </div>
              )}

              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void importLink();
                }}
              >
                <Input
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder={t("posts.importPlaceholder")}
                  aria-label={t("posts.import")}
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={importing || busy || importUrl.trim().length === 0}
                >
                  {importing && <Spinner />}
                  {importing ? t("posts.importing") : t("posts.import")}
                </Button>
              </form>

              {posts.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {selected === SAVED
                    ? t("posts.savedEmpty")
                    : t("posts.empty")}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4">
                    {posts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        topicName={topicName(post)}
                        onOpen={() => setDetailId(post.id)}
                        onToggleSaved={() => void toggleSaved(post)}
                        onDelete={() => void removePost(post)}
                      />
                    ))}
                  </div>
                  <PaginationBar
                    page={page}
                    pageSize={THREADS_PAGE_SIZE}
                    total={total}
                    onPage={(next) => {
                      setPage(next);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                </>
              )}
            </section>
          </div>
        )}
      </div>

      <PostDetailDialog
        post={detail}
        topicName={detail ? topicName(detail) : undefined}
        readingComments={detail !== null && commentsFor === detail.id}
        onClose={() => setDetailId(null)}
        onReadComments={() => detail && void readComments(detail)}
        onToggleSaved={() => detail && void toggleSaved(detail)}
      />
      <TopicDialog
        open={topicDialog.open}
        onOpenChange={(open) => setTopicDialog((s) => ({ ...s, open }))}
        topic={topicDialog.topic}
        onSubmit={saveTopic}
      />
      <ConfirmDialog
        open={deleteTopic !== null}
        onOpenChange={(open) => !open && setDeleteTopic(null)}
        title={t("topics.deleteTitle")}
        description={t("topics.deleteDescription")}
        confirmLabel={t("topics.delete")}
        onConfirm={async () => {
          if (!deleteTopic) return;
          await apiClient.threadsVideo.topics.remove(deleteTopic.id);
          if (selected === deleteTopic.id) select(ALL);
          await refreshLists();
        }}
      />
    </>
  );
}
