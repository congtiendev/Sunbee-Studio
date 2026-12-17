import {
  BIN,
  clipAt,
  controlsAt,
  EDITOR_LAYOUT,
  EDITOR_SCREEN,
  editorCursorAt,
  playheadAt,
  previewSceneAt,
  pxPerSecond,
  stageProgress,
  timeX,
  TRACK_CODE,
  TRACKS,
  VIDEO_SECONDS,
  type Box,
  type ClipTiming,
  type EditorPlan,
  type TrackKey,
} from "@shared/swarm-editor";
import { swarmTextColor } from "@shared/swarm-motion";
import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { AudioIcon, EyeIcon, LockIcon, MagnetIcon, PlayIcon, SplitIcon, TextIcon, ZoomIcon } from "./icons";
import { SwarmCursor } from "./swarm-cursor";

const FONT = `"Segoe UI", "Inter", system-ui, sans-serif`;
const APP = "#121212";
const PANEL = "#1E1E1E";
const HEAD = "#262626";
const LINE = "#333333";
const TEXT = "#D4D4D4";
const BRIGHT = "#F2F2F2";
const DIM = "#8A8A8A";
const BLUE = "#2D8CEB";
const TC = "#4BA3FF";
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** How far the timeline can be raised over the panels above it (editor pixels): the monitor keeps a usable picture. */
export const TIMELINE_GROW_MAX = 200;
/** Where the room the timeline takes goes: to the sound lanes, the effects most. */
const GROW_SHARE: Partial<Record<TrackKey, number>> = { voice: 0.2, sfx: 0.35, music: 0.2, ambience: 0.25 };

/** The editor's layout with its timeline raised `grow` pixels (CapCut's divider dragged up): panels shorter, sound lanes taller. */
interface StageLayout {
  topBar: { h: number };
  exportButton: { x: number; y: number };
  bin: Box;
  /** In the bin: where the scenes end and the sound buttons start. */
  binSplit: number;
  program: Box;
  programBottom: number;
  preview: Box;
  side: Box;
  timeline: { x: number; y: number; w: number; h: number; rulerY: number; left: number; right: number };
  trackTop: number;
  trackY: (track: TrackKey) => number;
  trackHeight: (track: TrackKey) => number;
}
const layouts = new Map<string, StageLayout>();
/** Each row of effects beyond the first adds this much to the effects lane (and takes it from the panels above), so stacked clips stay big enough to handle. */
const STACK_ROW_PX = 16;
function layoutOf(raise: number, stackRows = 1): StageLayout {
  const grow = Math.round(Math.max(0, Math.min(TIMELINE_GROW_MAX, raise)));
  const extra = Math.max(0, Math.min(STACK_COLORS.length - 1, stackRows - 1)) * STACK_ROW_PX;
  const total = grow + extra;
  const key = `${grow}|${extra}`;
  const known = layouts.get(key);
  if (known) return known;
  const B = EDITOR_LAYOUT;
  const heights = Object.fromEntries(TRACKS.map((t) => [t, B.trackHeights[t] + Math.round(grow * (GROW_SHARE[t] ?? 0)) + (t === "sfx" ? extra : 0)])) as Record<TrackKey, number>;
  const trackTop = B.trackTop - total;
  const previewH = B.preview.h - total;
  const previewW = (previewH * B.preview.w) / B.preview.h;
  const scenesEnd = BIN.audioRow(0).y - Math.round(total * 0.65);
  const layout: StageLayout = {
    topBar: B.topBar,
    exportButton: B.exportButton,
    bin: { ...B.bin, h: B.bin.h - total },
    binSplit: scenesEnd,
    program: { ...B.program, h: B.program.h - total },
    programBottom: B.program.y + B.program.h - total,
    preview: { x: B.program.x + (B.program.w - previewW) / 2, y: B.preview.y, w: previewW, h: previewH },
    side: { ...B.side, h: B.side.h - total },
    timeline: { ...B.timeline, y: B.timeline.y - total, h: B.timeline.h + total, rulerY: B.timeline.rulerY - total },
    trackTop,
    trackHeight: (t) => heights[t],
    trackY: (t) => trackTop + TRACKS.slice(0, TRACKS.indexOf(t)).reduce((sum, x) => sum + heights[x] + B.trackGap, 0),
  };
  layouts.set(key, layout);
  return layout;
}

/** Scene pictures when none of one's own are given. */
const STOCK = [
  "/images/carousel/carousel-01.png",
  "/images/grid-image/image-03.png",
  "/images/carousel/carousel-04.png",
  "/images/grid-image/image-02.png",
  "/images/carousel/carousel-03.png",
  "/images/grid-image/image-01.png",
];
/** What the view shows of the video's own pictures, per scene (absent: a stock picture / a drawn figure). */
export interface EditorMedia {
  backdrops?: (string | undefined)[];
  sprites?: (SpriteRef | undefined)[];
}
/** A picture to show; a sprite sheet (`cols` × `rows` > 1) shows its first cell. */
export interface SpriteRef {
  src: string;
  cols: number;
  rows: number;
}
const pictureOf = (media: EditorMedia, scene: number) => media.backdrops?.[scene] ?? STOCK[scene % STOCK.length]!;
/** The cut-outs shown in the bin (two), from the scenes that have one. */
const binSprites = (media: EditorMedia) => (media.sprites ?? []).filter((x): x is SpriteRef => !!x).slice(0, 2);

/** A real cut-out: the picture, or a sprite sheet's first cell, fitted in its box from the bottom. */
/** Sheets' real sizes, once loaded (a frame cut close to the drawing is placed by them). */
const sheetSizes = new Map<string, { w: number; h: number }>();

function useSheetSize(src: string, wanted: boolean): { w: number; h: number } | null {
  const [size, setSize] = useState<{ src: string; w: number; h: number } | null>(() => {
    const known = sheetSizes.get(src);
    return known ? { src, ...known } : null;
  });
  useEffect(() => {
    if (!wanted || sheetSizes.has(src)) return;
    const img = new Image();
    img.onload = () => {
      const got = { w: img.naturalWidth, h: img.naturalHeight };
      sheetSizes.set(src, got);
      setSize({ src, ...got });
    };
    img.src = src;
  }, [src, wanted]);
  const known = sheetSizes.get(src);
  return size?.src === src ? size : (known ?? null);
}

/**
 * A cut-out: a plain picture shown whole; a sprite sheet shows its first cell — only the part the build cut from it
 * when known (`crop`, in the cell's pixels), so the box holds exactly what the video shows, not a stretched cell.
 */
function SpriteImage({ sprite, crop, style }: { sprite: SpriteRef; crop?: { x: number; y: number; w: number; h: number }; style?: CSSProperties }) {
  const sheet = sprite.cols * sprite.rows > 1;
  const size = useSheetSize(sprite.src, sheet && !!crop);
  if (!sheet)
    return <img src={sprite.src} alt="" draggable={false} className="absolute object-contain" style={{ objectPosition: "50% 100%", ...style }} />;
  if (crop && crop.w > 0 && crop.h > 0) {
    if (!size) return null;
    return (
      <div className="absolute overflow-hidden" style={style}>
        <div
          className="absolute"
          style={{
            left: `${(-crop.x / crop.w) * 100}%`,
            top: `${(-crop.y / crop.h) * 100}%`,
            width: `${(size.w / crop.w) * 100}%`,
            height: `${(size.h / crop.h) * 100}%`,
            backgroundImage: `url("${sprite.src}")`,
            backgroundSize: "100% 100%",
          }}
        />
      </div>
    );
  }
  return (
    <div
      className="absolute"
      style={{
        backgroundImage: `url("${sprite.src}")`,
        backgroundSize: `${sprite.cols * 100}% ${sprite.rows * 100}%`,
        backgroundPosition: "0% 0%",
        backgroundRepeat: "no-repeat",
        ...style,
      }}
    />
  );
}

const CLIP_COLOR: Record<TrackKey, string> = {
  subtitle: "#D9A033",
  text: "#D8705F",
  layer: "#8E7CDB",
  video: "#58A9D6",
  voice: "#3FA866",
  sfx: "#2F9C8E",
  music: "#4C9A55",
  ambience: "#6B9B45",
};

/** A picture being looked over: a blue frame with a light line sweeping down it. */
function ScanBox({ x, y, w, h, ms }: { x: number; y: number; w: number; h: number; ms: number }) {
  const t = (ms % 1100) / 1100;
  return (
    <div className="pointer-events-none absolute overflow-hidden" style={{ left: x, top: y, width: w, height: h, boxShadow: `inset 0 0 0 1.5px ${TC}` }}>
      <span className="absolute inset-x-0" style={{ top: `${t * 100}%`, height: Math.max(8, h * 0.18), marginTop: -Math.max(8, h * 0.18), background: "linear-gradient(180deg, rgba(75,163,255,0) 0%, rgba(75,163,255,0.35) 85%, rgba(160,210,255,0.9) 100%)" }} />
    </div>
  );
}

/** The monitor's picture: a new one replaces the old only once it has loaded (big drawings never flash black). */
function SteadyPicture({ src }: { src: string }) {
  const [shown, setShown] = useState(src);
  return (
    <>
      {shown && <Picture src={shown} style={{ inset: 0, width: "100%", height: "100%" }} />}
      {src !== shown && (
        <img src={src} alt="" draggable={false} className="absolute inset-0 size-full object-cover" style={{ opacity: 0 }} onLoad={() => setShown(src)} />
      )}
    </>
  );
}

function Picture({ src, style }: { src: string; style?: CSSProperties }) {
  return <img src={src} alt="" draggable={false} className="absolute object-cover" style={style} />;
}

/** A cut-out character standing in for the video's sprites. */
function Figure({ tone, style }: { tone: number; style?: CSSProperties }) {
  const body = ["#2563EB", "#DB2777"][tone % 2];
  return (
    <svg viewBox="0 0 40 80" preserveAspectRatio="xMidYMax meet" className="absolute" style={style} aria-hidden>
      <ellipse cx="20" cy="78" rx="13" ry="2" fill="rgba(0,0,0,0.25)" />
      <circle cx="20" cy="14" r="10" fill="#F2C9A0" />
      <path d="M10 12 Q20 -1 30 12 L30 9 Q20 2 10 9 Z" fill="#3F2A1D" />
      <rect x="9" y="26" width="22" height="34" rx="9" fill={body} />
      <rect x="11" y="58" width="7" height="19" rx="3.5" fill="#1F2937" />
      <rect x="22" y="58" width="7" height="19" rx="3.5" fill="#1F2937" />
    </svg>
  );
}

