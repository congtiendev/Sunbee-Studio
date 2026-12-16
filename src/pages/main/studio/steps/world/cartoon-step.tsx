import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { FRAME_RATIOS } from "@shared/frame-ratio";
import {
  photosBySlot,
  productImagesProblem,
  productPhotoPrompt,
} from "@shared/product-images";
import type { FrameRatio } from "@shared/types";
import type {
  CartoonBuildRequest,
  CartoonFilmState,
  CartoonStage,
} from "@shared/cartoon-film";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import type { StepComponentProps } from "../registry";
import { ChevronLeftIcon, ChevronRightIcon } from "@/icons";
import Drawings from ".";
import CartoonScenes from "./cartoon-scenes";
import ProductPhotosPanel from "../product-photos-panel";
import { PromptDialog } from "../product-photos-parts";
import { useProductPhotos } from "../use-product-photos";

const RUNNING_POLL_MS = 3000;
const IDLE_POLL_MS = 8000;
const HEADING = "text-sm font-semibold text-gray-900 dark:text-white/90";
const MUTED = "text-xs text-gray-500 dark:text-gray-400";
/** The job each stage of a scene's work is, named for it in English (the cursors' tags), and its colour in the team. */
const STAGE_AGENT: Partial<
  Record<CartoonStage, { name: string; member: number }>
> = {
  plan: { name: "Planner", member: 5 },
  voice: { name: "Narrator", member: 0 },
  write: { name: "Writer", member: 1 },
  check: { name: "Checker", member: 2 },
  look: { name: "Reviewer", member: 3 },
  film: { name: "Cameraman", member: 4 },
};

/**
 * Step "Thế giới" of a code video in "Hoạt hình": pick a stretch of scenes and press one button — each is written as
 * Python on the drawing kit by the AI, checked, looked at and filmed. Agent cursors show who is doing what, on the
 * scene they work on. Nothing starts by itself.
 */
