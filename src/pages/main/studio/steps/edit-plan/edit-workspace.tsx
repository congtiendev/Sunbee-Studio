import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { EditorStage, type ClipDrag, type EditorEditMode, type EditorMedia } from "@/components/shared/agent-editor/editor-stage";
import { useEditorLabels } from "@/components/shared/agent-editor/labels";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { anchorAt } from "@shared/edit-anchors";
import { apiClient } from "@/lib/api-client";
import { MP4_RESOLUTIONS, type EditPlanResponse, type EditReviewExport, type Mp4Resolution } from "@shared/edit-plan";
import { EDITOR_SCREEN, pxPerSecond, VIDEO_SECONDS } from "@shared/swarm-editor";
import { DECOR_LAYER, shownTimeline } from "@shared/timeline";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipInspector, PanelButton } from "./clip-inspector";
import { clock, stopListening } from "./listen";
import { mediaUrl } from "./editor-audio";
import EditorLibrary from "./editor-library";
import { spokenLines, withOverlays } from "./edit-staging";
import { soundsOf } from "./editor-playback";
import { EditorPlayer } from "./export-player";
import { ExportScreen, SourceTag } from "./export-screen";
import { clipIdOf, marksOf, planFromTimeline, refOf, spansOf } from "./editor-timeline";
import { SceneBin, type SceneBinItem } from "./scene-bin";
import { SceneInspector } from "./scene-inspector";
import { MenuButton, type MenuItem } from "./menu-button";
import { LiveMonitor } from "./live-monitor";
import { OverlayBox } from "./overlay-box";
import { Mp4ExportButton } from "./mp4-export-button";
import { loadMp4AutoReview, loadMp4Engine, loadMp4Resolution, saveMp4AutoReview, saveMp4Engine, saveMp4Resolution, type Mp4Engine } from "./mp4-resolution";
import { useSoundEdits } from "./use-sound-edits";
import VoiceTab from "./voice-tab";

/** Each zoom step in shows this share of the one before (level 0: the whole video), down to `MIN_SPAN_MS`. */
const ZOOM_STEP = 0.7;
const MIN_SPAN_MS = 2000;
/** How much of the video the timeline's width shows at a zoom level. */
const spanAt = (total: number, level: number) => Math.min(total, Math.max(MIN_SPAN_MS, total * ZOOM_STEP ** level));
/** The deepest zoom level of a video this long. */
const maxZoom = (total: number) => Math.max(0, Math.ceil(Math.log(MIN_SPAN_MS / total) / Math.log(ZOOM_STEP)));
/** A dragged edge this near (editor pixels) to the playhead or another clip's edge snaps to it. */
const SNAP_PX = 8;
const TIMELINE_GROW_KEY = "sunbee.editor.timelineGrow";

