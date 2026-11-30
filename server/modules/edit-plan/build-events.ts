import { basename, extname } from "node:path";
import type { EditBuildEventInput, EditPlanResponse } from "../../../shared/edit-plan.js";
import type { AudioClip, SubtitleCue, TextClip, TimelineCanvas, TimelineMedia, VisualClip } from "../../../shared/timeline.js";
import { DECOR_LAYER } from "../../../shared/timeline.js";
import type { ScriptAnalysisRecord } from "../../../shared/types.js";
import { emitBuildEvent } from "./fresh-build.js";

/**
 * What step 3's editor view is told about a build: each scene once it is laid (its pictures, shot by shot, and where
 * each one sits), then the sounds, the music, the ambience and the texts. The builder emits these as it works; the
 * same events are made from the plan saved last time (`priorEvents`) so the view can start laying the video at
 * once, and correct it as the real build reports.
 */

/** A scene laid: its span and each picture of it (first clip of each layer of each shot). */
export function sceneEvents(opts: {
  sceneIndex: number;
  startMs: number;
  durationMs: number;
  visual: VisualClip[];
  media: Map<string, TimelineMedia>;
  canvas: TimelineCanvas;
  assetIds: (string | undefined)[];
  /** The picture a clip without an asset index shows (a background), if it can be told. */
  assetOf?: (clip: VisualClip, media: TimelineMedia) => string | undefined;
}): EditBuildEventInput[] {
  const out: EditBuildEventInput[] = [{ kind: "scene", scene: opts.sceneIndex, startMs: opts.startMs, durationMs: opts.durationMs }];
  const byId = new Map([...opts.media.values()].map((m) => [m.id, m]));
  const seen = new Set<string>();
  for (const clip of opts.visual) {
    if (clip.origin?.sceneIndex !== opts.sceneIndex || clip.layer >= DECOR_LAYER) continue;
    const shot = clip.origin.shotOrder ?? 1;
    const key = `${shot}|${clip.origin.assetIndex ?? clip.layer}`;
    if (seen.has(key) || seen.size >= 24) continue;
    seen.add(key);
    const m = byId.get(clip.mediaId);
    if (!m?.width || !m.height) continue;
    const fit =
      clip.fit === "cover"
        ? Math.max(opts.canvas.width / m.width, opts.canvas.height / m.height)
        : Math.min(opts.canvas.width / m.width, opts.canvas.height / m.height);
    const w = (m.width * fit * clip.transform.scale) / opts.canvas.width;
    const h = (m.height * fit * clip.transform.scale) / opts.canvas.height;
    const cx = (clip.transform.x + 1) / 2;
    const cy = (clip.transform.y + 1) / 2;
    const assetId = clip.origin.assetIndex !== undefined ? opts.assetIds[clip.origin.assetIndex] : opts.assetOf?.(clip, m);
    // A sprite frame is cut from its cell: the folder it was cut into names that part (`…_<left>-<top>-<w>x<h>`).
    const cut = /_v\d+_(\d+)-(\d+)-(\d+)x(\d+)(?:_[a-z]+)?[\\/][^\\/]+$/i.exec(m.path);
    out.push({
      kind: "clip",
      scene: opts.sceneIndex,
      shot,
      layer: clip.role,
      ...(assetId ? { assetId } : {}),
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      box: { x: cx - w / 2, y: cy - h / 2, w, h },
      ...(cut ? { crop: { x: Number(cut[1]), y: Number(cut[2]), w: Number(cut[3]), h: Number(cut[4]) } } : {}),
    });
  }
  return out;
}

/** A scene just laid, told to the view. */
export function emitSceneLaid(opts: Parameters<typeof sceneEvents>[0] & { backgroundAssets?: Map<string, string> }): void {
  const assetOf = (clip: VisualClip) => [...(opts.backgroundAssets ?? [])].find(([prefix]) => clip.id.startsWith(prefix))?.[1];
  for (const e of sceneEvents({ ...opts, assetOf })) emitBuildEvent(e);
}

