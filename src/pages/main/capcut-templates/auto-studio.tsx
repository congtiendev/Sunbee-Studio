import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { IPhoneFrame } from "@/components/shared/iphone-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  ArrowLeftIcon,
  AspectPortraitIcon,
  AspectSquareIcon,
  AspectVerticalWidescreenIcon,
  AspectWidescreenIcon,
  CameraIcon,
  CheckIcon,
  MusicIcon,
  DownloadIcon,
  PlayIcon,
  SparkIcon,
  TrashBinIcon,
  XIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import {
  LiveCursors,
  MIN_CREW,
} from "@/pages/main/studio/steps/script/live-cursors";
import {
  BarButton,
  EdInput,
  IconButton,
} from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { GlassVideoPlayer } from "@/pages/main/threads-video/glass-video-player";
import { cn } from "@/utils";
import {
  AUTO_LINES_MAX,
  AUTO_RATIOS,
  AUTO_SECONDS_MIN,
  type AutoRatio,
  type AutoTemplateBuild,
  type AutoTemplateRequest,
  type AutoTemplateStyle,
  type CapcutTemplateLive,
  autoRequestProblems,
} from "@shared/capcut-templates";
import type { LibraryAsset } from "@shared/types";
import {
  type ComponentType,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { agentsOf, shareOf, stepsOf, teamOf } from "./live-agents";
import { MusicCutter } from "./music-cutter";
import { LiveSteps } from "./live-steps";
import { MusicDialog } from "./music-dialog";
import { PickPictureDialog } from "./pick-picture-dialog";

/** How often the page asks the server how the job is going (ms). */
const POLL_MS = 400;
const fileUrl = (fileId: string) => `/api/files/${encodeURIComponent(fileId)}`;
const RATIO_ICON: Record<AutoRatio, ComponentType<{ className?: string }>> = {
  "9:16": AspectPortraitIcon,
  "1:1": AspectSquareIcon,
  "4:5": AspectVerticalWidescreenIcon,
  "3:4": AspectVerticalWidescreenIcon,
  "16:9": AspectWidescreenIcon,
};
/** The length slider's end while no song is picked (a song's own length takes over). */
const NO_SONG_LONGEST = 60;
/**
 * Where an earlier page kept the form between visits. Not any more (8/12/2026, the user: "opening the page again resets
 * the left side"): every visit starts empty, and what an older page left there is cleared.
 */
const MEMORY_KEY = "sunbee.capcutTemplates.auto";

interface Form {
  name: string;
  photos: (LibraryAsset | null)[];
  music: LibraryAsset | null;
  /** Where the part of the song played starts (s) — the music cut; its length is `seconds`. */
  songStart: number;
  /** The song the length was fitted to (each song picked is fitted once, when its length is known). */
  fittedFor: string | null;
  seconds: number;
  ratio: AutoRatio;
  styles: string[];
  lines: string;
}

function defaultName(): string {
  const d = new Date();
  return `Template ${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
}
/** A new, empty form (every visit starts with one). */
function freshForm(): Form {
  forgetAutoForm();
  return {
    name: defaultName(),
    photos: [null, null],
    music: null,
    songStart: 0,
    fittedFor: null,
    seconds: 20,
    ratio: "9:16",
    styles: [],
    lines: "",
  };
}

/** The form an older page kept forgotten (on every visit, and the error screen's "Đặt lại form"). */
export function forgetAutoForm() {
  localStorage.removeItem(MEMORY_KEY);
}
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * "Tạo template": 2 photos + a song → CapCut projects in the styles learned from templates' timelines. The form on the
 * left (photos, song, length, frame, lyric lines), the styles in the middle, a phone playing CapCut's own export on the
 * right with the templates made — and while a batch runs, its steps there with their agents' cursors over the page.
 */
/** The phone mockup's own shape (389 × 800) and what `IPhoneFrame` adds around it (px-3, pb-3). */
const PHONE_SHAPE = 389 / 800;
const PHONE_PAD_X = 24;
const PHONE_PAD_Y = 12;

/**
 * The phone as big as the room left for it allows — the whole width of the column or the whole height above the list,
 * whichever runs out first — measured, so it grows with the window.
 */
function PhoneBox({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(240);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const w = el.clientWidth - PHONE_PAD_X - 16;
      const h = el.clientHeight - PHONE_PAD_Y - 16;
      // A column with no height of its own (small screens, the columns stacked) keeps the width's phone, up to 20rem.
      const next = h > 200 ? Math.min(w, h * PHONE_SHAPE) : Math.min(w, 320);
      setWidth(Math.max(160, Math.floor(next)));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="flex min-h-[22rem] flex-1 items-start justify-center pt-4"
    >
      <IPhoneFrame data-live-phone="" width={width} className="pb-3">
        {children}
      </IPhoneFrame>
    </div>
  );
}

export function AutoStudio({
  onBack,
  build,
  onOpenTemplate,
}: {
  onBack: () => void;
  /** Opens a made template's own page (`?template=…`): it is a template like the ones read from a link. */
  onOpenTemplate: (templateRowId: string) => void | Promise<void>;
  /** A made template to show on the phone first (opened from the templates page's "Template đã tạo"). */
  build?: string | null;
}) {
  const t = useTranslations("capcutTemplates.auto");
  const tLive = useTranslations("capcutTemplates.live");
  const [form, setForm] = useState<Form>(freshForm);
  const [styles, setStyles] = useState<AutoTemplateStyle[] | null>(null);
  const [builds, setBuilds] = useState<AutoTemplateBuild[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const [pickingMusic, setPickingMusic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<{
    ended: boolean;
    error: string | null;
    made: AutoTemplateBuild[];
  } | null>(null);
  const [live, setLive] = useState<CapcutTemplateLive | null>(null);
  const [deleting, setDeleting] = useState<AutoTemplateBuild | null>(null);
  /** The picked song's length (s), read from the file. */
  const [song, setSong] = useState<{ fileId: string; duration: number } | null>(
    null,
  );
  const songId = form.music?.fileId ?? null;
  useEffect(() => {
    if (!songId) return;
    let active = true;
    const probe = new Audio();
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      if (!active || !Number.isFinite(probe.duration)) return;
      const duration = probe.duration;
      setSong({ fileId: songId, duration });
      // A song just picked: the clip is as long as it (up to the longest allowed), from its start.
      setForm((f) =>
        f.fittedFor === songId
          ? f
          : {
              ...f,
              fittedFor: songId,
              songStart: 0,
              seconds: Math.max(AUTO_SECONDS_MIN, Math.floor(duration)),
            },
      );
    };
    probe.src = fileUrl(songId);
    return () => {
      active = false;
      probe.src = "";
    };
  }, [songId]);
  const songLength = song && song.fileId === songId ? song.duration : null;
  /** The longest clip: the whole song (no limit of its own); the slider's end before a song is picked. */
  const longest = songLength
    ? Math.max(AUTO_SECONDS_MIN, Math.floor(songLength))
    : NO_SONG_LONGEST;
  /** A new length: the cut keeps its start unless it would run past the song's end. */
  const setSeconds = (value: number) => {
    const seconds = Math.min(longest, Math.max(AUTO_SECONDS_MIN, value));
    setForm((f) => ({
      ...f,
      seconds,
      songStart:
        songLength && f.songStart + seconds > songLength
          ? Math.max(0, Math.floor((songLength - seconds) * 10) / 10)
          : f.songStart,
    }));
  };

  useEffect(() => {
    let active = true;
    apiClient.capcutTemplates.auto
      .styles()
      .then((list) => {
        if (!active) return;
        setStyles(list);
        // Styles no longer there are dropped; none picked → the first one.
        setForm((f) => {
          const kept = f.styles.filter((k) => list.some((s) => s.key === k));
          return {
            ...f,
            styles: kept.length ? kept : list.slice(0, 1).map((s) => s.key),
          };
        });
      })
      .catch((err) => active && setError(errorMessage(err)));
    apiClient.capcutTemplates.auto
      .list()
      .then((list) => {
        if (!active) return;
        setBuilds(list);
        setPlaying(
          (p) =>
            p ??
            (build && list.some((b) => b.id === build) ? build : null) ??
            list.find((b) => b.hasVideo)?.id ??
            null,
        );
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  // While a batch runs, follow its steps on the server.
  const polling = running !== null && !running.ended;
  useEffect(() => {
    if (!polling) return;
    let active = true;
    const tick = () =>
      apiClient.capcutTemplates
        .live()
        .then((next) => active && next?.job === "auto" && setLive(next))
        .catch(() => {});
    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [polling]);

  const lines = form.lines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const request: AutoTemplateRequest = {
    name: form.name,
    photoFileIds: form.photos.map((p) => p?.fileId ?? "").filter(Boolean),
    musicFileId: form.music?.fileId ?? "",
    seconds: form.seconds,
    ratio: form.ratio,
    styles: form.styles,
    lines,
    ...(form.music ? { songStart: form.songStart } : {}),
  };
  const problems = autoRequestProblems(request);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const make = async () => {
    if (problems.length || running) return;
    setError(null);
    setLive(null);
    setRunning({ ended: false, error: null, made: [] });
    let made: AutoTemplateBuild[] = [];
    let failure: string | null = null;
    try {
      made = (await apiClient.capcutTemplates.auto.make(request)).builds;
    } catch (err) {
      failure = errorMessage(err);
    }
    setLive(await apiClient.capcutTemplates.live().catch(() => null));
    setRunning({ ended: true, error: failure, made });
    // Made: its template's page opens once the finale has played (8/12/2026, the user: "once made, go to the
    // template's page").
    const first = made.find((b) => b.templateRowId)?.templateRowId;
    if (!failure && first)
      window.setTimeout(() => void onOpenTemplate(first), 1800);
  };
  const finish = () => {
    const done = running;
    if (done?.made.length) {
      setBuilds((list) => [...done.made, ...(list ?? [])]);
      setPlaying(done.made.find((b) => b.hasVideo)?.id ?? null);
      set({ name: defaultName() });
    }
    setRunning(null);
    setLive(null);
  };

  const steps = stepsOf("auto", live);
  const failed = Boolean(running?.error);
  const shown = builds?.find((b) => b.id === playing) ?? null;
  /** A made template being opened in CapCut or exported (one CapCut job at a time), and why the last one failed. */
  const [capcutJob, setCapcutJob] = useState<{
    id: string;
    kind: "open" | "export";
  } | null>(null);
  const [capcutError, setCapcutError] = useState<{
    id: string;
    text: string;
  } | null>(null);
  const runCapcut = async (b: AutoTemplateBuild, kind: "open" | "export") => {
    if (capcutJob) return;
    setCapcutJob({ id: b.id, kind });
    setCapcutError(null);
    try {
      if (kind === "open") await apiClient.capcutTemplates.auto.open(b.id);
      else {
        const done = await apiClient.capcutTemplates.auto.exportMp4(b.id);
        setBuilds((list) =>
          (list ?? []).map((x) => (x.id === done.id ? done : x)),
        );
        setPlaying(done.id);
      }
    } catch (err) {
      setCapcutError({ id: b.id, text: errorMessage(err) });
    } finally {
      setCapcutJob(null);
    }
  };
  const picked = (key: string) => form.styles.includes(key);
  const toggleStyle = (key: string) =>
    set({
      styles: picked(key)
        ? form.styles.filter((k) => k !== key)
        : [...form.styles, key],
    });
  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#111113]">
      {/* Bar: back, title, what will be made, the call to action */}
      <header className="flex flex-wrap items-center gap-3 border-b border-[#2E2E2E] bg-[#161618] px-4 py-2.5">
        <IconButton title={t("back")} onClick={onBack} disabled={polling}>
          <ArrowLeftIcon className="size-4" />
        </IconButton>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 text-black shadow-[0_0_18px_rgba(34,211,238,0.35)]">
            <SparkIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[#F2F2F2]">
              {t("title")}
            </h2>
            <p className="truncate text-[11px] text-[#8A8A8A]">
              {t("subtitle")}
            </p>
          </div>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <EdInput
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            aria-label={t("name")}
            placeholder={t("name")}
            disabled={polling}
            className="h-9 w-56"
          />
          <BarButton
            primary
            className="h-9 px-4"
            disabled={problems.length > 0 || running !== null}
            onClick={() => void make()}
            title={problems.join(" ")}
          >
            {polling ? (
              <Spinner className="size-3.5" />
            ) : (
              <SparkIcon className="size-3.5" />
            )}
            {polling ? t("making") : t("make", { count: form.styles.length })}
          </BarButton>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: what goes in */}
        <aside className="flex custom-scrollbar min-h-0 shrink-0 flex-col gap-5 overflow-y-auto border-b border-[#262626] bg-[#161618] p-4 lg:w-[23rem] lg:border-e lg:border-b-0 2xl:w-[25rem]">
          <Section n={1} title={t("photos")} hint={t("photosHint")}>
            <div className="grid grid-cols-2 gap-3">
              {form.photos.map((photo, i) => (
                <button
                  key={i}
                  type="button"
                  data-photo-slot
                  disabled={polling}
                  onClick={() => setPicking(i)}
                  className={cn(
                    "group relative aspect-[9/16] cursor-pointer overflow-hidden rounded-xl border text-start transition-all disabled:cursor-not-allowed",
                    photo
                      ? "border-white/10 hover:border-cyan-400/70"
                      : "border-dashed border-white/15 bg-white/[0.03] hover:border-cyan-400/60 hover:bg-cyan-400/[0.04]",
                  )}
                >
                  {photo ? (
                    <img
                      src={fileUrl(photo.fileId)}
                      alt=""
                      className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#8A8A8A] group-hover:text-cyan-300">
                      <CameraIcon className="size-6" />
                      <span className="text-[11px]">{t("pickPhoto")}</span>
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2.5 pt-6 pb-2">
                    <span className="block text-[11px] font-semibold text-white">
                      {t("photoN", { n: i + 1 })}
                    </span>
                    <span className="block text-[10px] text-white/60">
                      {i === 0 ? t("photoIntro") : t("photoDrop")}
                    </span>
                  </span>
                  {photo && !polling ? (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={t("clear")}
                      onClick={(e) => {
                        e.stopPropagation();
                        set({
                          photos: form.photos.map((p, j) =>
                            j === i ? null : p,
                          ),
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter")
                          set({
                            photos: form.photos.map((p, j) =>
                              j === i ? null : p,
                            ),
                          });
                      }}
                      className="absolute end-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-500"
                    >
                      <XIcon className="size-3" />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </Section>

          <Section n={2} title={t("music")} hint={t("musicHint")}>
            {form.music ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500/80 to-cyan-500/80 text-white">
                  <MusicIcon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#EDEDED]">
                    {form.music.name}
                  </p>
                  <button
                    type="button"
                    disabled={polling}
                    onClick={() => setPickingMusic(true)}
                    className="cursor-pointer text-[11px] text-cyan-300 hover:underline disabled:opacity-40"
                  >
                    {t("changeMusic")}
                  </button>
                </div>
                {songLength ? (
                  <span className="shrink-0 text-[10px] text-[#8A8A8A] tabular-nums">
                    {t("songLength", { seconds: Math.round(songLength) })}
                  </span>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                disabled={polling}
                onClick={() => setPickingMusic(true)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/15 bg-white/[0.03] p-3 text-start text-[#8A8A8A] transition-colors hover:border-cyan-400/60 hover:text-cyan-300"
              >
                <MusicIcon className="size-5" />
                <span className="text-xs">{t("pickMusic")}</span>
              </button>
            )}
            {form.music && songLength ? (
              <MusicCutter
                fileId={form.music.fileId}
                duration={songLength}
                start={Math.min(
                  form.songStart,
                  Math.max(0, songLength - form.seconds),
                )}
                seconds={Math.min(form.seconds, songLength)}
                disabled={polling}
                onChange={(songStart) => set({ songStart })}
              />
            ) : null}
          </Section>

          <Section n={3} title={t("length")}>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={AUTO_SECONDS_MIN}
                max={longest}
                value={form.seconds}
                disabled={polling}
                onChange={(e) => setSeconds(Number(e.target.value))}
                className="h-1 flex-1 cursor-pointer accent-cyan-400"
                aria-label={t("length")}
              />
              <div className="relative">
                {/* Typed freely, taken on leaving the field or Enter (kept within the song's length) */}
                <EdInput
                  key={form.seconds}
                  type="number"
                  min={AUTO_SECONDS_MIN}
                  max={longest}
                  defaultValue={form.seconds}
                  disabled={polling}
                  onBlur={(e) =>
                    setSeconds(
                      Math.round(Number(e.target.value) || form.seconds),
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  className="w-16 pe-5 text-end tabular-nums"
                />
                <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-[10px] text-[#8A8A8A]">
                  s
                </span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {AUTO_RATIOS.map((r) => {
                const Icon = RATIO_ICON[r];
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={polling}
                    onClick={() => set({ ratio: r })}
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-1 rounded-lg border py-2 text-[10px] font-medium transition-colors",
                      form.ratio === r
                        ? "border-cyan-400/70 bg-cyan-400/10 text-cyan-200"
                        : "border-white/[0.06] bg-white/[0.03] text-[#A5A5A5] hover:bg-white/[0.07]",
                    )}
                  >
                    <Icon className="size-4" />
                    {r}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section
            n={4}
            title={t("lines")}
            hint={t("linesHint", { max: AUTO_LINES_MAX })}
          >
            <textarea
              value={form.lines}
              disabled={polling}
              onChange={(e) => set({ lines: e.target.value })}
              rows={5}
              placeholder={t("linesPlaceholder")}
              className="custom-scrollbar w-full resize-none rounded-lg border border-white/[0.06] bg-white/[0.06] px-2.5 py-2 text-xs leading-relaxed text-gray-100 outline-none placeholder:text-gray-500 focus:border-cyan-400"
            />
            <p className="text-end text-[10px] text-[#8A8A8A] tabular-nums">
              {t("lineCount", { count: lines.length })}
            </p>
          </Section>

          {problems.length > 0 && !polling ? (
            <ul className="space-y-1 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3 text-[11px] text-amber-200/90">
              {problems.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          ) : null}
          {error ? (
            <p className="rounded-lg bg-red-500/10 p-3 text-xs text-red-400">
              {error}
            </p>
          ) : null}
        </aside>

        {/* Middle: the learned styles */}
        <main className="custom-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#4BA3FF] uppercase">
                {t("styles")}
              </p>
              <p className="text-xs text-[#8A8A8A]">{t("stylesHint")}</p>
            </div>
            {styles && styles.length > 1 ? (
              <div className="flex gap-1.5">
                <BarButton
                  disabled={polling}
                  onClick={() => set({ styles: styles.map((s) => s.key) })}
                >
                  {t("all")}
                </BarButton>
                <BarButton
                  disabled={polling || form.styles.length === 0}
                  onClick={() => set({ styles: [] })}
                >
                  {t("none")}
                </BarButton>
              </div>
            ) : null}
          </div>
          {styles === null ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="aspect-[9/16] rounded-xl" />
              ))}
            </div>
          ) : styles.length === 0 ? (
            <p className="py-16 text-center text-sm text-[#8A8A8A]">
              {t("noStyles")}
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
              {styles.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  data-style-card
                  disabled={polling}
                  onClick={() => toggleStyle(s.key)}
                  className={cn(
                    "group relative aspect-[9/16] cursor-pointer overflow-hidden rounded-xl border-2 text-start transition-all duration-300 disabled:cursor-not-allowed",
                    picked(s.key)
                      ? "border-cyan-400 shadow-[0_0_0_3px_rgba(34,211,238,0.15),0_10px_30px_-10px_rgba(34,211,238,0.5)]"
                      : "border-transparent opacity-80 hover:-translate-y-0.5 hover:opacity-100",
                  )}
                >
                  <img
                    src={apiClient.capcutTemplates.auto.styleCoverUrl(s.key)}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/10" />
                  <span
                    className={cn(
                      "absolute end-2 top-2 flex size-6 items-center justify-center rounded-full border transition-all",
                      picked(s.key)
                        ? "scale-100 border-cyan-300 bg-cyan-400 text-black"
                        : "scale-90 border-white/50 bg-black/30 text-transparent",
                    )}
                  >
                    <CheckIcon className="size-3.5" />
                  </span>
                  <span className="absolute inset-x-0 bottom-0 space-y-1.5 p-2.5">
                    <span className="line-clamp-2 block text-xs leading-tight font-semibold text-white">
                      {s.label}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {s.bpm ? (
                        <Chip>{Math.round(s.bpm)} BPM</Chip>
                      ) : (
                        <Chip>{t("calm")}</Chip>
                      )}
                      <Chip>
                        {t("cutAt", { pct: Math.round(s.cutShare * 100) })}
                      </Chip>
                      {s.lyrics ? <Chip>{t("hasLyrics")}</Chip> : null}
                    </span>
                    {/* The style's shape: photo 1 until the cut, photo 2 after. */}
                    <span className="flex h-1 overflow-hidden rounded-full bg-white/15">
                      <span
                        className="bg-white/60"
                        style={{ width: `${s.cutShare * 100}%` }}
                      />
                      <span className="flex-1 bg-gradient-to-r from-cyan-400 to-violet-400" />
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </main>

        {/* Right: the phone, the job or the templates made */}
        <aside className="flex min-h-0 shrink-0 flex-col border-t border-[#262626] bg-[#161618] lg:w-[23rem] lg:border-s lg:border-t-0 2xl:w-[25rem]">
          {/* The video on a phone, the way it will be watched: another ratio sits in the middle of the screen */}
          <PhoneBox>
            {shown?.hasVideo ? (
              <GlassVideoPlayer
                key={shown.id}
                src={apiClient.capcutTemplates.auto.videoUrl(shown.id)}
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[radial-gradient(120%_70%_at_50%_30%,#1B2433_0%,#0B0E14_70%)] px-6 text-center">
                {polling ? (
                  <>
                    <span className="size-10 animate-spin rounded-full border-2 border-cyan-400/20 border-t-cyan-400" />
                    <p className="text-[11px] text-[#9AA3B2]">
                      {t("rendering")}
                    </p>
                  </>
                ) : (
                  <>
                    <SparkIcon className="size-7 text-[#4A5160]" />
                    <p className="text-[11px] text-[#7A8190]">
                      {shown && !shown.hasVideo
                        ? t("notExported")
                        : t("phoneEmpty")}
                    </p>
                  </>
                )}
              </div>
            )}
          </PhoneBox>
          <div className="custom-scrollbar max-h-[40%] min-h-0 shrink-0 overflow-y-auto p-4 pt-2">
            {running ? (
              <LiveSteps
                job="auto"
                steps={steps}
                share={shareOf(steps, running.ended, failed)}
                error={running.error}
                onClose={finish}
              />
            ) : (
              <>
                <p className="mb-2 flex items-baseline gap-2 text-[11px] font-semibold tracking-[0.14em] text-[#8A8A8A] uppercase">
                  {t("made")}
                  {builds ? (
                    <span className="tracking-normal tabular-nums">
                      {builds.length}
                    </span>
                  ) : null}
                </p>
                {builds === null ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }, (_, i) => (
                      <Skeleton key={i} className="h-16 rounded-xl" />
                    ))}
                  </div>
                ) : builds.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-[#8A8A8A]">
                    {t("madeEmpty")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {builds.map((b) => (
                      <li
                        key={b.id}
                        data-template-row
                        className={cn(
                          "group flex cursor-pointer items-center gap-3 rounded-xl border p-2 transition-colors",
                          playing === b.id
                            ? "border-cyan-400/50 bg-cyan-400/[0.06]"
                            : "border-white/[0.05] bg-white/[0.02] hover:bg-white/[0.05]",
                        )}
                        onClick={() =>
                          b.templateRowId
                            ? void onOpenTemplate(b.templateRowId)
                            : setPlaying(b.id)
                        }
                      >
                        <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-black">
                          {b.hasVideo ? (
                            <video
                              src={`${apiClient.capcutTemplates.auto.videoUrl(b.id)}#t=1`}
                              preload="metadata"
                              muted
                              className="size-full object-cover"
                            />
                          ) : null}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                            <PlayIcon className="size-3.5 text-white" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-[#EDEDED]">
                            {b.name}
                          </p>
                          <p className="truncate text-[11px] text-[#8A8A8A]">
                            {b.styleLabel}
                          </p>
                          <p className="mt-0.5 flex gap-1">
                            <Chip>{b.ratio}</Chip>
                            <Chip>{b.seconds}s</Chip>
                            <Chip>{Math.round(b.bpm)} BPM</Chip>
                            {!b.hasVideo ? (
                              <Chip warn>{t("noVideo")}</Chip>
                            ) : null}
                          </p>
                          {/* Watch it in CapCut first; export the MP4 once it's liked */}
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {(["open", "export"] as const).map((kind) => {
                              const busy =
                                capcutJob?.id === b.id &&
                                capcutJob.kind === kind;
                              return (
                                <button
                                  key={kind}
                                  type="button"
                                  disabled={capcutJob !== null || polling}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void runCapcut(b, kind);
                                  }}
                                  className={cn(
                                    "flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                                    kind === "open"
                                      ? "bg-white/[0.08] text-[#EDEDED] hover:bg-white/[0.14]"
                                      : "bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25",
                                  )}
                                >
                                  {busy ? (
                                    <Spinner className="size-3" />
                                  ) : kind === "open" ? (
                                    <PlayIcon className="size-3" />
                                  ) : (
                                    <DownloadIcon className="size-3" />
                                  )}
                                  {busy
                                    ? t(
                                        kind === "open"
                                          ? "opening"
                                          : "exporting",
                                      )
                                    : kind === "open"
                                      ? t("openCapcut")
                                      : b.hasVideo
                                        ? t("exportAgain")
                                        : t("exportMp4")}
                                </button>
                              );
                            })}
                          </div>
                          {capcutError?.id === b.id ? (
                            <p className="mt-1 text-[11px] text-red-400">
                              {capcutError.text}
                            </p>
                          ) : null}
                        </div>
                        <IconButton
                          title={t("delete")}
                          className="opacity-0 group-hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleting(b);
                          }}
                        >
                          <TrashBinIcon className="size-4" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
                {shown ? (
                  <p className="mt-3 text-[11px] leading-relaxed text-[#8A8A8A]">
                    {t("projectNote", {
                      name: shown.folderName,
                      start: shown.songStart.toFixed(1),
                      cut: shown.cutAt.toFixed(1),
                    })}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </aside>
      </div>

      {running && !failed ? (
        <LiveCursors
          agents={agentsOf("auto", steps, running.ended)}
          crew={MIN_CREW}
          finale={
            running.ended
              ? {
                  text: tLive("finale.auto"),
                  team: teamOf("auto"),
                  onDone: finish,
                }
              : null
          }
        />
      ) : null}

      <PickPictureDialog
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        onPick={(asset) => {
          if (picking === null) return;
          if (asset.mediaType !== "image") return setError(t("photoOnly"));
          const at = picking;
          set({ photos: form.photos.map((p, j) => (j === at ? asset : p)) });
          setPicking(null);
        }}
      />
      <MusicDialog
        open={pickingMusic}
        onOpenChange={setPickingMusic}
        onPick={(asset) => {
          set({ music: asset });
          setPickingMusic(false);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription", { name: deleting?.name ?? "" })}
        confirmLabel={t("delete")}
        onConfirm={async () => {
          if (!deleting) return;
          await apiClient.capcutTemplates.auto.delete(deleting.id);
          setBuilds((list) => (list ?? []).filter((b) => b.id !== deleting.id));
          if (playing === deleting.id) setPlaying(null);
        }}
      />
    </section>
  );
}

function Section({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-full bg-white/[0.08] text-[10px] font-semibold text-white tabular-nums">
          {n}
        </span>
        <p className="text-xs font-semibold text-[#EDEDED]">{title}</p>
      </div>
      {hint ? (
        <p className="-mt-1 text-[11px] leading-relaxed text-[#8A8A8A]">
          {hint}
        </p>
      ) : null}
      {children}
    </section>
  );
}

function Chip({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-px text-[9.5px] font-medium tabular-nums backdrop-blur",
        warn ? "bg-amber-400/20 text-amber-200" : "bg-white/15 text-white/85",
      )}
    >
      {children}
    </span>
  );
}
