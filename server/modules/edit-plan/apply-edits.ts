import type { EditApplyReport, SoundAnchor, SoundRef, SoundTarget, StoredEditOp } from "../../../shared/edit-overrides.js";
import { MIN_CLIP_MS, type AudioClip, type MusicCue, type Timeline } from "../../../shared/timeline.js";
import { MUSIC_UNDER_VOICE_MAX_DB, MUSIC_UNDER_VOICE_MIN_DB, PICKED_SFX_MAX_MS, VOICE_TARGET_LUFS } from "./audio-levels.js";
import { scaleKeyframes, trimKeyframes } from "./retime.js";
import { anchorAt, timeOfAnchor } from "../../../shared/edit-anchors.js";
import { effectDips, musicBedClips, pausesBetween, type MusicBed } from "./music-bed.js";
import { musicCueClips } from "./music-cues.js";
import { addOverlay, clampLook, setLook } from "../../../shared/film-overlays.js";

/** A rebuilt sound counts as the one an edit meant when it plays this close to the recorded spot. */
const SFX_MATCH_MS = 500;

/**
 * Puts a video's saved hand edits on a freshly built timeline (see `shared/edit-overrides.ts`). Pure:
 * returns a new timeline. An operation whose target is gone (the script changed) is reported as
 * orphaned, never guessed at.
 */
