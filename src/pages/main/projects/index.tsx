import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslations } from "@/i18n";
import { FolderIcon, PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { projectUrl } from "@/lib/paths";
import { matches } from "@/pages/main/projects/cover-style";
import { AddTile, CoverTile } from "@/pages/main/projects/cover-tile";
import NewVideoDialog from "@/pages/main/projects/new-video-dialog";
import SearchField from "@/pages/main/projects/search-field";
import VideoRow from "@/pages/main/projects/video-row";
import type { Project, VideoSummary } from "@shared/types";
import { useEffect, useState } from "react";

type TabKey = "projects" | "recent";

type DialogState =
  | { kind: "create" }
  | { kind: "rename"; project: Project }
  | { kind: "delete"; project: Project }
  | { kind: "renameVideo"; video: VideoSummary }
  | { kind: "duplicateVideo"; video: VideoSummary }
  | { kind: "deleteVideo"; video: VideoSummary }
  | { kind: "newVideo" }
  | null;

/** How many recently changed videos the second tab lists. */
const RECENT_LIMIT = 60;

function TilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-28 rounded-xl" />
      ))}
    </div>
  );
}

function RowsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-x-4 lg:grid-cols-2 2xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-12 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Every project, laid out like the sound library: a round search on top, a tab for the projects
 * (gradient tiles) and one for the videos changed lately (a list), across all projects.
 */
