import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { EditorStage, type ClipDrag, type EditorEditMode, type EditorMedia } from "@/components/shared/agent-editor/editor-stage";
import { useEditorLabels } from "@/components/shared/agent-editor/labels";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { anchorAt } from "@shared/edit-anchors";
import { apiClient } from "@/lib/api-client";
import { MP4_RESOLUTIONS, type EditPlanResponse, type EditReviewExport, type Mp4Resolution } from "@shared/edit-plan";
import { EDITOR_SCREEN, VIDEO_SECONDS } from "@shared/swarm-editor";
import { DECOR_LAYER, shownTimeline } from "@shared/timeline";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipInspector, PanelButton } from "./clip-inspector";
import { clock, stopListening } from "./listen";
import { mediaUrl } from "./editor-audio";
import EditorLibrary from "./editor-library";
import { spokenLines } from "./edit-staging";
import { soundsOf } from "./editor-playback";
import { EditorPlayer } from "./export-player";
import { ExportScreen, SourceTag } from "./export-screen";
import { clipIdOf, marksOf, planFromTimeline, refOf, spansOf } from "./editor-timeline";
import { SceneBin, type SceneBinItem } from "./scene-bin";
import { SceneInspector } from "./scene-inspector";
import { MenuButton, type MenuItem } from "./menu-button";
import { LiveMonitor } from "./live-monitor";
import { Mp4ExportButton } from "./mp4-export-button";
import { loadMp4AutoReview, loadMp4Engine, loadMp4Resolution, saveMp4AutoReview, saveMp4Engine, saveMp4Resolution, type Mp4Engine } from "./mp4-resolution";
import { useSoundEdits } from "./use-sound-edits";
import VoiceTab from "./voice-tab";

/** The timeline's zoom steps: how much of the video its width shows (ms); the whole video is the widest. */
const ZOOMS = [300_000, 120_000, 60_000, 30_000, 15_000];

/**
 * Step 3 after the build: the same editor the build was shown in, now the real video — it plays (picture and sound,
 * the edits not saved yet included), the timeline zooms and scrolls through it, and a clip picked on it is changed in
 * the right panel: sounds, music and words, staged and saved as hand edits (then built again). The top bar saves,
 * exports to CapCut and opens the settings.
 */
