import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SkeletonPanel } from "@/components/shared/skeleton-blocks";
import { VideoGenreSelect } from "@/components/shared/video-kind";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { PlayIcon, PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams, paths, projectUrl, studioUrl } from "@/lib/paths";
import type { VideoSummary } from "@shared/types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { CategoryChips } from "@/pages/main/library/sound-effects/category-chips";
import { coverGradient } from "@/pages/main/projects/cover-style";
import ItemActionsMenu from "@/pages/main/projects/item-actions-menu";
import { cn } from "@/utils";
import NewVideoDialog from "@/pages/main/projects/new-video-dialog";
import VideoWorkspace from "@/pages/main/studio/video-workspace";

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
  const navigate = useNavigate();
  const [savingGenre, setSavingGenre] = useState(false);

  const [video, setVideo] = useState<VideoSummary | null>(null);
  // Other videos of the same category, for quick switching.
  const [siblings, setSiblings] = useState<VideoSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.videos
      .get(videoId)
      .then(async (found) => {
        if (!active) return;
        setVideo(found);
        const list = await apiClient.videos.list(found.categoryId);
        if (active) setSiblings(list);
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
        trail={[
          { label: tProjects("title"), to: paths.projects },
          { label: video.projectName, to: projectUrl(video.projectId) },
          { label: video.categoryName },
        ]}
      />

      {/* The video, like a track's header in the library: its cover, where it lives, the others beside it. */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="flex items-center gap-4">
          <span
            className={cn(
              "flex size-14 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-xl font-semibold text-white uppercase shadow-theme-xs",
              coverGradient(video.categoryId),
            )}
          >
            {Array.from(video.name.trim())[0] ?? "?"}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-gray-800 dark:text-white/90" title={video.name}>
              {video.name}
            </h2>
            <p className="mt-0.5 truncate text-sm text-gray-500 dark:text-gray-400">
              <Link to={projectUrl(video.projectId)} className="hover:text-brand-500 dark:hover:text-brand-400">
                {video.projectName}
              </Link>
              {" · "}
              {video.categoryName}
            </p>
            {/* What it's built from (fixed) and its genre (picks the genre's skills; can change). */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="light" color="gray" size="sm">
                {tKind("format")}: {tKind(`formats.${video.videoFormat}`)}
              </Badge>
              <VideoGenreSelect
                size="sm"
                className="w-auto min-w-40"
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
            </div>
          </div>
          <ItemActionsMenu
            label={video.name}
            onRename={() => setDialog("rename")}
            onDelete={() => setDialog("delete")}
            className="size-10 rounded-full text-gray-400 hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-white/[0.06]"
          />
        </div>
        {siblings.length > 1 && (
          <div className="mt-4" aria-label={t("workspace.switchVideo")}>
            <CategoryChips
              value={video.id}
              onChange={(id) => void navigate(studioUrl(id))}
              items={siblings.map((sibling) => ({ value: sibling.id, label: sibling.name }))}
            />
          </div>
        )}
      </div>

      <VideoWorkspace key={video.id} videoId={video.id} videoFormat={video.videoFormat} />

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
          setSiblings((prev) =>
            prev.map((v) => (v.id === video.id ? { ...v, name } : v)),
          );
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
