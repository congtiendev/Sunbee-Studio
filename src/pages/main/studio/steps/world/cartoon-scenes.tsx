import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { BrushIcon, CameraIcon, CheckIcon, UserIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  CartoonBuildRequest,
  CartoonFilmState,
  CartoonItem,
  CartoonScene,
  CartoonStage,
} from "@shared/cartoon-film";
import type {
  ProductPhotoNeed,
  VideoProductImage,
} from "@shared/product-images";
import type { FrameRatio } from "@shared/types";
import { CHECKER, ImportZipButton, SlotCard } from "../product-photos-parts";
import type { Photos } from "../use-product-photos";
import { Segmented } from "./segmented";

export interface PhotoPlace {
  need: ProductPhotoNeed;
  slot: number;
  image: VideoProductImage | null;
}

const VIEWS = ["scenes", "fix"] as const;
type View = (typeof VIEWS)[number];
const KINDS = ["all", "bg", "prop", "person"] as const;
type Kind = (typeof KINDS)[number];

const MUTED = "text-xs text-gray-500 dark:text-gray-400";
const PANEL =
  "rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]";
const HEAD =
  "flex h-10 shrink-0 items-center gap-2 border-b border-gray-200 px-3 text-[11px] font-semibold tracking-wide text-gray-500 uppercase dark:border-gray-800 dark:text-gray-400";
const TAG_HEAD =
  "rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200";
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** A stable ref: it runs when another scene becomes the current one, so the rail follows. */
const keepInView = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });

/**
 * Step "Thế giới" of a cartoon code video in the look of step "Tài nguyên": the scenes on the left with how far each
 * is, the scene picked in the middle (its film once drawn, its product photos as cards), and what is still missing on
 * the right. The filters of the drawings view stay. Only the view: the step does the work.
 */