export default function ProjectsPage() {
  const t = useTranslations("projects");
  const tCommon = useTranslations("common");

  const [projects, setProjects] = useState<Project[] | null>(null);
  const [recent, setRecent] = useState<VideoSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<TabKey>("projects");
  const [dialog, setDialog] = useState<DialogState>(null);

  useEffect(() => {
    let active = true;
    Promise.all([apiClient.projects.list(), apiClient.videos.recent(RECENT_LIMIT)])
      .then(([list, videos]) => {
        if (!active) return;
        setProjects(list);
        setRecent(videos);
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      active = false;
    };
  }, []);

  const closeDialog = () => setDialog(null);
  const shownProjects = (projects ?? []).filter((p) => matches(query, p.name));
  const shownVideos = (recent ?? []).filter((v) => matches(query, `${v.name} ${v.projectName} ${v.categoryName}`));
  const loading = projects === null && !error;

  return (
    <div>
      <PageMeta title={t("title")} description={t("metaDescription")} />
      <PageBreadcrumb
        pageTitle={t("title")}
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setDialog({ kind: "create" })}>
              <PlusIcon className="size-4" />
              {t("createButton")}
            </Button>
            <Button type="button" onClick={() => setDialog({ kind: "newVideo" })}>
              <PlusIcon className="size-4" />
              {t("newVideo.button")}
            </Button>
          </>
        }
      />

      <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]">
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{t("metaDescription")}</p>

        <div className="mb-4">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={tab === "projects" ? t("searchPlaceholder") : t("recent.searchPlaceholder")}
            clearLabel={t("clearSearch")}
          />
        </div>

        {error && <p className="mb-3 text-sm text-red-500 dark:text-red-400">{error}</p>}

        <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)} className="gap-4">
          <TabsList variant="line" className="w-full justify-start">
            <TabsTrigger value="projects" className="gap-1.5">
              {t("tabs.projects")}
              {projects && projects.length > 0 && (
                <Badge variant="light" color="gray" size="sm">
                  {projects.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="recent">{t("tabs.recent")}</TabsTrigger>
          </TabsList>

          <TabsContent value="projects">
            {loading ? (
              <TilesSkeleton />
            ) : projects && projects.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <FolderIcon className="size-10 text-gray-400 dark:text-gray-600" />
                <p className="font-medium text-gray-800 dark:text-white/90">{t("emptyTitle")}</p>
                <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">{t("emptyDescription")}</p>
                <Button type="button" className="rounded-full" onClick={() => setDialog({ kind: "create" })}>
                  <PlusIcon className="size-4" />
                  {t("createButton")}
                </Button>
              </div>
            ) : (
              <section>
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    {query.trim() ? t("results") : t("allProjects")}
                  </h3>
                  <span className="text-xs text-gray-400 dark:text-gray-500">{t("projectCount", { count: shownProjects.length })}</span>
                </div>
                {shownProjects.length === 0 ? (
                  <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("noMatch", { query: query.trim() })}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {shownProjects.map((project) => (
                      <CoverTile
                        key={project.id}
                        id={project.id}
                        name={project.name}
                        detail={t("stats", { categories: project.categoryCount ?? 0, videos: project.videoCount ?? 0 })}
                        Icon={FolderIcon}
                        to={projectUrl(project.id)}
                        onRename={() => setDialog({ kind: "rename", project })}
                        onDelete={() => setDialog({ kind: "delete", project })}
                      />
                    ))}
                    {!query.trim() && <AddTile label={t("createButton")} onClick={() => setDialog({ kind: "create" })} />}
                  </div>
                )}
              </section>
            )}
          </TabsContent>

          <TabsContent value="recent">
            {loading ? (
              <RowsSkeleton />
            ) : (
              <section>
                <div className="mb-1 flex items-baseline justify-between gap-2 px-2">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    {query.trim() ? t("results") : t("recent.title")}
                  </h3>
                  <span className="text-xs text-gray-400 dark:text-gray-500">{t("detail.videoCount", { count: shownVideos.length })}</span>
                </div>
                {shownVideos.length === 0 ? (
                  <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                    {query.trim() ? t("recent.noMatch", { query: query.trim() }) : t("recent.empty")}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-x-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {shownVideos.map((video) => (
                      <VideoRow
                        key={video.id}
                        video={video}
                        showProject
                        onRename={() => setDialog({ kind: "renameVideo", video })}
                        onDuplicate={() => setDialog({ kind: "duplicateVideo", video })}
                        onDelete={() => setDialog({ kind: "deleteVideo", video })}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <NameDialog
        open={dialog?.kind === "create"}
        onOpenChange={closeDialog}
        title={t("createTitle")}
        placeholder={t("namePlaceholder")}
        submitLabel={t("createButton")}
        onSubmit={async (name) => {
          const project = await apiClient.projects.create(name);
          setProjects((prev) => [project, ...(prev ?? [])]);
        }}
      />

      <NameDialog
        open={dialog?.kind === "rename" || dialog?.kind === "renameVideo" || dialog?.kind === "duplicateVideo"}
        onOpenChange={closeDialog}
        title={
          dialog?.kind === "duplicateVideo"
            ? t("video.duplicateTitle")
            : dialog?.kind === "renameVideo"
              ? t("video.renameTitle")
              : t("renameTitle")
        }
        placeholder={dialog?.kind === "renameVideo" || dialog?.kind === "duplicateVideo" ? t("video.namePlaceholder") : t("namePlaceholder")}
        initialValue={
          dialog?.kind === "rename"
            ? dialog.project.name
            : dialog?.kind === "renameVideo"
              ? dialog.video.name
              : dialog?.kind === "duplicateVideo"
                ? `${dialog.video.name} (${t("video.copySuffix")})`
                : ""
        }
        submitLabel={dialog?.kind === "duplicateVideo" ? t("video.duplicate") : tCommon("rename")}
        onSubmit={async (name) => {
          if (dialog?.kind === "rename") {
            const { id } = dialog.project;
            await apiClient.projects.rename(id, name);
            setProjects((prev) => prev?.map((p) => (p.id === id ? { ...p, name } : p)) ?? prev);
            setRecent((prev) => prev?.map((v) => (v.projectId === id ? { ...v, projectName: name } : v)) ?? prev);
          } else if (dialog?.kind === "renameVideo") {
            const { id } = dialog.video;
            await apiClient.videos.rename(id, name);
            setRecent((prev) => prev?.map((v) => (v.id === id ? { ...v, name } : v)) ?? prev);
          } else if (dialog?.kind === "duplicateVideo") {
            const copy = await apiClient.videos.duplicate(dialog.video.id, name);
            setRecent((prev) => [copy, ...(prev ?? [])]);
            setProjects((prev) => prev?.map((p) => (p.id === copy.projectId ? { ...p, videoCount: (p.videoCount ?? 0) + 1 } : p)) ?? prev);
          }
        }}
      />

      <ConfirmDialog
        open={dialog?.kind === "delete" || dialog?.kind === "deleteVideo"}
        onOpenChange={closeDialog}
        title={dialog?.kind === "deleteVideo" ? t("video.deleteTitle") : t("deleteTitle")}
        description={
          dialog?.kind === "delete"
            ? t("deleteDescription", { name: dialog.project.name })
            : dialog?.kind === "deleteVideo"
              ? t("video.deleteDescription", { name: dialog.video.name })
              : ""
        }
        onConfirm={async () => {
          if (dialog?.kind === "delete") {
            const { id } = dialog.project;
            await apiClient.projects.delete(id);
            setProjects((prev) => prev?.filter((p) => p.id !== id) ?? prev);
            setRecent((prev) => prev?.filter((v) => v.projectId !== id) ?? prev);
          } else if (dialog?.kind === "deleteVideo") {
            const { id } = dialog.video;
            await apiClient.videos.delete(id);
            setRecent((prev) => prev?.filter((v) => v.id !== id) ?? prev);
            setProjects((prev) => prev?.map((p) => (p.id === dialog.video.projectId ? { ...p, videoCount: Math.max(0, (p.videoCount ?? 1) - 1) } : p)) ?? prev);
          }
        }}
      />

      <NewVideoDialog open={dialog?.kind === "newVideo"} onOpenChange={closeDialog} />
    </div>
  );
}
