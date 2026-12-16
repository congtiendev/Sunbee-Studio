import { anchorAt, timeOfAnchor } from "@shared/edit-anchors";
import type { EditPlanScene } from "@shared/edit-plan";
import { VIDEO_SECONDS, type ClipTiming, type EditorClip, type EditorPlan, type TrackKey } from "@shared/swarm-editor";
import { DECOR_LAYER, type Timeline } from "@shared/timeline";
import { addLength, cueKey, NEW_OVERLAY, spokenLines, type Staged } from "./edit-staging";
import { mediaUrl } from "./editor-audio";
import { isAmbience } from "./editor-playback";

/** What a timeline clip of the editor stands for: its kind and the plan's own id (or index) behind it. */
export type ClipRef =
  | { kind: "picture"; id: string }
  | { kind: "layer"; id: string }
  | { kind: "text"; id: string }
  | { kind: "subtitle"; id: string }
  | { kind: "voice"; id: string }
  | { kind: "sfx"; id: string }
  | { kind: "ambience"; id: string }
  /** A picture laid over the film by hand (saved, or `new-overlay-N`). */
  | { kind: "overlay"; id: string }
  /** A clip of a film's music: cut, moved and copied like a sound. */
  | { kind: "musicClip"; id: string }
  | { kind: "cue"; key: string }
  | { kind: "bed" }
  | { kind: "add"; index: number }
  | { kind: "musicAdd"; index: number };

export const clipIdOf = (ref: ClipRef): string =>
  ref.kind === "cue" ? `cue:${ref.key}` : ref.kind === "bed" ? "bed" : ref.kind === "add" || ref.kind === "musicAdd" ? `${ref.kind}:${ref.index}` : `${ref.kind}:${ref.id}`;

export function refOf(clipId: string): ClipRef | null {
  if (clipId === "bed") return { kind: "bed" };
  const at = clipId.indexOf(":");
  if (at < 0) return null;
  const kind = clipId.slice(0, at);
  const rest = clipId.slice(at + 1);
  if (kind === "cue") return { kind, key: rest };
  if (kind === "add" || kind === "musicAdd") return { kind, index: Number(rest) };
  if (["picture", "layer", "overlay", "text", "subtitle", "voice", "sfx", "ambience", "musicClip"].includes(kind)) return { kind, id: rest } as ClipRef;
  return null;
}

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");

/** One clip of the editor in real ms, before it is put on the window. */
interface Span {
  ref: ClipRef;
  track: TrackKey;
  startMs: number;
  durationMs: number;
  label: string;
  scene?: number;
  src?: string;
}

