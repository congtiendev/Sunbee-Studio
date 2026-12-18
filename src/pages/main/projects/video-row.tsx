import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import { PlayIcon } from "@/icons";
import { studioUrl } from "@/lib/paths";
import { coverGradient } from "@/pages/main/projects/cover-style";
import CaptionBlock from "@/pages/main/projects/caption-block";
import ItemActionsMenu from "@/pages/main/projects/item-actions-menu";
import { cn } from "@/utils";
import type { VideoCaption, VideoSummary } from "@shared/types";
import { Link } from "react-router";

/**
 * One video in a library-style list: its cover (the colour of its category), name, where it
 * lives and when it changed; the row opens it in the studio, the menu renames, copies or deletes it.
 */
export default function VideoRow({
  video,
  caption,
  captionPending,
  showProject,
  onRename,
  onDuplicate,
  onDelete,
}: {
  video: VideoSummary;
  /** Its caption + hashtags, shown under the row with copy icons; `captionPending` while one is being written. */
  caption?: VideoCaption;
  captionPending?: boolean;
  /** Say which project it's in (a list across projects). */
  showProject?: boolean;
  onRename?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations("projects");
  const tKind = useTranslations("videoKind");
  const where = showProject
    ? `${video.projectName} · ${video.categoryName}`
    : video.categoryName;

  return (
    <div>
      <div className="group relative flex items-center gap-2 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]">
        <Link
          to={studioUrl(video.id)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-start outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/30"
        >
          <span
            className={cn(
              "relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-linear-to-br text-white shadow-theme-xs",
              coverGradient(video.categoryId),
            )}
          >
            <span className="text-base font-semibold uppercase transition-opacity group-hover:opacity-0">
              {Array.from(video.name.trim())[0] ?? "?"}
            </span>
            <PlayIcon className="absolute size-5 opacity-0 transition-opacity group-hover:opacity-100" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="truncate text-sm font-medium text-gray-800 group-hover:text-brand-600 dark:text-white/90 dark:group-hover:text-brand-400"
                title={video.name}
              >
                {video.name}
              </span>
              {video.videoGenre && (
                <Badge
                  variant="light"
                  color="gray"
                  size="sm"
                  className="shrink-0"
                >
                  {tKind(`genres.${video.videoGenre}`)}
                </Badge>
              )}
            </span>
            <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
              {where} ·{" "}
              {t("updatedAt", {
                date: new Date(video.updatedAt).toLocaleDateString(),
              })}
            </span>
          </span>
        </Link>
        {onRename && onDelete && (
          <ItemActionsMenu
            label={video.name}
            onRename={onRename}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
            className="size-10 rounded-full text-gray-400 hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-white/[0.06]"
          />
        )}
      </div>
      <CaptionBlock caption={caption} pending={captionPending} />
    </div>
  );
}