/** Bars of a sound wave, the same for the same clip. */
function wave(id: string, count: number): number[] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const r = (h >>> 16) / 65536;
    return 0.15 + 0.85 * Math.abs(Math.sin(i * 0.47 + r * 2.2)) * (0.55 + 0.45 * r);
  });
}

function timecode(seconds: number, scale = 1, offset = 0): string {
  seconds = seconds * scale + offset;
  const s = Math.max(0, seconds);
  const f = Math.floor((s % 1) * 30);
  return `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}:${String(f).padStart(2, "0")}`;
}

/**
 * The editor after the build (step 3): the real video in the monitor, its real clips on the timeline (a window of it,
 * zoomed and scrolled), clips picked to edit, play / pause and seeking — the caller does the work, the stage draws.
 */
export interface EditorEditMode {
  /** The playhead, in the timeline's display seconds. */
  playhead: number;
  /** The playhead's share of the whole video (the monitor's scrubber). */
  progress: number;
  totalSec: number;
  playing: boolean;
  /** The mix's level now (0–1), for the meters. */
  level: number;
  monitor: ReactNode;
  /** A switch under the monitor, beside "Fit" (e.g. the subtitles on or off). */
  monitorSwitch?: { label: string; title: string; on: boolean; onToggle: () => void };
  side: ReactNode;
  sideTabs: string[];
  /** The buttons at the top right (save, export, settings). */
  actions: ReactNode;
  /** After the title in the top bar, in place of "— edited": the build's state (when, how far, what to look at). */
  titleNote?: ReactNode;
  /** What the bin shows under the scene pictures (adding sounds and music). */
  bin?: ReactNode;
  /** An extra tab at the end of the bin's tab row (it fills the row's height; e.g. the narration voice). */
  binTab?: ReactNode;
  /** The bin's pictures when it holds the real video: replaces the build animation's scene, character and title cells. */
  binScenes?: ReactNode;
  /** The bin's tabs: which is open. Past the first, `binPanel` fills the bin in place of the scenes. */
  binTabActive?: number;
  onBinTab?: (index: number) => void;
  binPanel?: ReactNode;
  selected: string | null;
  marks: Record<string, ClipMark>;
  /** The part of the video the timeline shows, as shares of it. */
  window: { from: number; span: number };
  words: { play: string; pause: string; zoomIn: string; zoomOut: string };
  onSelect: (clipId: string | null) => void;
  /** To a display second of the timeline. */
  onSeek: (displaySec: number) => void;
  /** To a share of the whole video. */
  onSeekShare: (share: number) => void;
  onToggle: () => void;
  /** `atShare`: where the pointer is across the timeline's width (0–1), kept in place; absent: around the playhead. */
  onZoom: (direction: 1 | -1, atShare?: number) => void;
  /** The window's start, as a share of the video. */
  onScroll: (share: number) => void;
  /** Clips moved (and lengthened) by hand on the timeline. */
  drag?: ClipDrag;
  /** The magnet at the ruler: dragged edges snap to the playhead and to other clips' edges while it is on. */
  snap?: { on: boolean; title: string; onToggle: () => void };
  /** How far the timeline is raised over the panels (editor pixels, 0 – `TIMELINE_GROW_MAX`); the divider above it drags it. */
  timelineGrow?: number;
  onTimelineGrow?: (grow: number) => void;
  /** The divider's hint on hover. */
  dividerTitle?: string;
  /** The zoom slider between − and + (CapCut's): its level 0 (whole video) to `max`. */
  zoom?: { level: number; max: number; title: string; onLevel: (level: number) => void };
  /** A library sound dropped on the timeline: at this display second, on this lane (effects or ambience). */
  onDropSound?: (soundId: string, displaySec: number, lane: TrackKey) => void;
  /** Buttons of the timeline's tool column (split, duplicate, delete, undo…), under the pointer tool. */
  tools?: { key: string; glyph: ReactNode; title: string; disabled?: boolean; onClick: () => void }[];
}

export interface ClipDrag {
  /** "move": the clip can be dragged along; "both": its edges cut or stretch it too (right: its end, left: its start). */
  can: (clipId: string) => "move" | "both" | null;
  /**
   * `deltaSec`: display seconds from where the press began; `done` on release. `lane`: released over another lane the
   * clip may go to (`canLane`), it goes there. Let go anywhere it can't land, the clip goes back where it was (delta 0).
   */
  onDrag: (clipId: string, mode: ClipDragMode, deltaSec: number, done: boolean, lane?: TrackKey) => void;
  /** Whether the clip may be dropped on this other lane (a sound from the effects onto the ambience, and back). */
  canLane?: (clipId: string, lane: TrackKey) => boolean;
}

/** A sound of the library dragged onto the timeline carries its id under this type. */
export const SOUND_DRAG_TYPE = "application/x-sunbee-sound";

/** The lane at a height of the stage, if any. */
const laneAt = (layout: StageLayout, y: number): TrackKey | undefined => TRACKS.find((t) => y >= layout.trackY(t) && y < layout.trackY(t) + layout.trackHeight(t));

/** Where a lifted clip would land: a box on its lane (shown dashed while it is carried). */
interface DropGhost {
  left: number;
  width: number;
  lane: TrackKey;
}

/** What a drag on a clip does: moves it, or moves its right edge (`resize`) or its left edge (`trimStart`). */
export type ClipDragMode = "move" | "resize" | "trimStart";

/** A press this near a clip's right edge (screen pixels) takes the edge. */
const EDGE_GRAB_PX = 6;
/** Clips narrower than this (editor pixels) have no edges to take: only moved. */
const MIN_EDGE_CLIP_PX = 36;

/** How far a press has to travel before it drags rather than picks. */
const DRAG_FROM_PX = 3;

const clipAtPointer = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>("[data-clip]") ?? null;

/** What a press at `x` on a clip would do. */
function grabOf(drag: ClipDrag, el: HTMLElement, x: number): ClipDragMode | null {
  const can = drag.can(el.dataset.clip ?? "");
  if (!can) return null;
  const box = el.getBoundingClientRect();
  // A narrow clip (a short sound at a wide zoom) is all body: taken, it is lifted, never cut by mistake (zoom in to cut it).
  const scale = el.offsetWidth > 0 ? box.width / el.offsetWidth : 1;
  if (can !== "both" || el.offsetWidth < MIN_EDGE_CLIP_PX) return "move";
  const edge = Math.min(EDGE_GRAB_PX * scale, box.width / 5);
  if (box.right - x <= edge) return "resize";
  if (x - box.left <= edge) return "trimStart";
  return "move";
}

/**
 * Follows a press on a clip until it is let go; `dragged` is told once it really moved (it was not a click). A clip
 * carried (moved, not cut) is lifted: over its own lane it moves along, over another lane it may go to a dashed box
 * shows where it lands, and anywhere else it waits at home — let go there, it stays where it was.
 */
function pressClip(e: PointerEvent<HTMLDivElement>, edit: EditorEditMode, layout: StageLayout, dragged: () => void, setGhost: (ghost: DropGhost | null) => void) {
  const drag = edit.drag;
  const el = clipAtPointer(e.target);
  if (!drag || !el || e.button !== 0) return;
  const mode = grabOf(drag, el, e.clientX);
  if (!mode) return;
  const id = el.dataset.clip!;
  const startX = e.clientX;
  const startY = e.clientY;
  // The stage is drawn at its own size and scaled: screen pixels back to the stage's.
  const box = el.getBoundingClientRect();
  const scale = el.offsetWidth > 0 ? box.width / el.offsetWidth : 1;
  const homeY = el.offsetTop + (startY - box.top) / scale;
  const home = laneAt(layout, homeY);
  let moving = false;
  const seconds = (x: number) => (x - startX) / scale / pxPerSecond;
  /** Where the pointer is now: its own lane, another it may go to, or nowhere (back home). */
  const target = (event: globalThis.PointerEvent): { lane?: TrackKey; away: boolean } => {
    if (mode !== "move") return { away: false };
    const x = el.offsetLeft + (event.clientX - box.left) / scale;
    const lane = laneAt(layout, homeY + (event.clientY - startY) / scale);
    const inside = x >= layout.timeline.left - 40 && x <= layout.timeline.right + 40;
    if (inside && lane === home) return { away: false };
    if (inside && lane && drag.canLane?.(id, lane)) return { lane, away: false };
    return { away: true };
  };
  /** The clip lifted off its lane: it floats under the pointer (up and down too), over everything, with a shadow. */
  // (Its own look is put back as it was on landing: React does not set again a style it thinks unchanged.)
  const before = { zIndex: el.style.zIndex, cursor: el.style.cursor, boxShadow: el.style.boxShadow, transform: el.style.transform, opacity: el.style.opacity };
  const lift = (on: boolean) => {
    if (on) {
      el.style.zIndex = "30";
      el.style.cursor = "grabbing";
      el.style.boxShadow = "0 6px 16px rgba(0,0,0,0.6), 0 0 0 1px #fff";
    } else Object.assign(el.style, before);
  };
  const move = (event: globalThis.PointerEvent) => {
    if (!moving) {
      if (Math.abs(event.clientX - startX) < DRAG_FROM_PX && Math.abs(event.clientY - startY) < DRAG_FROM_PX) return;
      moving = true;
      dragged();
      edit.onSelect(id);
      if (mode === "move") lift(true);
    }
    const where = target(event);
    // It follows the pointer along the time; where it can't land it is faded (let go there, it goes back).
    drag.onDrag(id, mode, seconds(event.clientX), false);
    if (mode === "move") {
      el.style.transform = `translateY(${(event.clientY - startY) / scale}px) scale(1.04)`;
      el.style.opacity = where.away ? "0.45" : "0.9";
    }
    setGhost(where.lane ? { lane: where.lane, left: el.offsetLeft, width: el.offsetWidth } : null);
  };
  const end = (event: globalThis.PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    lift(false);
    setGhost(null);
    if (!moving) return;
    const where = event.type === "pointercancel" ? { away: true } : target(event);
    drag.onDrag(id, mode, where.away ? 0 : seconds(event.clientX), true, where.lane);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** How a clip shows an edit not saved yet. */
export type ClipMark = "edited" | "removed" | "added";

/** The bar between the panels and the timeline: dragged up, the timeline grows (CapCut's); a double click puts it back. */
function Divider({ y, grow, title, onGrow }: { y: number; grow: number; title?: string; onGrow: (grow: number) => void }) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      title={title}
      className="group absolute z-20 flex cursor-row-resize items-center justify-center"
      style={{ left: 4, top: y - 3, width: EDITOR_SCREEN.width - 8, height: 8 }}
      onDoubleClick={() => onGrow(0)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const scale = el.offsetHeight > 0 ? el.getBoundingClientRect().height / el.offsetHeight : 1;
        const startY = e.clientY;
        const move = (ev: globalThis.PointerEvent) => onGrow(Math.max(0, Math.min(TIMELINE_GROW_MAX, grow + (startY - ev.clientY) / scale)));
        const end = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", end);
          el.removeEventListener("pointercancel", end);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
      }}
    >
      <span className="absolute inset-x-0 top-1/2 block h-[2px] -translate-y-1/2 rounded-full bg-transparent transition-colors group-hover:bg-[#2D8CEB] group-active:bg-[#2D8CEB]" />
      {/* The grip, always seen: where to take the divider */}
      <span className="relative block h-[4px] w-14 rounded-full bg-[#5A5A5A] transition-colors group-hover:bg-[#4BA3FF]" />
    </div>
  );
}

