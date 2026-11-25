import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { BrainIcon, ClockIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { trainingUrl } from "@/lib/paths";
import { Link } from "react-router";
import { useTranslations } from "@/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import VersionSheet from "@/pages/main/studio/version-sheet";
import type { StepComponentProps } from "../registry";
import { useStepSave } from "../step-save";
import AnalysisSettings from "./analysis-settings";
import { passageForFrame } from "./frame-passage";
import FramePreviewPanel from "./frame-preview";
import FramesStrip from "./frames-strip";
import ResourcesPanel from "./result/resources-panel";
import SceneEditor from "./result/scene-editor";
import ScriptChecklist, {
  computeScriptChecklist,
} from "./result/script-checklist";
import ScriptEditor, { type ScriptHighlight } from "./script-editor";
import SaveStatus from "./save-status";
import ScriptSourcePicker from "./source-picker";
import { SCRIPT_SOURCES } from "./sources/registry";
import { useScriptStep } from "./use-script-step";

const SECTION = "mt-8 space-y-3";
/** A section's heading, as the sound library writes them. */
const HEADING = "text-sm font-semibold text-gray-800 dark:text-white/90";

/** Step 1 — build the script: pick a source, edit the text, analyze it into scenes. */
export default function ScriptStep({
  videoId,
  onComplete,
  onBusyChange,
  onSaveChange,
}: StepComponentProps) {
  const t = useTranslations("videoStudio.script");
  const step = useScriptStep(videoId, onComplete);
  const [versionSheetOpen, setVersionSheetOpen] = useState(false);

  // Studio Save: the hand-edited script text, plus scene edits if the scene
  // editor is open (saved the way its own "save & approve" does).
  const [saveSceneDraft, setSaveSceneDraft] = useState<(() => Promise<boolean>) | null>(null);
  const handleDraftChange = useCallback(
    (save: (() => Promise<boolean>) | null) => setSaveSceneDraft(() => save),
    [],
  );
  useStepSave(
    onSaveChange,
    {
      dirty: step.scriptTextDirty || saveSceneDraft !== null,
      saving: step.savingText || step.approving,
      savedAt: step.lastSavedAt,
    },
    async () => {
      await step.saveScriptTextNow();
      if (saveSceneDraft) await saveSceneDraft();
    },
  );

  useEffect(() => {
    onBusyChange?.(step.busy);
  }, [step.busy, onBusyChange]);
  const [frameFocus, setFrameFocus] = useState<{
    framesCount: number;
    text: string;
    index: number;
    nonce: number;
  } | null>(null);

  // A clicked frame stays selected only while the script text it was matched
  // against is unchanged and its index is still in range (not a stale
  // selection from a since-replaced frame list).
  const activeFrame =
    frameFocus &&
    frameFocus.text === step.scriptText &&
    frameFocus.index < step.frames.length
      ? frameFocus
      : null;
  const highlight = useMemo<ScriptHighlight | null>(() => {
    if (!activeFrame) return null;
    const range = passageForFrame(
      activeFrame.text,
      activeFrame.index,
      activeFrame.framesCount,
    );
    return range ? { ...range, nonce: activeFrame.nonce } : null;
  }, [activeFrame]);

  const selectFrame = (index: number) =>
    setFrameFocus((prev) => ({
      framesCount: step.frames.length,
      text: step.scriptText,
      index,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  const passageOf = (index: number) => {
    const range = passageForFrame(step.scriptText, index, step.frames.length);
    return range ? step.scriptText.slice(range.start, range.end) : null;
  };

  const previewIndex = activeFrame?.index ?? null;
  const previewFrame = previewIndex !== null ? (step.frames[previewIndex] ?? null) : null;
  const navigatePreview = (delta: number) => {
    if (previewIndex === null) return;
    const next = Math.min(
      step.frames.length - 1,
      Math.max(0, previewIndex + delta),
    );
    selectFrame(next);
  };

  const source =
    SCRIPT_SOURCES.find((s) => s.key === step.mode) ?? SCRIPT_SOURCES[0]!;
  const SourcePanel = source.Panel;
  const checklist = step.result
    ? computeScriptChecklist(step.result, step.resultVersion?.scriptText)
    : null;
  const narrationMissing = checklist?.some((item) => item.id === "narration" && !item.passed) ?? false;

  return (
    <div className="min-w-0">
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className={HEADING}>{t("sourceTitle")}</h3>
          <div className="flex items-center gap-3">
            <SaveStatus step={step} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 rounded-full"
              onClick={() => setVersionSheetOpen(true)}
            >
              <ClockIcon className="size-4" />
              {t("history.openButton")}
            </Button>
          </div>
        </div>
        <VersionSheet
          open={versionSheetOpen}
          onOpenChange={setVersionSheetOpen}
          videoId={videoId}
          currentVersionId={step.currentVersionId}
          onSelect={(record) => {
            void step.loadVersion(record);
            // Opening an analyzed version makes it the one later steps work from.
            if (record.kind === "analyzed" && record.scenes.length > 0) {
              void apiClient.videos
                .update(videoId, { scriptVersionId: record.id })
                .catch(() => undefined);
            }
          }}
        />

        <ScriptSourcePicker value={step.mode} onChange={step.setMode} />

        {SourcePanel && <SourcePanel step={step} />}

        <div className="flex h-[30rem] items-stretch overflow-hidden rounded-2xl border border-transparent bg-gray-50 dark:bg-white/[0.04]">
          <ScriptEditor
            step={step}
            showResultHint={source.producesScript}
            highlight={highlight}
            className="min-w-0 flex-1"
          />
          <FramePreviewPanel
            open={activeFrame !== null}
            onOpenChange={(open) => !open && setFrameFocus(null)}
            frame={previewFrame}
            index={previewIndex}
            total={step.frames.length}
            passage={previewIndex !== null ? passageOf(previewIndex) : null}
            onNavigate={navigatePreview}
          />
        </div>

        {step.noSpeechHint && (
          <Alert variant={step.aiDescribed ? "info" : "warning"}>
            <AlertDescription>
              {t(step.aiDescribed ? "noSpeechAiDescribedHint" : "noSpeechHint")}
            </AlertDescription>
          </Alert>
        )}

        <FramesStrip
          frames={step.frames}
          activeIndex={activeFrame?.index ?? null}
          onSelect={selectFrame}
        />

        <AnalysisSettings step={step} />

        {step.error && (
          <Alert variant="destructive">
            <AlertDescription>{step.error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            className="rounded-full"
            onClick={() => void step.analyze()}
            disabled={
              (!step.scriptText && step.frames.length === 0) ||
              step.analyzing
            }
          >
            {step.analyzing && <Spinner />}
            {t("analyzeButton")}
          </Button>

          {step.analyzing && (
            <Button type="button" variant="outline" className="rounded-full" onClick={step.cancelAnalyze}>
              {t("cancelAnalyze")}
            </Button>
          )}

          {/* Next to Analyze: opens AI training with this video already picked. */}
          <Button
            variant="outline"
            className="gap-1.5 rounded-full"
            nativeButton={false}
            render={<Link to={trainingUrl({ videoId })} />}
            title={t("voiceSkill.buttonHint")}
          >
            <BrainIcon className="size-4" />
            {t("voiceSkill.button")}
          </Button>

          {step.costEstimate && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {t("costEstimate", {
                amount: step.costEstimate.estimatedCostUsd.toFixed(4),
                confidence: t(`confidence.${step.costEstimate.confidence}`),
              })}
            </span>
          )}
        </div>
        {!step.scriptText.trim() && (
          <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">
            {t("voiceSkill.needsScript")}
          </p>
        )}
      </div>

      {step.result && (
        <>
          {checklist && (
            <div className={SECTION}>
              <h3 className={HEADING}>{t("checklistTitle")}</h3>
              <ScriptChecklist
                items={checklist}
                labels={{
                  hasScenes: t("checklist.hasScenes"),
                  sceneDurationSane: t("checklist.sceneDurationSane"),
                  resourcesFilled: t("checklist.resourcesFilled"),
                  scenesHaveAssets: t("checklist.scenesHaveAssets"),
                  narrationMatches: t("checklist.narrationMatches"),
                }}
              />
              {narrationMissing && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 dark:bg-amber-500/10">
                  <p className="min-w-0 flex-1 text-sm text-amber-800 dark:text-amber-300">
                    {t("narration.hint")}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    disabled={step.busy}
                    onClick={() => void step.extractNarration()}
                  >
                    {step.extractingNarration ? t("narration.extracting") : t("narration.extract")}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* The edit plan (sounds, transitions, places): the edit follows it; an older analysis has none yet. */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 p-3 dark:bg-white/[0.03]">
            <p className="min-w-0 flex-1 text-sm text-gray-600 dark:text-gray-400">
              {step.result.scenes.some((s) => s.place !== undefined) ? t("editPlan.done") : t("editPlan.hint")}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={step.busy}
              onClick={() => void step.planEdit()}
            >
              {step.planningEdit
                ? t("editPlan.planning")
                : step.result.scenes.some((s) => s.place !== undefined)
                  ? t("editPlan.again")
                  : t("editPlan.run")}
            </Button>
          </div>

          <div className={`${SECTION} space-y-4`}>
            <h3 className={HEADING}>{t("scenesTitle")}</h3>
            <SceneEditor
              key={step.resultKey}
              scenes={step.result.scenes}
              characterRoster={step.result.characterRoster ?? []}
              objectRoster={step.result.objectRoster ?? []}
              approved={step.approved}
              approving={step.approving}
              canApprove={Boolean(step.currentVersionId)}
              onApprove={step.approve}
              onDraftChange={handleDraftChange}
            />
          </div>

          <div className={SECTION}>
            <h3 className={HEADING}>{t("resourcesTitle")}</h3>
            <ResourcesPanel resources={step.result.resources} />
          </div>
        </>
      )}
    </div>
  );
}
