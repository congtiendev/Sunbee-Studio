import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useTranslations } from "@/i18n";
import { DownloadIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import type { EditReviewExport } from "@shared/edit-plan";
import type { Timeline } from "@shared/timeline";
import type { StepComponentProps } from "../registry";
import { mediaUrl } from "../edit-plan/editor-audio";
import Player from "./player";

interface Shot {
  scene: number;
  order: number;
  startMs: number;
  durationMs: number;
  still: string;
}
interface FilmScene {
  index: number;
  narration: string;
  shots: Shot[];
}

const CAPTIONS_KEY = "sunbee.filmCaptions";
const LISTS = ["scenes", "shots"] as const;
type ListKind = (typeof LISTS)[number];

const clock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

function shotsOf(
  videoId: string,
  timeline: Timeline,
  sceneIndex: number,
): Shot[] {
  const byId = new Map(timeline.media.map((m) => [m.id, m]));
  return timeline.visual
    .filter((clip) => clip.origin?.sceneIndex === sceneIndex)
    .sort((a, b) => a.startMs - b.startMs)
    .map((clip, n) => {
      const media = byId.get(clip.mediaId);
      return {
        scene: sceneIndex,
        order: n + 1,
        startMs: clip.startMs,
        durationMs: clip.durationMs,
        still: media ? mediaUrl(videoId, media.poster ?? media.path) : "",
      };
    });
}

/** One row of the list beside the player, as YouTube draws them: picture with its length, then the words. */
function PlaylistRow({
  still,
  durationMs,
  title,
  meta,
  playing,
  onPlay,
}: {
  still: string;
  durationMs: number;
  title: string;
  meta: string;
  playing: boolean;
  onPlay: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onPlay}
        aria-current={playing}
        className={cn(
          "flex w-full cursor-pointer gap-2 rounded-xl p-1.5 text-start transition-colors",
          playing
            ? "bg-brand-500/10"
            : "hover:bg-gray-100 dark:hover:bg-white/[0.05]",
        )}
      >
        <span className="relative w-40 shrink-0 self-start overflow-hidden rounded-lg bg-black">
          <img
            src={still}
            alt=""
            loading="lazy"
            className="aspect-video w-full object-cover"
          />
          <span className="absolute inset-e-1 bottom-1 rounded bg-black/80 px-1 text-[11px] font-medium text-white tabular-nums">
            {clock(durationMs)}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 text-sm leading-5 font-medium text-gray-900 dark:text-white/90">
            {title}
          </span>
          <span
            className={cn(
              "mt-1 block text-xs",
              playing ? "text-brand-500" : "text-gray-500 dark:text-gray-400",
            )}
          >
            {meta}
          </span>
        </span>
      </button>
    </li>
  );
}