export function EditWorkspace({
  videoId,
  videoName,
  plan,
  busy,
  exporting,
  canExport,
  onSaved,
  onExport,
  onExportMp4,
  onExportFilm,
  onOpenSettings,
  onBusyChange,
  header,
  subtitlesOff,
  onToggleSubtitles,
}: {
  videoId: string;
  videoName: string;
  plan: EditPlanResponse;
  /** A build or an export is running: nothing can be saved. */
  busy: boolean;
  exporting: boolean;
  canExport: boolean;
  onSaved: () => void;
  onExport?: () => void;
  /** An MP4 at this quality: drawn by CapCut (from a new draft, in the background) or by Sunbee's own renderer. */
  onExportMp4?: (resolution: Mp4Resolution, engine: Mp4Engine) => void;
  /** A code video's film (`plan.codeFilm`): its MP4, with the subtitles drawn in or left out. */
  onExportFilm?: (burnSubtitles: boolean) => void;
  onOpenSettings?: () => void;
  /** The video's subtitle switch: off = the monitor and every export leave the narration's lines out. */
  subtitlesOff: boolean;
  onToggleSubtitles: () => void;
  /** The voice picker is reading scenes: the step is busy. */
  onBusyChange?: (busy: boolean) => void;
  /**
   * What step 3's bar above the editor held, brought into its top bar: the build's state after the title (notes on
   * hover, amber when one needs a look), the AI's tools in a menu, and building again.
   */
  header?: {
    status: string;
    notes: string[];
    warn: boolean;
    tools: MenuItem[];
    badge?: number;
    rebuild: { label: string; onClick: () => void; disabled: boolean };
  };
}) {
  "use no memo";
  const t = useTranslations("agentEditor.edit");
  const tp = useTranslations("videoStudio.editPlan.picks");
  const te = useTranslations("agentEditor");
  const labels = useEditorLabels(videoName);
  const { timeline, scenes } = plan;
  const total = Math.max(1000, timeline.durationMs);
  // A code video's film: its picture is a video, sounds and words are dragged in time, and it exports its own MP4.
  const film = plan.codeFilm !== undefined;
  const tf = useTranslations("agentEditor.film");
  const edits = useSoundEdits(videoId, timeline, onSaved, film);
  const { staged } = edits;

  // ---- the player
  const [player] = useState(() => new EditorPlayer());
  const [, refresh] = useState(0);
  useEffect(() => {
    player.listen(() => refresh((n) => n + 1));
  }, [player]);
  const [playing, setPlaying] = useState(false);
  const [playMs, setPlayMs] = useState(0);
  const [level, setLevel] = useState(0);
  const sounds = useMemo(() => soundsOf(videoId, timeline, staged), [videoId, timeline, staged]);
  useEffect(() => player.setSounds(sounds), [player, sounds]);
  useEffect(() => () => player.dispose(), [player]);

  // ---- the timeline's window
  const [zoom, setZoom] = useState(-1);
  const spanMs = zoom < 0 ? total : Math.min(total, ZOOMS.filter((z) => z < total)[zoom] ?? total);
  const [fromMs, setFromMs] = useState(0);
  const clampFrom = useCallback((ms: number) => Math.max(0, Math.min(total - spanMs, ms)), [total, spanMs]);
  const windowFrom = clampFrom(fromMs);

  const seek = useCallback(
    (ms: number) => {
      const at = Math.max(0, Math.min(total - 1, ms));
      player.seek(at);
      setPlayMs(at);
    },
    [player, total],
  );
  const toggle = useCallback(() => {
    if (player.playing) {
      player.pause();
      setPlaying(false);
      setLevel(0);
      return;
    }
    stopListening();
    const from = player.now() >= total - 50 ? 0 : player.now();
    void player.play(from);
    setPlaying(true);
  }, [player, total]);

  // The clock while it plays: the picture follows the sound; the timeline scrolls to keep the playhead in sight.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = 0;
    const tick = (stamp: number) => {
      if (stamp - last >= 32) {
        last = stamp;
        // Paused from outside (another sound started somewhere: `lib/sound-focus.ts`).
        if (!player.playing) {
          setPlaying(false);
          setLevel(0);
          return;
        }
        // At the edge of the CapCut export the other source takes over.
        player.sync();
        const now = player.now();
        if (now >= total) {
          player.pause();
          player.seek(total - 1);
          setPlaying(false);
          setPlayMs(total - 1);
          setLevel(0);
          return;
        }
        setPlayMs(now);
        setLevel(player.level());
        setFromMs((from) => (now < from || now > from + spanMs * 0.92 ? now - spanMs * 0.1 : from));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, player, total, spanMs]);

  // Space plays / pauses, the arrows go to the shot before / after (not while typing).
  const shotStarts = useMemo(
    () => [...new Set(timeline.visual.filter((c) => c.role === "background" && c.layer < DECOR_LAYER).map((c) => c.startMs))].sort((a, b) => a - b),
    [timeline],
  );
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (!stage.current?.matches(":hover") && document.activeElement !== stage.current) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const now = player.now();
        const next = e.key === "ArrowRight" ? shotStarts.find((s) => s > now + 50) : [...shotStarts].reverse().find((s) => s < now - 300);
        if (next !== undefined) {
          seek(next);
          setFromMs((from) => (next < from || next > from + spanMs ? next - spanMs * 0.1 : from));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, player, shotStarts, spanMs]);

  // ---- what the editor draws
  const words = useMemo(() => ({ picture: te("picture"), voice: te("voice"), character: te("character") }), [te]);
  const spans = useMemo(() => spansOf(videoId, timeline, staged, words), [videoId, timeline, staged, words]);
  const editorPlan = useMemo(() => planFromTimeline(spans, scenes, windowFrom, spanMs), [spans, scenes, windowFrom, spanMs]);
  const marks = useMemo(() => marksOf(timeline, staged), [timeline, staged]);
  const media = useMemo((): EditorMedia => {
    const byId = new Map(timeline.media.map((m) => [m.id, m]));
    const first = (scene: number, role: "background" | "cutout") => {
      const clip = timeline.visual.find((c) => c.origin?.sceneIndex === scene && c.role === role && c.layer < DECOR_LAYER);
      const m = clip ? byId.get(clip.mediaId) : undefined;
      return m ? mediaUrl(videoId, m.poster ?? m.path) : undefined;
    };
    const six = scenes.slice(0, 6);
    return {
      backdrops: six.map((s) => first(s.sceneIndex, "background")),
      sprites: six.map((s) => {
        const src = first(s.sceneIndex, "cutout");
        return src ? { src, cols: 1, rows: 1 } : undefined;
      }),
    };
  }, [timeline, scenes, videoId]);
  const textEdits = useMemo(() => Object.fromEntries(Object.entries(staged.text).flatMap(([id, e]) => (e.text !== undefined ? [[id, e.text]] : []))), [staged]);

  const [selected, setSelected] = useState<string | null>(null);
  const [resolution, setResolution] = useState<Mp4Resolution>(loadMp4Resolution);
  const [autoReview, setAutoReview] = useState(loadMp4AutoReview);
  const [savedEngine, setEngine] = useState<Mp4Engine>(loadMp4Engine);
  const capcut = useCapcutSupport() === true;
  // Without CapCut only Sunbee's own renderer draws, whatever was picked before.
  const engine: Mp4Engine = capcut ? savedEngine : "code";
  const chooseEngine = (e: Mp4Engine) => {
    setEngine(e);
    saveMp4Engine(e);
  };
  /** The bin's tabs: 0 scenes, 1 sound effects, 2 music. */
  const [binTab, setBinTab] = useState(0);
  const chooseResolution = (r: Mp4Resolution) => {
    setResolution(r);
    saveMp4Resolution(r);
  };
  const chooseAutoReview = (on: boolean) => {
    setAutoReview(on);
    saveMp4AutoReview(on);
  };
  /** The scene whose card the right panel shows (a scene picked in the bin); a clip picked on the timeline replaces it. */
  const [sceneFocus, setSceneFocus] = useState<number | null>(null);
  const select = (id: string | null) => {
    setSelected(id);
    if (id) setSceneFocus(null);
    stopListening();
  };
  const sceneNow = scenes.find((s) => playMs >= s.startMs && playMs < s.startMs + s.durationMs) ?? scenes.at(-1);
  const lineNow = anchorAt(spokenLines(timeline), playMs);

  // The bin holds the video's scenes: each with its first background and its length; a click takes the playhead there.
  const sceneItems = useMemo((): SceneBinItem[] => {
    const byId = new Map(timeline.media.map((m) => [m.id, m]));
    return scenes.map((s) => {
      const clip = timeline.visual.find((c) => c.origin?.sceneIndex === s.sceneIndex && c.role === "background" && c.layer < DECOR_LAYER);
      const m = clip ? byId.get(clip.mediaId) : undefined;
      return { index: s.sceneIndex, name: te("sceneName", { n: s.sceneIndex }), src: m ? mediaUrl(videoId, m.poster ?? m.path) : undefined, time: clock(s.durationMs) };
    });
  }, [timeline, scenes, videoId, te]);
  const jumpToScene = (index: number) => {
    const scene = scenes.find((s) => s.sceneIndex === index);
    if (!scene) return;
    seek(scene.startMs);
    setFromMs((from) => (scene.startMs < from || scene.startMs > from + spanMs ? scene.startMs - spanMs * 0.1 : from));
  };
  /** A scene picked in the bin: the playhead goes there and the right panel shows its card. */
  const openScene = (index: number) => {
    jumpToScene(index);
    setSceneFocus(index);
    setSelected(null);
    stopListening();
  };
  const focusedScene = sceneFocus === null ? undefined : scenes.find((s) => s.sceneIndex === sceneFocus);

  // ---- the source: a video CapCut exported plays in place of the editor's own build wherever it covers the playhead
  const [exports, setExports] = useState<EditReviewExport[]>([]);
  const [useExport, setUseExport] = useState(true);
  /** The newest export seen so far (a new one after an export switches the monitor to it). */
  const newestExport = useRef<string | undefined>(undefined);
  // Read again each time an export ends: the MP4 just made plays in the editor at once (user 27/11/2026: "cập nhật video
  // trong editor để xem"), and the monitor switches to it.
  useEffect(() => {
    // A film's monitor always shows the edit itself: its exports are watched in the Phim step.
    if (exporting || film) return;
    let alive = true;
    apiClient.editPlan
      .reviewExports(videoId)
      .then((r) => {
        if (!alive) return;
        const newest = r.exports[0]?.name;
        if (newest && newestExport.current !== undefined && newest !== newestExport.current) setUseExport(true);
        newestExport.current = newest ?? "";
        setExports(r.exports);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [videoId, exporting, film]);
  // The newest export of the scenes this build has (or of the whole video).
  const exportFile = useMemo(
    () => exports.find((f) => f.fromScene === undefined || (scenes.some((s) => s.sceneIndex === f.fromScene) && scenes.some((s) => s.sceneIndex === f.toScene))),
    [exports, scenes],
  );
  const exportUrl = exportFile ? apiClient.editPlan.exportVideoUrl(videoId, exportFile.name, exportFile.modifiedAt) : null;
  // Its first scene is where its picture starts on the timeline.
  const exportOffset = exportFile?.fromScene === undefined ? 0 : (scenes.find((s) => s.sceneIndex === exportFile.fromScene)?.startMs ?? 0);
  useEffect(() => {
    player.setExport(exportUrl, exportOffset);
  }, [player, exportUrl, exportOffset]);
  useEffect(() => {
    player.setPrefer(useExport);
  }, [player, useExport]);
  const exportCovers = player.coversAt(playMs);
  const showExport = useExport && exportCovers && player.video !== null;
  const exportStale = !!(plan.builtAt && exportFile && Date.parse(plan.builtAt) > Date.parse(exportFile.modifiedAt));

  // A film's monitor also shows the subtitle times and look not saved yet.
  const filmTimeline = useMemo(() => {
    if (!film) return null;
    const style = staged.style;
    const base = timeline.subtitleStyle;
    return {
      ...timeline,
      subtitles: timeline.subtitles.map((c) => {
        const e = staged.text[c.id];
        return e && (e.startDeltaMs || e.durationDeltaMs) ? { ...c, startMs: c.startMs + e.startDeltaMs, durationMs: c.durationMs + e.durationDeltaMs } : c;
      }),
      subtitleStyle: {
        ...base,
        ...(style?.size ? { size: style.size } : {}),
        ...(style?.font && base.font ? { font: { ...base.font, key: `cover:${style.font.id}`, name: style.font.name, resourceId: style.font.id, effectId: style.font.id } } : {}),
      },
    };
  }, [film, timeline, staged]);

  // ---- dragging sounds and subtitles on the timeline (a film)
  const dragFrom = useRef<{ id: string; startMs: number; durationMs: number } | null>(null);
  const drag: ClipDrag = {
    can: (clipId) => {
      const ref = refOf(clipId);
      if (ref?.kind === "add") return staged.adds[ref.index]?.ambience ? "both" : "move";
      if (ref?.kind === "subtitle") return "both";
      if (ref?.kind !== "sfx" && ref?.kind !== "ambience") return null;
      if (staged.sfx[ref.id]?.remove) return null;
      return ref.kind === "ambience" ? "both" : "move";
    },
    onDrag: (clipId, mode, deltaSec, done) => {
      const ref = refOf(clipId);
      let from = dragFrom.current;
      if (from?.id !== clipId) {
        const span = spans.find((s) => clipIdOf(s.ref) === clipId);
        if (!span) return;
        if (player.playing) toggle();
        from = dragFrom.current = { id: clipId, startMs: span.startMs, durationMs: span.durationMs };
      }
      const deltaMs = (deltaSec / VIDEO_SECONDS) * spanMs;
      const to = mode === "move" ? { startMs: Math.round(from.startMs + deltaMs) } : { durationMs: Math.round(from.durationMs + deltaMs) };
      if (ref?.kind === "sfx" || ref?.kind === "ambience") edits.placeSfx(ref.id, to);
      else if (ref?.kind === "add") edits.placeAdd(ref.index, to);
      else if (ref?.kind === "subtitle") edits.placeWords(ref.id, to);
      if (done) dragFrom.current = null;
    },
  };

  // Drawn at the editor's own size and scaled to the width there is.
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    setWidth(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  const binButton = "w-full cursor-pointer rounded-[3px] bg-[#262626] px-2 py-1.5 text-start text-[10px] font-semibold text-[#E5E5E5] hover:bg-[#2F2F2F] disabled:cursor-not-allowed disabled:opacity-40";
  const edit: EditorEditMode = {
    playhead: ((playMs - windowFrom) / spanMs) * VIDEO_SECONDS,
    progress: playMs / total,
    totalSec: total / 1000,
    playing,
    level,
    ...(film ? { drag } : {}),
    monitor: (
      <>
        {showExport ? (
          <ExportScreen video={player.video!} />
        ) : (
          <LiveMonitor videoId={videoId} timeline={shownTimeline(filmTimeline ?? timeline, subtitlesOff || !!plan.codeFilm?.pictureHasWords)} ms={playMs} words={textEdits} playing={playing} />
        )}
        {exportFile && (
          <SourceTag
            label={showExport ? t(capcut ? "sourceCapcut" : "sourceExport", { version: exportFile.version }) : t("sourceBuild")}
            title={`${!exportCovers ? t("sourceOutside") : useExport ? t("sourceToBuild") : t(capcut ? "sourceToCapcut" : "sourceToExport")}${exportStale ? ` ${t("sourceStale")}` : ""}`}
            stale={exportStale}
            disabled={!exportCovers}
            onClick={() => setUseExport((v) => !v)}
          />
        )}
      </>
    ),
    monitorSwitch: {
      label: t("subtitles"),
      title: subtitlesOff ? t("subtitlesShow") : t("subtitlesHide"),
      on: !subtitlesOff,
      onToggle: onToggleSubtitles,
    },
    sideTabs: [focusedScene ? t("scene", { n: focusedScene.sceneIndex }) : t("inspector")],
    side:
      focusedScene ? (
        <SceneInspector
          key={focusedScene.sceneIndex}
          scene={focusedScene}
          scenes={scenes}
          videoId={videoId}
          timeline={timeline}
          edits={edits}
          {...(lineNow ? { lineAtPlayhead: lineNow.cueId } : {})}
          onSeek={seek}
          onScene={openScene}
          onClose={() => setSceneFocus(null)}
          film={film}
        />
      ) : (
        <ClipInspector
          clipId={selected}
          videoId={videoId}
          timeline={timeline}
          scenes={scenes}
          edits={edits}
          onSeek={seek}
          onSelect={select}
          film={film}
          subtitlesOff={subtitlesOff}
        />
      ),
    ...(header
      ? {
          titleNote: (
            <span title={header.notes.join("\n")} className="shrink-0" style={{ color: header.warn ? "#F5B83D" : "#8A8A8A", cursor: header.notes.length ? "help" : undefined }}>
              — {edits.count > 0 ? `${t("editedUnsaved")} · ` : ""}
              {header.status}
              {header.warn ? " ⚠" : ""}
            </span>
          ),
        }
      : {}),
    binTabActive: binTab,
    onBinTab: setBinTab,
    binPanel:
      binTab === 0 ? undefined : (
        // The library is drawn for a full-size page: shrunk to the editor's type size (10–11 px).
        <div className="text-gray-200" style={{ zoom: 0.74, height: `${100 / 0.74}%` }}>
          <EditorLibrary
            key={binTab === 1 ? "sound" : "music"}
            sounds={edits.sounds}
            musicId={staged.music.systemId}
            lockTab={binTab === 1 ? "sound" : "music"}
            onAddSound={(sound) => {
              if (lineNow) edits.addSound(sound, lineNow);
            }}
            onUseMusic={(sound) => {
              if (sceneNow) edits.addMusic(sound, sceneNow);
            }}
          />
        </div>
      ),
    actions: (
      <>
        {edits.count > 0 && (
          <>
            <span className="text-[10px] text-[#F5B83D]">{tp("unsaved", { count: edits.count })}</span>
            <PanelButton onClick={edits.discard}>{t("discard")}</PanelButton>
          </>
        )}
        {header && (
          <>
            <MenuButton label={t("aiMenu")} heading={t("aiMenuTitle")} title={t("aiMenuTitle")} {...(header.badge ? { badge: header.badge } : {})} items={header.tools} />
            <PanelButton disabled={header.rebuild.disabled} onClick={header.rebuild.onClick}>
              {header.rebuild.label}
            </PanelButton>
            <span className="mx-0.5 h-3.5 w-px bg-[#3A3A3A]" />
          </>
        )}
        <PanelButton tone="primary" disabled={busy || edits.saving || edits.count === 0} onClick={() => void edits.save()}>
          {edits.saving ? tp("saving") : tp("save")}
        </PanelButton>
        {film ? (
          <MenuButton
            label={exporting ? tp("exporting") : t("exportMp4")}
            heading={t("exportMp4")}
            title={edits.count > 0 ? tp("saveFirst") : tf("exportHint")}
            items={[
              { key: "burn", label: tf("exportBurn"), disabled: busy || exporting || !canExport || edits.count > 0 || subtitlesOff, onClick: () => onExportFilm?.(true) },
              { key: "plain", label: tf("exportPlain"), disabled: busy || exporting || !canExport || edits.count > 0, onClick: () => onExportFilm?.(false) },
            ]}
          />
        ) : (
          <>
            {capcut && (
              <PanelButton disabled={busy || exporting || !canExport || edits.count > 0} title={edits.count > 0 ? tp("saveFirst") : t("exportCapcutHint")} onClick={() => onExport?.()}>
                {exporting ? tp("exporting") : tp("export")}
              </PanelButton>
            )}
            <Mp4ExportButton
              value={resolution}
              onChange={chooseResolution}
              onExport={(e) => onExportMp4?.(resolution, e)}
              engine={engine}
              onEngine={chooseEngine}
              engines={capcut ? ["capcut", "code"] : ["code"]}
              disabled={busy || exporting || !canExport || edits.count > 0}
              title={edits.count > 0 ? tp("saveFirst") : t(!capcut ? "exportMp4CodeOnlyHint" : engine === "code" ? "exportMp4CodeHint" : "exportMp4Hint")}
              autoReview={autoReview}
              onAutoReview={chooseAutoReview}
              words={{
                export: t("exportMp4"),
                quality: t("mp4Quality"),
                recommended: t("mp4Recommended"),
                hints: Object.fromEntries(MP4_RESOLUTIONS.map((r) => [r, t(`mp4Hints.${r}`)])) as Record<Mp4Resolution, string>,
                autoReview: t("mp4AutoReview"),
                autoReviewHint: t("mp4AutoReviewHint"),
                engine: t("mp4Engine"),
                engineShort: { capcut: t("mp4EngineCapcutShort"), code: t("mp4EngineCodeShort") },
                engines: { capcut: t("mp4EngineCapcut"), code: t("mp4EngineCode") },
                engineHints: { capcut: t("mp4EngineCapcutHint"), code: t("mp4EngineCodeHint") },
              }}
            />
            <PanelButton title={tp("settings")} onClick={() => onOpenSettings?.()}>
              ⚙
            </PanelButton>
          </>
        )}
      </>
    ),
    bin: (
      <div className="space-y-1.5 px-2.5 pt-1.5">
        <button type="button" className={binButton} disabled={!sceneNow || !lineNow} onClick={() => sceneNow && lineNow && edits.setPicker({ kind: "add", scene: sceneNow, cueId: lineNow.cueId })}>
          + {tp("addSound")}
        </button>
        <button type="button" className={binButton} disabled={!sceneNow} onClick={() => sceneNow && edits.setPicker({ kind: "newMusic", scene: sceneNow })}>
          + {tp("addMusic")}
        </button>
        {film && (
          <button type="button" className={binButton} disabled={!sceneNow || !lineNow} onClick={() => sceneNow && edits.setPicker({ kind: "ambience", scene: sceneNow })}>
            + {tf("addAmbience")}
          </button>
        )}
        <p className="text-[9.5px] leading-snug text-[#8A8A8A]">
          {sceneNow ? t("binHint", { scene: sceneNow.sceneIndex, time: clock(playMs) }) : ""}
        </p>
      </div>
    ),
    binScenes: <SceneBin items={sceneItems} active={sceneFocus ?? sceneNow?.sceneIndex} onPick={openScene} />,
    // The narration voice sits in the bin's tab row, next to the library.
    binTab: film ? undefined : (
      <VoiceTab
        videoId={videoId}
        sceneIndices={scenes.map((scene) => scene.sceneIndex)}
        unvoicedScenes={scenes.filter((scene) => scene.unvoiced).map((scene) => scene.sceneIndex)}
        sampleText={timeline.subtitles
          .slice(0, 2)
          .map((cue) => cue.text)
          .join(" ")}
        disabled={busy || exporting}
        onGenerated={onSaved}
        onBusyChange={onBusyChange}
      />
    ),
    selected,
    marks,
    window: { from: windowFrom / total, span: spanMs / total },
    words: { play: t("play"), pause: t("pause"), zoomIn: t("zoomIn"), zoomOut: t("zoomOut") },
    onSelect: select,
    onSeek: (displaySec) => seek(windowFrom + (displaySec / VIDEO_SECONDS) * spanMs),
    onSeekShare: (share) => {
      const at = share * total;
      seek(at);
      setFromMs((from) => (at < from || at > from + spanMs ? at - spanMs * 0.1 : from));
    },
    onToggle: toggle,
    onZoom: (direction) => {
      const steps = ZOOMS.filter((z) => z < total).length;
      const next = Math.max(-1, Math.min(steps - 1, zoom + direction));
      if (next === zoom) return;
      const nextSpan = next < 0 ? total : Math.min(total, ZOOMS.filter((z) => z < total)[next]!);
      setZoom(next);
      setFromMs(playMs - nextSpan / 2);
    },
    onScroll: (share) => setFromMs(share * total),
  };

  const wantsMusic = edits.picker?.kind === "cue" || edits.picker?.kind === "bed" || edits.picker?.kind === "newMusic";
  return (
    <>
      <div
        ref={stage}
        tabIndex={-1}
        className="relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-[#121212] outline-none dark:border-gray-800"
        style={{ aspectRatio: `${EDITOR_SCREEN.width} / ${EDITOR_SCREEN.height}` }}
      >
        {width > 0 && (
          <div className="absolute start-0 top-0 origin-top-left" style={{ width: EDITOR_SCREEN.width, height: EDITOR_SCREEN.height, transform: `scale(${width / EDITOR_SCREEN.width})` }}>
            <EditorStage plan={editorPlan} ms={1e12} media={media} labels={{
                ...labels,
                edited: edits.count > 0 ? t("editedUnsaved") : labels.edited,
                binSelected: sceneNow ? t("binSelected", { n: scenes.indexOf(sceneNow) + 1, total: scenes.length }) : labels.binSelected,
              }} showNames={false} edit={edit} />
          </div>
        )}
      </div>
      <Dialog open={edits.picker !== null} onOpenChange={(open) => !open && edits.setPicker(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{edits.picker?.kind === "replace" ? tp("replace") : edits.picker?.kind === "ambience" ? tf("addAmbience") : wantsMusic ? tp("pickMusicTitle") : tp("pickerTitle")}</DialogTitle>
            <DialogDescription>{edits.picker?.kind === "replace" ? tp("replaceHint") : edits.picker?.kind === "ambience" ? tf("ambienceHint") : wantsMusic ? tp("pickMusicHint") : tp("pickerHint")}</DialogDescription>
          </DialogHeader>
          {/* The library is the editor's dark media bin, whatever the app's theme. */}
          <div className="h-[420px] overflow-hidden rounded-xl bg-[#1a1a1d] text-gray-200">
            <EditorLibrary
              key={wantsMusic ? "music" : "sound"}
              // The sounds of places are filed under "nature".
              startCategory={edits.picker?.kind === "ambience" ? "nature" : ""}
              sounds={edits.sounds}
              musicId={staged.music.systemId}
              lockTab={wantsMusic ? "music" : "sound"}
              onAddSound={edits.chosenSound}
              onUseMusic={edits.chosenMusic}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
