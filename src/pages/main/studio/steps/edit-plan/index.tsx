import { useCapcutSupport } from "@/hooks/use-capcut-support";
import type { CodeMp4ExportResponse, EditReviewExportResponse, Mp4Resolution } from "@shared/edit-plan";
import { HANDOVER_BLOCKED } from "@shared/edit-plan";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { BuildScoreLine } from "./build-score";
import { FilmStandardChips } from "./film-standard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useLocale, useTranslations } from "@/i18n";
import { LayerIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  EditPictureToRedo,
  EditReviewIssue,
  CapcutExportResponse,
  EditBuildSceneStatus,
  EditPlanResponse,
  EditPlanWarning,
  EditStyleLearnResponse,
} from "@shared/edit-plan";
import type { StyleTemplate } from "@shared/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StepComponentProps } from "../registry";
import { AgentBuildView } from "./agent-build-view";
import { EditWorkspace } from "./edit-workspace";
import { loadMp4AutoReview } from "./mp4-resolution";
import { BuildProgressBar } from "./build-progress";
import BuildDialog, { BUILD_DEFAULT, type BuildChoices } from "./build-dialog";
import CapcutSyncPanel from "./capcut-sync-panel";
import EditorSkeleton from "./editor-skeleton";
import LearnStyleDialog from "./learn-style-dialog";
import ReviewDialog from "./review-dialog";
import IssuesDialog from "./issues-dialog";
import ExportReviewDialog from "./export-review-dialog";
import RetentionDialog from "./retention-dialog";
import { PlanChecks } from "./plan-checks";
import { useBuildProgress } from "./use-build-progress";

