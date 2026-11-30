import { MakePageSkeleton } from "./page-skeleton";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, LinkIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { paths, pathParams } from "@/lib/paths";
import {
  cleanCardText,
  type ThreadsPost,
  type ThreadsVideo,
} from "@shared/threads-video";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Avatar } from "../post-card";
import { CardsStep } from "./cards-step";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * Making a video from one kept Threads post (`/threads-video/make?post=<id>`), all on one screen: the cards (screenshots
 * of the post and what goes with it, picked for the length) with the phone that plays them, and a side panel for the
 * open card and the whole video's settings; building is one button. `&step=settings` (older links) opens the Video tab.
 */
export default function ThreadsVideoMakePage() {
  const [params] = useSearchParams();
  const postId = params.get(pathParams.postId);
  // Keyed by the post, so another post starts from its own state.
  return <MakeForPost key={postId ?? ""} postId={postId} />;
}

function MakeForPost({ postId }: { postId: string | null }) {
  const t = useTranslations("threadsVideo.make");
  const tNav = useTranslations("sidebar.items");

  const [post, setPost] = useState<ThreadsPost | null>(null);
  const [video, setVideo] = useState<ThreadsVideo | null>(null);
  const [error, setError] = useState<string | null>(
    postId ? null : t("notFound"),
  );

  useEffect(() => {
    if (!postId) return;
    let active = true;
    Promise.all([
      apiClient.threadsVideo.posts.get(postId),
      apiClient.threadsVideo.videos.open(postId),
    ]).then(
      ([loadedPost, loadedVideo]) => {
        if (!active) return;
        setPost(loadedPost);
        setVideo(loadedVideo);
      },
      (err) => active && setError(errorMessage(err)),
    );
    return () => {
      active = false;
    };
  }, [postId]);

  // While the genre, voice and music are chosen from the post, look again now and then; what comes back replaces only
  // those (the user's other changes on screen stay).
  const choosing = video?.settings.autoStyle?.status === "running";
  const videoId = video?.id;
  useEffect(() => {
    if (!choosing || !videoId) return;
    const timer = window.setInterval(() => {
      apiClient.threadsVideo.videos.get(videoId).then(
        (now) => {
          if (now.settings.autoStyle?.status === "running") return;
          setVideo((v) =>
            v
              ? {
                  ...v,
                  settings: {
                    ...v.settings,
                    videoGenre: now.settings.videoGenre,
                    voiceProfileId: now.settings.voiceProfileId,
                    musicFileId: now.settings.musicFileId,
                    autoStyle: now.settings.autoStyle,
                    userSet: now.settings.userSet,
                  },
                }
              : v,
          );
        },
        () => undefined,
      );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [choosing, videoId]);

  // Back to the list the post was opened from (its topic, order and page), else the list's start.
  const from = (useLocation().state as { list?: unknown } | null)?.list;
  const backTo =
    typeof from === "string" && from.startsWith(paths.threadsVideo)
      ? from
      : paths.threadsVideo;

  return (
    <>
      <PageMeta title={t("pageTitle")} description={t("pageDescription")} />
      <PageBreadcrumb
        pageTitle={t("pageTitle")}
        trail={[{ label: tNav("threadsVideo"), to: backTo }]}
      />

      {error ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-200 bg-white px-4 py-14 text-center dark:border-gray-800 dark:bg-white/[0.03]">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to={backTo} />}
          >
            <ChevronLeftIcon className="rtl:rotate-180" />
            {t("backToList")}
          </Button>
        </div>
      ) : !post || !video ? (
        <MakePageSkeleton />
      ) : (
        <>
          {/* The post the video is made from */}
          <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <SourceSummary post={post} />
          </section>

          {/* Everything else happens on the cards' screen */}
          <div className="mt-4">
            <CardsStep video={video} onChange={setVideo} />
          </div>
        </>
      )}
    </>
  );
}

/** The post the video is made from, in two lines: who wrote it, and how it starts (the words only). */
function SourceSummary({ post }: { post: ThreadsPost }) {
  const t = useTranslations("threadsVideo.make.source");
  const words = cleanCardText(post.text).replace(/\s*\n\s*/g, " ");
  return (
    <div className="flex min-w-0 items-center gap-3 px-4 py-2.5">
      <Avatar username={post.username} className="size-9 text-xs" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-x-3">
          <span className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">
            <span className="me-1.5 text-[10px] font-medium tracking-wide text-gray-400 uppercase dark:text-gray-500">
              {t("label")}
            </span>
            @{post.username}
          </span>
        </div>
        {words && (
          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
            {words}
          </p>
        )}
      </div>
      <Button
        size="xs"
        variant="outline"
        nativeButton={false}
        className="shrink-0"
        render={<a href={post.url} target="_blank" rel="noreferrer" />}
      >
        <LinkIcon />
        {t("open")}
      </Button>
    </div>
  );
}