/** A code video's film, laid out as a watch page: the newest MP4, its words under it, its scenes beside it. */
export default function FilmStep({ videoId }: StepComponentProps) {
  const t = useTranslations("videoStudio.filmViewer");
  const player = useRef<HTMLVideoElement>(null);
  const [film, setFilm] = useState<EditReviewExport | null>(null);
  const [name, setName] = useState("");
  const [scenes, setScenes] = useState<FilmScene[]>([]);
  const [total, setTotal] = useState(0);
  const [playMs, setPlayMs] = useState(0);
  const [list, setList] = useState<ListKind>("scenes");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [captionsOn, setCaptionsOn] = useState(
    () => localStorage.getItem(CAPTIONS_KEY) !== "off",
  );
  /** The same film with its words drawn in, for someone who downloads it to post. */
  const [burnt, setBurnt] = useState<EditReviewExport | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.editPlan.reviewExports(videoId),
      apiClient.editPlan.savedTimeline(videoId),
      apiClient.videos.get(videoId),
      apiClient.script.history(videoId),
    ])
      .then(([exports, saved, video, versions]) => {
        if (!active) return;
        const [newest, previous] = exports.exports;
        setFilm(newest ?? null);
        // Only the export made right before: an older one with its words drawn in may not have the later hand edits.
        setBurnt(
          (newest?.captions &&
            previous &&
            !previous.captions &&
            previous.fromScene === newest.fromScene &&
            previous.toScene === newest.toScene &&
            previous) ||
            null,
        );
        setName(video.name);
        const version = versions.find((v) => v.id === video.scriptVersionId);
        setTotal(version?.scenes.length ?? 0);
        const timeline = saved.plan?.timeline;
        if (!timeline) return;
        setScenes(
          saved.plan!.scenes.map((s) => ({
            index: s.sceneIndex,
            narration:
              version?.scenes.find((v) => v.index === s.sceneIndex)
                ?.narration ?? "",
            shots: shotsOf(videoId, timeline, s.sceneIndex),
          })),
        );
      })
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [videoId]);

  const toggleCaptions = useCallback(
    () =>
      setCaptionsOn((on) => {
        localStorage.setItem(CAPTIONS_KEY, on ? "off" : "on");
        return !on;
      }),
    [],
  );

  const jump = (ms: number) => {
    const video = player.current;
    if (!video) return;
    video.currentTime = ms / 1000 + 0.01;
    setPlayMs(ms);
    void video.play().catch(() => undefined);
    video.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  if (loading) return <Spinner className="mx-auto my-10 size-6" />;

  const shown = scenes.filter((s) => s.shots.length > 0);
  const shots = shown.flatMap((s) => s.shots);
  const scene =
    [...shown].reverse().find((s) => s.shots[0].startMs <= playMs) ?? shown[0];
  const isPlaying = (shot: Shot) =>
    playMs >= shot.startMs && playMs < shot.startMs + shot.durationMs;
  const urlOf = (file: EditReviewExport) =>
    apiClient.editPlan.exportVideoUrl(videoId, file.name, file.modifiedAt);
  const url = film ? urlOf(film) : "";
  const saved = captionsOn && burnt ? burnt : film;

  return (
    <div className="space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-3">
          {!film ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("empty")}
            </p>
          ) : (
            <>
              <Player
                videoRef={player}
                src={url}
                chapters={shown.map((sc) => ({
                  label: t("scene", { n: sc.index }),
                  startMs: sc.shots[0].startMs,
                }))}
                shots={shots}
                captions={film.captions ?? []}
                captionsOn={captionsOn}
                onToggleCaptions={toggleCaptions}
                onTime={setPlayMs}
              />
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-semibold text-gray-900 dark:text-white/90">
                    {name}
                  </h2>
                  <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                    {t("summary", {
                      done: shown.length,
                      total,
                      shots: shots.length,
                      name: film.name,
                    })}
                  </p>
                </div>
                <a
                  href={urlOf(saved ?? film)}
                  download={(saved ?? film).name}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <DownloadIcon className="size-4" />
                  {t(
                    !burnt
                      ? "download"
                      : captionsOn
                        ? "downloadCaptioned"
                        : "downloadClean",
                  )}
                </a>
              </div>
            </>
          )}
          {scene && (
            <div className="rounded-xl bg-gray-100 p-3 dark:bg-white/[0.05]">
              <p className="text-sm font-semibold text-gray-900 dark:text-white/90">
                {t("scene", { n: scene.index })} ·{" "}
                {clock(scene.shots[0].startMs)}
              </p>
              <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">
                {scene.narration}
              </p>
              <div className="mt-3 flex custom-scrollbar gap-2 overflow-x-auto pb-1">
                {scene.shots.map((shot) => (
                  <button
                    key={shot.order}
                    type="button"
                    onClick={() => jump(shot.startMs)}
                    aria-current={isPlaying(shot)}
                    className={cn(
                      "w-32 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 text-start",
                      isPlaying(shot)
                        ? "border-brand-500"
                        : "border-transparent hover:border-gray-400",
                    )}
                  >
                    <img
                      src={shot.still}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full object-cover"
                    />
                    <span className="block px-1 py-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                      {t("shot", { n: shot.order, at: clock(shot.startMs) })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {shown.length > 0 && (
          <aside className="min-w-0 space-y-2">
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[list]}
              onValueChange={(v) => v[0] && setList(v[0] as ListKind)}
            >
              {LISTS.map((kind) => (
                <ToggleGroupItem key={kind} value={kind}>
                  {t(kind)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <ol className="space-y-1">
              {list === "scenes"
                ? shown.map((s) => (
                    <PlaylistRow
                      key={s.index}
                      still={s.shots[0].still}
                      durationMs={s.shots.reduce(
                        (ms, shot) => ms + shot.durationMs,
                        0,
                      )}
                      title={s.narration}
                      meta={t("sceneMeta", {
                        n: s.index,
                        shots: s.shots.length,
                        at: clock(s.shots[0].startMs),
                      })}
                      playing={s === scene}
                      onPlay={() => jump(s.shots[0].startMs)}
                    />
                  ))
                : shown.flatMap((s) =>
                    s.shots.map((shot) => (
                      <PlaylistRow
                        key={`${s.index}-${shot.order}`}
                        still={shot.still}
                        durationMs={shot.durationMs}
                        title={s.narration}
                        meta={t("shotMeta", {
                          n: s.index,
                          shot: shot.order,
                          at: clock(shot.startMs),
                        })}
                        playing={isPlaying(shot)}
                        onPlay={() => jump(shot.startMs)}
                      />
                    )),
                  )}
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
}
