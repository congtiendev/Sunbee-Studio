import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SkeletonPanel } from "@/components/shared/skeleton-blocks";
import { CodeStylePicker } from "@/components/shared/code-style-picker";
import { VideoGenreSelect, VideoSettingSelect } from "@/components/shared/video-kind";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { PlayIcon, PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams, paths, projectUrl } from "@/lib/paths";
import type { VideoSummary } from "@shared/types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { coverGradient } from "@/pages/main/projects/cover-style";
import ItemActionsMenu from "@/pages/main/projects/item-actions-menu";
import { cn } from "@/utils";
import NewVideoDialog from "@/pages/main/projects/new-video-dialog";
import VideoWorkspace from "@/pages/main/studio/video-workspace";
import QueueStall from "@/pages/main/studio/queue-stall";

/** The studio for one video (`?video=<id>`): where the step pipeline runs. */
export default function StudioPage() {
  const t = useTranslations("videoStudio");
  const [searchParams] = useSearchParams();
  const videoId = searchParams.get(pathParams.videoId);

  return (
    <div>
      <PageMeta title={t("metaTitle")} description={t("metaDescription")} />
      {videoId ? (
        <StudioForVideo key={videoId} videoId={videoId} />
      ) : (
        <NoVideo />
      )}
    </div>
  );
}

function NoVideo() {
  const t = useTranslations("videoStudio");
  const tProjects = useTranslations("projects");
  const [newVideoOpen, setNewVideoOpen] = useState(false);

  return (
    <>
      <PageBreadcrumb pageTitle={t("title")} />
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-14 text-center dark:border-gray-800 dark:bg-white/[0.03]">
        <PlayIcon className="size-10 text-gray-400 dark:text-gray-600" />
        <p className="font-medium text-gray-800 dark:text-white/90">{t("workspace.noVideoTitle")}</p>
        <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">
          {t("workspace.noVideoDescription")}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            className="rounded-full"
            nativeButton={false}
            render={<Link to={paths.projects} />}
          >
            {t("workspace.goToProjects")}
          </Button>
          <Button type="button" className="rounded-full" onClick={() => setNewVideoOpen(true)}>
            <PlusIcon className="size-4" />
            {tProjects("newVideo.button")}
          </Button>
        </div>
      </div>
      <NewVideoDialog open={newVideoOpen} onOpenChange={setNewVideoOpen} />
    </>
  );
}