export function applyEdits(source: Timeline, ops: StoredEditOp[]): { timeline: Timeline; report: EditApplyReport } {
  const timeline = structuredClone(source);
  const report: EditApplyReport = { applied: 0, orphaned: [], unsupported: [] };
  const mediaPath = (mediaId: string) => timeline.media.find((m) => m.id === mediaId)?.path;

  /**
   * The automatic sound clip an operation points at: same file, same line, nearest to the recorded offset. A film's music
   * clip is cut and moved the same way, named by its id (a film's ids outlive a rebuild).
   */
  const findSfx = (target: SoundTarget): AudioClip | undefined => {
    let best: { clip: AudioClip; gap: number; named: boolean } | undefined;
    for (const clip of timeline.audio) {
      if (mediaPath(clip.mediaId) !== target.path) continue;
      if (clip.role !== "sfx" && !(clip.role === "music" && target.clipId === clip.id)) continue;
      const anchor = anchorAt(timeline.speech ?? timeline.subtitles, clip.startMs);
      if (!anchor || anchor.cueId !== target.anchor.cueId) continue;
      const gap = Math.abs(anchor.offsetMs - target.anchor.offsetMs);
      const named = clip.id === target.clipId;
      if (gap <= SFX_MATCH_MS && (!best || (named && !best.named) || (named === best.named && gap < best.gap))) best = { clip, gap, named };
    }
    return best?.clip;
  };
  const endOfTimeline = () => Math.max(1, timeline.durationMs);
  let added = 0;
  /** The stretch of situational music that starts at this line (a few hundred ms either way), if there is one. */
  const findCue = (anchor: SoundAnchor): MusicCue | undefined =>
    (timeline.musicCues ?? []).find((cue) => {
      const at = anchorAt(timeline.speech ?? timeline.subtitles, cue.startMs);
      return !!at && at.cueId === anchor.cueId && Math.abs(at.offsetMs - anchor.offsetMs) <= MUSIC_CUE_MATCH_MS;
    });
  /** Edits of single music stretches, put on at the end with the others. */
  const cueOps: StoredEditOp[] = [];
  /** Music edits are gathered, then put on once at the end (the bed is laid out as a whole). */
  const music: { off: boolean; scale: number; sound?: SoundRef } = { off: false, scale: 1 };
  /** Cut or stretched silences go last: everything else was measured on the timeline as built. */
  const gaps: StoredEditOp[] = [];
  let rippled = false;

  for (const op of ops) {
    let done = false;
    switch (op.kind) {
      case "sfx.remove": {
        const clip = findSfx(op.target);
        if (clip) {
          timeline.audio = timeline.audio.filter((c) => c !== clip);
          done = true;
        }
        break;
      }
      case "sfx.volume": {
        const clip = findSfx(op.target);
        if (clip) {
          clip.volume = Math.max(0, op.volume);
          if (op.fadeInMs !== undefined) clip.fadeInMs = op.fadeInMs > 0 ? Math.min(op.fadeInMs, Math.floor(clip.durationMs / 2)) : undefined;
          if (op.fadeOutMs !== undefined) clip.fadeOutMs = op.fadeOutMs > 0 ? Math.min(op.fadeOutMs, Math.floor(clip.durationMs / 2)) : undefined;
          if (op.loop !== undefined) {
            clip.loop = op.loop || undefined;
            // No longer looping: it ends with its file.
            if (!op.loop) resizeSound(timeline, clip, clip.durationMs);
          }
          done = true;
        }
        break;
      }
      case "sfx.move": {
        const clip = findSfx(op.target);
        const at = timeOfAnchor(timeline.speech ?? timeline.subtitles, op.anchor);
        if (clip && at !== null) {
          // Its start cut into the file (dragged by its left edge): what played before that point is gone.
          if (op.sourceDeltaMs) {
            const from = Math.max(0, clip.sourceStartMs + op.sourceDeltaMs);
            const cut = (from - clip.sourceStartMs) / (clip.speed ?? 1);
            clip.volumeKeyframes = trimKeyframes(clip.volumeKeyframes, clip.durationMs, cut, Math.max(MIN_CLIP_MS, clip.durationMs - cut));
            clip.sourceStartMs = from;
          }
          if (op.durationMs !== undefined) resizeSound(timeline, clip, op.durationMs);
          clip.startMs = Math.min(Math.round(at), Math.max(0, endOfTimeline() - clip.durationMs));
          done = true;
        }
        break;
      }
      case "sfx.add": {
        const at = timeOfAnchor(timeline.speech ?? timeline.subtitles, op.anchor);
        if (at === null) break;
        let media = timeline.media.find((m) => m.kind === "audio" && m.path === op.sound.path);
        if (!media) {
          media = { id: `m${timeline.media.length + 1}-edit`, kind: "audio", path: op.sound.path, durationMs: op.sound.durationMs };
          timeline.media.push(media);
        }
        const startMs = Math.min(Math.round(at), Math.max(0, endOfTimeline() - MIN_CLIP_MS));
        // An ambience is as long as asked (its file starts again when shorter); an effect plays its file, never long —
        // or as long as it was cut to by hand, from where in the file it was cut (a copy, a split).
        const fileMs = media.durationMs || op.sound.durationMs;
        const sourceStartMs = op.ambience ? (op.sourceStartMs ?? 0) : Math.min(op.sourceStartMs ?? 0, Math.max(0, fileMs - MIN_CLIP_MS));
        const wanted = op.ambience
          ? (op.durationMs ?? AMBIENCE_ADD_MS)
          : op.durationMs !== undefined
            ? Math.min(op.durationMs, op.loop ? Infinity : fileMs - sourceStartMs)
            : Math.min(op.sound.durationMs, fileMs, PICKED_SFX_MAX_MS);
        const durationMs = Math.max(MIN_CLIP_MS, Math.min(wanted, endOfTimeline() - startMs));
        const half = Math.floor(durationMs / 2);
        const fade = (ms: number | undefined, otherwise: number | undefined) => (ms !== undefined ? (ms > 0 ? Math.min(ms, half) : undefined) : otherwise);
        if (op.ambience) {
          const fadeMs = Math.min(AMBIENCE_FADE_MS, half);
          timeline.audio.push({ id: `amb-edit-${++added}`, mediaId: media.id, role: "sfx", startMs, durationMs, sourceStartMs, volume: Math.max(0, op.volume), loop: true, fadeInMs: fade(op.fadeInMs, fadeMs), fadeOutMs: fade(op.fadeOutMs, fadeMs) });
          done = true;
          break;
        }
        // Music added from the library sits where the film's music sits under the voice, by its measured loudness.
        const target = timeline.musicCues?.[0]?.targetLufs ?? timeline.musicBed?.targetLufs ?? VOICE_TARGET_LUFS - (MUSIC_UNDER_VOICE_MIN_DB + MUSIC_UNDER_VOICE_MAX_DB) / 2;
        const lufs = op.sound.lufs;
        const volume = op.leveled && typeof lufs === "number" && Number.isFinite(lufs) ? op.volume * 10 ** ((target - lufs) / 20) : op.volume;
        timeline.audio.push({
          id: `${op.music ? "music" : "sfx"}-edit-${++added}`,
          mediaId: media.id,
          role: op.music ? "music" : "sfx",
          startMs,
          durationMs,
          sourceStartMs,
          volume: Math.round(Math.max(0, volume) * 1000) / 1000,
          fadeInMs: fade(op.fadeInMs, op.leveled ? Math.min(800, half) : undefined),
          fadeOutMs: fade(op.fadeOutMs, !op.loop && sourceStartMs + durationMs < fileMs - 20 ? Math.min(300, Math.floor(durationMs / 3)) : undefined),
          ...(op.loop ? { loop: true } : {}),
        });
        done = true;
        break;
      }
      case "music.set": {
        if (!timeline.audio.some((c) => c.role === "music") && !op.sound) break;
        if (op.off) music.off = true;
        // Never to nothing: a level of 0 would multiply every later level to 0 too ("off" is its own edit).
        if (op.volume !== undefined) music.scale *= Math.max(0.01, op.volume);
        if (op.sound) {
          music.sound = op.sound;
          music.off = false;
        }
        done = true;
        break;
      }
      case "music.cue": {
        if (!findCue(op.anchor)) break;
        cueOps.push(op);
        done = true;
        break;
      }
      case "music.add": {
        const speech = timeline.speech ?? timeline.subtitles;
        const from = timeOfAnchor(speech, op.from);
        const to = timeOfAnchor(speech, op.to);
        if (from === null || to === null || to <= from || (timeline.musicBed && !timeline.musicCues?.length)) break;
        cueOps.push(op);
        done = true;
        break;
      }
      case "visual.remove": {
        const before = timeline.visual.length;
        timeline.visual = timeline.visual.filter((c) => c.id !== op.clipId);
        if (timeline.visual.length < before) {
          timeline.transitions = timeline.transitions?.filter((t) => t.afterClipId !== op.clipId);
          done = true;
        }
        break;
      }
      case "visual.trim": {
        const clip = timeline.visual.find((c) => c.id === op.clipId);
        if (!clip) break;
        // Neighbours on the same layer: a layer is one track, its clips can't overlap.
        const sameLayer = timeline.visual.filter((c) => c !== clip && c.layer === clip.layer);
        const prevEnd = Math.max(0, ...sameLayer.filter((c) => c.startMs + c.durationMs <= clip.startMs).map((c) => c.startMs + c.durationMs));
        const nextStart = Math.min(Infinity, ...sameLayer.filter((c) => c.startMs >= clip.startMs + clip.durationMs).map((c) => c.startMs));
        const end = Math.min(nextStart, clip.startMs + clip.durationMs + op.startDeltaMs + op.durationDeltaMs);
        const start = Math.max(prevEnd, clip.startMs + op.startDeltaMs);
        if (end - start >= MIN_CLIP_MS) {
          const cut = Math.round(start) - clip.startMs;
          const oldMs = clip.durationMs;
          clip.startMs = Math.round(start);
          clip.durationMs = Math.round(end - start);
          clip.keyframes = trimKeyframes(clip.keyframes, oldMs, cut, clip.durationMs);
          // A moving picture cut at its start in CapCut plays on from where CapCut cut it — read from its source range, never
          // guessed from a move (a clip dragged later still starts at its first frame; the magnet cuts without moving it).
          if (op.sourceStartDeltaMs && timeline.media.find((m) => m.id === clip.mediaId)?.kind === "video")
            clip.sourceStartMs = Math.max(0, Math.round((clip.sourceStartMs ?? 0) + op.sourceStartDeltaMs));
          done = true;
        }
        break;
      }
      case "text.edit": {
        const cue = timeline.subtitles.find((c) => c.id === op.clipId);
        const popup = cue ? undefined : (timeline.texts ?? []).find((c) => c.id === op.clipId);
        const clip = cue ?? popup;
        if (!clip) break;
        if (op.text !== undefined && op.text.trim() && op.text !== clip.text) {
          clip.text = op.text;
          // Style ranges are code-point positions in the old words: they no longer point at the same ones.
          clip.ranges = undefined;
        }
        const start = Math.max(0, clip.startMs + (op.startDeltaMs ?? 0));
        const duration = Math.max(MIN_CLIP_MS, clip.durationMs + (op.durationDeltaMs ?? 0));
        const cut = Math.round(start) - clip.startMs;
        const oldMs = clip.durationMs;
        clip.startMs = Math.round(start);
        clip.durationMs = Math.round(duration);
        if (popup) popup.keyframes = trimKeyframes(popup.keyframes, oldMs, Math.max(0, cut), popup.durationMs);
        done = true;
        break;
      }
      case "gap.set":
        gaps.push(op);
        continue;
      case "text.style": {
        // Only a film drawn by code names its subtitle font this way (CapCut's own fonts are picked by the builder).
        const { subtitleStyle } = timeline;
        if (!subtitleStyle.font?.key.startsWith("cover:")) break;
        if (op.font) subtitleStyle.font = { key: `cover:${op.font.id}`, name: op.font.name, resourceId: op.font.id, effectId: op.font.id, durationMs: 0 };
        if (op.size !== undefined) subtitleStyle.size = Math.max(0.02, Math.min(0.12, op.size));
        if (op.y !== undefined) subtitleStyle.y = Math.max(-0.9, Math.min(0.9, op.y));
        done = true;
        break;
      }
      case "overlay.add":
        addOverlay(timeline, `overlay-${op.id}`, op.image, op.look);
        done = true;
        break;
      case "overlay.set": {
        const clip = timeline.visual.find((c) => c.id === op.clipId && c.overlay);
        if (!clip) break;
        if (op.remove) timeline.visual = timeline.visual.filter((c) => c !== clip);
        else if (op.look) setLook(clip, clampLook(op.look, timeline.durationMs));
        done = true;
        break;
      }
      // Applied by the builder while it lays the shots out.
      case "shot.drop":
      case "layer.box":
      case "layer.flip":
      case "layer.drop":
        continue;
    }
    if (done) report.applied++;
    else report.orphaned.push(op);
  }
  for (const op of gaps) {
    if (op.kind !== "gap.set") continue;
    if (rippleGap(timeline, op.afterVoiceClip, op.ms)) {
      report.applied++;
      rippled = true;
    } else report.orphaned.push(op);
  }
  if (cueOps.length) applyMusicCueEdits(timeline, cueOps, findCue);
  finishMusic(timeline, music, rippled);
  timeline.durationMs = Math.max(
    0,
    ...timeline.visual.map((c) => c.startMs + c.durationMs),
    ...timeline.audio.map((c) => c.startMs + c.durationMs),
    ...timeline.subtitles.map((c) => c.startMs + c.durationMs),
    ...(timeline.texts ?? []).map((c) => c.startMs + c.durationMs),
  );
  return { timeline, report };
}

