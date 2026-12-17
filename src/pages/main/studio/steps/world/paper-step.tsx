import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { FRAME_RATIOS } from "@shared/frame-ratio";
import type { FrameRatio } from "@shared/types";
import type { PaperBuildRequest, PaperFilmState, PaperScene, PaperStage } from "@shared/paper-film";
import type { StepComponentProps } from "../registry";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import VoicePanel from "../edit-plan/voice-panel";

/** How often a running job is asked how far it is. */
const RUNNING_POLL_MS = 3000;
const IDLE_POLL_MS = 8000;

const CARD = "rounded-xl border border-gray-200 p-4 dark:border-gray-800";
const HEADING = "text-sm font-semibold text-gray-900 dark:text-white/90";
const MUTED = "text-xs text-gray-500 dark:text-gray-400";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The job each stage of a scene's work is, named for it in English (the cursors' tags), and its colour in the team (as in "Hoạt hình"). */
const STAGE_AGENT: Record<PaperStage, { name: string; member: number }> = {
  plan: { name: "Planner", member: 5 },
  voice: { name: "Narrator", member: 0 },
  write: { name: "Writer", member: 1 },
  check: { name: "Checker", member: 2 },
  look: { name: "Reviewer", member: 3 },
  film: { name: "Cameraman", member: 4 },
};


/**
 * Step "Giấy pop-up", of a code video in that drawing style: each scene is storyboarded, written and filmed by the skill
 * papercraft. Nothing starts by itself.
 */
