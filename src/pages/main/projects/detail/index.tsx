import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SkeletonSection } from "@/components/shared/skeleton-blocks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { FolderIcon, PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams, paths } from "@/lib/paths";
import { CategoryChips } from "@/pages/main/library/sound-effects/category-chips";
import { matches } from "@/pages/main/projects/cover-style";
import { AddTile, CoverTile } from "@/pages/main/projects/cover-tile";
import ItemActionsMenu from "@/pages/main/projects/item-actions-menu";
import NewVideoDialog from "@/pages/main/projects/new-video-dialog";
import SearchField from "@/pages/main/projects/search-field";
import VideoRow from "@/pages/main/projects/video-row";
import type { Category, Project, VideoCaptionsResponse, VideoSummary } from "@shared/types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
const ALL = "all";

interface ProjectData {
  project: Project;
  categories: Category[];
  videos: VideoSummary[];
}

/** Every dialog this page can open — one at a time. */
type DialogState =
  | { kind: "renameProject" }
  | { kind: "deleteProject" }
  | { kind: "createCategory" }
  | { kind: "renameCategory"; category: Category }
  | { kind: "deleteCategory"; category: Category }
  | { kind: "renameVideo"; video: VideoSummary }
  | { kind: "duplicateVideo"; video: VideoSummary }
  | { kind: "deleteVideo"; video: VideoSummary }
  /** The New video dialog, with this category picked when opened from it (it asks for format and genre too). */
  | { kind: "newVideo"; categoryId?: string }
  | null;

interface NameDialogConfig {
  title: string;
  placeholder: string;
  initialValue?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
}

interface ConfirmDialogConfig {
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
}

/**
 * A project's page (`?id=<projectId>`), laid out like the sound library: a round search, chips
 * per category, the categories as gradient tiles, and its videos as a list.
 */
export default function ProjectDetailPage() {
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get(pathParams.projectId);
  // Keyed so another project starts from a clean state.
  return <ProjectDetail key={projectId ?? ""} projectId={projectId} />;
}

