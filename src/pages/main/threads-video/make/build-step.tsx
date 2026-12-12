import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { BoltIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { BarButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import type {
  ThreadsBuildStatus,
  ThreadsBuiltVideo,
  ThreadsVideo,
} from "@shared/threads-video";
import { useEffect, useRef, useState } from "react";
import { BuiltVideoDialog } from "../built-video-dialog";

const POLL_MS = 1000;

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** How far the build is (0–1): the voice part by part is the first half, then the picture. */
function progressOf(status: ThreadsBuildStatus | null): number | null {
  if (!status?.running) return null;
  if (status.phase === "voice" && status.total > 0)
    return (status.done / status.total) * 0.5;
  if (status.phase === "compose") return 0.5 + (status.progress ?? 0) * 0.45;
  if (status.phase === "saving") return 0.97;
  return 0;
}

/**
 * Building the video is one button: it reads each card aloud and puts the video together, shows how far it is on
 * itself, and opens the finished video on an iPhone when it is done. "Xem video" opens the last built one again.
 * A click builds (nothing builds on its own after a capture since 2/12/2026; `watch` looks for a build started
 * elsewhere, and opens it when done). While `blocked` (no voice picked yet), a click calls `onBlocked` instead.
 */
export function BuildButton({
  video,
  onChange,
  blocked,
  onBlocked,
  onError,
  watch = false,
  quiet = false,
  dirty = false,
  onStarted,
  onSettled,
  onStatus,
}: {
  video: ThreadsVideo;
  onChange: (video: ThreadsVideo) => void;
  /** Why it cannot build now, if so (shown on hover). */
  blocked?: string;
  onBlocked?: () => void;
  /** The build failed (null clears it). */
  onError: (message: string | null) => void;
  /** A build may start on its own (an old video's run after its capture): look for it every few seconds. */
  watch?: boolean;
  /** The build is done (and its video opened), or failed. */
  onSettled?: () => void;
  /** A build started on its own after a change of settings: when done, the new video is not opened over the page. */
  quiet?: boolean;
  /** The built video's settings changed since: the button saves them by building again ("Lưu thay đổi"). */
  dirty?: boolean;
  /** A build was started from the button. */
  onStarted?: () => void;
  /** Where the build is, each time it is looked at (the editor's cursors act out its step). */
  onStatus?: (status: ThreadsBuildStatus | null) => void;
}) {
  const t = useTranslations("threadsVideo.make.build");
  const [status, setStatus] = useState<ThreadsBuildStatus | null>(null);
  const [watching, setWatching] = useState(false);
  const finished = useRef(false);
  const running = status?.running === true;
  useEffect(() => onStatus?.(status), [status]);

  // Where the build is when the screen opens (one may be running already), and every second while it runs.
  useEffect(() => {
    let active = true;
    const look = () =>
      apiClient.threadsVideo.videos.buildStatus(video.id).then(
        async (next) => {
          if (!active) return;
          setStatus(next);
          if (next.running && !running) setStatus(next);
          if (next.error && running) {
            onError(next.error);
            onSettled?.();
          }
          if (
            !next.running &&
            next.phase === "done" &&
            !next.error &&
            !finished.current &&
            running
          ) {
            // The video that was just built opens right away.
            finished.current = true;
            onChange(await apiClient.threadsVideo.videos.get(video.id));
            if (!quiet) setWatching(true);
            onSettled?.();
          }
        },
        () => undefined,
      );
    void look();
    const timer = running || watch ? setInterval(look, POLL_MS) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [video.id, running, watch]);

  const start = async () => {
    if (blocked) {
      onBlocked?.();
      return;
    }
    onError(null);
    finished.current = false;
    try {
      onStarted?.();
      setStatus(await apiClient.threadsVideo.videos.startBuild(video.id));
    } catch (err) {
      onError(errorMessage(err));
    }
  };

  const progress = progressOf(status);
  const post = video.cards.find((c) => c.kind === "post") ?? video.cards[0];
  const built: ThreadsBuiltVideo | null = video.result
    ? {
        videoId: video.id,
        postId: video.postId,
        username: post?.username ?? "",
        text: post?.text ?? "",
        postUrl: post?.url ?? "",
        cardCount: video.cards.filter((c) => c.included).length,
        result: video.result,
      }
    : null;

  return (
    <>
      <BarButton
        primary
        disabled={running || video.cards.every((c) => !c.included)}
        title={blocked ?? (running ? status?.step : undefined)}
        onClick={() => void start()}
        className="relative overflow-hidden"
      >
        {/* How far it is, as a fill behind the label */}
        {progress !== null && (
          <span
            aria-hidden
            className="absolute inset-y-0 start-0 bg-white/30 transition-[width] duration-500"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        )}
        <span className="relative flex items-center gap-1.5">
          {running ? <Spinner /> : <BoltIcon className="size-3.5" />}
          {running
            ? t("runningAt", { n: Math.round((progress ?? 0) * 100) })
            : video.result
              ? dirty
                ? t("save")
                : t("again")
              : t("start")}
        </span>
      </BarButton>
      {watching && built && (
        <BuiltVideoDialog video={built} onClose={() => setWatching(false)} />
      )}
    </>
  );
}