/** An ambience added by hand: how long when the edit doesn't say, and its fades. */
const AMBIENCE_ADD_MS = 10_000;
const AMBIENCE_FADE_MS = 400;

/** A sound made longer or shorter by hand: never past its file unless it loops, its fades and level curve with it. */
function resizeSound(timeline: Timeline, clip: AudioClip, ms: number): void {
  const fileMs = timeline.media.find((m) => m.id === clip.mediaId)?.durationMs;
  const most = !clip.loop && fileMs ? (fileMs - clip.sourceStartMs) / (clip.speed ?? 1) : Infinity;
  const durationMs = Math.round(Math.max(MIN_CLIP_MS, Math.min(ms, most, timeline.durationMs)));
  clip.volumeKeyframes = scaleKeyframes(clip.volumeKeyframes, clip.durationMs, durationMs);
  clip.durationMs = durationMs;
  if (clip.fadeInMs) clip.fadeInMs = Math.min(clip.fadeInMs, Math.floor(durationMs / 2));
  if (clip.fadeOutMs) clip.fadeOutMs = Math.min(clip.fadeOutMs, Math.floor(durationMs / 2));
}

/**
 * Makes the silence after voice clip `afterVoiceClip` exactly `ms` long: the whole timeline after it moves,
 * and what spans it (a picture shown through the pause) grows or shrinks. A moment inside a removed
 * stretch lands at its start. False when the clip isn't there or has no clip after it.
 */