/** Every clip of the plan (with the staged additions), on the editor's tracks. */
/** `film`: a code video's film, whose music clips are edited one by one (cut, moved, copied) instead of as one bed. */
export function spansOf(videoId: string, timeline: Timeline, staged: Staged, words: { picture: string; voice: string; character: string }, film = false): Span[] {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const lines = spokenLines(timeline);
  const out: Span[] = [];
  // Pictures: each shot's background on V1; each cut-out (its sprite frames as one) on V2.
  const layers = new Map<string, Span>();
  for (const clip of timeline.visual) {
    if (clip.layer >= DECOR_LAYER) continue;
    if (clip.overlay) {
      const m = media.get(clip.mediaId);
      out.push({ ref: { kind: "overlay", id: clip.id }, track: "layer", startMs: clip.startMs, durationMs: clip.durationMs, label: `🖼 ${clip.overlay.name}`, ...(m ? { src: mediaUrl(videoId, m.path) } : {}) });
      continue;
    }
    const scene = clip.origin?.sceneIndex;
    if (clip.role === "background") {
      const m = media.get(clip.mediaId);
      out.push({
        ref: { kind: "picture", id: clip.id },
        track: "video",
        startMs: clip.startMs,
        durationMs: clip.durationMs,
        label: scene !== undefined ? `${words.picture} ${scene}` : words.picture,
        ...(scene !== undefined ? { scene } : {}),
        ...(m ? { src: mediaUrl(videoId, m.poster ?? m.path) } : {}),
      });
      continue;
    }
    const key = `${scene}|${clip.origin?.shotOrder}|${clip.origin?.assetIndex ?? clip.layer}`;
    const known = layers.get(key);
    if (known && clip.startMs <= known.startMs + known.durationMs + 50) {
      known.durationMs = Math.max(known.durationMs, clip.startMs + clip.durationMs - known.startMs);
      continue;
    }
    const span: Span = { ref: { kind: "layer", id: clip.id }, track: "layer", startMs: clip.startMs, durationMs: clip.durationMs, label: scene !== undefined ? `${words.character} ${scene}` : words.character, ...(scene !== undefined ? { scene } : {}) };
    layers.set(key, span);
    out.push(span);
  }
  for (const text of timeline.texts ?? []) out.push({ ref: { kind: "text", id: text.id }, track: "text", startMs: text.startMs, durationMs: text.durationMs, label: staged.text[text.id]?.text ?? text.text.replace(/\s*\n\s*/g, " ") });
  for (const cue of timeline.subtitles) {
    const edit = staged.text[cue.id];
    out.push({ ref: { kind: "subtitle", id: cue.id }, track: "subtitle", startMs: cue.startMs + (edit?.startDeltaMs ?? 0), durationMs: cue.durationMs + (edit?.durationDeltaMs ?? 0), label: edit?.text ?? cue.text });
  }
  for (const clip of timeline.audio) {
    const name = baseName(media.get(clip.mediaId)?.path ?? clip.id);
    const scene = clip.origin?.sceneIndex;
    if (clip.role === "voice")
      out.push({ ref: { kind: "voice", id: clip.id }, track: "voice", startMs: clip.startMs, durationMs: clip.durationMs, label: scene !== undefined ? `${words.voice} ${scene}` : words.voice });
    else if (clip.role === "sfx") {
      const swap = staged.adds.find((a) => a.replaces === clip.id);
      const edit = staged.sfx[clip.id];
      const track = isAmbience(clip) ? ("ambience" as const) : ("sfx" as const);
      out.push({ ref: { kind: track, id: clip.id }, track, startMs: clip.startMs + (edit?.shiftMs ?? 0), durationMs: edit?.durationMs ?? clip.durationMs, label: swap ? `${name} → ${swap.name}` : name });
    } else if (isAmbience(clip)) out.push({ ref: { kind: "ambience", id: clip.id }, track: "ambience", startMs: clip.startMs, durationMs: clip.durationMs, label: name });
    else if (film && clip.role === "music") {
      const swap = staged.adds.find((a) => a.replaces === clip.id);
      const edit = staged.sfx[clip.id];
      out.push({ ref: { kind: "musicClip", id: clip.id }, track: "music", startMs: clip.startMs + (edit?.shiftMs ?? 0), durationMs: edit?.durationMs ?? clip.durationMs, label: swap ? `${name} → ${swap.name}` : name });
    }
  }
  // The music: the stretches that score the video (or one track under all of it), and the ones added.
  const stretches = timeline.musicCues ?? [];
  for (const cue of stretches) {
    const anchor = anchorAt(lines, cue.startMs);
    if (!anchor) continue;
    const swap = staged.musicCues[cueKey(anchor)];
    out.push({ ref: { kind: "cue", key: cueKey(anchor) }, track: "music", startMs: cue.startMs, durationMs: cue.endMs - cue.startMs, label: swap?.name ? `${cue.name} → ${swap.name}` : cue.name });
  }
  if (!stretches.length && timeline.musicBed && !film) out.push({ ref: { kind: "bed" }, track: "music", startMs: 0, durationMs: timeline.durationMs, label: timeline.musicBed.name });
  staged.musicAdds.forEach((add, index) => {
    const from = timeOfAnchor(lines, add.from);
    const to = timeOfAnchor(lines, add.to);
    if (from !== null && to !== null && to > from) out.push({ ref: { kind: "musicAdd", index }, track: "music", startMs: from, durationMs: to - from, label: `+ ${add.name}` });
  });
  staged.adds.forEach((add, index) => {
    if (add.replaces) return;
    const at = timeOfAnchor(lines, { cueId: add.cueId, offsetMs: add.offsetMs });
    if (at !== null) out.push({ ref: { kind: "add", index }, track: add.music ? "music" : add.ambience ? "ambience" : "sfx", startMs: at, durationMs: addLength(add), label: `+ ${add.name}` });
  });
  return out;
}