/** A strip that follows the pointer while it is pressed: its share (0–1) of the strip's width. */
function Scrub({ x, y, w, h, onShare }: { x: number; y: number; w: number; h: number; onShare: (share: number) => void }) {
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onShare(clamp01((e.clientX - r.left) / Math.max(1, r.width)));
  };
  return (
    <div
      className="absolute cursor-pointer"
      style={{ left: x, top: y, width: w, height: h }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e);
      }}
    />
  );
}

export interface EditorLabels {
  workspaces: string[];
  project: string;
  edited: string;
  export: string;
  exported: string;
  /** The live view's last word, in the monitor. */
  buildDone?: string;
  agents: string;
  binTabs: string[];
  binPath: string;
  binSelected: string;
  sceneNames: string[];
  characters: string[];
  titleCard: string;
  audio: string[];
  programTabs: string[];
  fit: string;
  full: string;
  sideTabs: string[];
  progressTitle: string;
  working: string;
  stages: Record<string, string>;
  tracks: Record<TrackKey, string>;
  done: string;
  controls: { title: string; position: string; scale: string; volume: string; none: string };
  timelineTab: string;
}

const tab = (label: string, active: boolean, key: string) => (
  <span key={key} className="flex items-center" style={{ height: "100%", padding: "0 10px", color: active ? BRIGHT : DIM, fontWeight: active ? 600 : 500, boxShadow: active ? `inset 0 -2px 0 ${BLUE}` : undefined }}>
    {label}
  </span>
);

function Panel({ x, y, w, h, tabs, children }: { x: number; y: number; w: number; h: number; tabs: ReactNode; children?: ReactNode }) {
  return (
    <div className="absolute overflow-hidden" style={{ left: x, top: y, width: w, height: h, background: PANEL, borderRadius: 4, boxShadow: `0 0 0 1px ${LINE}` }}>
      <div className="flex items-center" style={{ height: 24, background: HEAD, borderBottom: `1px solid ${LINE}`, fontSize: 10.5 }}>
        {tabs}
      </div>
      {children}
    </div>
  );
}

/**
 * The whole editor at `ms` (1280×720 design pixels; the caller scales it), laid out like the desktop editors
 * professionals use — workspaces bar, bin, program monitor with transport, AI progress and effect controls, timeline
 * with tools, V4…V1 / A1…A4 headers, clips, rubber bands, keyframes, transitions, playhead and audio meters — and
 * the team of cursors doing step 3's build on top.
 */