export default function CartoonStep(props: StepComponentProps) {
  const { videoId, onBlockNext } = props;
  const t = useTranslations("videoStudio.cartoon");
  const photos = useProductPhotos(videoId);
  const photoState = photos.state?.required ? photos.state : null;
  const [promptFor, setPromptFor] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Missing product photos keep "Tiếp theo" off. */
  const problem = useMemo(
    () =>
      photoState
        ? productImagesProblem(photoState.images, photoState.plan)
        : null,
    [photoState],
  );
  useEffect(() => {
    onBlockNext?.(problem);
    return () => onBlockNext?.(null);
  }, [problem, onBlockNext]);
  const [state, setState] = useState<CartoonFilmState | null>(null);
  const [error, setError] = useState("");
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  /** Drawings the video already has (drawn by hand before): they keep the drawings view; others get the scenes view. */
  const [hasArt, setHasArt] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    apiClient.editPlan
      .savedTimeline(videoId)
      .then((saved) => active && setHasArt(Boolean(saved.plan)))
      .catch(() => active && setHasArt(false));
    return () => {
      active = false;
    };
  }, [videoId]);

  const load = useCallback(
    () =>
      apiClient.codeVideo.cartoon(videoId).then((next) => {
        setState(next);
        setError("");
      }),
    [videoId],
  );
  const fail = (err: unknown) =>
    setError(err instanceof Error ? err.message : String(err));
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

  const pickRatio = (ratio: FrameRatio) => {
    if (!state || ratio === state.ratio) return;
    setError("");
    setState({ ...state, ratio });
    apiClient.videos.setFrameRatio(videoId, ratio).catch((err) => {
      fail(err);
      load().catch(fail);
    });
  };

  const build = (request: Omit<CartoonBuildRequest, "videoId">) => {
    setError("");
    apiClient.codeVideo
      .cartoonBuild({ videoId, ...request })
      .then(setState)
      .catch(fail);
  };

  const agents: LiveAgent[] = useMemo(() => {
    if (!state?.job.running) return [];
    return Object.entries(state.job.stages).flatMap(([scene, stage]) => {
      const agent = STAGE_AGENT[stage];
      if (!agent) return [];
      return [
        {
          id: `scene${scene}`,
          name: agent.name,
          member: agent.member,
          targets: [
            `[data-cartoon-scene="${scene}"] [data-live=stage]`,
            `[data-cartoon-scene="${scene}"]`,
          ],
          roam: ["[data-cartoon-scene]", "[data-live=count]"],
        } satisfies LiveAgent,
      ];
    });
  }, [state]);

  if (!state) {
    return error ? (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  const first = state.scenes[0]?.index ?? 0;
  const last = state.scenes.at(-1)?.index ?? 0;
  const lo = from ?? first;
  const hi = Math.max(lo, to ?? Math.min(last, lo + 5));
  const asked = state.scenes
    .filter((s) => s.index >= lo && s.index <= hi)
    .map((s) => s.index);
  const built = state.scenes.filter((s) => s.status === "built").length;
  const { job } = state;
  const plan = photoState?.plan ?? null;
  const slots = plan
    ? photosBySlot(photoState!.images, plan.photos.length)
    : [];
  /** The photo places of one scene: a photo shared by several scenes shows under each. */
  const placesOf = (scene: number) =>
    (plan?.photos ?? []).flatMap((need, slot) =>
      need.scenes.includes(scene)
        ? [{ need, slot, image: slots[slot] ?? null }]
        : [],
    );
  const onDropFiles = (e: React.DragEvent) => {
    if (!photoState) return;
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0 && photos.busy === null)
      void photos.importFiles(files);
  };

  return (
    <div
      className={cn(
        "relative space-y-4 rounded-xl border-b border-gray-200 pb-5 dark:border-gray-800",
        dragging &&
          "outline-2 -outline-offset-2 outline-brand-500 outline-dashed",
      )}
      onDragOver={(e) => {
        if (!photoState || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={onDropFiles}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className={HEADING}>{t("title")}</p>
          <p className={`${MUTED} max-w-3xl`}>{t("intro")}</p>
          <p data-live="count" className={MUTED}>
            {t("clips", { count: built, total: state.scenes.length })}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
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
                  onClick={() => pickRatio(r)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md px-2.5 text-xs font-semibold tabular-nums transition-colors",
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
          <div className="space-y-1">
            <span className={`${MUTED} block`}>{t("range")}</span>
            <div className="flex h-9 items-center gap-1.5">
              <SceneStepper
                label={t("from")}
                value={lo}
                options={state.scenes.map((s) => s.index)}
                disabled={running}
                onChange={(v) => {
                  setFrom(v);
                  if (v > hi) setTo(v);
                }}
              />
              <span aria-hidden className="text-gray-400">
                →
              </span>
              <SceneStepper
                label={t("to")}
                value={hi}
                options={state.scenes
                  .map((s) => s.index)
                  .filter((n) => n >= lo)}
                disabled={running}
                onChange={setTo}
              />
            </div>
          </div>
          <Button
            disabled={running || !state.ready || asked.length === 0}
            onClick={() => build({ scenes: asked })}
          >
            {running && <Spinner className="size-4" />}
            {running ? t("drawing") : t("draw")}
          </Button>
        </div>
      </div>

      {!state.ready && (
        <Alert variant="destructive">
          <AlertDescription>{t("notReady")}</AlertDescription>
        </Alert>
      )}

      {running && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <Spinner className="size-4" />
            {job.step}
          </p>
          {job.total > 0 && <Progress value={(job.done / job.total) * 100} />}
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

      <ProductPhotosPanel photos={photos} cards={false} />

      {hasArt === null ? null : hasArt ? (
        <Drawings {...props} />
      ) : (
        <CartoonScenes
          videoId={videoId}
          state={state}
          placesOf={placesOf}
          photos={photos}
          running={running}
          onBuild={build}
          onPrompt={setPromptFor}
        />
      )}

      <PromptDialog
        text={
          plan && promptFor !== null && plan.photos[promptFor]
            ? productPhotoPrompt(
                photoState!.product,
                plan.photos[promptFor],
                photoState!.references.length > 0,
              )
            : null
        }
        hasReference={(photoState?.references.length ?? 0) > 0}
        onClose={() => setPromptFor(null)}
      />
      <LiveCursors
        agents={agents}
        crew={crewSize(asked.length, 2)}
        finale={null}
      />
    </div>
  );
}

/** A scene number with a step each way: the arrows walk through the scenes there are. */
function SceneStepper({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const at = Math.max(0, options.indexOf(value));
  const step = (by: number) => {
    const next = options[at + by];
    if (next !== undefined) onChange(next);
  };
  const arrow =
    "flex size-8 cursor-pointer items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white";
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-9 items-center rounded-lg border border-gray-300 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-900"
    >
      <button
        type="button"
        aria-label={`${label} −`}
        className={arrow}
        disabled={disabled || at <= 0}
        onClick={() => step(-1)}
      >
        <ChevronLeftIcon className="size-4 rtl:rotate-180" />
      </button>
      <span
        className="min-w-9 px-1 text-center text-sm font-semibold text-gray-900 tabular-nums dark:text-white/90"
        title={label}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={`${label} +`}
        className={arrow}
        disabled={disabled || at >= options.length - 1}
        onClick={() => step(1)}
      >
        <ChevronRightIcon className="size-4 rtl:rotate-180" />
      </button>
    </div>
  );
}
