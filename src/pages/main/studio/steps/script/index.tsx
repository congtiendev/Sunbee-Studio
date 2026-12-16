import { Spinner } from "@/components/ui/spinner";
import { BrainIcon, ClockIcon, DocIcon, LayoutGridIcon, LinkIcon, PencilIcon, SparkIcon, UploadIcon, type IconProps } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { trainingUrl } from "@/lib/paths";
import { Link } from "react-router";
import { useTranslations } from "@/i18n";
import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import VersionSheet from "@/pages/main/studio/version-sheet";
import type { StepComponentProps } from "../registry";
import { useStepSave } from "../step-save";
import AnalysisSettings from "./analysis-settings";
import { passageForFrame } from "./frame-passage";
import FramePreviewPanel from "./frame-preview";
import FramesStrip from "./frames-strip";
import PackagingPanel from "./result/packaging-panel";
import ResourcesPanel from "./result/resources-panel";
import SceneEditor from "./result/scene-editor";
import ScriptChecklist, {
  computeScriptChecklist,
} from "./result/script-checklist";
import ScriptEditor, { type ScriptHighlight } from "./script-editor";
import SaveStatus from "./save-status";
import { SCRIPT_SOURCES } from "./sources/registry";
import { useScriptStep } from "./use-script-step";
import { StepLoading } from "../step-loading";
import { ScriptAnalysisStage } from "./script-analysis-view";
import { ScriptMakingStage } from "./script-making-stage";
import { useConfirmLeave } from "@/hooks/use-confirm-leave";
import type { ScriptSourceKey } from "./sources/registry";
import { DarkPopover } from "../assets/dark-popover";
import { cn } from "@/utils";

/** The workspace's panels and buttons (the dark editor look of steps 2 and 3). */
const PANEL = "rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
/** Each source's tile picture. */
const SOURCE_ICONS: Record<ScriptSourceKey, ComponentType<IconProps>> = {
  link: LinkIcon,
  upload: UploadIcon,
  document: DocIcon,
  idea: SparkIcon,
  template: LayoutGridIcon,
  import: PencilIcon,
};
/**
 * The sources' forms in the workspace's look, without touching each panel: every field the column's full width (the
 * panels lay them in a row for a full page), inputs, selects and text boxes dark and square, labels small and dim.
 */
const SOURCE_FORM = [
  "[&_[data-slot=field]]:w-full! [&_[data-slot=field]]:gap-1.5",
  "[&_[data-slot=field-label]]:text-[12px]! [&_[data-slot=field-label]]:font-semibold [&_[data-slot=field-label]]:tracking-wide [&_[data-slot=field-label]]:text-[#9A9A9A]! [&_[data-slot=field-label]]:uppercase",
  "[&_[data-slot=select-trigger]]:w-full! [&_[data-slot=select-trigger]]:h-10! [&_[data-slot=select-trigger]]:rounded-lg! [&_[data-slot=select-trigger]]:border-[#333]! [&_[data-slot=select-trigger]]:bg-[#151515]!",
  "[&_[data-slot=input]]:h-10! [&_[data-slot=input]]:rounded-lg! [&_[data-slot=input]]:border-[#333]! [&_[data-slot=input]]:bg-[#151515]!",
  "[&_[data-slot=textarea]]:rounded-lg! [&_[data-slot=textarea]]:border-[#333]! [&_[data-slot=textarea]]:bg-[#151515]!",
  "[&_[data-slot=input-group]]:rounded-lg! [&_[data-slot=input-group]]:border-[#333]! [&_[data-slot=input-group]]:bg-[#151515]!",
  "[&_[data-slot=button]]:rounded-lg!",
  // The source's main button (Write / Transcribe…) across the column — not the Fetch beside the link's input.
  "[&>div>[data-slot=button].bg-brand-500]:w-full! [&>div>div:not(:has([data-slot=input]))>[data-slot=button].bg-brand-500]:w-full!",
].join(" ");
/** The side panels' own controls are full-page sized: drawn at this scale to sit with the workspace's 11–12px type. */
const SIDE_ZOOM = 0.86;
const PANEL_HEAD = "flex h-9 shrink-0 items-center border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";
const DARK_BUTTON =
  "flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-2.5 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40";

