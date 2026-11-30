import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslations } from "@/i18n";
import { DownloadIcon, LinkIcon, PlayIcon, TrashBinIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { threadsVideoMakeUrl } from "@/lib/paths";
import { IconButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import {
  cleanCardText,
  type ThreadsBuiltVideo,
  videoDownloadName,
  videoDownloadUrl,
} from "@shared/threads-video";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { BuiltVideoDialog } from "./built-video-dialog";
import { Avatar } from "./post-card";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * "Video đã dựng": every video that was built, to watch again, download, build again or delete. It fills the right side
 * of the module's page when that entry of the sidebar is picked, where the posts are for the other entries.
 */
export function BuiltVideos({ onCount }: { onCount: (count: number) => void }) {
  const t = useTranslations("threadsVideo.built");
  const navigate = useNavigate();
  const [items, setItems] = useState<ThreadsBuiltVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<ThreadsBuiltVideo | null>(null);
  const [deleting, setDeleting] = useState<ThreadsBuiltVideo | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.threadsVideo.built.list().then(
      (list) => {
        if (!active) return;
        setItems(list);
        onCount(list.length);
      },
      (err) => active && setError(errorMessage(err)),
    );
    return () => {
      active = false;
    };
  }, [onCount]);

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[#2E2E2E] px-4 py-3">
        <h2 className="flex items-baseline gap-2 text-base font-semibold text-[#F2F2F2]">
          {t("title")}
          {items && (
            <span className="text-sm font-normal text-[#8A8A8A] tabular-nums">
              {items.length}
            </span>
          )}
        </h2>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
        {error && (
          <p className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
            {error}
          </p>
        )}
        {items === null && !error ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="aspect-[9/16] rounded-xl" />
            ))}
          </div>
        ) : items && items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-20 text-center">
            <PlayIcon className="size-9 text-[#8A8A8A]" />
            <p className="text-sm font-medium text-[#E5E5E5]">{t("empty")}</p>
            <p className="max-w-sm text-xs text-[#8A8A8A]">{t("emptyHint")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
            {items?.map((item) => {
              const url = `/api/files/${item.result.fileId}`;
              return (
                <article
                  key={item.videoId}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#2E2E2E] bg-[#1B1B1B]"
                >
                  <button
                    type="button"
                    onClick={() => setPlaying(item)}
                    title={t("play")}
                    className="relative block aspect-[9/16] cursor-pointer overflow-hidden bg-black outline-none"
                  >
                    <video
                      src={`${url}#t=1`}
                      preload="metadata"
                      muted
                      playsInline
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <span className="absolute inset-0 grid place-items-center bg-black/10 transition-colors group-hover:bg-black/30">
                      <span className="grid size-12 place-items-center rounded-full bg-black/65 text-white">
                        <PlayIcon className="size-6" />
                      </span>
                    </span>
                    <span className="absolute end-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 font-jetbrains-mono text-[11px] text-white tabular-nums">
                      {formatClock(Math.round(item.result.durationSeconds))}
                    </span>
                  </button>
                  <div className="flex flex-col gap-2 p-3">
                    <div className="flex items-center gap-2">
                      <Avatar
                        username={item.username}
                        src={item.avatarUrl}
                        className="size-7 text-[10px]"
                      />
                      <span className="truncate text-[13px] font-semibold text-[#F2F2F2]">
                        @{item.username}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs text-[#B5B5B5]">
                      {cleanCardText(item.text).replace(/\s*\n\s*/g, " ") ||
                        "…"}
                    </p>
                    <p className="text-[11px] text-[#8A8A8A]">
                      {t("cards", { count: item.cardCount })} ·{" "}
                      {new Date(item.result.builtAt).toLocaleString()}
                    </p>
                    <div className="flex items-center justify-between gap-1 border-t border-[#2E2E2E] pt-2">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          navigate(threadsVideoMakeUrl(item.postId), {
                            state: {
                              list: `${window.location.pathname}${window.location.search}`,
                            },
                          })
                        }
                      >
                        {t("rebuild")}
                      </Button>
                      <span className="flex items-center gap-0.5">
                        <a
                          href={videoDownloadUrl(
                            item.result.fileId,
                            item.text,
                            item.videoId,
                          )}
                          download={videoDownloadName(item.text, item.videoId)}
                          title={t("download")}
                          aria-label={t("download")}
                          className="inline-flex size-8 items-center justify-center rounded-full text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <DownloadIcon className="size-4" />
                        </a>
                        <a
                          href={item.postUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={t("open")}
                          aria-label={t("open")}
                          className="inline-flex size-8 items-center justify-center rounded-full text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <LinkIcon className="size-4" />
                        </a>
                        <IconButton
                          title={t("delete")}
                          onClick={() => setDeleting(item)}
                        >
                          <TrashBinIcon className="size-4" />
                        </IconButton>
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {playing && (
        <BuiltVideoDialog video={playing} onClose={() => setPlaying(null)} />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("delete")}
        onConfirm={async () => {
          if (!deleting) return;
          await apiClient.threadsVideo.built.remove(deleting.videoId);
          const left =
            items?.filter((x) => x.videoId !== deleting.videoId) ?? [];
          setItems(left);
          onCount(left.length);
        }}
      />
    </section>
  );
}