export default function CartoonScenes({
  videoId,
  state,
  placesOf,
  photos,
  running,
  onBuild,
  onPrompt,
}: {
  videoId: string;
  state: CartoonFilmState;
  placesOf: (scene: number) => PhotoPlace[];
  photos: Photos;
  running: boolean;
  onBuild: (request: Omit<CartoonBuildRequest, "videoId">) => void;
  onPrompt: (slot: number) => void;
}) {
  const t = useTranslations("videoStudio.cartoon");
  const tViewer = useTranslations("videoStudio.artViewer");
  const { scenes, ratio, job } = state;
  const [view, setView] = useState<View>("scenes");
  const [kind, setKind] = useState<Kind>("all");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missingOf = (n: number) => placesOf(n).filter((p) => !p.image).length;
  /** How far a scene is: the things listed to draw (drawn once the scene is filmed) plus its product photos. */
  const progressOf = (s: CartoonScene) => {
    const places = placesOf(s.index);
    const items = s.plan?.items.length ?? 0;
    const drawn = s.status === "built";
    const total = items + places.length;
    if (total === 0) return { done: drawn ? 1 : 0, of: 1 };
    return {
      done: (drawn ? items : 0) + places.filter((p) => p.image).length,
      of: total,
    };
  };
  const needsFix = (s: CartoonScene) =>
    s.problems.length > 0 || missingOf(s.index) > 0;
  const firstTodo = scenes.find((s) => missingOf(s.index) > 0) ?? scenes[0];
  const [sceneIndex, setSceneIndex] = useState<number | undefined>(
    firstTodo?.index,
  );
  const scene = scenes.find((s) => s.index === sceneIndex) ?? firstTodo;
  const shown = scenes.filter(
    (s) =>
      (view === "scenes" || needsFix(s)) &&
      (!onlyMissing || missingOf(s.index) > 0),
  );
  const missingTotal = scenes.filter((s) => missingOf(s.index) > 0).length;

  // ↑ ↓ change scene (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest("[role=dialog]"))
      )
        return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const at = shown.findIndex((s) => s.index === scene?.index);
      const next = shown[at + (e.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      setSceneIndex(next.index);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, scene]);

  if (!scene) return null;
  const places = placesOf(scene.index);
  const mine = progressOf(scene);
  const stage = job.stages[scene.index];
  const active = stage !== undefined && stage !== "done";
  const built = scene.status === "built";
  const showProducts = kind === "all" || kind === "prop";
  const showFilm = kind === "all";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          value={view}
          onChange={(v) => setView(v as View)}
          options={VIEWS.map((v) => ({
            value: v,
            label: tViewer(`views.${v === "fix" ? "flags" : v}`),
            badge: v === "fix" ? scenes.filter(needsFix).length : 0,
          }))}
        />
        <Segmented
          value={kind}
          onChange={(v) => setKind(v as Kind)}
          options={KINDS.map((k) => ({
            value: k,
            label: tViewer(`kinds.${k}`),
            badge: 0,
          }))}
        />
        <div className="ms-auto flex gap-2">
          <ImportZipButton photos={photos} />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section className={cn(PANEL, "flex min-h-0 flex-col lg:max-h-[75vh]")}>
          <div className={HEAD}>
            {t("rail")}
            <span className="ms-auto inline-flex gap-0.5 rounded-lg bg-gray-100 p-0.5 normal-case dark:bg-white/5">
              {[false, true].map((only) => (
                <button
                  key={String(only)}
                  type="button"
                  onClick={() => setOnlyMissing(only)}
                  aria-pressed={onlyMissing === only}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium tracking-normal",
                    onlyMissing === only
                      ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white"
                      : "text-gray-500 dark:text-gray-400",
                  )}
                >
                  {only
                    ? t("railMissing", { count: missingTotal })
                    : t("railAll", { count: scenes.length })}
                </button>
              ))}
            </span>
          </div>
          <ul className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5">
            {shown.map((s) => (
              <SceneRow
                key={s.index}
                ref={s.index === scene.index ? keepInView : undefined}
                videoId={videoId}
                ratio={ratio}
                scene={s}
                current={s.index === scene.index}
                stage={job.stages[s.index]}
                progress={progressOf(s)}
                thumb={placesOf(s.index).find((p) => p.image)?.image ?? null}
                onPick={() => setSceneIndex(s.index)}
              />
            ))}
            {shown.length === 0 && (
              <li className={cn(MUTED, "p-3")}>{t("railEmpty")}</li>
            )}
          </ul>
        </section>

        <section className={cn(PANEL, "flex min-h-0 flex-col")}>
          <div className="space-y-1 border-b border-gray-200 p-3 dark:border-gray-800">
            <div className="flex items-start gap-3">
              <h3 className="min-w-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white/90">
                {t("scene", { n: scene.index })}
                {scene.place && (
                  <span className="ms-2 font-normal text-gray-500 dark:text-gray-400">
                    {scene.place}
                  </span>
                )}
                {scene.durationMs > 0 && (
                  <span className="ms-2 font-normal text-gray-500 dark:text-gray-400">
                    · {seconds(scene.durationMs)}
                  </span>
                )}
              </h3>
              <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 tabular-nums dark:bg-amber-500/15 dark:text-amber-300">
                {active ? t(`stage.${stage}`) : `${mine.done}/${mine.of}`}
              </span>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {scene.narration}
            </p>
          </div>

          <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
            {showFilm && (
              <Film
                key={`${scene.index}-${scene.builtAt}`}
                videoId={videoId}
                ratio={ratio}
                scene={scene}
                running={running}
                onBuild={onBuild}
              />
            )}
            {showProducts && places.length > 0 && (
              <div className="space-y-2">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={TAG_HEAD}>{t("products")}</span>
                  <span className={MUTED}>
                    {t("productsHint", { count: places.length })}
                  </span>
                </p>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
                  {places.map(({ need, slot, image }) => (
                    <SlotCard
                      key={slot}
                      image={image}
                      need={need}
                      slot={slot}
                      scene={scene.index}
                      compact
                      photos={photos}
                      onPrompt={() => onPrompt(slot)}
                    />
                  ))}
                </ul>
              </div>
            )}
            {scene.plan
              ? scene.plan.shots.map((shot) => {
                  const items = scene.plan!.items.filter(
                    (i) =>
                      i.shot === shot.order &&
                      (kind === "all" || i.kind === kind),
                  );
                  if (items.length === 0) return null;
                  return (
                    <div key={shot.order} className="space-y-2">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className={TAG_HEAD}>
                          {t("shotOf", {
                            n: shot.order,
                            total: scene.plan!.shots.length,
                          })}
                        </span>
                        <span className="text-xs text-gray-700 dark:text-gray-300">
                          {shot.framing}
                        </span>
                      </p>
                      <p className={MUTED}>{shot.what}</p>
                      <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
                        {items.map((item) => (
                          <ItemCard
                            key={item.name + item.shot}
                            item={item}
                            drawn={built}
                          />
                        ))}
                      </ul>
                    </div>
                  );
                })
              : null}
            {!showFilm && !showProducts && !scene.plan && (
              <p className={MUTED}>{t("kindEmpty")}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function SceneRow({
  ref,
  videoId,
  ratio,
  scene,
  current,
  stage,
  progress,
  thumb,
  onPick,
}: {
  ref?: (element: HTMLElement | null) => void;
  videoId: string;
  ratio: FrameRatio;
  scene: CartoonScene;
  current: boolean;
  stage: CartoonStage | undefined;
  progress: { done: number; of: number };
  thumb: VideoProductImage | null;
  onPick: () => void;
}) {
  const t = useTranslations("videoStudio.cartoon");
  const active = stage !== undefined && stage !== "done";
  const percent = Math.round((100 * progress.done) / progress.of);
  return (
    <li>
      <button
        ref={ref}
        type="button"
        data-cartoon-scene={scene.index}
        id={`scene-row-${scene.index}`}
        onClick={onPick}
        aria-current={current}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-lg border p-1.5 text-start transition-colors",
          current
            ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10"
            : "border-transparent hover:bg-gray-50 dark:hover:bg-white/5",
        )}
      >
        <span className="relative block h-11 w-16 shrink-0 overflow-hidden rounded-md">
          {scene.status === "built" ? (
            <video
              src={`${apiClient.codeVideo.cartoonMediaUrl(videoId, scene.index, `${scene.builtAt ?? ""}${ratio}`)}#t=0.5`}
              preload="metadata"
              muted
              className="size-full bg-black object-cover"
            />
          ) : thumb ? (
            <span className={cn("block size-full p-0.5", CHECKER)}>
              <img
                src={apiClient.videos.productImages.fileUrl(thumb.fileId)}
                alt=""
                loading="lazy"
                className="size-full object-contain"
              />
            </span>
          ) : (
            <span className="flex size-full items-center justify-center bg-brand-500 text-lg font-semibold text-white">
              {scene.index}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex items-baseline gap-1.5">
            <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-gray-900 dark:text-white/90">
              {t("scene", { n: scene.index })}
            </span>
            <span className="truncate text-[11px] text-gray-500 dark:text-gray-400">
              {scene.place}
            </span>
          </span>
          <span className="line-clamp-1 block text-[11px] text-gray-500 dark:text-gray-400">
            {scene.narration}
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
              <span
                className={cn(
                  "block h-full rounded-full",
                  percent === 100 ? "bg-emerald-500" : "bg-amber-500",
                )}
                style={{ width: `${percent}%` }}
              />
            </span>
            <span
              data-live="stage"
              className="text-[11px] text-gray-500 tabular-nums dark:text-gray-400"
            >
              {active ? t(`stage.${stage}`) : `${progress.done}/${progress.of}`}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** The scene's film: the clip once drawn, what the last look found, and the note that mends or redraws it. */
function Film({
  videoId,
  ratio,
  scene,
  running,
  onBuild,
}: {
  videoId: string;
  ratio: FrameRatio;
  scene: CartoonScene;
  running: boolean;
  onBuild: (request: Omit<CartoonBuildRequest, "videoId">) => void;
}) {
  const t = useTranslations("videoStudio.cartoon");
  const [note, setNote] = useState("");
  const built = scene.status === "built";
  const drawn = built || scene.status === "drawn";
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200">
          {t("filmTag")}
        </span>
        <span className={MUTED}>
          {t(
            `status.${built && scene.problems.length ? "flawed" : scene.status}`,
          )}
          {scene.shots > 0 && ` · ${t("shots", { count: scene.shots })}`}
        </span>
      </p>
      {built ? (
        <video
          className={cn(
            "w-full rounded-lg bg-black",
            ratio === "9:16" ? "max-w-xs" : "max-h-[70vh]",
          )}
          style={{ aspectRatio: ratio.replace(":", " / ") }}
          controls
          preload="none"
          src={apiClient.codeVideo.cartoonMediaUrl(
            videoId,
            scene.index,
            `${scene.builtAt ?? ""}${ratio}`,
          )}
        />
      ) : (
        <div
          className={cn(
            "flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 text-gray-400 dark:border-gray-700",
            ratio === "9:16" ? "max-w-xs" : "max-h-[70vh]",
          )}
          style={{ aspectRatio: ratio.replace(":", " / ") }}
        >
          <CameraIcon className="size-6" />
          <span className="text-xs">{t("notDrawn")}</span>
        </div>
      )}
      {scene.problems.length > 0 && (
        <ul className="list-disc space-y-1 ps-5 text-xs text-amber-600 dark:text-amber-400">
          {scene.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {drawn ? (
        <div className="space-y-2">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("notePlaceholder")}
            rows={2}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={running || !note.trim()}
              onClick={() =>
                onBuild({ scenes: [scene.index], redo: true, note })
              }
            >
              {t("fix")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={running}
              onClick={() => onBuild({ scenes: [scene.index], redo: true })}
            >
              {t("redo")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={running}
          onClick={() => onBuild({ scenes: [scene.index] })}
        >
          {t("drawOne")}
        </Button>
      )}
    </div>
  );
}

/** A thing listed to draw: shown before it exists (dashed, "Chưa vẽ"), and as drawn once its scene is filmed. */
function ItemCard({ item, drawn }: { item: CartoonItem; drawn: boolean }) {
  const t = useTranslations("videoStudio.cartoon");
  const Icon =
    item.kind === "person"
      ? UserIcon
      : item.kind === "bg"
        ? CameraIcon
        : BrushIcon;
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-lg border",
        drawn
          ? "border-gray-200 dark:border-gray-800"
          : "border-dashed border-gray-300 dark:border-gray-700",
      )}
    >
      <div
        className={cn(
          "flex aspect-4/3 flex-col items-center justify-center gap-2",
          drawn
            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"
            : cn(CHECKER, "text-gray-400"),
        )}
      >
        {drawn ? <CheckIcon className="size-6" /> : <Icon className="size-6" />}
        <span className="text-xs">
          {drawn ? t("itemDrawn") : t("itemNotDrawn")}
        </span>
      </div>
      <div className="space-y-1.5 p-2">
        <p
          className="line-clamp-3 text-xs leading-snug text-gray-700 dark:text-gray-300"
          title={item.description}
        >
          {item.description}
        </p>
        <div className="flex flex-wrap gap-1 text-[11px]">
          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
            {item.name}
          </span>
          <span className="rounded bg-violet-100 px-1.5 py-0.5 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
            {t("tagCode")}
          </span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            {t(item.kind === "bg" ? "tagFrame" : "tagCutout")}
          </span>
        </div>
      </div>
    </li>
  );
}