export default function PaperStep({ videoId }: StepComponentProps) {
  const t = useTranslations("videoStudio.paper");
  const [state, setState] = useState<PaperFilmState | null>(null);
  const [error, setError] = useState("");
  /** The voice was read again after scenes were filmed: they need filming again to match its lengths. */
  const [voiceChanged, setVoiceChanged] = useState(false);

  const load = useCallback(
    () =>
      apiClient.codeVideo.paper(videoId).then((next) => {
        setState(next);
        setError("");
      }),
    [videoId],
  );
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  const running = state?.job.running ?? false;
  useEffect(() => {
    load().catch(fail);
    const timer = setInterval(
      () => {
        if (document.visibilityState === "visible") load().catch(fail);
      },
      running ? RUNNING_POLL_MS : IDLE_POLL_MS,
    );
    return () => clearInterval(timer);
  }, [load, running]);

  /** Another frame shape: saved at once; what was planned or filmed for the old one is made again when scenes are filmed. */
  const pickRatio = (ratio: FrameRatio) => {
    if (!state || ratio === state.ratio || running) return;
    setError("");
    setState({ ...state, ratio });
    apiClient.videos.setFrameRatio(videoId, ratio).catch((err) => {
      fail(err);
      load().catch(fail);
    });
  };

  const build = (request: Omit<PaperBuildRequest, "videoId">) => {
    setError("");
    apiClient.codeVideo
      .paperBuild({ videoId, ...request })
      .then(setState)
      .catch(fail);
  };

  /** One cursor per scene being worked on, standing on that scene's card (or the whole card list while it has none). */
  const agents: LiveAgent[] = useMemo(() => {
    if (!state?.job.running) return [];
    return Object.entries(state.job.stages).map(
      ([scene, stage]) =>
        ({
          id: `scene${scene}`,
          name: STAGE_AGENT[stage].name,
          member: STAGE_AGENT[stage].member,
          targets: [`[data-paper-scene="${scene}"] [data-live=stage]`, `[data-paper-scene="${scene}"]`],
          roam: ["[data-paper-scene]", "[data-live=count]"],
        }) satisfies LiveAgent,
    );
  }, [state]);

  if (!state) {
    return error ? (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  const unbuilt = state.scenes.filter((s) => s.status !== "built").map((s) => s.index);
  const first = unbuilt[0];
  const { job } = state;

  return (
    <div className="relative space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className={HEADING}>{t("title")}</p>
            <p className={MUTED}>{t("intro")}</p>
            <p data-live="count" className={MUTED}>{t("film", { count: state.filmScenes, total: state.scenes.length })}</p>
          </div>
          <div className="space-y-1">
            <span className={`${MUTED} block`}>{t("ratio")}</span>
            <div
              role="radiogroup"
              aria-label={t("ratio")}
              title={t("ratioHint")}
              className="flex h-9 items-center gap-0.5 rounded-lg border border-gray-300 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
            >
              {FRAME_RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={r === state.ratio}
                  disabled={running}
                  onClick={() => pickRatio(r)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md px-2.5 text-xs font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    r === state.ratio
                      ? "bg-brand-500 text-white"
                      : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          {first !== undefined && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={running} onClick={() => build({ scenes: [first] })}>
                {t("buildOne", { n: first })}
              </Button>
              <Button size="sm" disabled={running} onClick={() => build({ scenes: unbuilt })}>
                {t("buildAll", { count: unbuilt.length })}
              </Button>
            </div>
          )}
        </div>
        {running && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <Spinner className="size-4" />
              {job.step}
              {job.total > 0 && <span className="ms-auto font-semibold text-brand-600 tabular-nums dark:text-brand-400">{Math.round((job.done / job.total) * 100)}%</span>}
            </p>
            {/* The bar is there from the start (0% while the first scene is still being read), never missing. */}
            <Progress value={job.total > 0 ? (job.done / job.total) * 100 : 0} />
          </div>
        )}
        {(error || job.error) && (
          <Alert variant="destructive">
            <AlertDescription>{error || job.error}</AlertDescription>
          </Alert>
        )}
        {job.notes.length > 0 && (
          <ul className="list-disc space-y-1 ps-5 text-xs text-amber-600 dark:text-amber-400">
            {job.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </div>

      {/* The narration voice: pick, listen, read the scenes again. Filming uses the voice read here. */}
      <VoicePanel
        videoId={videoId}
        sceneIndices={state.scenes.filter((s) => s.narration).map((s) => s.index)}
        sampleText={state.scenes.find((s) => s.narration)?.narration ?? ""}
        onBusyChange={undefined}
        onGenerated={() => {
          if (state.scenes.some((s) => s.status === "built")) setVoiceChanged(true);
          load().catch(fail);
        }}
      />
      {voiceChanged && !running && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{t("voiceRedo")}</span>
            <Button
              size="sm"
              onClick={() => {
                setVoiceChanged(false);
                build({ scenes: state.scenes.filter((s) => s.status === "built").map((s) => s.index), redo: true });
              }}
            >
              {t("voiceRedoButton", { count: state.scenes.filter((s) => s.status === "built").length })}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {state.scenes.map((scene) => (
        <SceneCard key={scene.index} videoId={videoId} scene={scene} ratio={state.ratio} running={running} onBuild={build} />
      ))}
      <LiveCursors agents={agents} crew={crewSize(unbuilt.length, 2)} finale={null} />
    </div>
  );
}

function SceneCard({
  videoId,
  scene,
  ratio,
  running,
  onBuild,
}: {
  videoId: string;
  scene: PaperScene;
  ratio: FrameRatio;
  running: boolean;
  onBuild: (request: Omit<PaperBuildRequest, "videoId">) => void;
}) {
  const t = useTranslations("videoStudio.paper");
  const [note, setNote] = useState("");
  const built = scene.status === "built";
  const version = scene.builtAt ?? "";
  /** A tall film sits beside its words and shots, never in a wide box; other shapes keep the wide layout (the user, 17/12/2026). */
  const tall = ratio === "9:16";

  return (
    <div className={`${CARD} space-y-3`} data-paper-scene={scene.index}>
      <div className="flex flex-wrap items-center gap-2">
        <p className={HEADING}>
          {t("scene", { n: scene.index })}
          {scene.place && ` · ${scene.place}`}
        </p>
        <Badge data-live="stage" variant="light" size="sm" color={built ? (scene.problems.length ? "warning" : "success") : "gray"}>
          {t(`status.${built && scene.problems.length ? "flawed" : scene.status}`)}
        </Badge>
        {scene.durationMs > 0 && <span className={MUTED}>{seconds(scene.durationMs)}</span>}
        {!built && (
          <Button size="sm" variant="outline" className="ms-auto" disabled={running} onClick={() => onBuild({ scenes: [scene.index] })}>
            {t("buildScene")}
          </Button>
        )}
      </div>

      <div className={tall ? "flex flex-col gap-4 md:flex-row md:items-start" : "space-y-3"}>
        {built && (
          <video
            className={cn(
              "rounded-lg bg-black",
              tall ? "aspect-[9/16] w-52 shrink-0 self-center sm:w-60 md:self-start" : "aspect-video w-full max-w-3xl",
            )}
            controls
            preload="none"
            poster={apiClient.codeVideo.paperMediaUrl(videoId, scene.index, scene.shots[0]?.order ?? 1, version)}
            src={apiClient.codeVideo.paperMediaUrl(videoId, scene.index, "clip", version)}
          />
        )}

        <div className="min-w-0 flex-1 space-y-3">
          {scene.narration && <p className="text-sm text-gray-700 dark:text-gray-300">{scene.narration}</p>}

          {scene.shots.length > 0 && (
            <ol
              className={
                tall
                  ? "divide-y divide-gray-100 rounded-lg border border-gray-100 dark:divide-gray-800 dark:border-gray-800"
                  : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
              }
            >
              {scene.shots.map((shot) => (
                <li key={shot.order} className={tall ? "flex gap-3 p-2" : "space-y-1"}>
                  {built && (
                    <img
                      className={cn(
                        "object-cover",
                        tall ? "aspect-[9/16] w-14 shrink-0 self-start rounded-md bg-black" : "aspect-video w-full rounded-lg",
                      )}
                      loading="lazy"
                      alt={shot.what}
                      src={apiClient.codeVideo.paperMediaUrl(videoId, scene.index, shot.order, version)}
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-medium text-gray-800 dark:text-white/90">
                      {t("shot", { n: shot.order, time: seconds(shot.durationMs) })}
                    </p>
                    <p className={MUTED}>{shot.what}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">{shot.camera}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {scene.problems.length > 0 && (
            <ul className="list-disc space-y-1 ps-5 text-xs text-amber-600 dark:text-amber-400">
              {scene.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}

          {scene.checks && (
            <details className={MUTED}>
              <summary className="cursor-pointer">{t("checks", { done: scene.checks.done.length, skipped: scene.checks.skipped.length })}</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(["done", "skipped"] as const).map((key) => (
                  <div key={key} className="space-y-1">
                    <p className="font-medium text-gray-800 dark:text-white/90">{t(`checked.${key}`)}</p>
                    <ul className="list-disc space-y-1 ps-5">
                      {scene.checks![key].map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}

          {built && (
            <div className="space-y-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} rows={2} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={running || !note.trim()} onClick={() => onBuild({ scenes: [scene.index], redo: true, note })}>
                  {t("fix")}
                </Button>
                <Button size="sm" variant="ghost" disabled={running} onClick={() => onBuild({ scenes: [scene.index], redo: true })}>
                  {t("redo")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