function rippleGap(timeline: Timeline, afterVoiceClip: string, ms: number): boolean {
  const voice = timeline.audio.filter((c) => c.role === "voice").sort((a, b) => a.startMs - b.startMs);
  const i = voice.findIndex((c) => c.id === afterVoiceClip);
  const next = voice[i + 1];
  if (i < 0 || !next) return false;
  const gap = Math.max(0, next.startMs - (voice[i]!.startMs + voice[i]!.durationMs));
  const delta = Math.max(0, Math.round(ms)) - gap;
  if (delta === 0) return true;
  const at = next.startMs;
  const removedFrom = at + delta;
  /** Where a moment of the old timeline is on the new one. */
  const map = (x: number) => (delta >= 0 ? (x < at ? x : x + delta) : x <= removedFrom ? x : x < at ? removedFrom : x + delta);
  /**
   * A clip stretched or shrunk with the timeline (pictures, texts, subtitles, effects). One squeezed to nothing
   * by a removed stretch (a frame of an animation that played inside the silence) is dropped: keeping a
   * minimum length would pile such clips on top of each other.
   */
  const fit = <T extends { startMs: number; durationMs: number; keyframes?: { atMs: number }[] }>(clip: T): boolean => {
    const start = map(clip.startMs);
    const end = map(clip.startMs + clip.durationMs);
    const changed = end - start !== clip.durationMs;
    if (changed && end - start < MIN_CLIP_MS) return false;
    const oldMs = clip.durationMs;
    clip.startMs = start;
    clip.durationMs = end - start;
    if (changed && clip.keyframes) clip.keyframes = scaleKeyframes(clip.keyframes, oldMs, clip.durationMs);
    return true;
  };
  const dropped = new Set<string>();
  timeline.visual = timeline.visual.filter((clip) => fit(clip) || (dropped.add(clip.id), false));
  timeline.transitions = timeline.transitions?.filter((t) => !dropped.has(t.afterClipId));
  timeline.subtitles = timeline.subtitles.filter(fit);
  if (timeline.speech) timeline.speech = timeline.speech.filter(fit);
  timeline.texts = (timeline.texts ?? []).filter(fit);
  timeline.stickers = (timeline.stickers ?? []).filter((clip) => fit(clip as never));
  timeline.effects = (timeline.effects ?? []).filter(fit);
  timeline.filters = (timeline.filters ?? []).filter(fit);
  // Accents keep their length: only where they start moves. Ambience and scene beds lie under a stretch:
  // they stretch or shrink with it (their level curve re-timed), or a cut silence leaves them running on.
  for (const clip of timeline.audio) {
    if (clip.role === "music") continue;
    if (clip.role === "sfx" && /^(?:amb|bed)-/.test(clip.id)) {
      const start = map(clip.startMs);
      const end = map(clip.startMs + clip.durationMs);
      if (end - start >= MIN_CLIP_MS) {
        const oldMs = clip.durationMs;
        clip.startMs = start;
        clip.durationMs = end - start;
        clip.volumeKeyframes = scaleKeyframes(clip.volumeKeyframes, oldMs, clip.durationMs);
        if (clip.fadeInMs) clip.fadeInMs = Math.min(clip.fadeInMs, Math.floor(clip.durationMs / 2));
        if (clip.fadeOutMs) clip.fadeOutMs = Math.min(clip.fadeOutMs, Math.floor(clip.durationMs / 2));
        continue;
      }
    }
    clip.startMs = map(clip.startMs);
  }
  // Music cues follow the stretches they score (laid out again in finishMusic).
  for (const cue of timeline.musicCues ?? []) {
    cue.startMs = map(cue.startMs);
    cue.endMs = Math.max(cue.startMs + 1, map(cue.endMs));
  }
  timeline.durationMs = Math.max(0, map(timeline.durationMs));
  return true;
}

