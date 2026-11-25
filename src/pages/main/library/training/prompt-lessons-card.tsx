import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SkeletonCard } from "@/components/shared/skeleton-blocks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { PromptLessonVersion } from "@shared/types";
import { useEffect, useState } from "react";

function LessonList({ lessons }: { lessons: string[] }) {
  return (
    <ol className="list-decimal space-y-1.5 ps-5 text-sm text-gray-700 dark:text-gray-300">
      {lessons.map((lesson, i) => (
        <li key={`${i}-${lesson}`}>{lesson}</li>
      ))}
    </ol>
  );
}

/** What a version came from, in one line: the reported reason or the asset it was fixed on. */
function sourceLine(version: PromptLessonVersion): string | null {
  const source = version.source;
  if (source.kind === "report") return source.reason;
  if (source.kind === "edit") return source.description;
  return null;
}

/**
 * The lessons the image-prompt writer follows (learned in step 2 from reported
 * mistakes and hand-fixed prompts), with every earlier version to restore.
 */
export default function PromptLessonsCard() {
  const t = useTranslations("training.promptLessons");
  const [versions, setVersions] = useState<PromptLessonVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<PromptLessonVersion | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.training
      .promptLessons()
      .then((list) => active && setVersions(list))
      .catch(() => active && setError(t("loadError")));
    return () => {
      active = false;
    };
  }, [t]);

  const restore = async (id: string) => {
    const version = await apiClient.training.restorePromptLessons(id);
    setVersions((prev) => [version, ...(prev ?? [])]);
  };

  const current = versions?.[0];

  return (
    <Card className="mt-5 min-w-0 gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <CardTitle>{t("title")}</CardTitle>
        {current && (
          <Badge variant="light" color="primary" size="sm">
            {t("count", { count: current.lessons.length })}
          </Badge>
        )}
        {versions && versions.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ms-auto"
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? t("hideHistory") : t("history")}
          </Button>
        )}
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400">{t("description")}</p>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!versions ? (
        !error && <SkeletonCard />
      ) : !current || current.lessons.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("empty")}</p>
      ) : (
        <LessonList lessons={current.lessons} />
      )}

      {showHistory && versions && (
        <ol className="space-y-3 border-t border-gray-100 pt-4 dark:border-gray-800">
          {versions.map((version, index) => {
            const open = openId === version.id;
            const line = sourceLine(version);
            return (
              <li
                key={version.id}
                className="rounded-xl border border-gray-200 p-3 dark:border-gray-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    v{version.version}
                  </span>
                  <Badge
                    variant="light"
                    color={version.source.kind === "restore" ? "gray" : "primary"}
                    size="sm"
                  >
                    {t(`kinds.${version.source.kind}`)}
                  </Badge>
                  {index === 0 && (
                    <Badge variant="light" color="success" size="sm">
                      {t("current")}
                    </Badge>
                  )}
                  <span className="ms-auto text-xs text-gray-400 dark:text-gray-500">
                    {new Date(version.createdAt).toLocaleString()}
                  </span>
                </div>
                {version.summary && (
                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                    {version.summary}
                  </p>
                )}
                {line && (
                  <p className="mt-1 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                    {version.source.kind === "report" ? `${t("reason")}: ` : ""}
                    {line}
                  </p>
                )}
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setOpenId(open ? null : version.id)}
                  >
                    {open ? t("hide") : t("view")}
                  </Button>
                  {index > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setRestoreTarget(version)}
                    >
                      {t("restore")}
                    </Button>
                  )}
                </div>
                {open && (
                  <div className="custom-scrollbar mt-2 max-h-72 overflow-y-auto rounded-lg bg-gray-50 p-3 dark:bg-white/[0.03]">
                    <LessonList lessons={version.lessons} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <ConfirmDialog
        open={restoreTarget !== null}
        onOpenChange={(next) => !next && setRestoreTarget(null)}
        title={t("restoreTitle", { version: restoreTarget?.version ?? 0 })}
        description={t("restoreDescription", { version: restoreTarget?.version ?? 0 })}
        confirmLabel={t("restore")}
        destructive={false}
        onConfirm={() => (restoreTarget ? restore(restoreTarget.id) : Promise.resolve())}
      />
    </Card>
  );
}