function ProjectDetail({ projectId }: { projectId: string | null }) {
  const t = useTranslations("projects");
  const tCommon = useTranslations("common");
  const navigate = useNavigate();

  const [data, setData] = useState<ProjectData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(ALL);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    Promise.all([
      apiClient.projects.get(projectId),
      apiClient.categories.list(projectId),
      apiClient.videos.listByProject(projectId),
    ])
      .then(([project, categories, videos]) => {
        if (active) setData({ project, categories, videos });
      })
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      );
    return () => {
      active = false;
    };
  }, [projectId]);

  // Each video's caption + hashtags, shown under its row. The server writes the missing ones in the background:
  // ask again every few seconds while some are still being written.
  const [captions, setCaptions] = useState<VideoCaptionsResponse>({ captions: {}, pending: [] });
  const videoIds = (data?.videos ?? []).map((v) => v.id).join(",");
  useEffect(() => {
    if (!videoIds) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      apiClient.script
        .captions(videoIds.split(","))
        .then((res) => {
          if (!active) return;
          setCaptions(res);
          if (res.pending.length) timer = setTimeout(load, 5000);
        })
        .catch(() => undefined);
    };
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [videoIds]);

  if (!projectId || error) {
    return (
      <div>
        <PageMeta title={t("title")} description={t("metaDescription")} />
        <PageBreadcrumb pageTitle={t("title")} />
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error ?? t("detail.notFound")}</AlertDescription>
        </Alert>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={paths.projects} />}
        >
          {t("detail.backToProjects")}
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        <PageMeta title={t("title")} description={t("metaDescription")} />
        <PageBreadcrumb pageTitle={t("title")} trail={[{ label: t("title"), to: paths.projects }]} />
        <div className="space-y-5">
          <SkeletonSection cards={2} />
          <SkeletonSection cards={3} />
        </div>
      </div>
    );
  }

  const { project, categories, videos } = data;
  const update = (patch: Partial<ProjectData>) =>
    setData((prev) => (prev ? { ...prev, ...patch } : prev));
  const closeDialog = () => setDialog(null);

  const nameDialog = ((): NameDialogConfig | null => {
    switch (dialog?.kind) {
      case "renameProject":
        return {
          title: t("renameTitle"),
          placeholder: t("namePlaceholder"),
          initialValue: project.name,
          submitLabel: tCommon("rename"),
          onSubmit: async (name) => {
            await apiClient.projects.rename(project.id, name);
            update({ project: { ...project, name } });
          },
        };
      case "createCategory":
        return {
          title: t("detail.categoryCreateTitle"),
          placeholder: t("detail.categoryNamePlaceholder"),
          submitLabel: tCommon("create"),
          onSubmit: async (name) => {
            const category = await apiClient.categories.create(
              project.id,
              name,
            );
            update({ categories: [...categories, category] });
          },
        };
      case "renameCategory": {
        const { category } = dialog;
        return {
          title: t("detail.categoryRenameTitle"),
          placeholder: t("detail.categoryNamePlaceholder"),
          initialValue: category.name,
          submitLabel: tCommon("rename"),
          onSubmit: async (name) => {
            await apiClient.categories.rename(category.id, name);
            update({
              categories: categories.map((c) =>
                c.id === category.id ? { ...c, name } : c,
              ),
            });
          },
        };
      }
      case "renameVideo": {
        const { video } = dialog;
        return {
          title: t("video.renameTitle"),
          placeholder: t("video.namePlaceholder"),
          initialValue: video.name,
          submitLabel: tCommon("rename"),
          onSubmit: async (name) => {
            await apiClient.videos.rename(video.id, name);
            update({
              videos: videos.map((v) =>
                v.id === video.id ? { ...v, name } : v,
              ),
            });
          },
        };
      }
      case "duplicateVideo": {
        const { video } = dialog;
        return {
          title: t("video.duplicateTitle"),
          placeholder: t("video.namePlaceholder"),
          initialValue: `${video.name} (${t("video.copySuffix")})`,
          submitLabel: t("video.duplicate"),
          onSubmit: async (name) => {
            const copy = await apiClient.videos.duplicate(video.id, name);
            update({ videos: [copy, ...videos] });
          },
        };
      }
      default:
        return null;
    }
  })();

  const confirmDialog = ((): ConfirmDialogConfig | null => {
    switch (dialog?.kind) {
      case "deleteProject":
        return {
          title: t("deleteTitle"),
          description: t("deleteDescription", { name: project.name }),
          onConfirm: async () => {
            await apiClient.projects.delete(project.id);
            void navigate(paths.projects);
          },
        };
      case "deleteCategory": {
        const { category } = dialog;
        return {
          title: t("detail.categoryDeleteTitle"),
          description: t("detail.categoryDeleteDescription", {
            name: category.name,
          }),
          onConfirm: async () => {
            await apiClient.categories.delete(category.id);
            update({
              categories: categories.filter((c) => c.id !== category.id),
              videos: videos.filter((v) => v.categoryId !== category.id),
            });
            if (filter === category.id) setFilter(ALL);
          },
        };
      }
      case "deleteVideo": {
        const { video } = dialog;
        return {
          title: t("video.deleteTitle"),
          description: t("video.deleteDescription", { name: video.name }),
          onConfirm: async () => {
            await apiClient.videos.delete(video.id);
            update({ videos: videos.filter((v) => v.id !== video.id) });
          },
        };
      }
      default:
        return null;
    }
  })();

  return (
    <div>
      <PageMeta title={project.name} description={t("metaDescription")} />
      <PageBreadcrumb
        pageTitle={project.name}
        trail={[{ label: t("title"), to: paths.projects }]}
        actions={
          <>
            <ItemActionsMenu
              label={project.name}
              onRename={() => setDialog({ kind: "renameProject" })}
              onDelete={() => setDialog({ kind: "deleteProject" })}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog({ kind: "createCategory" })}
            >
              <PlusIcon className="size-4" />
              {t("detail.addCategory")}
            </Button>
            <Button
              type="button"
              onClick={() => setDialog({ kind: "newVideo" })}
            >
              <PlusIcon className="size-4" />
              {t("newVideo.button")}
            </Button>
          </>
        }
      />

      <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]">
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          {t("stats", { categories: categories.length, videos: videos.length })}
        </p>

        {categories.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <FolderIcon className="size-10 text-gray-400 dark:text-gray-600" />
            <p className="font-medium text-gray-800 dark:text-white/90">{t("detail.emptyTitle")}</p>
            <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">{t("detail.emptyDescription")}</p>
            <Button type="button" className="rounded-full" onClick={() => setDialog({ kind: "createCategory" })}>
              <PlusIcon className="size-4" />
              {t("detail.addCategory")}
            </Button>
          </div>
        ) : (
          (() => {
            const selected = categories.find((c) => c.id === filter) ?? null;
            const countOf = (id: string) => videos.filter((v) => v.categoryId === id).length;
            const searching = query.trim() !== "";
            const shown = videos.filter(
              (v) => (!selected || v.categoryId === selected.id) && matches(query, `${v.name} ${v.categoryName}`),
            );
            const listTitle = searching ? t("results") : selected ? selected.name : t("detail.allVideos");
            return (
              <div className="flex flex-col gap-5">
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder={t("detail.searchPlaceholder")}
                  clearLabel={t("clearSearch")}
                />
                <CategoryChips
                  value={selected ? selected.id : ALL}
                  onChange={setFilter}
                  items={[
                    { value: ALL, label: t("detail.all"), count: videos.length },
                    ...categories.map((c) => ({ value: c.id, label: c.name, count: countOf(c.id) })),
                  ]}
                />

                {!selected && !searching && (
                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">{t("detail.categories")}</h3>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      {categories.map((category) => (
                        <CoverTile
                          key={category.id}
                          id={category.id}
                          name={category.name}
                          detail={t("detail.videoCount", { count: countOf(category.id) })}
                          Icon={FolderIcon}
                          onClick={() => setFilter(category.id)}
                          onRename={() => setDialog({ kind: "renameCategory", category })}
                          onDelete={() => setDialog({ kind: "deleteCategory", category })}
                        />
                      ))}
                      <AddTile label={t("detail.addCategory")} onClick={() => setDialog({ kind: "createCategory" })} />
                    </div>
                  </section>
                )}

                <section>
                  <div className="mb-1 flex items-center justify-between gap-2 px-2">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <h3 className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{listTitle}</h3>
                      <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{t("detail.videoCount", { count: shown.length })}</span>
                    </div>
                    {selected && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setDialog({ kind: "newVideo", categoryId: selected.id })}>
                          <PlusIcon className="size-4" />
                          {t("detail.addVideo")}
                        </Button>
                        <ItemActionsMenu
                          label={selected.name}
                          onRename={() => setDialog({ kind: "renameCategory", category: selected })}
                          onDelete={() => setDialog({ kind: "deleteCategory", category: selected })}
                          className="size-9 rounded-full"
                        />
                      </div>
                    )}
                  </div>
                  {shown.length === 0 ? (
                    <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                      {searching ? t("detail.noMatch", { query: query.trim() }) : t("detail.emptyCategory")}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-x-4 lg:grid-cols-2 2xl:grid-cols-3">
                      {shown.map((video) => (
                        <VideoRow
                          key={video.id}
                          video={video}
                          caption={captions.captions[video.id]}
                          captionPending={captions.pending.includes(video.id)}
                          onRename={() => setDialog({ kind: "renameVideo", video })}
                          onDuplicate={() => setDialog({ kind: "duplicateVideo", video })}
                          onDelete={() => setDialog({ kind: "deleteVideo", video })}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            );
          })()
        )}
      </div>

      <NameDialog
        open={nameDialog !== null}
        onOpenChange={closeDialog}
        title={nameDialog?.title ?? ""}
        placeholder={nameDialog?.placeholder}
        initialValue={nameDialog?.initialValue}
        submitLabel={nameDialog?.submitLabel ?? ""}
        onSubmit={(name) => nameDialog?.onSubmit(name) ?? Promise.resolve()}
      />

      <ConfirmDialog
        open={confirmDialog !== null}
        onOpenChange={closeDialog}
        title={confirmDialog?.title ?? ""}
        description={confirmDialog?.description}
        onConfirm={() => confirmDialog?.onConfirm() ?? Promise.resolve()}
      />

      <NewVideoDialog
        open={dialog?.kind === "newVideo"}
        onOpenChange={closeDialog}
        defaultProjectId={project.id}
        defaultCategoryId={dialog?.kind === "newVideo" ? dialog.categoryId : undefined}
      />
    </div>
  );
}