/** Step 1 — build the script: pick a source, edit the text, analyze it into scenes. */
export default function ScriptStep({
  videoId,
  onComplete,
  onBusyChange,
  onSaveChange,
  onVideoRenamed,
}: StepComponentProps) {
  const t = useTranslations("videoStudio.script");
  const step = useScriptStep(videoId, onComplete);
  const [versionSheetOpen, setVersionSheetOpen] = useState(false);
  const [tab, setTab] = useState<"check" | "scenes" | "resources" | "package" | null>(null);

  // Studio Save: the hand-edited script text, plus scene edits if the scene
  // editor is open (saved the way its own "save & approve" does).
  const [saveSceneDraft, setSaveSceneDraft] = useState<
    (() => Promise<boolean>) | null
  >(null);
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
  useConfirmLeave(step.busy, t("leaveConfirm"));

  // From the moment a script is asked for until it is on the page, the workspace is one stage: the script being made,
  // then — when it really changed, and not for people who asked for less motion — its paragraphs put together.
  // The same goes for the analysis (and the other long jobs of this step): its own stage in the same three columns.
  // Each ends with a finale (the team gathers, "done", it scatters), then the stage fades out over the workspace.
  const making = step.fetching ? "fetching" : step.transcribing ? "transcribing" : step.writing ? "writing" : null;
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [wasMaking, setWasMaking] = useState(false);
  const [textBefore, setTextBefore] = useState("");
  const [assembling, setAssembling] = useState(false);
  if (Boolean(making) !== wasMaking) {
    setWasMaking(Boolean(making));
    if (making) {
      setTextBefore(step.scriptText);
      setAssembling(false);
    } else if (step.scriptText.trim() && step.scriptText !== textBefore && !reducedMotion()) {
      setAssembling(true);
    }
  }
  const [wasAnalyzing, setWasAnalyzing] = useState(false);
  const [analysisEnded, setAnalysisEnded] = useState(false);
  if (step.analyzing !== wasAnalyzing) {
    setWasAnalyzing(step.analyzing);
    setAnalysisEnded(!step.analyzing && Boolean(step.result) && !step.error && !reducedMotion());
  }
  /** Which stage fades out over the workspace now that its finale is over. */
  const [closing, setClosing] = useState<"making" | "analysis" | null>(null);
  const makingStage = making !== null || assembling || closing === "making";
  const analysisStage = !makingStage && ((step.busy && !making) || analysisEnded || closing === "analysis");
  const staging = makingStage || analysisStage;
  const stageClass = (kind: "making" | "analysis") =>
    closing === kind ? "pointer-events-none absolute inset-0 z-20 bg-[#121212] opacity-0 transition-opacity duration-200" : undefined;
  // Dip to dark: the stage fades out first, then the workspace comes up (no two screens on top of each other).
  const closeStage = (kind: "making" | "analysis") => {
    setClosing(kind);
    // A timer, not animationend, so a stage hidden mid-fade still goes.
    window.setTimeout(() => setClosing((now) => (now === kind ? null : now)), 620);
  };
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
  const previewFrame =
    previewIndex !== null ? (step.frames[previewIndex] ?? null) : null;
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
  const narrationMissing =
    checklist?.some((item) => item.id === "narration" && !item.passed) ?? false;

  const failed = checklist?.filter((item) => !item.passed).length ?? 0;
  /** The result tab picked by hand; else the scenes once there are some, the check before. */
  const resultTab = tab ?? (step.result ? "scenes" : "check");
  const tabButton = (key: "check" | "scenes" | "resources" | "package", label: string, count?: number, alert?: boolean) => (
    <button
      key={key}
      type="button"
      role="tab"
      aria-selected={resultTab === key}
      onClick={() => setTab(key)}
      className={cn(
        "flex h-full cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-[11px] font-semibold transition-colors",
        resultTab === key ? "border-[#2D8CEB] text-[#F2F2F2]" : "border-transparent text-[#8A8A8A] hover:text-[#E5E5E5]",
      )}
    >
      {label}
      {count !== undefined && (
        <span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", alert ? "bg-[#E5484D]/20 text-[#FF8A8E]" : "bg-[#2E2E2E] text-[#B5B5B5]")}>{count}</span>
      )}
    </button>
  );

  // The saved script is still being read: say so, rather than show an empty workspace.
  if (!step.historyLoaded) return <StepLoading />;

  return (
    // The workspace draws in the app's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside).
    <div className="dark min-w-0">
      <div className="flex h-[calc(100vh-130px)] min-h-[680px] flex-col overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#121212] text-[#D4D4D4]">
        {/* Top bar: the script's state, its versions, the analysis settings, Analyze */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#2A2A2A] px-4 py-2.5">
          <span className="text-sm font-semibold text-[#F2F2F2]">{t("ws.title")}</span>
          <SaveStatus step={step} />
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {step.costEstimate && (
              <span className="text-[11px] text-[#8A8A8A]">
                {t("costEstimate", {
                  amount: step.costEstimate.estimatedCostUsd.toFixed(4),
                  confidence: t(`confidence.${step.costEstimate.confidence}`),
                })}
              </span>
            )}
            <button type="button" onClick={() => setVersionSheetOpen(true)} className={DARK_BUTTON}>
              <ClockIcon className="size-3.5" />
              {t("history.openButton")}
            </button>
            <Link to={trainingUrl({ videoId })} title={t("voiceSkill.buttonHint")} className={DARK_BUTTON}>
              <BrainIcon className="size-3.5" />
              {t("voiceSkill.button")}
            </Link>
            <DarkPopover label={t("ws.aiSettings")} width={380}>
              {() => (
                <div className="max-h-[70vh] overflow-y-auto p-2" style={{ zoom: SIDE_ZOOM }}>
                  <AnalysisSettings step={step} />
                </div>
              )}
            </DarkPopover>
            {step.analyzing && (
              <button type="button" onClick={step.cancelAnalyze} className={DARK_BUTTON}>
                {t("cancelAnalyze")}
              </button>
            )}
            <button
              type="button"
              onClick={() => void step.analyze()}
              disabled={(!step.scriptText && step.frames.length === 0) || step.analyzing}
              title={!step.scriptText.trim() ? t("voiceSkill.needsScript") : undefined}
              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {step.analyzing && <Spinner />}
              {t("analyzeButton")}
            </button>
          </div>
        </div>

        {(step.error || step.noSpeechHint) && (
          <div className="shrink-0 space-y-1 border-b border-[#2A2A2A] px-4 py-2 text-xs">
            {step.error && <p className="text-[#FF8A8E]">{step.error}</p>}
            {step.noSpeechHint && <p className={step.aiDescribed ? "text-[#7DB9F5]" : "text-[#F5C76A]"}>{t(step.aiDescribed ? "noSpeechAiDescribedHint" : "noSpeechHint")}</p>}
          </div>
        )}

        <div className="relative flex min-h-0 flex-1 flex-col">
        {makingStage && (
          <ScriptMakingStage
            making={making}
            videoId={videoId}
            text={step.scriptText}
            elapsedSec={step.elapsedSec}
            className={stageClass("making")}
            onFinished={() => {
              setAssembling(false);
              closeStage("making");
            }}
          />
        )}
        {analysisStage && (
          <ScriptAnalysisStage
            videoId={videoId}
            scriptText={step.scriptText}
            analyzing={step.analyzing}
            elapsedSec={step.elapsedSec}
            // Kept through the fade, so the stage leaves as it ended.
            ended={analysisEnded || closing === "analysis"}
            className={stageClass("analysis")}
            onFinished={() => {
              setAnalysisEnded(false);
              closeStage("analysis");
            }}
          />
        )}
        <div
          className={cn("grid min-h-0 flex-1 grid-cols-[290px_minmax(0,1fr)_minmax(360px,34%)] gap-2 p-2", staging && !closing && "hidden", closing && "animate-in duration-[380ms] fade-in-0 zoom-in-[0.985]")}
          style={closing ? { animationDelay: "200ms", animationFillMode: "both" } : undefined}
        >
          {/* Sources */}
          {!step.busy && (
            <section className={cn(PANEL, "flex min-h-0 flex-col")}>
              <div className={PANEL_HEAD}>{t("ws.sources")}</div>
              {/* The six sources as tiles (two rows of three), the picked one lit. */}
              <div className="grid shrink-0 grid-cols-3 gap-1 border-b border-[#2E2E2E] p-2" role="tablist" aria-label={t("ws.sources")}>
                {SCRIPT_SOURCES.map((s) => {
                  const Icon = SOURCE_ICONS[s.key];
                  const on = step.mode === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      title={t(s.labelKey)}
                      onClick={() => step.setMode(s.key)}
                      className={cn(
                        "flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-md px-1 py-2 text-center transition-colors",
                        on ? "bg-[#2D8CEB]/15 text-[#F2F2F2] ring-1 ring-[#2D8CEB]/60" : "text-[#9A9A9A] hover:bg-[#242424] hover:text-[#E5E5E5]",
                      )}
                    >
                      <Icon className={cn("size-4", on ? "text-[#4BA3FF]" : "")} />
                      <span className="line-clamp-2 text-[10.5px] leading-tight font-medium">{t(s.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
              {/* The source's own form, drawn for a full page: shrunk to the workspace's type size, every field one width and one look. */}
              <div className={cn("custom-scrollbar min-h-0 flex-1 overflow-y-auto p-3", SOURCE_FORM)} style={{ zoom: SIDE_ZOOM }}>
                {SourcePanel ? <SourcePanel step={step} /> : <p className="text-xs leading-relaxed text-[#8A8A8A]">{t("ws.importHint")}</p>}
              </div>
            </section>
          )}

          {/* The script, and the video's frames under it */}
          <section className={cn(PANEL, "flex min-h-0 flex-col overflow-hidden")}>
            <div className="flex min-h-0 flex-1 items-stretch">
              <ScriptEditor step={step} showResultHint={source.producesScript} highlight={highlight} className="min-w-0 flex-1" />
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
            {step.frames.length > 0 && !step.busy && (
              <div className="shrink-0 border-t border-[#2E2E2E] px-3 pt-2">
                <FramesStrip frames={step.frames} activeIndex={activeFrame?.index ?? null} onSelect={selectFrame} />
              </div>
            )}
          </section>

          {/* What the analysis made: the check, the scenes, the resources */}
          {!step.busy && (
            <section className={cn(PANEL, "flex min-h-0 flex-col")}>
              <div className="flex h-9 shrink-0 items-stretch gap-1 border-b border-[#2E2E2E] px-2" role="tablist" aria-label={t("ws.results")}>
                {tabButton("check", t("ws.tabCheck"), checklist ? failed : undefined, failed > 0)}
                {tabButton("scenes", t("ws.tabScenes"), step.result?.scenes.length)}
                {tabButton("resources", t("ws.tabResources"))}
                {tabButton("package", t("ws.tabPackage"))}
              </div>
              <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-3" style={{ zoom: SIDE_ZOOM }}>
                {resultTab === "package" ? (
                  <PackagingPanel
                    videoId={videoId}
                    versionId={step.currentVersionId}
                    hasScript={Boolean(step.scriptText.trim())}
                    dirty={step.scriptTextDirty}
                    provider={step.writeProvider}
                    onVideoRenamed={onVideoRenamed}
                  />
                ) : !step.result ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
                    <p className="text-xs leading-relaxed text-[#8A8A8A]">{t("ws.noResult")}</p>
                  </div>
                ) : resultTab === "check" ? (
                  <div className="space-y-3">
                    {checklist && (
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
                    )}
                    {narrationMissing && (
                      <div className="space-y-2 rounded-md bg-[#F5B83D]/10 p-3">
                        <p className="text-xs text-[#F5C76A]">{t("narration.hint")}</p>
                        <button type="button" disabled={step.busy} onClick={() => void step.extractNarration()} className={DARK_BUTTON}>
                          {step.extractingNarration ? t("narration.extracting") : t("narration.extract")}
                        </button>
                      </div>
                    )}
                    {/* The edit plan (sounds, transitions, places): the edit follows it; an older analysis has none yet. */}
                    <div className="space-y-2 rounded-md bg-[#1F1F1F] p-3">
                      <p className="text-xs text-[#B5B5B5]">{step.result.scenes.some((s) => s.place !== undefined) ? t("editPlan.done") : t("editPlan.hint")}</p>
                      <button type="button" disabled={step.busy} onClick={() => void step.planEdit()} className={DARK_BUTTON}>
                        {step.planningEdit ? t("editPlan.planning") : step.result.scenes.some((s) => s.place !== undefined) ? t("editPlan.again") : t("editPlan.run")}
                      </button>
                    </div>
                  </div>
                ) : resultTab === "scenes" ? (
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
                ) : (
                  <ResourcesPanel resources={step.result.resources} />
                )}
              </div>
            </section>
          )}
        </div>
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
            void apiClient.videos.update(videoId, { scriptVersionId: record.id }).catch(() => undefined);
          }
        }}
      />
    </div>
  );
}