/** The sounds, music and ambience among `audio` not told yet (`sent` remembers what went out). */
export function audioEvents(audio: AudioClip[], media: Iterable<TimelineMedia>, sent: Set<string>): EditBuildEventInput[] {
  const byId = new Map([...media].map((m) => [m.id, m]));
  const out: EditBuildEventInput[] = [];
  for (const clip of audio) {
    if (clip.role === "voice" || sent.has(clip.id)) continue;
    sent.add(clip.id);
    const role = clip.id.startsWith("amb-") || clip.id.startsWith("bed-") ? "ambience" : clip.role === "music" ? "music" : "sfx";
    const path = byId.get(clip.mediaId)?.path ?? "";
    const name = basename(path, extname(path)) || clip.id;
    out.push({ kind: "audio", role, name, startMs: clip.startMs, durationMs: clip.durationMs });
  }
  return out;
}

export function emitNewAudio(audio: AudioClip[], media: Map<string, TimelineMedia>, sent: Set<string>): void {
  for (const e of audioEvents(audio, media.values(), sent)) emitBuildEvent(e);
}

/** The on-screen texts and the subtitles. */
export function textEvents(texts: TextClip[], subtitles: SubtitleCue[]): EditBuildEventInput[] {
  return [
    ...texts.map((t): EditBuildEventInput => ({ kind: "text", text: t.text.replace(/\s*\n\s*/g, " "), startMs: t.startMs, durationMs: t.durationMs, subtitle: false })),
    ...subtitles.slice(0, 400).map((s): EditBuildEventInput => ({ kind: "text", text: s.text, startMs: s.startMs, durationMs: s.durationMs, subtitle: true })),
  ];
}

export function emitTexts(texts: TextClip[], subtitles: SubtitleCue[]): void {
  for (const e of textEvents(texts, subtitles)) emitBuildEvent(e);
}

export const emitBuildDone = (totalMs: number): void => emitBuildEvent({ kind: "done", totalMs });

/**
 * The plan saved last time as the view's events, scene by scene: what it can lay while the new build works (the new
 * build's own events then correct it). A background is named by the picked file its media is.
 */
export function priorEvents(plan: EditPlanResponse, version: ScriptAnalysisRecord, picks: Map<string, string>): EditBuildEventInput[] {
  const t = plan.timeline;
  const media = new Map(t.media.map((m) => [m.path, m]));
  // A picked file's id → its asset id (a background's media path holds the file id).
  const fileToAsset = new Map<string, string>();
  for (const [assetId, url] of picks) {
    const fileId = url.split("/").pop();
    if (fileId) fileToAsset.set(fileId, assetId);
  }
  const events: EditBuildEventInput[] = [];
  for (const s of plan.scenes) {
    const scene = version.scenes.find((v) => v.index === s.sceneIndex);
    // A background is its picked file; a softened copy (a cache file) is the scene's background picked for that shot.
    const assetOf = (clip: VisualClip, m: TimelineMedia) =>
      fileToAsset.get(basename(m.path).replace(/\.[a-z0-9]+$/i, "")) ??
      scene?.requiredAssets.find((a) => (a.layer ?? "scene") === "scene" && (a.shot ?? 1) === (clip.origin?.shotOrder ?? 1) && picks.has(a.id))?.id;
    events.push(
      ...sceneEvents({
        sceneIndex: s.sceneIndex,
        startMs: s.startMs,
        durationMs: s.durationMs,
        visual: t.visual,
        media,
        canvas: t.canvas,
        assetIds: scene?.requiredAssets.map((a) => a.id) ?? [],
        assetOf,
      }),
    );
  }
  events.push(...audioEvents(t.audio, t.media, new Set()), ...textEvents(t.texts ?? [], t.subtitles));
  return events;
}