/** A hand-edited music stretch matches the one that starts this close to where the edit was made. */
const MUSIC_CUE_MATCH_MS = 1500;

/** The clips of every music stretch, laid out again (each over its span, ducked under the voice, at its own level). */
function layCues(timeline: Timeline, pauses: { startMs: number; endMs: number }[], dips: { startMs: number; endMs: number }[]): void {
  timeline.audio = timeline.audio.filter((c) => c.role !== "music");
  for (const [n, cue] of (timeline.musicCues ?? []).entries()) {
    let media = timeline.media.find((m) => m.kind === "audio" && m.path === cue.path);
    if (!media) {
      media = { id: `m${timeline.media.length + 1}-music`, kind: "audio", path: cue.path, durationMs: cue.durationMs };
      timeline.media.push(media);
    }
    const clips = musicCueClips(cue, media.id, pauses, dips, n + 1);
    if (cue.gain !== undefined && cue.gain !== 1) for (const clip of clips) clip.volume = Math.max(0, clip.volume * cue.gain);
    timeline.audio.push(...clips);
  }
}

/** Edits of single music stretches: one off, one on another track or at another level, or a new one between two lines. */
function applyMusicCueEdits(timeline: Timeline, ops: StoredEditOp[], findCue: (anchor: SoundAnchor) => MusicCue | undefined): void {
  const speech = timeline.speech ?? timeline.subtitles;
  for (const op of ops) {
    if (op.kind === "music.cue") {
      const cue = findCue(op.anchor);
      if (!cue) continue;
      if (op.off) {
        timeline.musicCues = (timeline.musicCues ?? []).filter((c) => c !== cue);
        continue;
      }
      if (op.sound) {
        cue.path = op.sound.path;
        cue.name = op.sound.name;
        cue.durationMs = op.sound.durationMs;
        cue.lufs = op.sound.lufs ?? null;
        cue.sourceStartMs = 0;
      }
      if (op.volume !== undefined) cue.gain = (cue.gain ?? 1) * Math.max(0.01, op.volume);
    } else if (op.kind === "music.add") {
      const from = timeOfAnchor(speech, op.from);
      const to = timeOfAnchor(speech, op.to);
      if (from === null || to === null || to <= from) continue;
      const added: MusicCue = {
        name: op.sound.name,
        path: op.sound.path,
        durationMs: op.sound.durationMs,
        lufs: op.sound.lufs ?? null,
        targetLufs: timeline.musicCues?.[0]?.targetLufs ?? timeline.musicBed?.targetLufs ?? -30,
        startMs: from,
        endMs: to,
        sourceStartMs: 0,
        fadeInMs: 800,
        fadeOutMs: 1200,
        need: "Thêm tay",
        mood: "",
        ...(op.volume !== undefined && op.volume !== 1 ? { gain: Math.max(0, op.volume) } : {}),
      };
      timeline.musicCues = [...(timeline.musicCues ?? []), added].sort((a, b) => a.startMs - b.startMs);
    }
  }
  const total = Math.max(1, timeline.durationMs);
  const speechSpans = speech.map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs }));
  layCues(timeline, pausesBetween(speechSpans, total), effectDips(timeline.audio));
}

