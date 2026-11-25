import { SkeletonCard } from "@/components/shared/skeleton-blocks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { DocIcon, LayerIcon, TrashBinIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { cn } from "@/utils";
import type { ScriptAnalysisRecord, StyleTemplate } from "@shared/types";
import { useEffect, useState } from "react";

interface VersionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  currentVersionId: string | null;
  onSelect: (record: ScriptAnalysisRecord) => void;
}

export default function VersionSheet({
  open,
  onOpenChange,
  videoId,
  currentVersionId,
  onSelect,
}: VersionSheetProps) {
  const t = useTranslations("videoStudio.script");
  const tCommon = useTranslations("common");

  const [rows, setRows] = useState<ScriptAnalysisRecord[]>([]);
  const [templates, setTemplates] = useState<StyleTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // The analyzed version the video's later steps work from.
  const [workingVersionId, setWorkingVersionId] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiClient.script.history(videoId),
      apiClient.templates.list(),
      apiClient.videos.get(videoId),
    ])
      .then(([data, allTemplates, video]) => {
        if (!active) return;
        setRows(data);
        setTemplates(allTemplates);
        setWorkingVersionId(video.scriptVersionId);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, videoId]);

  const templateName = (id: string) => templates.find((t) => t.id === id)?.name;

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await apiClient.script.deleteHistory(id);
      setRows((prev) => prev.filter((row) => row.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("history.title")}</SheetTitle>
          <SheetDescription>{t("history.description")}</SheetDescription>
        </SheetHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
            {t("history.empty")}
          </p>
        ) : (
          <div className="custom-scrollbar -mx-2 flex flex-1 flex-col gap-1 overflow-y-auto px-2">
            {rows.map((row) => {
              const selected = row.id === currentVersionId;
              const analyzed = row.kind === "analyzed";
              return (
                // The delete button is a sibling of the select button, not a child:
                // nesting <button>s is invalid HTML and React warns about it.
                <div
                  key={row.id}
                  className={cn(
                    "group relative flex items-start gap-2 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]",
                    selected && "bg-gray-50 dark:bg-white/[0.05]",
                  )}
                >
                  <button
                    type="button"
                    aria-current={selected || undefined}
                    onClick={() => {
                      onSelect(row);
                      onOpenChange(false);
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg text-start outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/30"
                  >
                    <span
                      className={cn(
                        "flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white shadow-theme-xs",
                        analyzed ? "from-emerald-400 to-teal-500" : "from-slate-400 to-slate-600",
                        selected && "ring-3 ring-brand-500/40 dark:ring-brand-400/50",
                      )}
                    >
                      {analyzed ? <LayerIcon className="size-5" /> : <DocIcon className="size-5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block truncate text-sm font-medium text-gray-800 dark:text-white/90",
                          selected && "text-brand-600 dark:text-brand-400",
                        )}
                      >
                        {analyzed ? t("version.analyzed") : t("version.draft")}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                        {new Date(row.createdAt).toLocaleString()}
                        {` · ${t("history.sceneCount", { count: row.scenes.length })}`}
                      </span>
                      {row.sourceUrl && (
                        <span className="mt-0.5 block truncate text-xs text-gray-400 dark:text-gray-500">
                          {row.sourceUrl}
                        </span>
                      )}
                      <span className="mt-1.5 line-clamp-2 text-sm text-gray-600 dark:text-gray-400">
                        {row.scriptText}
                      </span>
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        <Badge
                          variant="light"
                          color={row.sourceType === "youtube" ? "info" : "gray"}
                          size="sm"
                        >
                          {t(`history.sources.${row.sourceType}`)}
                        </Badge>
                        {row.approved && (
                          <Badge variant="light" color="success" size="sm">
                            {t("approve.approvedBadge")}
                          </Badge>
                        )}
                        {row.id === workingVersionId && (
                          <Badge variant="light" color="primary" size="sm">
                            {t("history.inUse")}
                          </Badge>
                        )}
                        {row.provider && (
                          <Badge variant="light" color="gray" size="sm">
                            {row.provider}
                            {row.model ? ` · ${row.model}` : ""}
                          </Badge>
                        )}
                        {row.language && (
                          <Badge variant="light" color="gray" size="sm">
                            {t(`history.language.${row.language}`)}
                          </Badge>
                        )}
                        {row.styleTemplateId && templateName(row.styleTemplateId) && (
                          <Badge variant="light" color="primary" size="sm">
                            {templateName(row.styleTemplateId)}
                          </Badge>
                        )}
                        {row.editingStyleTemplateId &&
                          templateName(row.editingStyleTemplateId) && (
                            <Badge variant="light" color="primary" size="sm">
                              {templateName(row.editingStyleTemplateId)}
                            </Badge>
                          )}
                      </span>
                    </span>
                  </button>
                  <RowActionButton
                    label={tCommon("delete")}
                    disabled={deletingId === row.id}
                    onClick={() => void handleDelete(row.id)}
                  >
                    {deletingId === row.id ? <Spinner /> : <TrashBinIcon className="size-5" />}
                  </RowActionButton>
                </div>
              );
            })}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
