import { StepLoading } from "../step-loading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { RunCursors, type RunJob } from "../../run-cursors";
import { useTranslations } from "@/i18n";
import { DownloadIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import type { CodeMp4ExportResponse, EditPlanResponse } from "@shared/edit-plan";
import { useCallback, useEffect, useState } from "react";
import { EditWorkspace } from "../edit-plan/edit-workspace";
import { PlanChecks } from "../edit-plan/plan-checks";
import type { StepComponentProps } from "../registry";
import SavedEdits from "./saved-edits";

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Step "Dựng" of a code video: the image videos' editor over the finished film. The plan is read from the film's own
 * manifest with the saved hand edits on it (nothing is built or drawn here); sounds and subtitles are changed, heard
 * and seen at once, and exporting lays the new sound under the same picture.
 */
/** The job of drawing the MP4, for the agent cursors. */
const EXPORT_JOBS: RunJob[] = [{ id: "export", name: "Exporter", member: 4, targets: ["[data-run=export]"] }];

export default function FilmEditStep({ videoId, onBusyChange }: StepComponentProps) {
  const t = useTranslations("agentEditor.film");
  const [plan, setPlan] = useState<EditPlanResponse | null>(null);
  const [name, setName] = useState("");
  const [subtitlesOff, setSubtitlesOff] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [done, setDone] = useState<CodeMp4ExportResponse | null>(null);
  /** Bumped when the saved edits change: the plan and their list are read again. */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([apiClient.editPlan.codeFilm(videoId), apiClient.videos.get(videoId)])
      .then(([next, video]) => {
        if (!active) return;
        setPlan(next);
        setName(video.name);
        setSubtitlesOff(video.subtitlesOff === true);
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [videoId, version]);

  const reload = useCallback(() => setVersion((n) => n + 1), []);

  const toggleSubtitles = async () => {
    const off = !subtitlesOff;
    setSubtitlesOff(off);
    try {
      await apiClient.videos.update(videoId, { subtitlesOff: off });
    } catch (err) {
      setSubtitlesOff(!off);
      setError(errorMessage(err));
    }
  };

  const exportMp4 = async (burnSubtitles: boolean) => {
    setExporting(true);
    setDone(null);
    setError("");
    onBusyChange?.(true);
    try {
      setDone(await apiClient.editPlan.exportCodeMp4({ videoId, burnSubtitles }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExporting(false);
      onBusyChange?.(false);
    }
  };

  return (
    <div className="relative space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!plan ? (
        !error && <StepLoading />
      ) : (
        <>
          <EditWorkspace
            videoId={videoId}
            videoName={name}
            plan={plan}
            busy={exporting}
            exporting={exporting}
            canExport
            onSaved={reload}
            onExportFilm={(burn) => void exportMp4(burn)}
            subtitlesOff={subtitlesOff}
            onToggleSubtitles={() => void toggleSubtitles()}
          />
          {exporting && (
            <p data-run="export" className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              <Spinner className="size-4" />
              {t("exportingNow")}
            </p>
          )}
          {done && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 basis-64">{t("exported", { name: done.name })}</span>
                <a href={apiClient.editPlan.exportVideoUrl(videoId, done.name)} download={done.name} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <DownloadIcon className="size-4" />
                  {t("download")}
                </a>
                {done.note && <span className="basis-full text-xs text-red-500 dark:text-red-400">{done.note}</span>}
              </AlertDescription>
            </Alert>
          )}
          <SavedEdits videoId={videoId} plan={plan} version={version} disabled={exporting} onChanged={reload} onError={setError} />
          <PlanChecks diagnostics={plan.diagnostics} videoId={videoId} />
        </>
      )}
      <RunCursors running={exporting} jobs={EXPORT_JOBS} />
    </div>
  );
}
