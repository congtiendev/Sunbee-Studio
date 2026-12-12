import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { paths, threadsVideoMakeUrl } from "@/lib/paths";
import {
  BarButton,
  EdInput,
} from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { cn, slugOf } from "@/utils";
import {
  THREADS_LOAD_STEP,
  THREADS_PAGE_SIZE,
  type ThreadsAutoSettings,
  type ThreadsConnection,
  type ThreadsCounts,
  type ThreadsLoadStatus,
  type ThreadsPost,
  THREADS_LIKES_STEPS,
  THREADS_POST_SORTS,
  type ThreadsPostSort,
  type ThreadsRefreshStatus,
  type ThreadsTopic,
  type ThreadsTopicInput,
} from "@shared/threads-video";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router";
import { LoginGate } from "./connection-card";
import { WORKSPACE } from "./make/cards-shared";
import { PaginationBar } from "./pagination-bar";
import { PostCard } from "./post-card";
import { PostDetailDialog } from "./post-detail-dialog";
import { TopicDialog } from "./topic-dialog";
import { BuiltVideos } from "./built-videos";
import { ALL, BUILT, SAVED, TopicsSidebar, UNSORTED } from "./topics-sidebar";

/** The lists that are not a topic, named as such in the address. */
const LISTS = [ALL, SAVED, UNSORTED, BUILT];
/** The list in the address is a topic not known yet (the topics are still loading). */
const PENDING = "";

/** A topic's name for the address. */
const topicSlug = (name: string) => slugOf(name, "chu-de");

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

const NO_JOB: ThreadsLoadStatus = { running: false, done: 0, total: 0 };
const NO_REFRESH: ThreadsRefreshStatus = {
  running: false,
  done: 0,
  total: 0,
  failed: 0,
};
const NO_COUNTS: ThreadsCounts = { total: 0, saved: 0, unsorted: 0, built: 0 };
const JOB_POLL_MS = 2000;
/** The workspace never gets shorter than this. */
const MIN_WORKSPACE_PX = 480;

/**
 * "Threads → Video": the Threads sign-in first, then the viral posts. The posts are filed under topics (the ones the
 * user typed and the ones the app found in Threads' own topic tags); "Tải thêm" reads 20 more new posts, and a star
 * keeps a post. Making a video from a post comes in a later step.
 */