/** Where a key is typed text (a word field, a time field): the editor's shortcuts leave it alone. A slider or a button is not. */
function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable) return true;
  return el.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((el as HTMLInputElement).type);
}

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
  const [zoom, setZoom] = useState(0);
  const spanMs = spanAt(total, zoom);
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
      if (typingIn(e.target) || (e.target as HTMLElement | null)?.tagName === "INPUT") return;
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
  // The pictures laid over the film by hand, saved or not, as they show now.
  const laid = useMemo(() => withOverlays(timeline, staged), [timeline, staged]);
  const spans = useMemo(() => spansOf(videoId, laid, staged, words, film), [videoId, laid, staged, words, film]);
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
    // A sound picked: the picture goes to where it sounds (the user, 17/12/2026: "bấm sound đoạn nào thì hình nhảy đến đoạn đó").
    const sound = id ? edits.soundNow(id) : null;
    if (sound) {
      seek(sound.startMs);
      setFromMs((from) => (sound.startMs < from || sound.startMs > from + spanMs ? sound.startMs - spanMs * 0.1 : from));
    }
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
      ...laid,
      subtitles: timeline.subtitles.map((c) => {
        const e = staged.text[c.id];
        return e && (e.startDeltaMs || e.durationDeltaMs) ? { ...c, startMs: c.startMs + e.startDeltaMs, durationMs: c.durationMs + e.durationDeltaMs } : c;
      }),
      subtitleStyle: {
        ...base,
        ...(style?.size ? { size: style.size } : {}),
        ...(style?.y !== undefined ? { y: style.y } : {}),
        ...(style?.font && base.font ? { font: { ...base.font, key: `cover:${style.font.id}`, name: style.font.name, resourceId: style.font.id, effectId: style.font.id } } : {}),
      },
    };
  }, [film, timeline, laid, staged]);

  // ---- dragging sounds and subtitles on the timeline (a film): move, cut or stretch either edge, snapping to the
  // playhead and the other clips' edges while the magnet is on (CapCut's, key N)
  const [snapOn, setSnapOn] = useState(true);
  // How far the timeline is raised over the panels (the divider above it), kept for the next visit.
  const [timelineGrow, setTimelineGrow] = useState(() => Number(localStorage.getItem(TIMELINE_GROW_KEY)) || 0);
  const growTimeline = (grow: number) => {
    setTimelineGrow(grow);
    localStorage.setItem(TIMELINE_GROW_KEY, String(Math.round(grow)));
  };
  const dragFrom = useRef<{ id: string; startMs: number; durationMs: number; points: number[] } | null>(null);
  const drag: ClipDrag = {
    can: (clipId) => {
      const ref = refOf(clipId);
      if (ref?.kind === "subtitle" || ref?.kind === "overlay" || ref?.kind === "musicAdd") return "both";
      return edits.soundNow(clipId) ? "both" : null;
    },
    canLane: (clipId, lane) => (lane === "sfx" || lane === "ambience") && !edits.soundNow(clipId)?.copy.music && !!edits.soundNow(clipId),
    onDrag: (clipId, mode, deltaSec, done, lane) => {
      const ref = refOf(clipId);
      let from = dragFrom.current;
      if (from?.id !== clipId) {
        const span = spans.find((s) => clipIdOf(s.ref) === clipId);
        if (!span) return;
        if (player.playing) toggle();
        const points = [0, total, playMs, ...spans.filter((s) => s !== span && s.track !== "layer" && s.track !== "text").flatMap((s) => [s.startMs, s.startMs + s.durationMs])];
        from = dragFrom.current = { id: clipId, startMs: span.startMs, durationMs: span.durationMs, points };
      }
      // Within 8 px of the screen: as far in ms as the window shows.
      const reach = (SNAP_PX / (pxPerSecond * VIDEO_SECONDS)) * spanMs;
      const snapOf = (ms: number) => {
        if (!snapOn) return 0;
        let best = 0;
        for (const p of from.points) if (Math.abs(p - ms) <= reach && (best === 0 || Math.abs(p - ms) < Math.abs(best))) best = p - ms;
        return best;
      };
      const deltaMs = (deltaSec / VIDEO_SECONDS) * spanMs;
      const end = from.startMs + from.durationMs;
      if (mode === "move") {
        const start = from.startMs + deltaMs;
        const a = snapOf(start);
        const b = snapOf(start + from.durationMs);
        const startMs = Math.round(start + (a && (!b || Math.abs(a) <= Math.abs(b)) ? a : b));
        if (ref?.kind === "sfx" || ref?.kind === "ambience" || ref?.kind === "musicClip") edits.placeSfx(ref.id, { startMs });
        else if (ref?.kind === "add") edits.placeAdd(ref.index, { startMs });
        else if (ref?.kind === "musicAdd") edits.placeMusicAdd(ref.index, { startMs });
        else if (ref?.kind === "subtitle") edits.placeWords(ref.id, { startMs });
        else if (ref?.kind === "overlay") edits.placeOverlay(ref.id, { startMs });
      } else if (mode === "resize") {
        const to = end + deltaMs;
        const durationMs = Math.round(to + snapOf(to) - from.startMs);
        if (ref?.kind === "sfx" || ref?.kind === "ambience" || ref?.kind === "musicClip") edits.placeSfx(ref.id, { durationMs });
        else if (ref?.kind === "add") edits.placeAdd(ref.index, { durationMs });
        else if (ref?.kind === "musicAdd") edits.placeMusicAdd(ref.index, { durationMs });
        else if (ref?.kind === "subtitle") edits.placeWords(ref.id, { durationMs });
        else if (ref?.kind === "overlay") edits.placeOverlay(ref.id, { durationMs });
      } else {
        const to = from.startMs + deltaMs;
        const startMs = Math.round(Math.min(end - 100, to + snapOf(to)));
        if (ref?.kind === "subtitle") edits.placeWords(ref.id, { startMs, durationMs: end - startMs });
        else if (ref?.kind === "overlay") edits.placeOverlay(ref.id, { startMs, durationMs: end - startMs });
        else if (ref?.kind === "musicAdd") edits.placeMusicAdd(ref.index, { startMs, durationMs: end - startMs });
        else edits.trimStart(clipId, startMs);
      }
      if (done) {
        dragFrom.current = null;
        // Dropped on the other sound lane: it becomes a sound of that lane, where it was let go.
        if (lane === "sfx" || lane === "ambience") {
          const id = edits.moveToLane(clipId, lane);
          if (id) select(id);
        }
      }
    },
  };
  /** Picture files are being dragged in from outside (the monitor shows where to drop them). */
  const [imageOver, setImageOver] = useState(false);
  useEffect(() => {
    if (!film) return;
    const onEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) setImageOver(true);
    };
    const onEnd = () => setImageOver(false);
    // Out of the window (or the drag given up there).
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setImageOver(false);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onEnd);
    window.addEventListener("dragend", onEnd);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onEnd);
      window.removeEventListener("dragend", onEnd);
    };
  }, [film]);
  /** A sound of the picker's library is being carried to the timeline: the picker steps aside (see-through, not modal) meanwhile. */
  const [carrying, setCarrying] = useState(false);
  /** A library sound dropped on the timeline: added there (on the ambience lane: as an ambience to the scene's end). */
  const dropSound = (soundId: string, displaySec: number, lane: string) => {
    const sound = edits.sounds.find((s) => s.id === soundId);
    const at = windowFrom + (displaySec / VIDEO_SECONDS) * spanMs;
    const anchor = anchorAt(spokenLines(timeline), at);
    if (!sound || !anchor) return;
    if (player.playing) toggle();
    // Dropped on an empty slot ("CHÈN ÂM …", drawn dashed): the sound goes into that slot, not beside it.
    const slot =
      lane === "sfx"
        ? timeline.audio.find((c) => {
            const path = timeline.media.find((m) => m.id === c.mediaId)?.path ?? "";
            return /(?:^|[\\/])CHÈN ÂM/.test(path) && at >= c.startMs - 150 && at <= c.startMs + c.durationMs + 150 && !edits.replacementOf(c.id);
          })
        : undefined;
    if (slot) {
      edits.replaceClip(slot.id, sound);
      select(slot.id);
      return;
    }
    const scene = scenes.find((sc) => at >= sc.startMs && at < sc.startMs + sc.durationMs);
    const id = lane === "ambience" ? edits.addAmbience(sound, anchor, Math.max(3000, (scene ? scene.startMs + scene.durationMs : total) - at)) : edits.addSound(sound, anchor);
    select(id);
    // Taken from the picker: it has done its job.
    if (carrying) {
      setCarrying(false);
      edits.setPicker(null);
    }
  };

  // ---- CapCut's basic sound tools on the clip picked: split at the playhead, duplicate, copy / paste, delete, undo
  const picked = selected && edits.soundNow(selected) ? selected : null;
  const pickedRef = selected ? refOf(selected) : null;
  const pickedOverlay = pickedRef?.kind === "overlay" ? pickedRef.id : null;
  const overlayLook = pickedOverlay ? edits.overlayNow(pickedOverlay) : null;
  /** Asks for picture files and lays each over the film at the playhead, one after another. */
  const insertImages = async (files: File[], atMs = playMs) => {
    if (player.playing) toggle();
    let at = atMs;
    for (const file of files.filter((f) => f.type.startsWith("image/"))) {
      try {
        const image = await apiClient.editPlan.uploadOverlayImage(videoId, file);
        const id = edits.addOverlay(image, at);
        select(id);
        at += 3000;
      } catch (err) {
        edits.setError(err instanceof Error ? err.message : String(err));
        return;
      }
    }
  };
  const pickImages = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.multiple = true;
    input.onchange = () => void insertImages([...(input.files ?? [])]);
    input.click();
  };
  const pickedSound = picked ? edits.soundNow(picked) : null;
  const canSplit = !!pickedSound && playMs > pickedSound.startMs + 100 && playMs < pickedSound.startMs + pickedSound.durationMs - 100;
  const soundTools = {
    split: () => {
      if (!picked) return;
      const id = edits.split(picked, playMs);
      if (id) select(id);
    },
    duplicate: () => {
      if (pickedOverlay) {
        const copy = edits.duplicateOverlay(pickedOverlay);
        if (copy) select(copy);
        return;
      }
      if (!picked) return;
      const id = edits.duplicate(picked);
      if (id) select(id);
    },
    copy: () => {
      if (picked) edits.copyClip(picked);
    },
    cut: () => {
      if (picked && edits.copyClip(picked)) {
        edits.removeClip(picked);
        select(null);
      }
    },
    paste: () => {
      const id = edits.paste(playMs);
      if (id) select(id);
    },
    remove: () => {
      if (pickedOverlay) {
        edits.removeOverlay(pickedOverlay);
        select(null);
        return;
      }
      if (!picked) return;
      edits.removeClip(picked);
      select(null);
    },
  };
  // ---- right click on a clip: CapCut's menu (split, loop, duplicate, copy, cut, paste, delete) for that clip
  const [clipMenu, setClipMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);
  const openClipMenu = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-clip]");
    const clipId = el?.dataset.clip;
    if (!clipId || !film) return;
    const ref = refOf(clipId);
    if (!edits.soundNow(clipId) && ref?.kind !== "overlay") return;
    e.preventDefault();
    if (player.playing) toggle();
    select(clipId);
    setClipMenu({ x: e.clientX, y: e.clientY, clipId });
  };
  useEffect(() => {
    if (!clipMenu) return;
    const close = () => setClipMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("wheel", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("wheel", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [clipMenu]);
  const menuSound = clipMenu ? edits.soundNow(clipMenu.clipId) : null;
  const clipMenuItems = clipMenu
    ? [
        ...(menuSound
          ? [
              { key: "split", label: tf("tools.split"), disabled: !canSplit, run: soundTools.split },
              { key: "loop", label: `${menuSound.loop ? "✓ " : ""}${tf("tools.loop")}`, disabled: false, run: () => edits.setLoop(clipMenu.clipId, !menuSound.loop) },
            ]
          : []),
        { key: "duplicate", label: tf("tools.duplicate"), disabled: false, run: soundTools.duplicate },
        ...(menuSound
          ? [
              { key: "copy", label: tf("tools.copy"), disabled: false, run: soundTools.copy },
              { key: "cut", label: tf("tools.cut"), disabled: false, run: soundTools.cut },
            ]
          : []),
        { key: "paste", label: tf("tools.paste"), disabled: !edits.canPaste, run: soundTools.paste },
        { key: "delete", label: tf("tools.delete"), disabled: false, run: soundTools.remove },
      ]
    : [];
  const toolKeys = useRef(soundTools);
  toolKeys.current = soundTools;
  const historyKeys = useRef({ undo: edits.undo, redo: edits.redo, save: edits.save, canSave: false });
  historyKeys.current = { undo: edits.undo, redo: edits.redo, save: edits.save, canSave: !busy && !edits.saving && edits.count > 0 };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target)) return;
      if (!stage.current?.matches(":hover") && !stage.current?.contains(document.activeElement)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const tools = toolKeys.current;
      const history = historyKeys.current;
      const run = (action: () => void) => {
        e.preventDefault();
        action();
      };
      if (ctrl && key === "z" && !e.shiftKey) run(history.undo);
      else if (ctrl && (key === "y" || (key === "z" && e.shiftKey))) run(history.redo);
      else if (ctrl && key === "s") run(() => history.canSave && void history.save());
      else if (ctrl && key === "b") run(tools.split);
      else if (ctrl && key === "d") run(tools.duplicate);
      else if (ctrl && key === "c") run(tools.copy);
      else if (ctrl && key === "x") run(tools.cut);
      else if (ctrl && key === "v") run(tools.paste);
      else if (!ctrl && (e.key === "Delete" || e.key === "Backspace")) run(tools.remove);
      else if (!ctrl && key === "n") run(() => setSnapOn((on) => !on));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const tools = [
    { key: "split", glyph: "✂", title: tf("tools.split"), disabled: !canSplit, onClick: soundTools.split },
    { key: "duplicate", glyph: "⧉", title: tf("tools.duplicate"), disabled: !picked && !pickedOverlay, onClick: soundTools.duplicate },
    { key: "copy", glyph: "⎘", title: tf("tools.copy"), disabled: !picked, onClick: soundTools.copy },
    { key: "paste", glyph: "⇣", title: tf("tools.paste"), disabled: !edits.canPaste, onClick: soundTools.paste },
    { key: "delete", glyph: "✕", title: tf("tools.delete"), disabled: !picked && !pickedOverlay, onClick: soundTools.remove },
    ...(film ? [{ key: "image", glyph: "🖼", title: tf("tools.image"), disabled: false, onClick: pickImages }] : []),
    { key: "undo", glyph: "↶", title: tf("tools.undo"), disabled: !edits.canUndo, onClick: edits.undo },
    { key: "redo", glyph: "↷", title: tf("tools.redo"), disabled: !edits.canRedo, onClick: edits.redo },
  ];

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
    ...(film ? { drag, snap: { on: snapOn, title: tf(snapOn ? "tools.snapOn" : "tools.snapOff"), onToggle: () => setSnapOn((on) => !on) } } : {}),
    tools,
    timelineGrow,
    onTimelineGrow: growTimeline,
    ...(film ? { onDropSound: dropSound } : {}),
    dividerTitle: tf("tools.divider"),
    monitor: (
      <>
        {showExport ? (
          <ExportScreen video={player.video!} />
        ) : (
          <LiveMonitor videoId={videoId} timeline={shownTimeline(filmTimeline ?? laid, subtitlesOff || !!plan.codeFilm?.pictureHasWords)} ms={playMs} words={textEdits} playing={playing} />
        )}
        {film && pickedOverlay && overlayLook && !showExport && (
          <OverlayBox timeline={timeline} image={overlayLook.image} look={overlayLook.look} title={tf("overlayDrag")} onChange={(patch) => edits.placeOverlay(pickedOverlay, patch)} />
        )}
        {film && (
          // Picture files dropped on the monitor are laid over the film at the playhead.
          <div
            className="absolute inset-0"
            style={{ pointerEvents: imageOver ? "auto" : "none" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              setImageOver(false);
              void insertImages([...e.dataTransfer.files]);
            }}
          >
            {imageOver && <div className="absolute inset-2 flex items-center justify-center rounded border-2 border-dashed border-[#4BA3FF] bg-black/40 text-[11px] font-semibold text-white">{tf("dropImage")}</div>}
          </div>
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
        {film && (
          <button type="button" className={binButton} onClick={pickImages}>
            + {tf("addImage")}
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
    zoom: {
      level: zoom,
      max: maxZoom(total),
      title: tf("tools.zoom"),
      onLevel: (level) => {
        const next = Math.max(0, Math.min(maxZoom(total), level));
        setZoom(next);
        // Around the playhead, as the buttons.
        setFromMs(playMs - spanAt(total, next) / 2);
      },
    },
    onZoom: (direction, atShare) => {
      const next = Math.max(0, Math.min(maxZoom(total), zoom + direction));
      if (next === zoom) return;
      const nextSpan = spanAt(total, next);
      setZoom(next);
      // The moment under the pointer stays under it (Ctrl + wheel); the buttons keep the playhead in the middle.
      if (atShare === undefined) setFromMs(playMs - nextSpan / 2);
      else {
        const at = windowFrom + atShare * spanMs;
        setFromMs(at - atShare * nextSpan);
      }
    },
    onScroll: (share) => setFromMs(share * total),
  };

  const wantsMusic = edits.picker?.kind === "cue" || edits.picker?.kind === "bed" || edits.picker?.kind === "newMusic";
  return (
    <>
      {clipMenu && (
        <div
          role="menu"
          className="fixed z-99999 min-w-52 rounded-md border border-[#3A3A3A] bg-[#262626] py-1 text-xs text-[#E5E5E5] shadow-theme-lg"
          style={{ left: Math.min(clipMenu.x, window.innerWidth - 220), top: Math.min(clipMenu.y, window.innerHeight - 40 * clipMenuItems.length) }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {clipMenuItems.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className="block w-full cursor-pointer px-3 py-1.5 text-start hover:bg-[#2F6FB0] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
              onClick={() => {
                setClipMenu(null);
                item.run();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div
        ref={stage}
        tabIndex={-1}
        onContextMenu={openClipMenu}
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
      {/* While a sound is carried out of the picker, its dimmed backdrop lets the timeline be seen and dropped on. */}
      {carrying && <style>{'[data-slot="dialog-overlay"]{opacity:0!important;pointer-events:none!important}'}</style>}
      <Dialog open={edits.picker !== null} modal={!carrying} onOpenChange={(open) => !open && !carrying && edits.setPicker(null)}>
        <DialogContent className={carrying ? "pointer-events-none opacity-0 sm:max-w-3xl" : "sm:max-w-3xl"}>
          <DialogHeader>
            <DialogTitle>{edits.picker?.kind === "replace" ? tp("replace") : edits.picker?.kind === "ambience" ? tf("addAmbience") : wantsMusic ? tp("pickMusicTitle") : tp("pickerTitle")}</DialogTitle>
            <DialogDescription>{edits.picker?.kind === "replace" ? tp("replaceHint") : edits.picker?.kind === "ambience" ? tf("ambienceHint") : wantsMusic ? tp("pickMusicHint") : tp("pickerHint")}</DialogDescription>
          </DialogHeader>
          {/* The library is the editor's dark media bin, whatever the app's theme. */}
          <div className="h-[420px] overflow-hidden rounded-xl bg-[#1a1a1d] text-gray-200">
            <EditorLibrary
              key={wantsMusic ? "music" : "sound"}
              // The sounds of places are filed under "Âm nền · …" (amb-*); the picker opens on the streets.
              startCategory={edits.picker?.kind === "ambience" ? "amb-pho" : ""}
              sounds={edits.sounds}
              musicId={staged.music.systemId}
              lockTab={wantsMusic ? "music" : "sound"}
              onAddSound={edits.chosenSound}
              {...(film ? { onCarry: setCarrying } : {})}
              onUseMusic={edits.chosenMusic}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