function StudioForVideo({ videoId }: { videoId: string }) {
  const t = useTranslations("videoStudio");
  const tProjects = useTranslations("projects");
  const tCommon = useTranslations("common");
  const tKind = useTranslations("videoKind");
  const tCode = useTranslations("codeVideo");
  const navigate = useNavigate();
  const [savingGenre, setSavingGenre] = useState(false);

  const [video, setVideo] = useState<VideoSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  /** Where the workspace draws its step bar: in this card, beside the video's name. */
  const [stepSlot, setStepSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.videos
      .get(videoId)
      .then((found) => {
        if (active) setVideo(found);
      })
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      );
    return () => {
      active = false;
    };
  }, [videoId]);

  if (error) {
    return (
      <>
        <PageBreadcrumb pageTitle={t("title")} />
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={paths.projects} />}
        >
          {t("workspace.goToProjects")}
        </Button>
      </>
    );
  }

  if (!video) {
    return (
      <>
        <PageBreadcrumb pageTitle={t("title")} />
        <SkeletonPanel className="h-96" />
      </>
    );
  }

  return (
    <>
      <PageBreadcrumb
        pageTitle={video.name}
        showTitle={false}
        trail={[
          { label: tProjects("title"), to: paths.projects },
          { label: video.projectName, to: projectUrl(video.projectId) },
          { label: video.categoryName },
        ]}
      />

      <QueueStall />

      {/* The video as an editor's title bar and tab strip (like VS Code): its name and where it lives, what it is made as,
          then the pipeline's steps as tabs (drawn into the strip by the workspace below). */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md bg-linear-to-br text-xs font-semibold text-white uppercase",
              coverGradient(video.categoryId),
            )}
          >
            {Array.from(video.name.trim())[0] ?? "?"}
          </span>
          <div className="flex min-w-0 flex-1 basis-60 items-baseline gap-2">
            <h2 className="min-w-0 truncate text-sm font-semibold text-gray-800 dark:text-white/90" title={video.name}>
              {video.name}
            </h2>
            <p className="hidden shrink-0 truncate text-xs text-gray-400 md:block dark:text-gray-500">
              <Link to={projectUrl(video.projectId)} className="hover:text-brand-500 dark:hover:text-brand-400">
                {video.projectName}
              </Link>
              {" / "}
              {video.categoryName}
              {" · "}
              {tKind(`formats.${video.videoFormat}`)}
            </p>
          </div>
          {/* What it's drawn in (code videos), its genre (picks the genre's skills) and where it happens: all can change. */}
          <div className="flex shrink-0 flex-wrap items-center gap-0.5">
            {/* A code video's drawing style: its places are painted in it (step 3). */}
            {video.videoFormat === "code" && (
              <CodeStylePicker
                compact
                value={video.codeStyle ?? ""}
                disabled={savingGenre}
                confirm={{
                  title: tCode("changeStyleTitle"),
                  description: tCode("changeStyleText"),
                  confirmLabel: tCode("changeStyleConfirm"),
                }}
                onChange={(codeStyle) => {
                  setSavingGenre(true);
                  apiClient.videos
                    .update(video.id, { codeStyle })
                    .then((updated) => setVideo(updated))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                    .finally(() => setSavingGenre(false));
                }}
              />
            )}
            <VideoGenreSelect
              size="sm"
              className="w-auto max-w-56 border-transparent bg-transparent text-xs shadow-none hover:border-gray-200 hover:bg-gray-100 data-[size=sm]:h-8 data-[size=sm]:ps-2.5 data-[size=sm]:pe-2 dark:border-transparent dark:bg-transparent dark:hover:border-gray-700 dark:hover:bg-white/[0.06]"
              value={video.videoGenre ?? null}
              disabled={savingGenre}
              onChange={(videoGenre) => {
                setSavingGenre(true);
                apiClient.videos
                  .update(video.id, { videoGenre })
                  .then((updated) => setVideo(updated))
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setSavingGenre(false));
              }}
            />
            {/* Where it happens: the script, the scenes and the shots draw on this document's details. */}
            <VideoSettingSelect
              size="sm"
              className="w-auto max-w-56 border-transparent bg-transparent text-xs shadow-none hover:border-gray-200 hover:bg-gray-100 data-[size=sm]:h-8 data-[size=sm]:ps-2.5 data-[size=sm]:pe-2 dark:border-transparent dark:bg-transparent dark:hover:border-gray-700 dark:hover:bg-white/[0.06]"
              value={video.settingDocumentId ?? null}
              disabled={savingGenre}
              onChange={(settingDocumentId) => {
                setSavingGenre(true);
                apiClient.videos
                  .update(video.id, { settingDocumentId })
                  .then((updated) => setVideo(updated))
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setSavingGenre(false));
              }}
            />
            <ItemActionsMenu
              label={video.name}
              onRename={() => setDialog("rename")}
              onDelete={() => setDialog("delete")}
              className="size-8 rounded-md text-gray-400 hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-white/[0.06]"
            />
          </div>
        </div>
        <div ref={setStepSlot} className="border-t border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02]" />
      </div>

      <VideoWorkspace
        key={video.id}
        videoId={video.id}
        videoFormat={video.videoFormat}
        stepSlot={stepSlot}
        onVideoRenamed={(name) => setVideo((prev) => (prev ? { ...prev, name } : prev))}
        codeStyle={video.codeStyle}
      />

      <NameDialog
        open={dialog === "rename"}
        onOpenChange={() => setDialog(null)}
        title={tProjects("video.renameTitle")}
        placeholder={tProjects("video.namePlaceholder")}
        initialValue={video.name}
        submitLabel={tCommon("rename")}
        onSubmit={async (name) => {
          await apiClient.videos.rename(video.id, name);
          setVideo({ ...video, name });
        }}
      />

      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={() => setDialog(null)}
        title={tProjects("video.deleteTitle")}
        description={tProjects("video.deleteDescription", { name: video.name })}
        onConfirm={async () => {
          await apiClient.videos.delete(video.id);
          void navigate(projectUrl(video.projectId));
        }}
      />
    </>
  );
}