export default function ThreadsVideoPage() {
  const t = useTranslations("threadsVideo");
  const tNav = useTranslations("sidebar.items");
  const navigate = useNavigate();

  const [connection, setConnection] = useState<ThreadsConnection | null>(null);
  const [topics, setTopics] = useState<ThreadsTopic[]>([]);
  const [counts, setCounts] = useState<ThreadsCounts>(NO_COUNTS);
  const [posts, setPosts] = useState<ThreadsPost[]>([]);
  /**
   * The list shown (ALL, SAVED, UNSORTED, BUILT or a topic's id), its order and page live in the address
   * (`?list=…&sort=…&page=…`), so a reload keeps them and Back returns to the list before.
   */
  const [query, setQuery] = useSearchParams();
  const listParam = query.get("list") || ALL;
  // Newest posted first unless chosen otherwise (1/12/2026); the least hearts a post may have (`?min=`), 1K by default.
  const sort: ThreadsPostSort = THREADS_POST_SORTS.includes(
    query.get("sort") as ThreadsPostSort,
  )
    ? (query.get("sort") as ThreadsPostSort)
    : "recent";
  const minLikes = THREADS_LIKES_STEPS.includes(
    Number(query.get("min")) as (typeof THREADS_LIKES_STEPS)[number],
  )
    ? Number(query.get("min"))
    : THREADS_LIKES_STEPS[0];
  // Only the posts that can become a video (`?video=1`).
  const videoOnly = query.get("video") === "1";
  /** The page of the list shown (from 1), and how many posts the list holds in all. */
  const page = Math.max(1, Math.floor(Number(query.get("page"))) || 1);
  /** Changes the list, order or page in the address (a new history entry unless `replace`); defaults are left out. */
  const goTo = useCallback(
    (
      patch: {
        list?: string;
        sort?: ThreadsPostSort;
        page?: number;
        min?: number;
        video?: boolean;
      },
      replace = false,
    ) =>
      setQuery(
        (prev) => {
          const next = new URLSearchParams(prev);
          const put = (
            key: string,
            value: string | undefined,
            fallback: string,
          ) => {
            if (value === undefined) return;
            if (value === fallback) next.delete(key);
            else next.set(key, value);
          };
          put("list", patch.list, ALL);
          put("sort", patch.sort, "recent");
          put(
            "video",
            patch.video === undefined ? undefined : patch.video ? "1" : "0",
            "0",
          );
          put(
            "min",
            patch.min === undefined ? undefined : String(patch.min),
            String(THREADS_LIKES_STEPS[0]),
          );
          put(
            "page",
            patch.page === undefined ? undefined : String(patch.page),
            "1",
          );
          return next;
        },
        { replace },
      ),
    [setQuery],
  );
  const setPage = (next: number) => goTo({ page: next });
  const [total, setTotal] = useState(0);
  /** The post whose detail window is open. */
  const [detailId, setDetailId] = useState<string | null>(null);
  const [auto, setAuto] = useState<ThreadsAutoSettings | null>(null);
  const [job, setJob] = useState<ThreadsLoadStatus>(NO_JOB);
  /** The run that reads the posts without a video again. */
  const [refresh, setRefresh] = useState<ThreadsRefreshStatus>(NO_REFRESH);
  const [loading, setLoading] = useState(true);
  /** Each topic's name in the address (its slug, made unique by the start of its id when two names give one). */
  const topicSlugs = useMemo(() => {
    const many = new Map<string, number>();
    for (const topic of topics) {
      const slug = topicSlug(topic.name);
      many.set(slug, (many.get(slug) ?? 0) + 1);
    }
    return new Map(
      topics.map((topic) => {
        const slug = topicSlug(topic.name);
        return [
          topic.id,
          (many.get(slug) ?? 0) > 1 || LISTS.includes(slug)
            ? `${slug}-${topic.id.slice(0, 6)}`
            : slug,
        ];
      }),
    );
  }, [topics]);
  /**
   * ALL, SAVED, UNSORTED, BUILT or a topic's id, from the address (a topic by its slug, or its id in an older link);
   * PENDING until the topics are in, ALL for a topic that is gone.
   */
  const selected = LISTS.includes(listParam)
    ? listParam
    : ([...topicSlugs].find(([, slug]) => slug === listParam)?.[0] ??
      (topics.some((topic) => topic.id === listParam)
        ? listParam
        : loading
          ? PENDING
          : ALL));
  // A topic named by its id (an older link, one just made or renamed) gets its slug in the address.
  useEffect(() => {
    const slug = topicSlugs.get(selected);
    if (slug && slug !== listParam) goTo({ list: slug }, true);
  }, [selected, listParam, topicSlugs, goTo]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Bumped to read the list of posts again after something changed it. */
  const [version, setVersion] = useState(0);
  /** The scrolling list of posts, taken back to its top when the page changes. */
  const scroller = useRef<HTMLDivElement>(null);
  /** The workspace takes the rest of the window exactly, so the page itself never scrolls (the lists inside do). */
  const workspace = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<number | null>(null);
  const loggedIn = connection?.loggedIn === true;
  useLayoutEffect(() => {
    const el = workspace.current;
    if (!el) return;
    // The page itself never scrolls here (wide windows): it is locked at the top while the page is open, and the
    // workspace fills the window from where it starts down to the layout's bottom padding.
    const measure = () => {
      const root = document.documentElement;
      if (window.innerWidth < 1024) {
        root.style.overflow = "";
        return setFill(null);
      }
      root.style.overflow = "hidden";
      window.scrollTo(0, 0);
      const below =
        parseFloat(getComputedStyle(el.parentElement!).paddingBottom) || 0;
      setFill(
        Math.max(
          MIN_WORKSPACE_PX,
          Math.floor(
            window.innerHeight - el.getBoundingClientRect().top - below,
          ),
        ),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    // Notices and banners above it come and go: measure again when the page's size changes.
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      watch.disconnect();
      document.documentElement.style.overflow = "";
    };
  }, [loggedIn]);

  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  /** Why the post in the window could not be read again (the browser was busy, or the post is gone). */
  const [detailError, setDetailError] = useState<string | null>(null);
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
      apiClient.threadsVideo.refreshOld.status(),
    ])
      .then(([conn, list, count, status, settings, refreshing]) => {
        setRefresh(refreshing);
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
    if (selected === BUILT || selected === PENDING) return;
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
      .list({
        ...filter,
        sort,
        page,
        pageSize: THREADS_PAGE_SIZE,
        minLikes,
        videoOnly,
      })
      .then((res) => {
        if (cancelled) return;
        setPosts(res.items);
        setTotal(res.total);
        // A page past the end (posts were deleted) comes back as the last one.
        if (res.page !== page) goTo({ page: res.page }, true);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selected, sort, page, version, minLikes, videoOnly]);

  // While a load runs, ask how far it is; when it ends, say what it did and show the new posts.
  const finishJob = useCallback(
    (done: ThreadsLoadStatus) => {
      if (done.error) setError(done.error);
      else if (done.result) {
        const crawl = done.result.crawl;
        setNotice(
          // Fewer than wanted: what was seen and why it stopped (2/12/2026, the user: "why did it stop short of 20?").
          crawl && crawl.stop !== "full"
            ? t("posts.loadShort", {
                wanted: crawl.wanted,
                added: done.result.postsAdded,
                seen: crawl.seen,
                lowLikes: crawl.lowLikes,
                known: crawl.known,
                otherTag: crawl.otherTag,
                notVideo: crawl.notVideo ?? 0,
                stop: crawl.stop,
                scrolls: crawl.scrolls,
              })
            : done.result.postsAdded > 0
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

  // While the old posts are read again, ask how far it is; when it ends, say what it did and show today's numbers.
  useEffect(() => {
    if (!refresh.running) return;
    const timer = setInterval(() => {
      apiClient.threadsVideo.refreshOld.status().then(
        (next) => {
          setRefresh(next);
          if (next.running) return;
          if (next.error) setError(next.error);
          else
            setNotice(
              t("posts.refreshDone", {
                count: next.total - next.failed,
                failed: next.failed,
              }),
            );
          void refreshLists().catch(() => undefined);
        },
        () => undefined,
      );
    }, JOB_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh.running, refreshLists, t]);

  const handleConnection = useCallback(
    (next: ThreadsConnection) => setConnection(next),
    [],
  );

  const isTopic = !LISTS.includes(selected) && selected !== PENDING;
  const busy = connection?.busy === true || job.running || refresh.running;
  const topicName = (post: ThreadsPost) =>
    selected === ALL || selected === SAVED || selected === UNSORTED
      ? topics.find((x) => x.id === post.topicId)?.name
      : undefined;

  const select = (id: string) => {
    goTo({ list: topicSlugs.get(id) ?? id, page: 1 });
  };
  const chooseSort = (key: ThreadsPostSort) => {
    goTo({ sort: key, page: 1 });
  };
  const detail = posts.find((p) => p.id === detailId) ?? null;

  const saveTopic = async (input: ThreadsTopicInput) => {
    if (topicDialog.topic) {
      await apiClient.threadsVideo.topics.update(topicDialog.topic.id, input);
      // A renamed topic that is open keeps open: named by its id until its new slug is known.
      if (selected === topicDialog.topic.id)
        goTo({ list: topicDialog.topic.id }, true);
    } else {
      const created = await apiClient.threadsVideo.topics.create(input);
      select(created.id);
    }
    await refreshLists();
  };

  const refreshOld = async () => {
    setError(null);
    setNotice(null);
    try {
      const next = await apiClient.threadsVideo.refreshOld.start();
      setRefresh(next);
      if (next.total === 0) setNotice(t("posts.refreshNone"));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const loadMore = async () => {
    setError(null);
    setNotice(null);
    try {
      setJob(
        await apiClient.threadsVideo.load.start(
          isTopic ? selected : undefined,
          minLikes,
        ),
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

  /** Reads a post again (its numbers, pictures and comments as they are now) and replaces it in the list. */
  const readComments = async (post: ThreadsPost) => {
    setCommentsFor(post.id);
    setDetailError(null);
    try {
      const updated = await apiClient.threadsVideo.posts.comments(post.id);
      setPosts((list) => list.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setDetailError(errorMessage(err));
    } finally {
      setCommentsFor(null);
    }
  };

  // Opening a post shows what was read before; it is read again from Threads only on the user's click ("Tải lại").

  const importLink = async () => {
    const url = importUrl.trim();
    if (!url || importing) return;
    setImporting(true);
    setError(null);
    try {
      await apiClient.threadsVideo.posts.importLink({ url });
      setImportUrl("");
      // One change of the address (two in a row would keep only the second).
      goTo({ list: UNSORTED, sort: "recent", page: 1 });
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

  const listTitle =
    selected === ALL
      ? t("topics.all")
      : selected === SAVED
        ? t("topics.saved")
        : selected === UNSORTED
          ? t("topics.unsorted")
          : (topics.find((x) => x.id === selected)?.name ?? t("posts.title"));
  const loadHint = job.running
    ? job.total > 1
      ? t("posts.loadProgress", {
          step: job.step ?? "",
          done: job.done,
          total: job.total,
        })
      : (job.step ?? "")
    : isTopic
      ? t("posts.loadMoreTopicHint")
      : t("posts.loadMoreFeedHint");

  return (
    <>
      <PageMeta
        title={tNav("threadsVideo")}
        description={t("pageDescription")}
      />
      <PageBreadcrumb pageTitle={t("pageTitle")} />

      {connection === null ? (
        <Skeleton className="mx-auto h-96 w-full max-w-xl rounded-2xl" />
      ) : !connection.loggedIn ? (
        <LoginGate connection={connection} onChange={handleConnection} />
      ) : (
        /* The topics and posts need the Threads sign-in. One sidebar on the left, the posts on the right. */
        <div
          ref={workspace}
          style={fill ? { height: fill } : undefined}
          className={cn(WORKSPACE, "flex flex-col lg:flex-row")}
        >
          <TopicsSidebar
            connection={connection}
            onConnection={handleConnection}
            counts={counts}
            topics={loading ? [] : topics}
            selected={selected}
            onSelect={select}
            busy={busy}
            auto={auto}
            onAuto={(patch) => void updateAuto(patch)}
            onAddTopic={() => setTopicDialog({ open: true })}
            onEditTopic={(topic) => setTopicDialog({ open: true, topic })}
            onDeleteTopic={setDeleteTopic}
          />

          {selected === BUILT ? (
            <BuiltVideos
              onCount={(built) => setCounts((c) => ({ ...c, built }))}
            />
          ) : (
            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
              {/* The toolbar: which list, how to sort it, and the ways to get more posts */}
              <div className="flex flex-col gap-3 border-b border-[#2E2E2E] px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="flex min-w-0 items-baseline gap-2 text-base font-semibold text-[#F2F2F2]">
                    <span className="truncate">{listTitle}</span>
                    <span className="text-sm font-normal text-[#8A8A8A] tabular-nums">
                      {total}
                    </span>
                  </h2>
                  {/* Only the posts that can become a video */}
                  <label className="ms-auto flex cursor-pointer items-center gap-1.5 text-xs text-[#9A9A9A]">
                    <input
                      type="checkbox"
                      checked={videoOnly}
                      onChange={(e) =>
                        goTo({ video: e.target.checked, page: 1 })
                      }
                      className="size-3.5 cursor-pointer accent-[#4BA3FF]"
                    />
                    {t("posts.videoOnly")}
                  </label>
                  {/* The least hearts: what the list shows and what "load more" takes */}
                  <label className="flex items-center gap-1.5 text-xs text-[#9A9A9A]">
                    {t("posts.minLikes")}
                    <select
                      value={minLikes}
                      onChange={(e) =>
                        goTo({ min: Number(e.target.value), page: 1 })
                      }
                      className="h-7 cursor-pointer rounded-full border border-[#2E2E2E] bg-[#121212] px-2.5 text-xs font-medium text-[#E5E5E5] outline-none focus:border-[#4BA3FF]"
                    >
                      {THREADS_LIKES_STEPS.map((n) => (
                        <option key={n} value={n}>
                          {t("posts.minLikesValue", { n: n / 1000 })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex gap-0.5 rounded-full bg-[#121212] p-0.5">
                    {THREADS_POST_SORTS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => chooseSort(key)}
                        className={cn(
                          "h-7 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors",
                          sort === key
                            ? "bg-white text-gray-900"
                            : "text-[#9A9A9A] hover:text-white",
                        )}
                      >
                        {t(`posts.sorts.${key}`)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {selected !== SAVED && (
                    <div className="flex min-w-0 items-center gap-3">
                      <BarButton
                        primary
                        className="h-8"
                        disabled={busy}
                        onClick={() => void loadMore()}
                        title={loadHint}
                      >
                        {job.running && <Spinner />}
                        {t("posts.loadMore", { count: THREADS_LOAD_STEP })}
                      </BarButton>
                      <BarButton
                        className="h-8"
                        disabled={busy}
                        onClick={() => void refreshOld()}
                        title={t("posts.refreshOldHint")}
                      >
                        {refresh.running && <Spinner />}
                        {refresh.running
                          ? t("posts.refreshProgress", {
                              done: refresh.done,
                              total: refresh.total,
                            })
                          : t("posts.refreshOld")}
                      </BarButton>
                      <span className="hidden min-w-0 truncate text-[11px] text-[#8A8A8A] 2xl:block">
                        {loadHint}
                      </span>
                    </div>
                  )}
                  <form
                    className="ms-auto flex w-full max-w-md items-center gap-2 sm:w-auto sm:min-w-72 sm:flex-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void importLink();
                    }}
                  >
                    <EdInput
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      placeholder={t("posts.importPlaceholder")}
                      aria-label={t("posts.import")}
                      className="min-w-0 flex-1"
                    />
                    <BarButton
                      type="submit"
                      disabled={
                        importing || busy || importUrl.trim().length === 0
                      }
                    >
                      {importing && <Spinner />}
                      {importing ? t("posts.importing") : t("posts.import")}
                    </BarButton>
                  </form>
                </div>
              </div>

              <div
                ref={scroller}
                className="flex custom-scrollbar min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
              >
                {error && (
                  <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="rounded-lg bg-brand-500/10 p-3 text-sm text-brand-300">
                    {notice}
                  </p>
                )}

                {posts.length === 0 ? (
                  <p className="py-10 text-center text-sm text-[#8A8A8A]">
                    {selected === SAVED
                      ? t("posts.savedEmpty")
                      : t("posts.empty")}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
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
                        scroller.current?.scrollTo({
                          top: 0,
                          behavior: "smooth",
                        });
                      }}
                    />
                  </>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      <PostDetailDialog
        post={detail}
        topicName={detail ? topicName(detail) : undefined}
        readingComments={detail !== null && commentsFor === detail.id}
        refreshError={detailError}
        onClose={() => setDetailId(null)}
        onReadComments={() => detail && void readComments(detail)}
        onToggleSaved={() => detail && void toggleSaved(detail)}
        onMakeVideo={() =>
          detail &&
          navigate(threadsVideoMakeUrl(detail.id), {
            state: { list: `${paths.threadsVideo}?${query.toString()}` },
          })
        }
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
          if (selected === deleteTopic.id) goTo({ list: ALL, page: 1 }, true);
          await refreshLists();
        }}
      />
    </>
  );
}