export function EditorStage({
  plan,
  ms,
  media,
  labels,
  showNames,
  live,
  stagesView,
  edit,
}: {
  plan: EditorPlan;
  ms: number;
  media: EditorMedia;
  labels: EditorLabels;
  showNames: boolean;
  /** The real build's progress (step 3): shown instead of the animation's own. */
  live?: { percent: number; label: string };
  /** The stages' progress from the real build (instead of the animation's own). */
  stagesView?: { key: string; progress: number }[];
  /** After the build: the real video, to play and edit. */
  edit?: EditorEditMode;
}) {
  const wasDragged = useRef(false);
  const L = layoutOf(edit?.timelineGrow ?? 0, stackCount(plan.clips));
  const { trackY, trackHeight } = L;
  /** Where a clip carried (or a library sound dragged in) would land. */
  const [ghost, setGhost] = useState<DropGhost | null>(null);
  /** A library sound held over the timeline: the stage point under it, or null. */
  const dropAt = (e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = e.currentTarget.offsetWidth > 0 ? box.width / e.currentTarget.offsetWidth : 1;
    const x = (e.clientX - box.left) / scale;
    const lane = laneAt(L, (e.clientY - box.top) / scale);
    if (!lane || (lane !== "sfx" && lane !== "ambience") || x < L.timeline.left || x > L.timeline.right) return null;
    return { x, lane };
  };
  // Over the timeline the wheel works as in CapCut: Ctrl + wheel zooms where the pointer is, the wheel alone scrolls along.
  const root = useRef<HTMLDivElement>(null);
  const wheelState = useRef({ edit, L });
  wheelState.current = { edit, L };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { edit: now, L: at } = wheelState.current;
      if (!now) return;
      const box = el.getBoundingClientRect();
      const scale = el.offsetWidth > 0 ? box.width / el.offsetWidth : 1;
      const x = (e.clientX - box.left) / scale;
      const y = (e.clientY - box.top) / scale;
      if (y < at.timeline.rulerY || y > at.timeline.y + at.timeline.h || x < at.timeline.left || x > at.timeline.right) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        now.onZoom(e.deltaY < 0 ? 1 : -1, clamp01((x - at.timeline.left) / (at.timeline.right - at.timeline.left)));
      } else if (now.window.span < 1) {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault();
        now.onScroll(Math.max(0, Math.min(1 - now.window.span, now.window.from + Math.sign(delta) * now.window.span * 0.12)));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const tc = (sec: number) => timecode(sec, plan.timeScale, plan.timeOffset ?? 0);
  const sprites = binSprites(media);
  const sceneShown = previewSceneAt(plan, ms);
  const playheadNow = playheadAt(plan, ms);
  // The monitor shows the real picture when known: the clip under the playhead while it plays, else the last shown.
  // The frame (scene + shot) on the monitor, when the live view names one: only its layers and title show.
  const shownKey = (() => {
    if (ms >= plan.playback.start && ms < plan.playback.end + 600) {
      const at = playheadAt(plan, ms);
      return plan.clips.find((c) => c.clip.track === "video" && c.appearAt <= ms && at >= c.clip.start && at < c.clip.start + c.clip.length)?.clip.frameKey;
    }
    return plan.previewScenes.filter((p) => p.at <= ms).at(-1)?.key;
  })();
  const inFrame = (x: { scene: number; key?: string }) => (shownKey && x.key ? x.key === shownKey : x.scene === sceneShown);
  const note = (plan.notes ?? []).filter((n) => ms >= n.from && ms < n.to).at(-1);
  const shownSrc = (() => {
    if (sceneShown === null || sceneShown < 0) return "";
    if (ms >= plan.playback.start && ms < plan.playback.end + 600) {
      const clip = plan.clips.find((c) => c.clip.track === "video" && c.appearAt <= ms && playheadNow >= c.clip.start && playheadNow < c.clip.start + c.clip.length);
      return clip?.clip.src ?? pictureOf(media, clip?.clip.scene ?? sceneShown);
    }
    const entry = plan.previewScenes.filter((p) => p.at <= ms).at(-1);
    return entry?.src ?? pictureOf(media, sceneShown);
  })();
  const playhead = edit ? edit.playhead : playheadAt(plan, ms);
  const animated = stageProgress(plan, ms);
  const progress = { stages: stagesView ?? animated.stages, percent: live ? live.percent : animated.percent };
  const working = plan.cursors.filter((c) => editorCursorAt(c, ms).busy).length;
  /** Only the latest two layers placed show their handles (a busy build would draw a heap of boxes). */
  const recentLayers = plan.layers.filter((l) => l.dropAt <= ms).slice(-2);
  const inspecting = (cell: number) => (plan.activity?.inspections ?? []).some((a) => a.cell === cell && ms >= a.from && ms < a.to);
  const listening = (row: number) => (plan.activity?.auditions ?? []).some((a) => a.row === row && ms >= a.from && ms < a.to);
  const controls = controlsAt(plan, ms);
  const exported = ms >= plan.exportAt;
  const current = stagesView ? stagesView.findIndex((s) => s.progress < 1) : plan.stages.findIndex((s) => ms >= s.start && ms < s.end);
  const playing = ms >= plan.playback.start && ms < plan.playback.end;
  const voiceStage = plan.stages.find((s) => s.key === "voice");
  const auditioning = (plan.activity?.auditions ?? []).some((a) => ms >= a.from && ms < a.to);
  const loud = edit
    ? edit.level
    : playing || auditioning
    ? 0.55 + 0.4 * Math.abs(Math.sin(ms / 90)) * Math.abs(Math.cos(ms / 230))
    : voiceStage && ms >= voiceStage.start && ms < voiceStage.end
      ? 0.35 + 0.3 * Math.abs(Math.sin(ms / 80))
      : 0.04;

  return (
    <div
      ref={root}
      onDragOver={
        edit?.onDropSound
          ? (e) => {
              if (!e.dataTransfer.types.includes(SOUND_DRAG_TYPE)) return;
              const at = dropAt(e);
              if (!at) {
                setGhost(null);
                return;
              }
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setGhost({ lane: at.lane, left: at.x, width: 1.5 * pxPerSecond });
            }
          : undefined
      }
      onDragLeave={edit?.onDropSound ? (e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setGhost(null) : undefined}
      onDrop={
        edit?.onDropSound
          ? (e) => {
              const id = e.dataTransfer.getData(SOUND_DRAG_TYPE);
              const at = dropAt(e);
              setGhost(null);
              if (!id || !at) return;
              e.preventDefault();
              edit.onDropSound!(id, (at.x - L.timeline.left) / pxPerSecond, at.lane);
            }
          : undefined
      }
      className="absolute inset-0 overflow-hidden select-none"
      style={{ background: APP, font: `500 10.5px ${FONT}`, color: TEXT, opacity: edit ? 1 : clamp01(ms / 400) }}>
      {/* Workspaces bar */}
      <div className="absolute flex items-center" style={{ left: 0, top: 0, width: EDITOR_SCREEN.width, height: L.topBar.h, padding: "0 12px", gap: 4 }}>
        <img src="/images/logo/logo-icon.png" alt="" style={{ width: 16, height: 16, marginInlineEnd: 10 }} />
        {/* The workspaces (Import · Edit · Export): the build animation's look; the editor after the build has none. */}
        {!edit &&
          labels.workspaces.map((w, i) => (
            <span key={w} style={{ padding: "4px 10px", fontSize: 11, fontWeight: i === 1 ? 700 : 500, color: i === 1 ? BRIGHT : DIM, boxShadow: i === 1 ? `inset 0 -2px 0 ${BRIGHT}` : undefined }}>
              {w}
            </span>
          ))}
        {/* After the build the right side holds many buttons: the title sits after the logo instead of centred. */}
        <span
          className="absolute flex items-center whitespace-nowrap"
          style={edit ? { left: 42, maxWidth: 640, fontSize: 11, color: TEXT, gap: 5 } : { left: "50%", transform: "translateX(-50%)", fontSize: 11, color: TEXT, gap: 5 }}
        >
          <span className="min-w-0 truncate">{labels.project}</span>
          {edit?.titleNote ?? <span style={{ color: DIM }}>— {labels.edited}</span>}
        </span>
        {edit ? (
          <div className="absolute flex items-center" style={{ right: 10, top: 0, height: L.topBar.h, gap: 6 }}>
            {edit.actions}
          </div>
        ) : (
          <>
        <span className="ms-auto flex items-center" style={{ gap: 10 }}>
          <span className="flex">
            {plan.cursors.slice(0, 5).map((c, i) => (
              <span key={i} className="flex items-center justify-center" style={{ width: 20, height: 20, borderRadius: 10, marginInlineStart: i ? -6 : 0, background: c.color, color: swarmTextColor(c.color), border: `2px solid ${APP}`, fontSize: 8.5, fontWeight: 700 }}>
                {c.name[0]}
              </span>
            ))}
          </span>
          <span style={{ color: DIM }}>
            {plan.cursors.length} {labels.agents}
          </span>
          <span style={{ width: 70 }} />
        </span>
        <span
          className="absolute flex items-center justify-center"
          style={{ left: L.exportButton.x - 30, top: L.exportButton.y - 11, width: 60, height: 22, borderRadius: 4, background: exported ? BLUE : "#2C2C2C", color: exported ? "#fff" : TEXT, fontWeight: 700, boxShadow: `inset 0 0 0 1px ${exported ? BLUE : "#3A3A3A"}` }}
        >
          {labels.export}
        </span>
          </>
        )}
      </div>

      {/* Bin */}
      <Panel
        x={L.bin.x}
        y={L.bin.y}
        w={L.bin.w}
        h={L.bin.h}
        tabs={
          <>
            {labels.binTabs.map((t, i) =>
              edit?.onBinTab ? (
                <button
                  key={t}
                  type="button"
                  aria-pressed={i === (edit.binTabActive ?? 0)}
                  onClick={() => edit.onBinTab!(i)}
                  className={`flex h-full cursor-pointer items-center bg-transparent outline-none transition-colors hover:text-[#F2F2F2] focus-visible:outline-1 focus-visible:outline-[#4BA3FF] ${i === (edit.binTabActive ?? 0) ? "" : "hover:bg-[#2E2E2E]"}`}
                  style={{ padding: "0 10px", color: i === (edit.binTabActive ?? 0) ? BRIGHT : DIM, fontWeight: i === (edit.binTabActive ?? 0) ? 600 : 500, boxShadow: i === (edit.binTabActive ?? 0) ? `inset 0 -2px 0 ${BLUE}` : undefined }}
                >
                  {t}
                </button>
              ) : (
                tab(t, i === 0, t)
              ),
            )}
            {edit?.binTab}
          </>
        }
      >
        <div className="flex items-center" style={{ height: 22, padding: "0 10px", fontSize: 9.5, color: DIM, borderBottom: `1px solid ${LINE}` }}>
          {labels.binPath}
          <span className="ms-auto">{labels.binSelected}</span>
        </div>
      </Panel>
      {/* A bin tab past the first (sound effects, music): it fills the bin, over the scenes. */}
      {edit && (edit.binTabActive ?? 0) > 0 && edit.binPanel && (
        <div className="absolute z-10 overflow-hidden" style={{ left: L.bin.x, top: L.bin.y + 24, width: L.bin.w, height: L.bin.h - 24, background: PANEL, borderRadius: "0 0 4px 4px" }}>
          {edit.binPanel}
        </div>
      )}
      {edit?.binScenes && (
        <div className="absolute" style={{ left: L.bin.x, top: 88, width: L.bin.w, height: L.binSplit - 4 - 88 }}>
          {edit.binScenes}
        </div>
      )}
      {!edit?.binScenes && Array.from({ length: 9 }, (_, k) => {
        if (k < 6 && k >= plan.scenes.length) return null;
        const b = BIN.cell(k);
        const scene = k < 6 ? k : null;
        const used = scene !== null && plan.clips.some((c) => c.clip.track === "video" && c.clip.scene === scene && c.appearAt <= ms);
        const name = scene !== null ? labels.sceneNames[scene] : k < 8 ? labels.characters[k - 6] : labels.titleCard;
        return (
          <div key={`bin${k}`}>
            <div
              className="absolute overflow-hidden"
              style={{ left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: 2, background: k >= 6 && k < 8 ? "repeating-conic-gradient(#2E2E2E 0% 25%, #262626 0% 50%) 0 0 / 8px 8px" : "#000", boxShadow: used ? `0 0 0 1.5px ${BLUE}` : `0 0 0 1px ${LINE}` }}
            >
              {scene !== null && <Picture src={pictureOf(media, scene)} style={{ inset: 0, width: "100%", height: "100%" }} />}
              {k >= 6 && k < 8 &&
                (sprites[k - 6] ? (
                  <SpriteImage sprite={sprites[k - 6]!} style={{ left: "30%", top: 2, width: "40%", height: "92%" }} />
                ) : (
                  <Figure tone={k - 6} style={{ left: "38%", bottom: 1, height: "90%", width: "24%" }} />
                ))}
              {k === 8 && (
                <span className="absolute inset-0 flex items-center justify-center" style={{ background: "#2A2A2A", color: BRIGHT, fontWeight: 800, fontSize: 14 }}>
                  Aa
                </span>
              )}
              {scene !== null && (
                <span className="absolute" style={{ right: 3, bottom: 3, padding: "0 3px", background: "rgba(0,0,0,0.7)", fontSize: 8, fontVariantNumeric: "tabular-nums" }}>
                  {timecode(plan.scenes[scene]!.length, plan.timeScale).slice(3, 8)}
                </span>
              )}
            </div>
            <span className="absolute truncate" style={{ left: b.x, top: b.y + b.h + 2, width: b.w, fontSize: 8.5, color: used ? BRIGHT : DIM }}>
              {name}
            </span>
            {scene !== null && inspecting(k) && <ScanBox x={b.x} y={b.y} w={b.w} h={b.h} ms={ms} />}
          </div>
        );
      })}
      {edit?.bin ? (
        <div className="absolute overflow-y-auto" style={{ left: L.bin.x, top: L.binSplit, width: L.bin.w, height: L.bin.y + L.bin.h - 22 - L.binSplit }}>
          {edit.bin}
        </div>
      ) : labels.audio.map((name, i) => {
        const b = BIN.audioRow(i);
        return (
          <div key={`au${i}`} className="absolute flex items-center" style={{ left: b.x, top: b.y, width: b.w, height: b.h, gap: 7, fontSize: 9.5, borderBottom: "1px solid #262626", background: listening(i) ? "rgba(45,140,235,0.18)" : undefined, boxShadow: listening(i) ? `inset 2px 0 0 ${BLUE}` : undefined }}>
            <span style={{ color: CLIP_COLOR[i < 2 ? "sfx" : i === 2 ? "music" : "ambience"] }}>
              <AudioIcon size={12} />
            </span>
            <span>{name}</span>
            {listening(i) && (
              <span style={{ color: TC }}>
                <PlayIcon size={9} />
              </span>
            )}
            <span className="ms-auto flex items-center" style={{ gap: 1.5, height: 10 }}>
              {wave(name, 16).map((v, k) => (
                <span
                  key={k}
                  style={{
                    width: 1.5,
                    height: `${(listening(i) ? 0.3 + 0.7 * Math.abs(Math.sin(ms / 110 + k * 0.9)) : v) * 100}%`,
                    background: listening(i) ? TC : "#5A5A5A",
                  }}
                />
              ))}
            </span>
            <span style={{ color: DIM, fontVariantNumeric: "tabular-nums", width: 30, textAlign: "end" }}>{["0:01", "0:01", "2:14", "1:30"][i]}</span>
          </div>
        );
      })}
      <div className="absolute flex items-center" style={{ left: L.bin.x, top: L.bin.y + L.bin.h - 20, width: L.bin.w, height: 20, padding: "0 10px", gap: 10, borderTop: `1px solid ${LINE}`, color: DIM }}>
        {["☰", "▦", "⌕"].map((g) => (
          <span key={g} style={{ fontSize: 10 }}>
            {g}
          </span>
        ))}
        <span className="relative ms-2" style={{ width: 60, height: 2, background: "#444" }}>
          <span className="absolute" style={{ left: 30, top: -3, width: 8, height: 8, borderRadius: 4, background: DIM }} />
        </span>
      </div>

      {/* Program monitor */}
      <Panel x={L.program.x} y={L.program.y} w={L.program.w} h={L.program.h} tabs={labels.programTabs.map((t, i) => tab(t, i === 1, t))} />
      <div className="absolute overflow-hidden" style={{ left: L.preview.x, top: L.preview.y, width: L.preview.w, height: L.preview.h, background: "#000" }}>
        {edit ? edit.monitor : sceneShown !== null && sceneShown >= 0 && (
          <>
            <SteadyPicture src={shownSrc} />
            {plan.layers
              .filter((layer) => inFrame(layer) && layer.dropAt <= ms)
              .map((layer, i) => {
                const settle = clamp01((ms - layer.dropAt) / 260);
                const selected = ms - layer.dropAt < 1000 && !playing && recentLayers.includes(layer);
                const style = { left: layer.box.x * L.preview.w, top: layer.box.y * L.preview.h, width: layer.box.w * L.preview.w, height: layer.box.h * L.preview.h };
                return (
                  <div key={`${layer.key ?? layer.scene}-${i}`}>
                    {(layer.sprite ?? media.sprites?.[layer.scene]) ? (
                      <SpriteImage sprite={(layer.sprite ?? media.sprites?.[layer.scene])!} {...(layer.sprite && layer.crop ? { crop: layer.crop } : {})} style={{ ...style, transform: `scale(${0.95 + 0.05 * settle})`, transformOrigin: "50% 100%" }} />
                    ) : (
                      <Figure tone={layer.character} style={{ ...style, transform: `scale(${0.95 + 0.05 * settle})`, transformOrigin: "50% 100%" }} />
                    )}
                    {selected && (
                      <div className="absolute" style={{ ...style, boxShadow: `0 0 0 1px ${BLUE}` }}>
                        {[0, 0.5, 1].flatMap((hx) =>
                          [0, 0.5, 1]
                            .filter((hy) => hx !== 0.5 || hy !== 0.5)
                            .map((hy) => <span key={`${hx}-${hy}`} className="absolute" style={{ left: `calc(${hx * 100}% - 3px)`, top: `calc(${hy * 100}% - 3px)`, width: 6, height: 6, background: "#fff", boxShadow: `0 0 0 1px ${BLUE}` }} />),
                        )}
                        <span className="absolute" style={{ left: "50%", top: "50%", width: 10, height: 10, marginLeft: -5, marginTop: -5, borderRadius: 5, boxShadow: `0 0 0 1px ${BLUE}` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            {plan.titles
              .filter((t) => inFrame(t) && t.typeStart <= ms)
              .map((t) => {
                const n = Math.round(t.text.length * clamp01((ms - t.typeStart) / (t.typeEnd - t.typeStart)));
                const typing = ms < t.typeEnd + 400 && !playing;
                return (
                  <div key={t.text} className="absolute whitespace-nowrap" style={{ left: L.preview.w * 0.1, top: L.preview.h * 0.14 - 14, font: `800 22px ${FONT}`, color: "#fff", textShadow: "0 2px 0 rgba(0,0,0,0.35), 0 0 12px rgba(0,0,0,0.35)", boxShadow: typing ? `0 0 0 1px ${BLUE}` : undefined, padding: "0 4px" }}>
                    {t.text.slice(0, n)}
                    {typing && <span style={{ display: "inline-block", width: 1.5, height: 20, background: "#fff", marginInlineStart: 2, verticalAlign: "middle" }} />}
                  </div>
                );
              })}
            {playing && <PlayingSubtitle plan={plan} playhead={playhead} />}
            {note && !playing && <FrameNote text={note.text} done={note.done} age={ms - note.from} />}
            {(plan.activity?.inspections ?? []).some((a) => ms >= a.from && ms < a.to) && <ScanBox x={0} y={0} w={L.preview.w} h={L.preview.h} ms={ms} />}
            {(plan.activity?.probes ?? [])
              .filter((a) => ms >= a.from && ms < a.to)
              .map((a, i) => (
                <div
                  key={`probe${i}`}
                  className="absolute"
                  style={{ left: a.box.x * L.preview.w, top: a.box.y * L.preview.h, width: a.box.w * L.preview.w, height: a.box.h * L.preview.h, border: `1px dashed ${TC}`, background: "rgba(45,140,235,0.08)" }}
                />
              ))}
          </>
        )}
      </div>
      <div className="absolute flex items-center" style={{ left: L.program.x + 10, top: L.programBottom - 54, width: L.program.w - 20, height: 16, fontSize: 10 }}>
        <span style={{ color: TC, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{tc(playhead)}</span>
        <span style={{ marginInlineStart: 14, color: TEXT }}>{labels.fit} ▾</span>
        {edit?.monitorSwitch && (
          <button
            type="button"
            onClick={edit.monitorSwitch.onToggle}
            aria-pressed={edit.monitorSwitch.on}
            title={edit.monitorSwitch.title}
            className="cursor-pointer"
            style={{
              marginInlineStart: 14,
              padding: "0 6px",
              borderRadius: 3,
              lineHeight: "14px",
              background: edit.monitorSwitch.on ? BLUE : "#2C2C2C",
              color: edit.monitorSwitch.on ? BRIGHT : TEXT,
              textDecoration: edit.monitorSwitch.on ? "none" : "line-through",
            }}
          >
            {edit.monitorSwitch.label}
          </button>
        )}
        <span className="ms-auto" style={{ color: TEXT }}>
          {labels.full} ▾
        </span>
        <span style={{ marginInlineStart: 14, color: TEXT, fontVariantNumeric: "tabular-nums" }}>{edit ? timecode(edit.totalSec) : tc(VIDEO_SECONDS)}</span>
      </div>
      <div className="absolute" style={{ left: L.program.x + 10, top: L.programBottom - 33, width: L.program.w - 20, height: 2, background: "#3A3A3A" }}>
        <span className="absolute" style={{ left: `${(edit ? edit.progress : playhead / VIDEO_SECONDS) * 100}%`, top: -4, width: 9, height: 9, marginLeft: -4.5, background: TC, clipPath: "polygon(50% 100%, 0 0, 100% 0)" }} />
      </div>
      {edit && <Scrub x={L.program.x + 10} y={L.programBottom - 39} w={L.program.w - 20} h={13} onShare={edit.onSeekShare} />}
      <div className="absolute flex items-center justify-center" style={{ left: L.program.x, top: L.programBottom - 25, width: L.program.w, height: 20, gap: 16, color: TEXT, fontSize: 10 }}>
        {["{", "}", "⇤", "◂|"].map((g) => (
          <span key={g}>{g}</span>
        ))}
        {edit ? (
          <button
            type="button"
            onClick={edit.onToggle}
            aria-label={edit.playing ? edit.words.pause : edit.words.play}
            title={edit.playing ? edit.words.pause : edit.words.play}
            className="flex cursor-pointer items-center justify-center"
            style={{ width: 28, height: 20, borderRadius: 3, background: edit.playing ? BLUE : "#2C2C2C", color: BRIGHT }}
          >
            {edit.playing ? (
              <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden>
                <rect x="1.5" y="1" width="2.5" height="8" fill="currentColor" />
                <rect x="6" y="1" width="2.5" height="8" fill="currentColor" />
              </svg>
            ) : (
              <PlayIcon size={12} />
            )}
          </button>
        ) : (
          <span style={{ color: BRIGHT }}>
            <PlayIcon size={12} />
          </span>
        )}
        {["|▸", "⇥", "⊞", "⊟", "⊙"].map((g) => (
          <span key={g}>{g}</span>
        ))}
      </div>

      {/* AI progress and effect controls — after the build, the clip being edited */}
      {edit ? (
        <Panel x={L.side.x} y={L.side.y} w={L.side.w} h={L.side.h} tabs={edit.sideTabs.map((t, i) => tab(t, i === 0, t))}>
          <div className="custom-scrollbar absolute inset-x-0 bottom-0 overflow-y-auto" style={{ top: 24 }}>
            {edit.side}
          </div>
        </Panel>
      ) : (
      <Panel x={L.side.x} y={L.side.y} w={L.side.w} h={L.side.h} tabs={labels.sideTabs.map((t, i) => tab(t, i === 0, t))}>
        <div style={{ padding: "9px 12px 7px", borderBottom: `1px solid ${LINE}` }}>
          <div className="flex items-baseline" style={{ fontSize: 10.5, fontWeight: 600, color: BRIGHT }}>
            {labels.progressTitle}
            <span className="ms-auto" style={{ fontVariantNumeric: "tabular-nums" }}>
              {Math.round(progress.percent)}%
            </span>
          </div>
          <div className="relative overflow-hidden" style={{ height: 3, background: "#3A3A3A", marginTop: 6 }}>
            <div className="absolute inset-y-0 start-0" style={{ width: `${progress.percent}%`, background: BLUE }} />
          </div>
          <div className="flex items-center" style={{ marginTop: 6, fontSize: 9.5, color: DIM, gap: 6 }}>
            <span style={{ width: 5, height: 5, borderRadius: 3, background: working > 0 ? "#3FB950" : "#555" }} />
            {working} {labels.working}
            {live?.label && (
              <span className="ms-auto truncate" style={{ maxWidth: 190, color: TEXT }}>
                {live.label}
              </span>
            )}
          </div>
        </div>
        <div style={{ padding: "3px 4px" }}>
          {progress.stages.map((s, i) => {
            const done = s.progress >= 1;
            const active = i === current;
            return (
              <div key={s.key} className="relative flex items-center" style={{ gap: 8, height: 18, padding: "0 8px", background: active ? "#2A2A2A" : undefined, color: done || active ? TEXT : "#6A6A6A" }}>
                {active && <span className="absolute" style={{ left: 0, top: 3, bottom: 3, width: 2, background: BLUE }} />}
                <StageMark state={done ? "done" : active ? "active" : "todo"} ms={ms} />
                <span className="min-w-0 flex-1 truncate" style={{ fontSize: 10, fontWeight: active ? 600 : 500 }}>
                  {labels.stages[s.key]}
                </span>
                <span style={{ fontSize: 9, fontVariantNumeric: "tabular-nums", color: DIM }}>{done ? labels.done : active ? `${Math.round(s.progress * 100)}%` : ""}</span>
              </div>
            );
          })}
        </div>
        <div style={{ borderTop: `1px solid ${LINE}`, padding: "5px 12px 0" }}>
          <div className="flex" style={{ fontSize: 9.5, color: DIM }}>
            <span style={{ color: BRIGHT, fontWeight: 600 }}>{labels.controls.title}</span>
            <span className="ms-auto truncate" style={{ maxWidth: 150 }}>
              {controls?.source ?? labels.controls.none}
            </span>
          </div>
          {[
            { label: labels.controls.position, value: controls ? `${Math.round(controls.x)}   ${Math.round(controls.y)}` : "960   540", t: controls ? controls.x / 1920 : 0.5 },
            { label: labels.controls.scale, value: `${(controls?.scale ?? 100).toFixed(1)}`, t: (controls?.scale ?? 100) / 200 },
            { label: labels.controls.volume, value: `${(controls?.volume ?? 0) >= 0 ? "+" : ""}${(controls?.volume ?? 0).toFixed(1)} dB`, t: 0.5 + (controls?.volume ?? 0) / 24 },
          ].map((row) => (
            <div key={row.label} className="flex items-center" style={{ height: 17, fontSize: 9.5, gap: 8 }}>
              <span style={{ width: 58, color: TEXT }}>{row.label}</span>
              <span className="relative flex-1" style={{ height: 2, background: "#3A3A3A" }}>
                <span className="absolute" style={{ left: `calc(${clamp01(row.t) * 100}% - 4px)`, top: -3, width: 8, height: 8, borderRadius: 4, background: BRIGHT }} />
              </span>
              <span style={{ width: 64, textAlign: "end", color: TC, fontVariantNumeric: "tabular-nums" }}>{row.value}</span>
            </div>
          ))}
        </div>
      </Panel>
      )}

      {/* Timeline */}
      {edit?.onTimelineGrow && <Divider y={L.timeline.y - 4} grow={edit.timelineGrow ?? 0} {...(edit.dividerTitle ? { title: edit.dividerTitle } : {})} onGrow={edit.onTimelineGrow} />}
      <div className="absolute" style={{ left: L.timeline.x, top: L.timeline.y, width: L.timeline.w, height: L.timeline.h, background: PANEL, borderRadius: 4, boxShadow: `0 0 0 1px ${LINE}` }} />
      <div className="absolute flex items-center" style={{ left: L.timeline.x, top: L.timeline.y, width: L.timeline.w, height: 18, background: HEAD, borderBottom: `1px solid ${LINE}`, fontSize: 10 }}>
        {tab(labels.timelineTab, true, "tl")}
      </div>
      <span className="absolute" style={{ left: 40, top: L.timeline.rulerY, fontSize: 15, color: TC, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
        {tc(playhead)}
      </span>
      {edit?.snap ? (
        <button
          type="button"
          onClick={edit.snap.onToggle}
          title={edit.snap.title}
          aria-label={edit.snap.title}
          aria-pressed={edit.snap.on}
          className="absolute flex cursor-pointer items-center justify-center"
          style={{ left: 148, top: L.timeline.rulerY + 1, width: 18, height: 16, borderRadius: 3, background: edit.snap.on ? "#1F3A57" : "transparent", color: edit.snap.on ? "#4BA3FF" : DIM }}
        >
          <MagnetIcon size={10} />
        </button>
      ) : (
        <div className="absolute flex" style={{ left: 152, top: L.timeline.rulerY + 4, gap: 6, color: DIM }}>
          <MagnetIcon size={10} />
        </div>
      )}
      {/* Tools: the editor's own (split, duplicate, delete, undo…) after the build, else the look of them */}
      {edit?.tools ? (
        <div className="absolute flex flex-col items-center" style={{ left: L.timeline.x + 4, top: L.trackTop, width: 26, gap: 5, color: DIM, fontSize: 11 }}>
          <span className="flex items-center justify-center" style={{ width: 22, height: 20, borderRadius: 3, background: "#3A3A3A", color: TC }}>
            ↖
          </span>
          {edit.tools.map((tool) => (
            <button
              key={tool.key}
              type="button"
              title={tool.title}
              aria-label={tool.title}
              disabled={tool.disabled}
              onClick={tool.onClick}
              className="flex cursor-pointer items-center justify-center hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
              style={{ width: 22, height: 22, borderRadius: 3, color: TC, fontSize: 12 }}
            >
              {tool.glyph}
            </button>
          ))}
        </div>
      ) : (
      <div className="absolute flex flex-col items-center" style={{ left: L.timeline.x + 4, top: L.trackTop, width: 26, gap: 9, color: DIM, fontSize: 11 }}>
        {["↖", "⇥", "⇔", "✎", "✋"].map((g, i) => (
          <span key={g} className="flex items-center justify-center" style={{ width: 22, height: 20, borderRadius: 3, background: i === 0 ? "#3A3A3A" : undefined, color: i === 0 ? TC : DIM }}>
            {g}
          </span>
        ))}
        <span style={{ color: DIM }}>
          <SplitIcon size={12} />
        </span>
        <span style={{ color: DIM }}>
          <TextIcon size={12} />
        </span>
      </div>
      )}
      {/* Ruler (after the build: press or drag on it to move the playhead) */}
      <div className="absolute" style={{ left: L.timeline.left, top: L.timeline.rulerY, width: L.timeline.right - L.timeline.left, height: 18, borderBottom: `1px solid ${LINE}` }}>
        {Array.from({ length: Math.floor(VIDEO_SECONDS * 2) + 1 }, (_, k) => (
          <span key={k} className="absolute" style={{ left: (k / 2) * pxPerSecond, bottom: 0, width: 1, height: k % 10 === 0 ? 7 : 3, background: "#5A5A5A" }} />
        ))}
        {Array.from({ length: Math.floor(VIDEO_SECONDS / 5) + 1 }, (_, k) => (
          <span key={`n${k}`} className="absolute" style={{ left: k * 5 * pxPerSecond + 3, top: 1, fontSize: 8.5, color: DIM, fontVariantNumeric: "tabular-nums" }}>
            {tc(k * 5)}
          </span>
        ))}
      </div>
      {edit && (
        <Scrub
          x={L.timeline.left}
          y={L.timeline.rulerY}
          w={L.timeline.right - L.timeline.left}
          h={18}
          onShare={(share) => edit.onSeek((share * (L.timeline.right - L.timeline.left)) / pxPerSecond)}
        />
      )}
      {/* Track headers and lanes */}
      {TRACKS.map((track) => {
        const code = TRACK_CODE[track];
        const audio = code.startsWith("A");
        const patched = track === "video" || track === "voice";
        return (
          <div key={track}>
            <div className="absolute flex items-center" style={{ left: 34, top: trackY(track), width: 138, height: trackHeight(track), gap: 5, padding: "0 5px", background: HEAD, borderBottom: "1px solid #1A1A1A", fontSize: 9 }}>
              <span className="flex items-center justify-center" style={{ width: 18, height: 13, borderRadius: 2, background: patched ? "#2D6FB5" : "transparent", color: patched ? "#fff" : DIM, fontWeight: 700, fontSize: 8 }}>
                {code}
              </span>
              <span style={{ color: DIM }}>
                <LockIcon size={10} />
              </span>
              {audio ? (
                <>
                  {["M", "S"].map((m) => (
                    <span key={m} className="flex items-center justify-center" style={{ width: 13, height: 12, borderRadius: 2, background: "#3A3A3A", fontSize: 7.5, fontWeight: 700 }}>
                      {m}
                    </span>
                  ))}
                </>
              ) : (
                <span style={{ color: DIM }}>
                  <EyeIcon size={10} />
                </span>
              )}
              <span className="ms-auto truncate" style={{ color: TEXT, maxWidth: 56 }}>
                {labels.tracks[track]}
              </span>
            </div>
            <div
              className="absolute"
              onClick={edit ? () => edit.onSelect(null) : undefined}
              style={{ left: L.timeline.left, top: trackY(track), width: L.timeline.right - L.timeline.left, height: trackHeight(track), background: audio ? "#1B1B1B" : "#1F1F1F", borderBottom: "1px solid #191919" }}
            />
          </div>
        );
      })}
      {/* A press on a clip picks it (after the build); some are dragged. */}
      <div
        onPointerDown={
          edit?.drag
            ? (e) => {
                wasDragged.current = false;
                pressClip(e, edit, L, () => (wasDragged.current = true), setGhost);
              }
            : undefined
        }
        onPointerOver={
          edit?.drag
            ? (e) => {
                const el = clipAtPointer(e.target);
                if (el && edit.drag!.can(el.dataset.clip ?? "")) el.style.cursor = "grab";
              }
            : undefined
        }
        onPointerMove={
          edit?.drag
            ? (e) => {
                const el = clipAtPointer(e.target);
                const grab = el ? grabOf(edit.drag!, el, e.clientX) : null;
                if (el && grab) el.style.cursor = grab === "move" ? "grab" : "ew-resize";
              }
            : undefined
        }
        onClick={
          edit
            ? (e) => {
                // The release that ends a drag is not a pick.
                if (wasDragged.current) {
                  wasDragged.current = false;
                  return;
                }
                const el = clipAtPointer(e.target);
                edit.onSelect(el?.getAttribute("data-clip") ?? null);
              }
            : undefined
        }
      >
        {ghost && (
          <div
            className="pointer-events-none absolute"
            style={{ left: ghost.left, top: L.trackY(ghost.lane) + 1, width: Math.max(6, ghost.width), height: L.trackHeight(ghost.lane) - 2, borderRadius: 2, border: `1.5px dashed ${BRIGHT}`, background: "rgba(75,163,255,0.18)", zIndex: 6 }}
          />
        )}
        <ClipsLayer clips={plan.clips} media={media} ms={ms} frameKey={clipsFrameKey(plan.clips, ms)} selectedId={edit?.selected ?? ""} marks={edit?.marks} interactive={!!edit} layout={L} />
      </div>
      {plan.transitions
        .filter((t) => t.at <= ms)
        .map((t) => (
          <span key={t.sec} className="absolute" style={{ left: timeX(t.sec) - 7, top: trackY("video") + 12, width: 14, height: trackHeight("video") - 14, borderRadius: 2, background: "linear-gradient(135deg, #DCDCDC 50%, #8A8A8A 50%)", boxShadow: "0 0 0 1px #111", opacity: clamp01((ms - t.at) / 200) }} />
        ))}
      {/* Playhead */}
      <div className="pointer-events-none absolute" style={{ left: timeX(playhead) - 0.5, top: L.timeline.rulerY, width: 1, height: L.timeline.y + L.timeline.h - L.timeline.rulerY - 14, background: BLUE }}>
        <span className="absolute" style={{ left: -6, top: 0, width: 13, height: 12, background: BLUE, clipPath: "polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%)" }} />
      </div>
      {/* Audio meters */}
      {[0, 1].map((k) => {
        const level = clamp01(loud * (k ? 0.92 : 1));
        const top = L.trackTop;
        const h = trackY("ambience") + trackHeight("ambience") - top;
        return (
          <div key={`meter${k}`} className="absolute overflow-hidden" style={{ left: 1244 + k * 12, top, width: 8, height: h, background: "#0E0E0E", boxShadow: "0 0 0 1px #2A2A2A" }}>
            <span className="absolute inset-x-0 bottom-0" style={{ height: `${level * 100}%`, background: "linear-gradient(0deg, #2EB84B 0%, #2EB84B 65%, #E5C42E 82%, #E5482E 100%)", backgroundSize: `100% ${h}px`, backgroundPosition: "bottom" }} />
          </div>
        );
      })}
      <div className="absolute" style={{ left: L.timeline.left, top: L.timeline.y + L.timeline.h - 11, width: L.timeline.right - L.timeline.left, height: 5, borderRadius: 3, background: "#2A2A2A" }}>
        <span
          className="absolute"
          style={{ left: edit ? `${edit.window.from * 100}%` : 0, top: 0, width: edit ? `${Math.max(2, edit.window.span * 100)}%` : "62%", height: 5, borderRadius: 3, background: edit ? "#6A6A6A" : "#4A4A4A" }}
        />
      </div>
      {edit && edit.window.span < 1 && (
        <Scrub x={L.timeline.left} y={L.timeline.y + L.timeline.h - 15} w={L.timeline.right - L.timeline.left} h={13} onShare={(share) => edit.onScroll(share - edit.window.span / 2)} />
      )}
      {edit ? (
        <div className="absolute flex items-center" style={{ left: L.timeline.right - (edit.zoom ? 184 : 64), top: L.timeline.rulerY - 17, gap: 4 }}>
          {([-1, 1] as const).map((d) => [
            d > 0 && edit.zoom ? (
              <input
                key="zoom"
                type="range"
                min={0}
                max={edit.zoom.max}
                step={1}
                value={edit.zoom.level}
                onChange={(e) => edit.zoom!.onLevel(Number(e.target.value))}
                aria-label={edit.zoom.title}
                title={edit.zoom.title}
                className="cursor-pointer accent-[#4BA3FF]"
                style={{ width: 112, height: 4 }}
              />
            ) : null,
            <button
              key={d}
              type="button"
              onClick={() => edit.onZoom(d)}
              aria-label={d > 0 ? edit.words.zoomIn : edit.words.zoomOut}
              title={d > 0 ? edit.words.zoomIn : edit.words.zoomOut}
              className="flex cursor-pointer items-center justify-center"
              style={{ width: 26, height: 15, borderRadius: 3, background: "#2C2C2C", color: TEXT, fontSize: 11, fontWeight: 700 }}
            >
              {d > 0 ? "+" : "−"}
            </button>,
          ])}
        </div>
      ) : (
        <div className="absolute flex" style={{ left: L.timeline.right - 18, top: L.timeline.rulerY - 15, color: DIM }}>
          <ZoomIcon size={11} />
        </div>
      )}

      {/* The build done: the team circles the monitor round this */}
      {plan.finale && ms >= plan.finale.from && ms < plan.finale.to && (
        <FinaleBadge preview={L.preview} text={labels.buildDone ?? labels.done} age={ms - plan.finale.from} left={plan.finale.to - ms} />
      )}

      {/* The CapCut draft written */}
      {exported && labels.exported && ms < plan.exportAt + 2600 && (
        <div
          className="absolute flex items-center"
          style={{ right: 12, top: 40, padding: "8px 12px", gap: 8, borderRadius: 6, background: "#2B2B2B", boxShadow: `0 10px 30px rgba(0,0,0,0.5), 0 0 0 1px ${LINE}`, fontSize: 10.5, color: BRIGHT, opacity: Math.min(clamp01((ms - plan.exportAt) / 200), clamp01((plan.exportAt + 2600 - ms) / 300)) }}
        >
          <span className="flex items-center justify-center" style={{ width: 16, height: 16, borderRadius: 8, background: "#3FB950" }}>
            <svg width={9} height={9} viewBox="0 0 12 12" fill="none" aria-hidden>
              <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {labels.exported}
        </div>
      )}

      {/* The team */}
      {plan.cursors.map((c, i) => {
        const f = editorCursorAt(c, ms);
        return (
          <div key={i}>
            {f.carry && f.carry.ref >= 0 && <Carried kind={f.carry.kind} refIndex={f.carry.ref} x={f.x} y={f.y} media={media} />}
            <SwarmCursor name={c.name} color={c.color} arrowPx={20} x={f.x} y={f.y} rotation={f.rotation} shape={f.shape} press={f.press} label={showNames || f.busy ? c.name : undefined} />
          </div>
        );
      })}
    </div>
  );
}

/** The subtitle under the playhead while it plays. */
function PlayingSubtitle({ plan, playhead }: { plan: EditorPlan; playhead: number }) {
  const sub = plan.clips.find((c) => c.clip.track === "subtitle" && playhead >= c.clip.start && playhead < c.clip.start + c.clip.length);
  if (!sub) return null;
  return (
    <div className="absolute inset-x-0 text-center" style={{ bottom: 14, font: `700 15px ${FONT}`, color: "#fff", textShadow: "0 0 4px #000, 0 1px 2px #000" }}>
      {sub.clip.label}
    </div>
  );
}

/** A stage's mark: a fine tick when done, a small ring turning while it runs, an empty ring before. */
function StageMark({ state, ms }: { state: "done" | "active" | "todo"; ms: number }) {
  if (state === "done")
    return (
      <svg width={11} height={11} viewBox="0 0 12 12" fill="none" className="shrink-0" aria-hidden>
        <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#3FB950" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (state === "active")
    return (
      <svg width={11} height={11} viewBox="0 0 12 12" className="shrink-0" style={{ transform: `rotate(${(ms * 0.36) % 360}deg)` }} aria-hidden>
        <circle cx="6" cy="6" r="4.5" fill="none" stroke="#3A3A3A" strokeWidth="1.5" />
        <path d="M6 1.5a4.5 4.5 0 014.5 4.5" fill="none" stroke={BLUE} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width={11} height={11} viewBox="0 0 12 12" className="shrink-0" aria-hidden>
      <circle cx="6" cy="6" r="4.5" fill="none" stroke="#4A4A4A" strokeWidth="1.2" />
    </svg>
  );
}

/** What a cursor drags, just under it. */
function Carried({ kind, refIndex, x, y, media }: { kind: string; refIndex: number; x: number; y: number; media: EditorMedia }) {
  const base: CSSProperties = { left: x + 6, top: y + 10, opacity: 0.9, boxShadow: "0 8px 20px rgba(0,0,0,0.5)" };
  if (kind === "scene")
    return (
      <div className="absolute overflow-hidden" style={{ ...base, width: 64, height: 36, boxShadow: `${base.boxShadow}, 0 0 0 1px ${BLUE}` }}>
        <Picture src={pictureOf(media, refIndex)} style={{ inset: 0, width: "100%", height: "100%" }} />
      </div>
    );
  if (kind === "character") {
    const sprite = binSprites(media)[refIndex];
    return (
      <div className="absolute" style={{ ...base, width: 34, height: 50, boxShadow: undefined }}>
        {sprite ? <SpriteImage sprite={sprite} style={{ inset: 0, width: "100%", height: "100%" }} /> : <Figure tone={refIndex} style={{ inset: 0, width: "100%", height: "100%" }} />}
      </div>
    );
  }
  const color = kind === "title" ? CLIP_COLOR.text : refIndex === 2 ? CLIP_COLOR.music : refIndex === 3 ? CLIP_COLOR.ambience : CLIP_COLOR.sfx;
  return <div className="absolute" style={{ ...base, width: 52, height: 14, borderRadius: 2, background: color, boxShadow: `${base.boxShadow}, 0 0 0 1px rgba(255,255,255,0.4)` }} />;
}

/** "Done", big in the middle of the monitor, the picture dimmed behind it. */
function FinaleBadge({ preview, text, age, left }: { preview: Box; text: string; age: number; left: number }) {
  const shown = Math.min(clamp01(age / 300), clamp01(left / 400));
  const pop = 0.85 + 0.15 * clamp01(age / 300);
  return (
    <div className="absolute flex items-center justify-center" style={{ left: preview.x, top: preview.y, width: preview.w, height: preview.h, background: `rgba(0,0,0,${0.45 * shown})` }}>
      <span
        className="flex items-center"
        style={{
          gap: 10,
          padding: "10px 18px",
          borderRadius: 10,
          background: "rgba(36,128,56,0.95)",
          color: "#fff",
          font: `700 17px ${FONT}`,
          boxShadow: "0 12px 40px rgba(0,0,0,0.45)",
          opacity: shown,
          transform: `scale(${pop})`,
        }}
      >
        <svg width={18} height={18} viewBox="0 0 12 12" fill="none" aria-hidden>
          <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {text}
      </span>
    </div>
  );
}

/** The note over the monitor: the frame being laid, or a frame laid whole (green, with a thin frame around it). */
function FrameNote({ text, done, age }: { text: string; done: boolean; age: number }) {
  const shown = clamp01(age / 180);
  return (
    <>
      {done && <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 0 2px rgba(63,185,80,${0.85 * shown})` }} />}
      <span
        className="absolute flex items-center whitespace-nowrap"
        style={{
          left: 10,
          bottom: 10,
          gap: 6,
          padding: "3px 9px",
          borderRadius: 3,
          background: done ? "rgba(36,128,56,0.92)" : "rgba(0,0,0,0.62)",
          color: "#fff",
          fontSize: 10.5,
          fontWeight: 600,
          opacity: shown,
          transform: `translateY(${(1 - shown) * 4}px)`,
        }}
      >
        {!done && <span style={{ width: 6, height: 6, borderRadius: 3, background: TC, opacity: 0.5 + 0.5 * Math.abs(Math.sin(age / 220)) }} />}
        {text}
      </span>
    </>
  );
}

/**
 * When the clips layer must be drawn again: when one more clip is visible, or while one is opening, selected,
 * being tagged or getting a keyframe — otherwise a long video's timeline stays as it is.
 */
function clipsFrameKey(clips: ClipTiming[], ms: number): string {
  let visible = 0;
  let moving = false;
  for (const c of clips) {
    if (c.appearAt > ms) continue;
    visible++;
    if (moving) continue;
    const settled = Math.max(
      c.fullAt,
      c.selectedUntil,
      (c.tagAt ?? 0) + 220,
      ...(c.keyframes ?? []).map((k) => k.at + 50),
      ...(c.levels ?? []).map((l) => l.at + 50),
    );
    if (ms < settled) moving = true;
  }
  return `${visible}|${moving ? Math.floor(ms / 33) : "still"}`;
}

/** Colours of the stacked rows of a lane (the first is the lane's own colour). */
const STACK_COLORS = ["", "#D9822B", "#6C7BDB", "#C25B9E"];

/**
 * Sound effects that sound together (two clips over the same stretch) sit on rows of their own, in different colours,
 * instead of lying on top of each other (the user, 17/12/2026): each takes the first row free at its start.
 */
function stackCount(clips: ClipTiming[]): number {
  return Math.max(1, ...[...stackRows(clips).values()].map((r) => r.rows));
}

function stackRows(clips: ClipTiming[]): Map<string, { row: number; rows: number }> {
  const out = new Map<string, { row: number; rows: number }>();
  const sfx = clips.filter((c) => c.clip.track === "sfx").sort((a, b) => a.clip.start - b.clip.start || b.clip.length - a.clip.length);
  const ends: number[] = [];
  const rowOf = new Map<string, number>();
  for (const c of sfx) {
    let row = ends.findIndex((end) => end <= c.clip.start + 0.01);
    if (row < 0) row = ends.length;
    ends[row] = c.clip.start + c.clip.length;
    rowOf.set(c.clip.id, row);
  }
  // A lane that never overlaps keeps one full-height row; else every clip is drawn on its row of all of them.
  const rows = Math.min(ends.length, STACK_COLORS.length);
  if (rows > 1) for (const [id, row] of rowOf) out.set(id, { row: Math.min(row, rows - 1), rows });
  return out;
}

const ClipsLayer = memo(
  function ClipsLayer({
    clips,
    media,
    ms,
    selectedId,
    marks,
    interactive,
    layout,
  }: {
    clips: ClipTiming[];
    media: EditorMedia;
    ms: number;
    frameKey: string;
    selectedId: string;
    marks?: Record<string, ClipMark>;
    interactive: boolean;
    layout: StageLayout;
  }) {
    const rows = stackRows(clips);
    return (
      <>
        {clips.map((c) => (
          <Clip key={c.clip.id} timing={c} ms={ms} media={media} picked={c.clip.id === selectedId} mark={marks?.[c.clip.id]} interactive={interactive} layout={layout} stack={rows.get(c.clip.id)} />
        ))}
      </>
    );
  },
  (a, b) => a.clips === b.clips && a.media === b.media && a.frameKey === b.frameKey && a.selectedId === b.selectedId && a.marks === b.marks && a.interactive === b.interactive && a.layout === b.layout,
);

/**
 * One clip on its lane. The parent works out where it is in its life (opening, selected, tagged) and hands plain
 * values to `ClipBody`, which redraws only when one of them changes — a long video's hundreds of resting clips cost
 * nothing per frame.
 */
function Clip({ timing, ms, media, picked, mark, interactive, layout, stack }: { timing: ClipTiming; ms: number; media: EditorMedia; picked: boolean; mark?: ClipMark; interactive: boolean; layout: StageLayout; stack?: { row: number; rows: number } }) {
  const f = clipAt(timing, ms);
  if (!f.visible) return null;
  const { clip } = timing;
  const x = timeX(clip.start);
  const fullW = clip.length * pxPerSecond;
  const growing = clip.track === "voice" || clip.track === "music" || clip.track === "ambience";
  const open = Math.round(f.open * 20) / 20;
  const w = Math.round((growing ? fullW * open : fullW * (0.85 + 0.15 * open)) * 2) / 2;
  const levels = (timing.levels ?? []).slice(0, f.levels);
  return (
    <ClipBody
      id={clip.id}
      track={clip.track}
      laneTop={layout.trackY(clip.track)}
      laneHeight={layout.trackHeight(clip.track)}
      row={stack?.row ?? 0}
      rows={stack?.rows ?? 1}
      x={Math.round(x * 2) / 2}
      w={w}
      fullW={Math.round(fullW * 2) / 2}
      label={clip.label}
      src={clip.track === "video" ? (clip.src ?? pictureOf(media, clip.scene ?? 0)) : ""}
      selected={f.selected || picked}
      mark={mark ?? ""}
      interactive={interactive}
      opacity={Math.round((0.45 + 0.55 * Math.min(1, f.open * 2)) * 20) / 20}
      tag={f.tag > 0 && timing.tag ? timing.tag : ""}
      tagOpacity={Math.round(f.tag * 10) / 10}
      keyframes={(timing.keyframes ?? []).slice(0, f.keyframes).map((k) => k.pos).join(",")}
      levels={levels.map((l) => `${(timeX(l.sec) - x).toFixed(1)}:${l.gain}`).join(",")}
    />
  );
}

const ClipBody = memo(function ClipBody({
  id,
  track,
  laneTop,
  laneHeight,
  row,
  rows,
  x,
  w,
  fullW,
  label,
  src,
  selected,
  opacity,
  tag,
  tagOpacity,
  keyframes,
  levels,
  mark,
  interactive,
}: {
  id: string;
  mark: ClipMark | "";
  interactive: boolean;
  track: TrackKey;
  laneTop: number;
  laneHeight: number;
  /** Which row of a lane's stack this clip is on, of how many (1 = the lane's full height). */
  row: number;
  rows: number;
  x: number;
  w: number;
  fullW: number;
  label: string;
  src: string;
  selected: boolean;
  opacity: number;
  tag: string;
  tagOpacity: number;
  keyframes: string;
  levels: string;
}) {
  const rowH = laneHeight / rows;
  const h = rowH - 2;
  const color = rows > 1 && STACK_COLORS[row] ? STACK_COLORS[row]! : CLIP_COLOR[track];
  const audio = track === "voice" || track === "music" || track === "sfx" || track === "ambience";
  const top = rows > 1 ? 1 : 10;
  // The wave as one path: a bar every 3 px, drawn once.
  const wavePath = audio
    ? wave(id, Math.max(3, Math.floor(fullW / 3)))
        .map((b, k) => {
          const bh = b * (h - top - 2);
          const cx = 2 + k * 3;
          const mid = top + (h - top) / 2;
          return `M${cx} ${(mid - bh / 2).toFixed(1)}V${(mid + bh / 2).toFixed(1)}`;
        })
        .join("")
    : "";
  // A slot left empty on purpose ("CHÈN ÂM …", not swapped yet): drawn as a dashed outline, a sound is dropped into it.
  const slot = track === "sfx" && label.startsWith("CHÈN ÂM") && !label.includes(" → ");
  const levelPoints = levels ? levels.split(",").map((p) => p.split(":").map(Number) as [number, number]) : [];
  const mid = h / 2 + 3;
  return (
    <div
      data-clip={id}
      className="absolute overflow-hidden"
      style={{
        left: x + 0.5,
        top: laneTop + row * rowH + 1,
        width: Math.max(0, w - 1),
        height: h,
        borderRadius: 2,
        background: track === "video" ? "#151515" : slot ? "rgba(47,156,142,0.10)" : color,
        border: slot ? `1.5px dashed ${color}` : undefined,
        boxShadow: selected
          ? "0 0 0 1px #fff, inset 0 0 0 1px #fff"
          : slot
            ? "none"
            : mark === "edited"
            ? "inset 0 0 0 1.5px #F5B83D"
            : mark === "added"
              ? "inset 0 0 0 1.5px #3FB950"
              : "inset 0 0 0 1px rgba(0,0,0,0.35)",
        opacity: mark === "removed" ? 0.35 : opacity,
        cursor: interactive ? "pointer" : undefined,
        backgroundImage: mark === "removed" ? "repeating-linear-gradient(135deg, rgba(0,0,0,0.35) 0 4px, transparent 4px 8px)" : undefined,
      }}
    >
      {track === "video" && (
        <>
          {w > 14 && (
            <span
              className="absolute inset-x-0 bottom-0"
              style={{ top: 11, backgroundImage: `url("${src}")`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x", backgroundPosition: "left center" }}
            />
          )}
          <span className="absolute inset-x-0 top-0" style={{ height: 11, background: color }} />
        </>
      )}
      {audio && !slot && (
        <svg className="absolute inset-0" width={fullW} height={h} aria-hidden>
          <path d={wavePath} stroke="rgba(10,40,20,0.55)" strokeWidth="1.5" />
        </svg>
      )}
      {w > 34 && rows === 1 && (
        <span className="absolute flex items-center whitespace-nowrap" style={{ left: 3, top: 0, height: 11, gap: 3, fontSize: 8, fontWeight: 600, color: track === "video" ? "#0B1A24" : slot ? color : "#111" }}>
          {(track === "layer" || track === "text") && <span style={{ fontStyle: "italic", fontWeight: 800, opacity: 0.75 }}>fx</span>}
          {slot ? label.replace(/^CHÈN ÂM\s*/, "＋ ") : label}
        </span>
      )}
      {keyframes &&
        keyframes.split(",").map((pos) => (
          <span key={pos} className="absolute" style={{ left: Number(pos) * fullW - 3.5, top: h / 2 + 1, width: 7, height: 7, marginTop: -3.5, background: "#fff", transform: "rotate(45deg)", boxShadow: "0 0 0 1px #333" }} />
        ))}
      {track === "music" && (
        <svg className="absolute inset-0" width={fullW} height={h} aria-hidden>
          <polyline
            points={[[0, mid], ...levelPoints.map(([px, gain]) => [px, mid - gain * 7]), [fullW, levelPoints.length ? mid - levelPoints.at(-1)![1] * 7 : mid]].map((pt) => pt.join(",")).join(" ")}
            fill="none"
            stroke="#F5D547"
            strokeWidth="1.2"
          />
          {levelPoints.map(([px, gain]) => (
            <circle key={px} cx={px} cy={mid - gain * 7} r={2.5} fill="#F5D547" />
          ))}
        </svg>
      )}
      {tag && (
        <span className="absolute" style={{ right: 3, bottom: 2, padding: "0 4px", borderRadius: 2, background: "rgba(63,185,80,0.95)", color: "#fff", fontSize: 7.5, fontWeight: 700, opacity: tagOpacity }}>
          ✓ {tag}
        </span>
      )}
    </div>
  );
});
