import { useTranslations } from "@/i18n";
import { DownloadIcon, PlayIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { GlassSpeakerIcon } from "@/pages/main/threads-video/player-icons";
import { cn } from "@/utils";
import type {
  CapcutTemplate,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { renderCover } from "./cover-panel";
import { carriesMedia } from "./media-drag";
import { TEMPLATE_SOUND_GROUP } from "./audio-gain";
import { PreviewLayer } from "./preview-layer";
import { ViewerTransport } from "./transport";
import { sameWork } from "./work";

/** Room kept around the frame (px). */
const AIR = 28;

/**
 * The editor's program monitor: the template's frame as big as the middle allows (its own 9:16, no device around it),
 * either Sunbee's preview (the template's preview video with the user's picks + voice laid over it) or CapCut's own
 * export of the project ("Dựng bản CapCut": every effect as CapCut draws it). Media dropped on the frame goes into the
 * slot showing at the playhead. Click the frame to play/pause; transport and timecode are in the timeline. With the
 * "Ảnh bìa" tab open the same frame shows the cover (`cover`, laid over the paused video) — one preview, never two.
 */
export function Viewer({
  cover,
  template,
  work,
  video,
  working,
  busy,
  dropError,
  onDropMedia,
  onRender,
  onMakePreview,
}: {
  /** The cover, shown in the frame instead of the video (which stays mounted, paused, for the timeline). */
  cover?: ReactNode;
  template: CapcutTemplate | null;
  work: CapcutTemplateWork | null;
  video: RefObject<HTMLVideoElement | null>;
  working: boolean;
  busy: boolean;
  dropError: string | null;
  /** Media dropped on the frame, for this slot (1-based). */
  onDropMedia: (slot: number, data: DataTransfer) => void;
  /** Has CapCut make and export the project of the work as it is now. */
  onRender: () => void;
  /** A template made in Sunbee with no preview yet: CapCut exports its project, which becomes its preview. */
  onMakePreview?: () => Promise<void>;
}) {
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const makePreview = async () => {
    if (!onMakePreview || previewing) return;
    setPreviewing(true);
    setPreviewError(null);
    try {
      await onMakePreview();
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewing(false);
    }
  };
  const t = useTranslations("capcutTemplates");
  // The cover as shown, saved as a JPEG (the same drawing CapCut gets, at 1920 px on its long side).
  const [savingCover, setSavingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const downloadCover = async () => {
    if (!template || !work || savingCover) return;
    setSavingCover(true);
    setCoverError(null);
    try {
      const image = await renderCover(template, work, 1920);
      if (!image) throw new Error(t("cover.downloadNone"));
      const name = (template.title || "anh-bia")
        .replace(/[\\/:*?"<>|]+/g, " ")
        .trim();
      const link = document.createElement("a");
      link.href = image.data;
      link.download = `${name} - ảnh bìa.jpg`;
      link.click();
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCover(false);
    }
  };
  const exportSrc = template?.check
    ? apiClient.capcutTemplates.exportUrl(template.id, template.check.checkedAt)
    : null;
  // CapCut's export shows the work as it is now: made from these picks + voice, exported after it was made.
  const exportFresh = Boolean(
    template?.check &&
    template.project?.work &&
    work &&
    sameWork(template.project.work, work) &&
    template.check.checkedAt >= template.project.createdAt,
  );
  // The view picked by hand for this export; otherwise CapCut's when it is up to date.
  const [picked, setPicked] = useState<{
    view: "sunbee" | "capcut";
    at: string;
  } | null>(null);
  const checkedAt = template?.check?.checkedAt ?? "";
  const view =
    picked && picked.at === checkedAt
      ? picked.view
      : exportFresh
        ? "capcut"
        : "sunbee";
  const showExport = view === "capcut" && exportSrc !== null;
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [loop, setLoop] = useState(true);

  // The frame fitted in the room, at the template's shape.
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 270, h: 480 });
  const aspect =
    template?.width && template.height
      ? template.width / template.height
      : 9 / 16;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const W = Math.max(120, el.clientWidth - AIR * 2);
      const H = Math.max(200, el.clientHeight - AIR * 2);
      setSize(
        W / H > aspect ? { w: H * aspect, h: H } : { w: W, h: W / aspect },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [aspect]);

  // Media dragged onto the frame: the slot showing at the playhead (the top one), else the first empty slot.
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const slotAtPlayhead = (): number | null => {
    if (!template) return null;
    const now = (video.current?.currentTime ?? 0) * 1000;
    const showing = template.segments
      .filter(
        (s) => s.slot && now >= s.startMs && now < s.startMs + s.durationMs,
      )
      .sort((a, b) => b.track - a.track)[0]?.slot;
    if (showing) return showing;
    const slots = template.media.filter((m) => m.kind === "slot").length;
    if (!slots) return null;
    const empty = (work?.photoFileIds ?? []).findIndex((id) => !id);
    return empty >= 0 && empty < slots ? empty + 1 : 1;
  };

  // The sound follows `muted` (the video is kept silent under picked music; the preview layer plays it).
  const toggleSound = () => {
    const v = video.current;
    setMuted((m) => !m);
    if (muted && v?.paused) void v.play();
  };

  return (
    <section className="flex min-h-[24rem] min-w-0 flex-1 flex-col bg-[#0E0E0F]">
      {/* Monitor bar */}
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-[#262626] bg-[#161616] px-3">
        <span className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
          {cover ? t("cover.title") : t("monitor")}
        </span>
        {cover ? (
          <>
            <span className="ms-auto truncate text-[11px] text-[#7A7A7A]">
              {t("cover.editHintStage")}
            </span>
            {coverError ? (
              <span
                className="max-w-48 truncate text-[11px] text-red-500 dark:text-red-400"
                title={coverError}
              >
                {coverError}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void downloadCover()}
              disabled={savingCover || !template || !work}
              title={t("cover.downloadHint")}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#262626] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#E5E5E5] transition-colors hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <DownloadIcon className="size-3.5" />
              {savingCover ? t("cover.downloading") : t("cover.download")}
            </button>
          </>
        ) : null}
        {template?.previewUrl && !cover ? (
          <div className="flex rounded-md bg-[#0E0E0F] p-0.5 text-[11px]">
            {(["sunbee", "capcut"] as const).map((v) => (
              <button
                key={v}
                type="button"
                disabled={v === "capcut" && !exportSrc}
                title={
                  v === "capcut" && !exportSrc ? t("renderHint") : undefined
                }
                onClick={() => setPicked({ view: v, at: checkedAt })}
                className={cn(
                  "cursor-pointer rounded px-2.5 py-1 font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  view === v
                    ? "bg-[#2A2A2D] text-white shadow-sm"
                    : "text-[#9A9A9A] hover:text-white",
                )}
              >
                {t(v === "sunbee" ? "viewSunbee" : "viewCapcut")}
              </button>
            ))}
          </div>
        ) : null}
        {template?.previewUrl && !cover ? (
          <div className="ms-auto flex min-w-0 items-center gap-2">
            <span
              title={
                exportFresh
                  ? t("renderFresh")
                  : exportSrc
                    ? t("renderStale")
                    : t("renderHint")
              }
              className={cn(
                "flex min-w-0 items-center gap-1.5 truncate text-[11px]",
                exportFresh ? "text-[#6FD37E]" : "text-[#8A8A8A]",
              )}
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  exportFresh
                    ? "bg-[#3FB950]"
                    : exportSrc
                      ? "bg-[#F5B83D]"
                      : "bg-[#5A5A5A]",
                )}
              />
              <span className="hidden truncate xl:inline">
                {exportFresh
                  ? t("renderFresh")
                  : exportSrc
                    ? t("renderStale")
                    : t("renderNone")}
              </span>
            </span>
            <button
              type="button"
              disabled={busy || exportFresh}
              onClick={onRender}
              title={t("renderHint")}
              className="shrink-0 cursor-pointer rounded-md border border-[#3A3A3A] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#E5E5E5] transition-colors hover:border-[#2D8CEB] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("renderCapcut")}
            </button>
          </div>
        ) : null}
      </div>

      {/* The frame */}
      <div
        ref={box}
        onDragOver={(e) => {
          if (cover || !carriesMedia(e)) return;
          const slot = slotAtPlayhead();
          if (!slot) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDropSlot(slot);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setDropSlot(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const slot = dropSlot ?? slotAtPlayhead();
          setDropSlot(null);
          if (slot) onDropMedia(slot, e.dataTransfer);
        }}
        className="relative flex min-h-0 flex-1 items-center justify-center bg-[repeating-conic-gradient(#131314_0%_25%,#101011_0%_50%)] bg-[size:24px_24px]"
      >
        <div
          data-live-phone=""
          className="group/screen relative overflow-hidden bg-black shadow-[0_12px_40px_rgba(0,0,0,0.6)] ring-1 ring-white/10"
          style={{ width: size.w, height: size.h }}
        >
          {template?.previewUrl ? (
            <video
              key={showExport ? "capcut" : "sunbee"}
              ref={video}
              data-sound-group={TEMPLATE_SOUND_GROUP}
              src={showExport ? exportSrc : template.previewUrl}
              poster={template.coverUrl || undefined}
              autoPlay
              muted={muted || Boolean(work?.music && !showExport)}
              loop={loop}
              playsInline
              onPlay={() => {
                setPaused(false);
                // Played by the user (play button, a click on the stage, Space): with its sound (4/12/2026, the user:
                // "press play and turn the sound on"). The page's own autoplay has no gesture and stays silent.
                if (navigator.userActivation?.isActive) setMuted(false);
              }}
              onPause={() => setPaused(true)}
              onClick={() => {
                const v = video.current;
                if (!v) return;
                if (v.paused) void v.play();
                else v.pause();
              }}
              className="absolute inset-0 size-full cursor-pointer object-cover"
            />
          ) : template?.coverUrl ? (
            <img
              src={template.coverUrl}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#1f2a3a,#050506_70%)]">
              {working ? (
                <div className="absolute inset-x-6 h-px animate-scan-y bg-[#4BA3FF] shadow-[0_0_14px_3px_rgba(75,163,255,0.55)]" />
              ) : (
                <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 text-center text-xs text-[#7A7A7A]">
                  {t("stageEmpty")}
                </p>
              )}
            </div>
          )}
          {/* Made in Sunbee and never exported: nothing plays until CapCut exports it once (8/12/2026). */}
          {template?.made && !template.previewUrl && onMakePreview ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 p-6 text-center">
              <p className="max-w-[16rem] text-xs leading-relaxed text-[#D4D4D4]">
                {t("madePreview.hint")}
              </p>
              <button
                type="button"
                disabled={previewing || busy}
                onClick={() => void makePreview()}
                className="flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 px-4 py-2 text-xs font-semibold text-black shadow-[0_0_20px_rgba(34,211,238,0.3)] disabled:cursor-wait disabled:opacity-70"
              >
                {previewing ? (
                  <span className="size-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
                ) : (
                  <PlayIcon className="size-3.5" />
                )}
                {previewing ? t("madePreview.working") : t("madePreview.make")}
              </button>
              {previewError ? (
                <p className="max-w-[16rem] text-[11px] text-red-400">
                  {previewError}
                </p>
              ) : null}
            </div>
          ) : null}
          {template?.previewUrl && work && !showExport ? (
            <PreviewLayer
              template={template}
              work={work}
              video={video}
              muted={muted}
            />
          ) : null}
          {template?.previewUrl ? (
            <button
              type="button"
              onClick={toggleSound}
              title={muted ? t("soundOn") : t("soundOff")}
              aria-label={muted ? t("soundOn") : t("soundOff")}
              className="absolute end-2.5 bottom-2.5 z-20 flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur transition-opacity group-hover/screen:opacity-100 focus-visible:opacity-100"
            >
              <GlassSpeakerIcon muted={muted} className="size-4" />
            </button>
          ) : null}
          {template?.previewUrl && paused ? (
            <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur">
                <PlayIcon className="size-5" />
              </span>
            </span>
          ) : null}
          {cover}
          {dropSlot !== null ? (
            <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center border-2 border-dashed border-[#2D8CEB] bg-[#2D8CEB]/20">
              <span className="rounded-md bg-black/70 px-3 py-1.5 text-xs font-semibold text-white">
                {t("dropOnSlot", { slot: dropSlot })}
              </span>
            </span>
          ) : null}
        </div>
        {dropError ? (
          <p className="absolute inset-x-0 bottom-2 text-center text-xs text-red-400">
            {dropError}
          </p>
        ) : null}
      </div>
      {template?.previewUrl && !cover ? (
        <ViewerTransport
          video={video}
          total={Math.max(1, template.durationMs)}
          marks={[
            ...new Set(
              template.segments
                .filter((s) => s.track === 0 && s.startMs > 0)
                .map((s) => s.startMs),
            ),
          ]}
          loop={loop}
          onLoop={setLoop}
        />
      ) : null}
    </section>
  );
}