/** The editor's kind of a sound clip by its id: an effect, an ambience, a piece of a film's music. */
export function soundKindOf(timeline: Timeline, clipId: string): "sfx" | "ambience" | "musicClip" {
  const clip = timeline.audio.find((c) => c.id === clipId);
  if (clip?.role === "music" && !isAmbience(clip)) return "musicClip";
  return clipId.startsWith("amb-") ? "ambience" : "sfx";
}

/** How each clip shows a staged edit: changed, gone, new. */
export function marksOf(timeline: Timeline, staged: Staged): Record<string, "edited" | "removed" | "added"> {
  const marks: Record<string, "edited" | "removed" | "added"> = {};
  for (const [id, edit] of Object.entries(staged.sfx)) marks[`${soundKindOf(timeline, id)}:${id}`] = edit.remove && !staged.adds.some((a) => a.replaces === id) ? "removed" : "edited";
  for (const [id, edit] of Object.entries(staged.text)) if (edit.text !== undefined || edit.startDeltaMs || edit.durationDeltaMs) marks[timeline.subtitles.some((c) => c.id === id) ? `subtitle:${id}` : `text:${id}`] = "edited";
  for (const [key, edit] of Object.entries(staged.musicCues)) marks[`cue:${key}`] = edit.off ? "removed" : "edited";
  if (staged.music.off) marks.bed = "removed";
  else if (staged.music.systemId || (staged.music.scale ?? 1) !== 1) marks.bed = "edited";
  staged.adds.forEach((a, i) => {
    if (!a.replaces) marks[`add:${i}`] = "added";
  });
  staged.musicAdds.forEach((_, i) => (marks[`musicAdd:${i}`] = "added"));
  for (const [id, edit] of Object.entries(staged.overlays ?? {})) if (!edit.remove) marks[`overlay:${id}`] = "edited";
  staged.overlayAdds?.forEach((_, i) => (marks[`overlay:${NEW_OVERLAY}${i}`] = "added"));
  return marks;
}

/**
 * The editor's view of a built video: every clip on its track, for the stretch of the video the timeline shows
 * (`fromMs`, `spanMs`: its 36 display seconds), the first scenes in the bin, no cursors — the editor after the build.
 */
export function planFromTimeline(spans: Span[], scenes: EditPlanScene[], fromMs: number, spanMs: number): EditorPlan {
  const toDisplay = (ms: number) => ((ms - fromMs) / spanMs) * VIDEO_SECONDS;
  const clips: ClipTiming[] = [];
  for (const s of spans) {
    const start = Math.max(0, toDisplay(s.startMs));
    const end = Math.min(VIDEO_SECONDS, toDisplay(s.startMs + s.durationMs));
    if (end <= start + 0.02) continue;
    const clip: EditorClip = {
      id: clipIdOf(s.ref),
      track: s.track,
      start,
      length: end - start,
      label: s.label,
      ...(s.src ? { src: s.src } : {}),
    };
    clips.push({ clip, appearAt: 0, fullAt: 0, selectedUntil: 0 });
  }
  return {
    durationMs: Number.MAX_SAFE_INTEGER,
    timeScale: spanMs / 1000 / VIDEO_SECONDS,
    timeOffset: fromMs / 1000,
    introMs: 0,
    cursors: [],
    clips,
    layers: [],
    titles: [],
    transitions: [],
    edits: [],
    stages: [],
    playback: { start: Number.MAX_SAFE_INTEGER, end: Number.MAX_SAFE_INTEGER },
    exportAt: Number.MAX_SAFE_INTEGER,
    scenes: scenes.slice(0, 6).map((s) => ({ start: 0, length: (s.durationMs / spanMs) * VIDEO_SECONDS })),
    previewScenes: [],
  };
}
