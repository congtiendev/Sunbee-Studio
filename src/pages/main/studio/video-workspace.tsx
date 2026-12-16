import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router";
import SaveButton from "@/pages/main/studio/save-button";
import ScrollButtons from "@/pages/main/studio/scroll-buttons";
import Stepper from "@/pages/main/studio/stepper";
import { stepsFor } from "@/pages/main/studio/steps/registry";
import { isPaperStyle } from "@shared/code-styles";
import type { StepSaveHandle } from "@/pages/main/studio/steps/step-save";
import type { VideoStudioStepKey } from "@/pages/main/studio/types";
import type { VideoFormat } from "@shared/video-format";

/**
 * The step-by-step pipeline for one video. Mount it with `key={videoId}` so
 * switching videos starts from the first step with fresh progress.
 */
export default function VideoWorkspace({
  videoId,
  videoFormat,
  stepSlot,
  onVideoRenamed,
  codeStyle,
}: {
  videoId: string;
  videoFormat: VideoFormat;
  /** A step renamed the video. */
  onVideoRenamed?: (name: string) => void;
  /** A code video's drawing style, passed to the steps. */
  codeStyle?: string | null;
  /** Where the step bar goes (the video's card above); in the step's own card when absent. */
  stepSlot?: HTMLElement | null;
}) {
  const t = useTranslations("videoStudio");
  // The steps of this video's format (image today; clip has its own pipeline later).
  const studioSteps = stepsFor(videoFormat);

  // The open step lives in the URL (`&step=assets`), so a reload or the
  // browser's back/forward keeps it; an unknown or missing step means the first.
  const [searchParams, setSearchParams] = useSearchParams();
  const stepFromUrl = studioSteps.findIndex(
    (step) => step.key === searchParams.get(pathParams.step),
  );
  const activeIndex = Math.max(stepFromUrl, 0);
  const setActiveIndex = (index: number) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(pathParams.step, studioSteps[index]!.key);
        return next;
      },
      { replace: true },
    );
  // Reopening on a later step counts the ones before it as passed.
  const [furthestIndex, setFurthestIndex] = useState(activeIndex);
  const [completedSteps, setCompletedSteps] = useState<
    ReadonlySet<VideoStudioStepKey>
  >(() => new Set());
  // The active step's own AI call in progress — switching away would abandon it.
  const [stepBusy, setStepBusy] = useState(false);
  // Why the active step keeps "Next" off (e.g. a sales video's missing product photos), reported by the step.
  const [nextBlock, setNextBlock] = useState<string | null>(null);
  // The active step's unsaved work, reported through `useStepSave`.
  const [saveHandle, setSaveHandle] = useState<StepSaveHandle | null>(null);
  const dirty = Boolean(saveHandle?.dirty);

  const steps = studioSteps.map((step) => {
    // A code video's "editPlan" step edits its finished film, and its "world" step in pop-up paper films the scenes:
    // each has its own name.
    const label =
      videoFormat === "code" && step.key === "editPlan" ? "filmEdit" : videoFormat === "code" && step.key === "world" && isPaperStyle(codeStyle) ? "paperWorld" : step.key;
    return {
      key: step.key,
      label: t(`steps.${label}`),
      hint: t(`steps.${label}Hint`),
      icon: step.icon,
    };
  });

  const activeStep = studioSteps[activeIndex]!;
  const isLastStep = activeIndex === steps.length - 1;
  const canGoNext =
    (!activeStep.requiresCompletion || completedSteps.has(activeStep.key)) && !nextBlock;

  // Finished steps are saved on the video, so a reload doesn't lock "Next" again.
  useEffect(() => {
    let active = true;
    apiClient.videos
      .get(videoId)
      .then((video) => {
        const saved = (video.completedSteps ?? []).filter((key): key is VideoStudioStepKey =>
          studioSteps.some((step) => step.key === key),
        );
        if (active && saved.length) setCompletedSteps((prev) => new Set([...prev, ...saved]));
      })
      .catch(() => {
        // Without it the steps still work; they just start unfinished.
      });
    return () => {
      active = false;
    };
  }, [videoId]);

  const markStepComplete = (key: VideoStudioStepKey) => {
    if (completedSteps.has(key)) return;
    const next = new Set(completedSteps).add(key);
    setCompletedSteps(next);
    void apiClient.videos.update(videoId, { completedSteps: [...next] }).catch(() => undefined);
  };

  const save = async () => {
    if (saveHandle?.dirty && !saveHandle.saving) await saveHandle.save();
  };

  // Ctrl/⌘+S saves the open step instead of the browser's "save page".
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (saveHandle?.dirty && !saveHandle.saving) void saveHandle.save();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveHandle]);

  // Reloading or closing the tab with unsaved work asks first.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  /** Leaving a step saves its pending work first, so switching never drops edits. */
  const switchTo = async (index: number) => {
    if (stepBusy || index === activeIndex) return;
    await save();
    setActiveIndex(index);
    setFurthestIndex((prev) => Math.max(prev, index));
  };

  // Any step can be opened straight from the stepper; a step without what it
  // needs (e.g. no analysis yet) says so itself. "Next" still waits for completion.
  const handleNext = () => {
    if (!canGoNext || isLastStep) return;
    void switchTo(activeIndex + 1);
  };

  const handleBack = () => {
    if (activeIndex === 0) return;
    void switchTo(activeIndex - 1);
  };

  const ActiveStepComponent = activeStep.Component;
  const stepper = (
    <Stepper
      steps={steps}
      activeIndex={activeIndex}
      furthestIndex={furthestIndex}
      completedKeys={completedSteps}
      onStepClick={(index) => void switchTo(index)}
      disabled={stepBusy}
    />
  );

  return (
    <>
      {stepSlot && createPortal(stepper, stepSlot)}
      {/* Steps 1–3 are workspaces, a card of their own: no card around them. */}
      <div
        className={
          activeStep.key === "editPlan" || activeStep.key === "assets" || activeStep.key === "script"
            ? "mt-4"
            : "mt-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]"
        }
      >
        {!stepSlot && <div className="mb-5">{stepper}</div>}

        <div className="min-w-0">
          <ActiveStepComponent
            key={activeStep.key}
            videoId={videoId}
            videoFormat={videoFormat}
            onComplete={() => markStepComplete(activeStep.key)}
            onBusyChange={setStepBusy}
            onBlockNext={setNextBlock}
            onSaveChange={setSaveHandle}
            onVideoRenamed={onVideoRenamed}
            codeStyle={codeStyle}
          />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={handleBack}
          disabled={activeIndex === 0 || stepBusy}
          title={stepBusy ? t("navigation.busyHint") : undefined}
          className="gap-1.5 rounded-full"
        >
          <ChevronLeftIcon className="size-4 rtl:rotate-180" />
          {t("navigation.back")}
        </Button>

        <SaveButton
          handle={saveHandle}
          disabled={stepBusy}
          onSave={() => void save()}
        />

        {isLastStep ? (
          <span />
        ) : (
          <Button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext || stepBusy}
            title={stepBusy ? t("navigation.busyHint") : (nextBlock ?? undefined)}
            className="gap-1.5 rounded-full"
          >
            {t("navigation.next")}
            <ChevronRightIcon className="size-4 rtl:rotate-180" />
          </Button>
        )}
      </div>

      <ScrollButtons
        save={
          dirty || saveHandle?.saving
            ? { saving: Boolean(saveHandle?.saving), onSave: () => void save() }
            : undefined
        }
      />
    </>
  );
}