/**
 * The music bed after edits: off, swapped for another track, scaled, and — when the timeline's length or
 * pauses changed — laid out again over the new length (it swells in the pauses as built).
 */
function finishMusic(timeline: Timeline, music: { off: boolean; scale: number; sound?: SoundRef }, rippled: boolean): void {
  if (music.off) {
    timeline.audio = timeline.audio.filter((c) => c.role !== "music");
    timeline.musicBed = undefined;
    timeline.musicCues = undefined;
    return;
  }
  const speechOf = () => (timeline.speech ?? timeline.subtitles).map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs }));
  // Music on the stretches that need it, moved with them.
  if (!music.sound && rippled && timeline.musicCues?.length) {
    const total = Math.max(1, timeline.durationMs);
    const pauses = pausesBetween(speechOf(), total);
    const dips = effectDips(timeline.audio);
    layCues(timeline, pauses, dips);
  }
  // A track chosen by hand plays under the whole video instead.
  if (music.sound) timeline.musicCues = undefined;
  const total = Math.max(1, timeline.durationMs);
  const bed = music.sound
    ? { name: music.sound.name, path: music.sound.path, durationMs: music.sound.durationMs, lufs: music.sound.lufs ?? null, targetLufs: timeline.musicBed?.targetLufs ?? -30 }
    : timeline.musicBed;
  if (bed && (music.sound || rippled)) {
    let media = timeline.media.find((m) => m.kind === "audio" && m.path === bed.path);
    if (!media) {
      media = { id: `m${timeline.media.length + 1}-music`, kind: "audio", path: bed.path, durationMs: bed.durationMs };
      timeline.media.push(media);
    }
    const musicBed: MusicBed = { id: bed.path, name: bed.name, path: bed.path, durationMs: bed.durationMs, lufs: bed.lufs, reason: "" };
    timeline.audio = [...timeline.audio.filter((c) => c.role !== "music"), ...musicBedClips(musicBed, media.id, total, pausesBetween(speechOf(), total), bed.targetLufs, effectDips(timeline.audio))];
    timeline.musicBed = { ...bed };
  }
  if (music.scale !== 1) for (const clip of timeline.audio) if (clip.role === "music") clip.volume = Math.max(0, clip.volume * music.scale);
}