/** Select value for "no skill of its own": the one the script was analyzed with, else the default recipe. */
const ANALYSIS_SKILL = "__analysis__";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** 83500 → "1:23". */
function clock(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const WARNING_ORDER: EditPlanWarning["code"][] = [
  "noNarration",
  "missingPick",
  "noBackground",
  "spriteGrid",
  "spriteFromImage",
  "realItemOpaque",
  "downloadFailed",
  "skippedMedia",
];
/** Details listed per warning kind before "and N more". */
const WARNINGS_SHOWN = 8;

/**
 * The AI's look at a build (asked at `since`) has something for the user: fixes to confirm, or — switch off — new
 * problems only a new picture can fix.
 */
function reviewToShow(built: EditPlanResponse, since: string): boolean {
  const review = built.review;
  return Boolean(review && (review.proposals.length > 0 || (!review.auto && review.pictures.some((n) => !n.redo && n.notedAt >= since))));
}

/** Step 3 — the scenes, shots and picked images laid out on a timeline, exported to CapCut. */
export default function EditPlanStep({
  videoId,
  onComplete,
  onBusyChange,
}: StepComponentProps) {
  const t = useTranslations("videoStudio.editPlan");
  const capcut = useCapcutSupport() === true;

  const locale = useLocale();
  const [plan, setPlan] = useState<EditPlanResponse | null>(null);
  /** Opening: reading the saved plan (built on opening only when what it was made from changed). */
  const [opening, setOpening] = useState(true);
  /** Building the plan. */
  const [loading, setLoading] = useState(false);
  /** The last scene a build would reach now (null: none has all its pictures). */
  const [readyTo, setReadyTo] = useState<number | null>(null);
  /** The saved plan is out of date (a picture, the script, the narration… changed since). */
  const [stale, setStale] = useState(false);
  /** Scenes whose narration has no audio yet: a build reads them aloud first. */
  const [voiceMissing, setVoiceMissing] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fromScene, setFromScene] = useState("");
  const [toScene, setToScene] = useState("");
  const [exporting, setExporting] = useState(false);
  /**
   * A build asked to go on into CapCut (and an MP4): the agents' view says "done" only once that is done too (user
   * 27/11/2026: "hoàn thiện xong quy trình rồi agent cursor mới được báo done").
   */
  const [exportStep, setExportStep] = useState<"capcut" | "mp4" | null>(null);
  const [exported, setExported] = useState<CapcutExportResponse | null>(null);
  /** The MP4 Sunbee's own renderer just drew (no CapCut). */
  const [codeExported, setCodeExported] = useState<CodeMp4ExportResponse | null>(null);
  /** The AI's look at the MP4 just exported (runs on its own after an MP4 export). */
  const [mp4Review, setMp4Review] = useState<{ running: boolean; result?: EditReviewExportResponse; error?: string } | null>(null);
  const reviewMp4 = async (file: string) => {
    setMp4Review({ running: true });
    try {
      const name = file.split(/[\\/]/).pop() ?? file;
      const done = await apiClient.editPlan.reviewExport(videoId, name);
      setIssues({ list: done.box.issues, markdown: done.box.markdown });
      setMp4Review({ running: false, result: done });
    } catch (err) {
      setMp4Review({ running: false, error: errorMessage(err) });
    }
  };
  const [editSkills, setEditSkills] = useState<StyleTemplate[]>([]);
  const [skillChoice, setSkillChoice] = useState(ANALYSIS_SKILL);
  const [learnOpen, setLearnOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [videoName, setVideoName] = useState("");
  const [subtitlesOff, setSubtitlesOff] = useState(false);
  /** The settings asked for before a build, and per scene what it keeps as built before / builds now. */
  const [buildOpen, setBuildOpen] = useState(false);
  const [buildScenes, setBuildScenes] = useState<EditBuildSceneStatus[]>([]);
  /** The percentage of the build running now (asked of the server while this page waits for it). */
  /** The scenes the build running now covers (the editor view shows them). */
  const [buildRange, setBuildRange] = useState<{ fromScene?: number; toScene?: number } | undefined>(undefined);
  /** The editor view of the build stays a moment after it ends, to finish showing what the build did. */
  const [buildView, setBuildView] = useState(false);
  const buildProgress = useBuildProgress(videoId, loading || buildView);
  const closeBuildView = useCallback(() => setBuildView(false), []);

  /**
   * Builds the whole video: missing narration is read aloud first (image videos), then scenes already built reuse
   * the AI's answers — only new or changed ones are asked about. The result is what the page opens on next time.
   */
  /** The AI's proposals after a build (switch "AI tự sửa" off) wait in this dialog for the user's answer. */
  const [reviewOpen, setReviewOpen] = useState(false);
  /** What the build was to do next (the CapCut export), held until the proposals are answered. */
  const afterReview = useRef<(() => Promise<void>) | null>(null);

  /** The box of problems the AI's review could not put right (open ones), and the dialog that lists them. */
  const [issues, setIssues] = useState<{ list: EditReviewIssue[]; markdown: string }>({ list: [], markdown: "" });
  const [issuesOpen, setIssuesOpen] = useState(false);
  /** An export the handover gate stopped: why, and how to hand it over anyway. */
  const [handoverBlocked, setHandoverBlocked] = useState<{ reasons: string; retry: () => Promise<void> } | null>(null);
  /** The pictures that need making (again), read from the video's pictures: counted with the problems on the button. */
  const [toMake, setToMake] = useState<EditPictureToRedo[]>([]);
  /** "AI xem video đã xuất": the dialog that picks an exported video for the AI to read. */
  const [exportReviewOpen, setExportReviewOpen] = useState(false);
  /** "Giữ chân người xem": the YouTube retention report of this video. */
  const [retentionOpen, setRetentionOpen] = useState(false);
  const loadIssues = useCallback(() => {
    void apiClient.editPlan
      .reviewIssues(videoId)
      .then((box) => setIssues({ list: box.issues, markdown: box.markdown }))
      .catch(() => undefined);
    void apiClient.editPlan
      .picturesToRedo(videoId)
      .then((res) => setToMake(res.items))
      .catch(() => undefined);
  }, [videoId]);

  // Pictures are brought in on step 2 (often in another tab): coming back to this tab reads the box again. Switching
  // tabs in one browser window raises `visibilitychange`, not the window's `focus` — both are listened to.
  useEffect(() => {
    const reload = () => loadIssues();
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadIssues]);

  /**
   * A plan just built (asked at `since`): shown, and opened for the user when the AI proposes fixes or — switch off —
   * noted new problems only a new picture can fix.
   */
  const showBuilt = useCallback((built: EditPlanResponse, since: string) => {
    setPlan(built);
    setReadyTo(built.pictureGate?.toScene ?? null);
    setStale(false);
    setVoiceMissing([]);
    if (reviewToShow(built, since)) setReviewOpen(true);
    // What this build's review could not put right is in the box now.
    loadIssues();
    // Every scene is as built now; later changes show up in the next build's list.
    void apiClient.editPlan
      .savedTimeline(videoId)
      .then((saved) => setBuildScenes(saved.scenes))
      .catch(() => undefined);
  }, [videoId, loadIssues]);

  const load = useCallback(async (options?: { fromScene?: number; toScene?: number; fresh?: boolean }): Promise<EditPlanResponse | null> => {
    setLoading(true);
    onBusyChange?.(true);
    setError(null);
    const since = new Date().toISOString();
    try {
      const built = await apiClient.editPlan.build(videoId, options);
      showBuilt(built, since);
      return built;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    } finally {
      setLoading(false);
      onBusyChange?.(false);
    }
  }, [videoId, onBusyChange, showBuilt]);

  /** Runs `next` now, or once the proposals of `built` are answered. */
  const thenAfterReview = async (built: EditPlanResponse, next: () => Promise<void>) => {
    if (built.review && built.review.proposals.length > 0) afterReview.current = next;
    else await next();
  };

  /** The review is over (answered, skipped or closed): what the build was to do next runs now. */
  const finishReview = async () => {
    setReviewOpen(false);
    const next = afterReview.current;
    afterReview.current = null;
    if (next) await next();
  };

  /** The user's answer: the picked fixes are applied and the video built again (the next round may propose more). */
  const answerReview = async (accept: string[]) => {
    setLoading(true);
    onBusyChange?.(true);
    setError(null);
    let more = false;
    const since = new Date().toISOString();
    try {
      const { plan: rebuilt } = await apiClient.editPlan.applyReview(videoId, accept);
      if (rebuilt) {
        showBuilt(rebuilt, since);
        more = reviewToShow(rebuilt, since);
      } else {
        setPlan((prev) => (prev?.review ? { ...prev, review: { ...prev.review, proposals: [] } } : prev));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      onBusyChange?.(false);
    }
    if (!more) await finishReview();
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.editPlan.savedTimeline(videoId),
      apiClient.templates.list(),
      apiClient.videos.get(videoId),
    ])
      .then(([saved, templates, video]) => {
        if (!active) return;
        setPlan(saved.plan);
        setReadyTo(saved.readyTo);
        setStale(saved.stale);
        setVoiceMissing(saved.voiceMissing);
        setBuildScenes(saved.scenes);
        loadIssues();
        setEditSkills(templates.filter((skill) => skill.type === "editing"));
        setSkillChoice(video.editSkillId ?? ANALYSIS_SKILL);
        setVideoName(video.name);
        setSubtitlesOff(video.subtitlesOff === true);
        // Opening the step builds nothing and exports nothing: only the "Dựng" button does (user, 23/11/2026:
        // "không tự động dựng mà phải cần tôi bấm"). A saved plan that is out of date says so.
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setOpening(false);
      });
    return () => {
      active = false;
    };
  }, [videoId]);

  /** The video's editing skill: its recipe drives the plan and the CapCut export. */
  const chooseSkill = async (value: string) => {
    setSkillChoice(value);
    try {
      await apiClient.videos.update(videoId, {
        editSkillId: value === ANALYSIS_SKILL ? null : value,
      });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /** The monitor's subtitle switch: kept on the video, so every export follows it. */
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

  /** The dialog's "Bắt đầu dựng": saves the editing skill and narration voice on the video, then builds once. */
  const startBuild = async (choices: BuildChoices) => {
    setBuildOpen(false);
    setError(null);
    try {
      await apiClient.videos.update(videoId, {
        editSkillId: choices.editSkillId,
        voiceProfileId: choices.voiceProfileId,
        reviewAutoFix: choices.reviewAutoFix,
        swarmScenes: choices.swarmScenes,
      });
      // The scenes approved: the AI's review leaves them alone (their fingerprint is taken now, before the build).
      await apiClient.editPlan.approveScenes(videoId, choices.approvedScenes);
      setSkillChoice(choices.editSkillId ?? ANALYSIS_SKILL);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setBuildRange({ fromScene: choices.fromScene, toScene: choices.toScene });
    setBuildView(true);
    if (choices.exportToCapcut) setExportStep(choices.renderMp4 ? "mp4" : "capcut");
    try {
      const built = await load({ fromScene: choices.fromScene, toScene: choices.toScene, fresh: choices.fresh });
      // Step 3 is CapCut's: the build goes straight into a CapCut draft (editing is done there) — after the AI's
      // proposals are answered, when there are any (then the view ends: the user answers first).
      if (built && choices.exportToCapcut) {
        if (built.review && built.review.proposals.length > 0) setExportStep(null);
        await thenAfterReview(built, () => exportToCapcut({ fromScene: choices.fromScene, toScene: choices.toScene }, choices.restartCapcut, choices.renderMp4, choices.mp4Resolution));
      }
    } finally {
      setExportStep(null);
    }
  };

  const onLearned = (result: EditStyleLearnResponse) => {
    setEditSkills((prev) => [
      result.skill,
      ...prev.filter((skill) => skill.id !== result.skill.id),
    ]);
    void chooseSkill(result.skill.id);
  };

  const sceneNumber = (value: string) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };

  const exportToCapcut = async (
    range?: { fromScene?: number; toScene?: number },
    restartCapcut = true,
    renderMp4 = false,
    mp4Resolution?: Mp4Resolution,
    force = false,
  ) => {
    setExporting(true);
    onBusyChange?.(true);
    setError(null);
    setExported(null);
    setCodeExported(null);
    setMp4Review(null);
    try {
      const result = await apiClient.editPlan.exportCapcut({
        videoId,
        restartCapcut,
        renderMp4,
        ...(mp4Resolution ? { mp4Resolution } : {}),
        fromScene: range ? range.fromScene : sceneNumber(fromScene),
        toScene: range ? range.toScene : sceneNumber(toScene),
        ...(force ? { force: true } : {}),
      });
      setExported(result);
      // Asked for an MP4 and none was made: said as an error, not a small note under the export (user 27/11/2026: "không
      // thấy nó xuất mà chỉ mở ra").
      if (renderMp4 && !result.mp4) setError(t("export.mp4Missing", { note: result.note ?? "" }));
      // An MP4 just made: the AI looks at it at once (the real render: CapCut's fonts, text motion, transitions, the
      // sound as mixed), and what it finds goes to the box of problems.
      if (result.mp4 && loadMp4AutoReview()) void reviewMp4(result.mp4.file);
      onComplete();
    } catch (err) {
      // Stopped by the handover gate: the person sees why and may hand it over anyway (plan giai đoạn 6).
      const message = errorMessage(err);
      if (message.startsWith(HANDOVER_BLOCKED))
        setHandoverBlocked({ reasons: message.slice(HANDOVER_BLOCKED.length), retry: () => exportToCapcut(range, restartCapcut, renderMp4, mp4Resolution, true) });
      else setError(message);
    } finally {
      setExporting(false);
      onBusyChange?.(false);
    }
  };

  /** "Xuất MP4" drawn by Sunbee's own renderer: same gates as CapCut's, the MP4 listed beside CapCut's exports. */
  const exportCodeMp4 = async (mp4Resolution: Mp4Resolution, force = false) => {
    setExporting(true);
    onBusyChange?.(true);
    setError(null);
    setExported(null);
    setCodeExported(null);
    setMp4Review(null);
    try {
      const result = await apiClient.editPlan.exportCodeMp4({
        videoId,
        mp4Resolution,
        fromScene: sceneNumber(fromScene),
        toScene: sceneNumber(toScene),
        ...(force ? { force: true } : {}),
      });
      setCodeExported(result);
      if (loadMp4AutoReview()) void reviewMp4(result.file);
      onComplete();
    } catch (err) {
      const message = errorMessage(err);
      if (message.startsWith(HANDOVER_BLOCKED))
        setHandoverBlocked({ reasons: message.slice(HANDOVER_BLOCKED.length), retry: () => exportCodeMp4(mp4Resolution, true) });
      else setError(message);
    } finally {
      setExporting(false);
      onBusyChange?.(false);
    }
  };

  if (opening || (loading && !plan)) {
    return (
      <div className="space-y-3">
        {loading || buildView ? (
          <AgentBuildView videoId={videoId} range={buildRange} percent={exportStep && !loading ? 99 : buildProgress.percent} label={exportStep && !loading ? t(exportStep === "mp4" ? "build.exportingMp4" : "build.exporting") : buildProgress.label} events={buildProgress.allEvents} done={!loading && !exportStep} onFinished={closeBuildView} />
        ) : (
          <EditorSkeleton />
        )}
      </div>
    );
  }

  const scenes = plan?.scenes ?? [];
  /** The last scene the shown plan reaches, and whether a build now would reach further. */
  const builtTo =
    plan?.pictureGate?.toScene ?? scenes.at(-1)?.sceneIndex ?? null;
  const moreReady = readyTo !== null && builtTo !== null && readyTo > builtTo;
  const buildButton = (label: string) => (
    <Button
      type="button"
      className="gap-1.5 rounded-full"
      disabled={loading || exporting || readyTo === null}
      onClick={() => setBuildOpen(true)}
    >
      {loading ? t("build.workingPercent", { percent: buildProgress.percent }) : label}
    </Button>
  );
  const totals = scenes.reduce(
    (sum, scene) => ({
      shots: sum.shots + scene.shots,
      images: sum.images + scene.images,
      imagesWanted: sum.imagesWanted + scene.imagesWanted,
      subtitles: sum.subtitles + scene.subtitles,
    }),
    { shots: 0, images: 0, imagesWanted: 0, subtitles: 0 },
  );
  const warningsByCode = WARNING_ORDER.map((code) => ({
    code,
    items: plan?.warnings.filter((w) => w.code === code) ?? [],
  })).filter((group) => group.items.length > 0);

  /** The editor stands in for step 3's bar once a plan is built and no build is showing. */
  const editorShown = !!plan && !(loading || buildView);
  const openIssues = issues.list.filter((i) => i.status === "open").length + toMake.filter((i) => i.reason !== "seated" && i.reason !== "hands").length;
  const builtTime = plan?.builtAt
    ? new Date(plan.builtAt).toLocaleString(locale, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })
    : null;
  const headerNotes = [
    moreReady ? t("build.moreReady", { to: readyTo }) : stale ? t("build.stale") : "",
    voiceMissing.length > 0 ? t("build.voiceMissing", { count: voiceMissing.length }) : "",
    plan?.pictureGate?.nextScene != null && !moreReady ? t("pictureGate", { to: plan.pictureGate.toScene, next: plan.pictureGate.nextScene }) : "",
  ].filter(Boolean);
  const editorHeader = plan
    ? {
        status: [builtTime ? t("build.builtAt", { time: builtTime }) : "", builtTo !== null ? t("build.scenes", { to: builtTo }) : ""].filter(Boolean).join(" · "),
        notes: headerNotes,
        warn: headerNotes.length > 0,
        badge: openIssues,
        tools: [
          ...(plan.review && (plan.review.proposals.length > 0 || plan.review.pictures.length > 0)
            ? [{ key: "review", label: t("review.open", { fixes: plan.review.proposals.length, pictures: plan.review.pictures.length }), onClick: () => setReviewOpen(true), disabled: loading || exporting }]
            : []),
          { key: "exportReview", label: t("exportReview.open"), onClick: () => setExportReviewOpen(true), disabled: loading || exporting },
          { key: "retention", label: t("retention.open"), onClick: () => setRetentionOpen(true) },
          { key: "issues", label: t("issues.open", { count: openIssues }), onClick: () => setIssuesOpen(true), disabled: openIssues === 0, count: openIssues },
        ],
        rebuild: { label: t(moreReady ? "build.buildMore" : "build.rebuild"), onClick: () => setBuildOpen(true), disabled: loading || exporting || readyTo === null },
      }
    : undefined;

  const describeWarning = (w: EditPlanWarning) =>
    t(`warnings.${w.code}.item`, {
      scene: w.sceneIndex ?? "",
      shot: w.shotOrder ?? "",
      detail: (w.detail ?? "").slice(0, 120),
    });

  return (
    <div className="space-y-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <BuildDialog
        open={buildOpen}
        onOpenChange={setBuildOpen}
        videoId={videoId}
        scenes={buildScenes}
        editSkills={editSkills}
        skillChoice={skillChoice === ANALYSIS_SKILL ? BUILD_DEFAULT : skillChoice}
        building={loading}
        onStart={(choices) => void startBuild(choices)}
      />

      {plan?.review && (
        <ReviewDialog
          open={reviewOpen}
          onOpenChange={(next) => (next ? setReviewOpen(true) : void finishReview())}
          videoId={videoId}
          review={plan.review}
          applying={loading}
          onAnswer={(accept) => void answerReview(accept)}
          onPicturesSaved={(pictures) =>
            setPlan((prev) => (prev?.review ? { ...prev, review: { ...prev.review, pictures } } : prev))
          }
        />
      )}

      {/* Never built: nothing is built on opening the page, only when asked. */}
      {!plan && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-gray-50 px-4 py-14 text-center dark:bg-white/[0.04]">
          <span className="flex size-14 items-center justify-center rounded-xl bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-theme-xs">
            <LayerIcon className="size-6" />
          </span>
          <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
            {t("build.title")}
          </p>
          <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">
            {readyTo === null
              ? t("build.notReady")
              : t("build.hint", { to: readyTo })}
          </p>
          {buildButton(t("build.button"))}
        </div>
      )}

      {/* The saved build: when it was made, and a build when more scenes are ready (in the editor's top bar once it shows). */}
      {plan && !editorShown && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-gray-50 px-4 py-2.5 dark:bg-white/[0.04]">
          <p className="me-auto min-w-0 text-sm text-gray-500 dark:text-gray-400">
            {plan.builtAt &&
              t("build.builtAt", {
                time: new Date(plan.builtAt).toLocaleString(locale, {
                  hour: "2-digit",
                  minute: "2-digit",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            {builtTo !== null && (
              <span className="tabular-nums">
                {plan.builtAt && " · "}
                {t("build.scenes", { to: builtTo })}
              </span>
            )}
            {moreReady ? (
              <span className="ms-2 font-medium text-amber-700 dark:text-amber-300">
                {t("build.moreReady", { to: readyTo })}
              </span>
            ) : (
              stale && (
                <span className="ms-2 font-medium text-amber-700 dark:text-amber-300">
                  {t("build.stale")}
                </span>
              )
            )}
            {voiceMissing.length > 0 && !loading && (
              <span className="ms-2 font-medium text-amber-700 dark:text-amber-300">
                {t("build.voiceMissing", { count: voiceMissing.length })}
              </span>
            )}
          </p>
          {plan.review && (plan.review.proposals.length > 0 || plan.review.pictures.length > 0) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={loading || exporting}
              onClick={() => setReviewOpen(true)}
            >
              {t("review.open", { fixes: plan.review.proposals.length, pictures: plan.review.pictures.length })}
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={loading || exporting} onClick={() => setExportReviewOpen(true)}>
            {t("exportReview.open")}
          </Button>
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setRetentionOpen(true)}>
            {t("retention.open")}
          </Button>
          {(issues.list.some((i) => i.status === "open") || toMake.length > 0) && (
            <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setIssuesOpen(true)}>
              {t("issues.open", {
                count:
                  issues.list.filter((i) => i.status === "open").length +
                  toMake.filter((i) => i.reason !== "seated" && i.reason !== "hands").length,
              })}
            </Button>
          )}
          {buildButton(t(moreReady ? "build.buildMore" : "build.rebuild"))}
        </div>
      )}

      <RetentionDialog open={retentionOpen} onOpenChange={setRetentionOpen} videoId={videoId} />

      <ExportReviewDialog
        open={exportReviewOpen}
        onOpenChange={setExportReviewOpen}
        videoId={videoId}
        onDone={(box) => setIssues({ list: box.issues, markdown: box.markdown })}
      />

      <ConfirmDialog
        open={handoverBlocked !== null}
        onOpenChange={(next) => {
          if (!next) setHandoverBlocked(null);
        }}
        title={t("handover.title")}
        description={handoverBlocked?.reasons ?? ""}
        confirmLabel={t("handover.anyway")}
        destructive={false}
        onConfirm={async () => {
          const retry = handoverBlocked?.retry;
          setHandoverBlocked(null);
          if (retry) await retry();
        }}
      />
      <IssuesDialog
        open={issuesOpen}
        onOpenChange={setIssuesOpen}
        videoId={videoId}
        issues={issues.list}
        markdown={issues.markdown}
        toMake={toMake}
        onToMake={setToMake}
        onChanged={(list, markdown, keepOpen) => {
          setIssues({ list, markdown });
          // Nothing open any more: the box closes itself (not while it shows what the AI just did).
          if (!keepOpen && toMake.every((i) => i.reason === "seated" || i.reason === "hands") && list.every((i) => i.status !== "open")) setIssuesOpen(false);
        }}
        onRebuild={() => {
          setIssuesOpen(false);
          setBuildOpen(true);
        }}
      />

      {plan && (loading || buildView) && (
        <AgentBuildView videoId={videoId} range={buildRange} percent={exportStep && !loading ? 99 : buildProgress.percent} label={exportStep && !loading ? t(exportStep === "mp4" ? "build.exportingMp4" : "build.exporting") : buildProgress.label} events={buildProgress.allEvents} done={!loading && !exportStep} onFinished={closeBuildView} />
      )}
      {exporting && <BuildProgressBar progress={{ running: true, percent: 99, label: t(capcut ? "build.exporting" : "build.exportingCode") }} title={t(capcut ? "build.exportingTitle" : "build.exportingCodeTitle")} />}

      {/* Saved with the build: out of date once more scenes have their pictures (then "Dựng thêm cảnh mới" says so). */}
      {plan?.pictureGate?.nextScene != null && !moreReady && !editorShown && (
        <Alert>
          <AlertDescription>
            {t("pictureGate", {
              to: plan.pictureGate.toScene,
              next: plan.pictureGate.nextScene,
            })}
          </AlertDescription>
        </Alert>
      )}

      {exported && (
        <Alert>
          <AlertDescription>
            {t("export.done", {
              name: exported.folderName,
              duration: clock(exported.durationMs),
            })}
            {exported.mp4 && <span className="mt-1 block font-medium">{t("export.mp4", { file: exported.mp4.file })}</span>}
            {exported.mp4 && mp4Review && (
              <span className="mt-1 flex flex-wrap items-center gap-2">
                {mp4Review.running ? (
                  <>
                    <Spinner className="size-3.5" />
                    {t("export.mp4Reviewing")}
                  </>
                ) : mp4Review.result ? (
                  <>
                    {t("export.mp4Reviewed", {
                      found: mp4Review.result.found,
                      frames: mp4Review.result.framesRead,
                      lufs: mp4Review.result.loudnessLufs !== undefined ? mp4Review.result.loudnessLufs.toFixed(1) : "?",
                      silences: mp4Review.result.silences.length,
                    })}
                    {mp4Review.result.found > 0 && (
                      <Button type="button" variant="outline" size="sm" className="h-7 rounded-full" onClick={() => setIssuesOpen(true)}>
                        {t("export.mp4OpenIssues")}
                      </Button>
                    )}
                    {mp4Review.result.standard && <FilmStandardChips table={mp4Review.result.standard} />}
                  </>
                ) : (
                  <span className="text-red-500 dark:text-red-400">{t("export.mp4ReviewFailed", { error: mp4Review.error ?? "" })}</span>
                )}
              </span>
            )}
            {exported.note && (
              <span className="mt-1 block text-amber-600 dark:text-amber-400">
                {exported.note}
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {codeExported && (
        <Alert>
          <AlertDescription>
            {t("export.codeDone", {
              name: codeExported.name,
              duration: clock(codeExported.durationMs),
              size: `${codeExported.width}×${codeExported.height}`,
              seconds: codeExported.seconds,
              drawn: codeExported.parts.drawn,
              kept: codeExported.parts.kept,
            })}
            {mp4Review && (
              <span className="mt-1 flex flex-wrap items-center gap-2">
                {mp4Review.running ? (
                  <>
                    <Spinner className="size-3.5" />
                    {t("export.mp4Reviewing")}
                  </>
                ) : mp4Review.result ? (
                  <>
                    {t("export.mp4Reviewed", {
                      found: mp4Review.result.found,
                      frames: mp4Review.result.framesRead,
                      lufs: mp4Review.result.loudnessLufs !== undefined ? mp4Review.result.loudnessLufs.toFixed(1) : "?",
                      silences: mp4Review.result.silences.length,
                    })}
                    {mp4Review.result.found > 0 && (
                      <Button type="button" variant="outline" size="sm" className="h-7 rounded-full" onClick={() => setIssuesOpen(true)}>
                        {t("export.mp4OpenIssues")}
                      </Button>
                    )}
                    {mp4Review.result.standard && <FilmStandardChips table={mp4Review.result.standard} />}
                  </>
                ) : (
                  <span className="text-red-500 dark:text-red-400">{t("export.mp4ReviewFailed", { error: mp4Review.error ?? "" })}</span>
                )}
              </span>
            )}
            {codeExported.note && <span className="mt-1 block text-amber-600 dark:text-amber-400">{codeExported.note}</span>}
          </AlertDescription>
        </Alert>
      )}

      {plan && (
        <>
          {/* After the build the editor stays: the real video to play, and its sounds, music and words to change. */}
          {!(loading || buildView) && (
            <EditWorkspace
              key={plan.builtAt ?? "plan"}
              videoId={videoId}
              videoName={videoName}
              plan={plan}
              busy={loading}
              exporting={exporting}
              canExport={scenes.length > 0}
              onSaved={() => void load()}
              onExport={() => void exportToCapcut()}
              onExportMp4={(resolution, engine) => void (engine === "code" ? exportCodeMp4(resolution) : exportToCapcut(undefined, true, true, resolution))}
              onOpenSettings={() => setSettingsOpen(true)}
              {...(editorHeader ? { header: editorHeader } : {})}
              onBusyChange={onBusyChange}
              subtitlesOff={subtitlesOff}
              onToggleSubtitles={() => void toggleSubtitles()}
            />
          )}

          {/* Everything that isn't editing the video: skill, narration, export range, CapCut sync, overview. */}
          <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
            <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-3xl">
              <SheetHeader>
                <SheetTitle>{t("settings.title")}</SheetTitle>
                <SheetDescription>{t("description")}</SheetDescription>
              </SheetHeader>
              <div className="space-y-5">
                {/* The editing skill: its recipe is what the CapCut export does. */}
                <section className="space-y-3 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1 basis-64 space-y-1.5">
                      <Label
                        htmlFor="edit-skill"
                        className="text-sm font-semibold text-gray-800 dark:text-white/90"
                      >
                        {t("skill.label")}
                      </Label>
                      <Select
                        value={skillChoice}
                        onValueChange={(v) => void chooseSkill(v as string)}
                      >
                        <SelectTrigger
                          id="edit-skill"
                          className="w-full sm:w-80"
                        >
                          <SelectValue>
                            {() =>
                              skillChoice === ANALYSIS_SKILL
                                ? t("skill.fromAnalysis", {
                                    name:
                                      plan.editSkill?.name ??
                                      t("skill.defaultRecipe"),
                                  })
                                : (editSkills.find(
                                    (skill) => skill.id === skillChoice,
                                  )?.name ?? "")
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={ANALYSIS_SKILL}>
                            {t("skill.analysisOption")}
                          </SelectItem>
                          {editSkills.map((skill) => (
                            <SelectItem key={skill.id} value={skill.id}>
                              {skill.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() => setLearnOpen(true)}
                    >
                      {t("skill.learn")}
                    </Button>
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400">{t("skill.rules")}</p>
                </section>
                <LearnStyleDialog
                  open={learnOpen}
                  onOpenChange={setLearnOpen}
                  onLearned={onLearned}
                />

                {/* Overview */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    {
                      label: t("stats.duration"),
                      value: clock(plan.timeline.durationMs),
                    },
                    { label: t("stats.scenes"), value: scenes.length },
                    { label: t("stats.shots"), value: totals.shots },
                    {
                      label: t("stats.images"),
                      value: `${totals.images}/${totals.imagesWanted}`,
                    },
                    { label: t("stats.subtitles"), value: totals.subtitles },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-2xl bg-gray-50 px-4 py-3 dark:bg-white/[0.04]"
                    >
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {stat.label}
                      </p>
                      <p className="mt-1 text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </div>
                {plan.estimatedTiming && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("estimatedTiming")}
                  </p>
                )}

                {/* The builder's own check: what to redo, and in which step */}
                <BuildScoreLine videoId={videoId} builtAt={plan.builtAt} />
                <PlanChecks diagnostics={plan.diagnostics} videoId={videoId} onOpenIssues={() => setIssuesOpen(true)} />

                {/* What's missing */}
                {warningsByCode.length > 0 && (
                  <div className="space-y-3 rounded-2xl bg-amber-50 p-4 dark:bg-amber-500/10">
                    <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                      {t("warningsTitle")}
                    </p>
                    {warningsByCode.map(({ code, items }) => (
                      <details key={code} className="group text-sm">
                        <summary className="cursor-pointer text-amber-800 dark:text-amber-300">
                          {t(`warnings.${code}.title`, {
                            count:
                              code === "noNarration"
                                ? Number(items[0]?.detail ?? 0)
                                : items.length,
                          })}
                        </summary>
                        {code !== "noNarration" && (
                          <ul className="mt-2 space-y-1 ps-4 text-xs text-gray-600 dark:text-gray-400">
                            {items.slice(0, WARNINGS_SHOWN).map((w, i) => (
                              <li key={i} className="list-disc">
                                {describeWarning(w)}
                              </li>
                            ))}
                            {items.length > WARNINGS_SHOWN && (
                              <li className="list-none text-gray-500 dark:text-gray-500">
                                {t("andMore", {
                                  count: items.length - WARNINGS_SHOWN,
                                })}
                              </li>
                            )}
                          </ul>
                        )}
                        {code === "noNarration" && (
                          <p className="mt-2 ps-4 text-xs text-gray-600 dark:text-gray-400">
                            {t("warnings.noNarration.hint")}
                          </p>
                        )}
                      </details>
                    ))}
                  </div>
                )}

                {/* Export */}
                <section className="space-y-3 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                      {t(capcut ? "export.title" : "export.titleCodeOnly")}
                    </h3>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                      {t(capcut ? "export.description" : "export.descriptionCodeOnly")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-plan-from">
                        {t("export.fromScene")}
                      </Label>
                      <Input
                        id="edit-plan-from"
                        type="number"
                        min={1}
                        className="w-28"
                        placeholder="1"
                        value={fromScene}
                        onChange={(e) => setFromScene(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-plan-to">
                        {t("export.toScene")}
                      </Label>
                      <Input
                        id="edit-plan-to"
                        type="number"
                        min={1}
                        className="w-28"
                        placeholder={String(scenes.at(-1)?.sceneIndex ?? "")}
                        value={toScene}
                        onChange={(e) => setToScene(e.target.value)}
                      />
                    </div>
                    {capcut && (
                      <Button
                        type="button"
                        className="gap-1.5 rounded-full"
                        disabled={exporting || scenes.length === 0}
                        onClick={() => void exportToCapcut()}
                      >
                        {exporting && <Spinner className="size-4" />}
                        {exporting ? t("export.working") : t("export.button")}
                      </Button>
                    )}
                  </div>
                </section>

                {/* Two-way sync: hand edits read back from CapCut, kept through every rebuild. */}
                {capcut && (
                  <CapcutSyncPanel
                    videoId={videoId}
                    edits={plan.edits}
                    refreshKey={exported?.folderName ?? codeExported?.name ?? null}
                    onSaved={() => void load()}
                  />
                )}

                {/* Timeline overview, scene by scene */}
                <section className="space-y-2">
                  <h3 className="px-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                    {t("stats.scenes")}{" "}
                    <span className="text-xs font-normal text-gray-400 tabular-nums dark:text-gray-500">
                      {scenes.length}
                    </span>
                  </h3>
                  <div className="flex flex-col gap-0.5">
                    {scenes.map((scene) => {
                      const complete = scene.images >= scene.imagesWanted;
                      return (
                        <div
                          key={scene.sceneIndex}
                          className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start"
                        >
                          {/* Numbered cover, like the scene tiles of steps 1–2: brand when its images are all placed. */}
                          <span
                            className={cn(
                              "flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-base font-semibold text-white tabular-nums shadow-theme-xs",
                              complete
                                ? "from-brand-400 to-brand-600"
                                : "from-amber-300 to-orange-400",
                            )}
                          >
                            {scene.sceneIndex}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-gray-800 tabular-nums dark:text-white/90">
                              {t("table.scene")} {scene.sceneIndex} ·{" "}
                              {clock(scene.startMs)}–
                              {clock(scene.startMs + scene.durationMs)}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-gray-500 tabular-nums dark:text-gray-400">
                              {t("table.shots")} {scene.shots} ·{" "}
                              {t("table.subtitles")} {scene.subtitles}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums",
                              complete
                                ? "bg-brand-500/15 text-brand-700 dark:text-brand-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                            )}
                          >
                            {t("table.images")} {scene.images}/
                            {scene.imagesWanted}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}
