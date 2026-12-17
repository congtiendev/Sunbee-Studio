import { apiClient } from "@/lib/api-client";
import { anchorAt, timeOfAnchor } from "@shared/edit-anchors";
import { crossfadesLoop, levelsOf, loopCrossfadeMs, loopEndMs, type AudioClip, type MusicCue, type Timeline } from "@shared/timeline";
import { addLength, cueKey, spokenLines, type Staged, type StagedAdd } from "./edit-staging";
import { audioContext, loadUrlBuffer, mediaUrl } from "./editor-audio";

/** One sound the player schedules: a file (or a stretch of it) at a time on the video, at a level. */
export interface PlannedSound {
  url: string;
  startMs: number;
  /** Infinity: as long as the file. */
  durationMs: number;
  sourceStartMs: number;
  gain: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  speed?: number;
  /** The file starts again when it ends (an ambience longer than its recording). */
  loop?: boolean;
  /** Music on a loop: each pass ends before the track's fade-out and crossfades into the next, as the MP4 does. */
  crossfade?: boolean;
  /** Level over the clip (relative to its start), times `gain`. */
  keyframes?: { atMs: number; volume: number }[];
}

/** Ambience lies on the music role; the builder names its clips apart. */
export const isAmbience = (clip: AudioClip) => clip.id.startsWith("amb-") || clip.id.startsWith("bed-");

/**
 * The music's level as built, a share of its file's own level (the built bed sits well under the voice, about 16 %).
 * The music sliders show this share times what was staged, so 100 % is the file as "Nghe thử" plays it, and a level
 * saved earlier shows as it is instead of starting again at 100 %.
 */
export function musicBase(timeline: Timeline): number {
  const volumes = timeline.audio.filter((c) => c.role === "music" && !isAmbience(c) && c.volume > 0).map((c) => c.volume);
  return volumes.length ? Math.min(...volumes) : 1;
}

/** The stretch of situational music a moment falls in. */
export const cueAt = (cues: MusicCue[], ms: number) => cues.find((c) => ms >= c.startMs && ms < c.endMs);

/**
 * Every sound of the video as it would play with the staged edits: the voice, ambience and music as built (a stretch
 * turned off is silent, a level changed is applied, another track plays in its place), the sound effects (removed
 * ones silent, levels changed), and the sounds and music added.
 */
export function soundsOf(videoId: string, timeline: Timeline, staged: Staged): PlannedSound[] {
  const media = new Map(timeline.media.map((m) => [m.id, m.path]));
  const lines = spokenLines(timeline);
  const stretches = timeline.musicCues ?? [];
  const stretchEdit = (cue: MusicCue) => {
    const anchor = anchorAt(lines, cue.startMs);
    return anchor ? staged.musicCues[cueKey(anchor)] : undefined;
  };
  const out: PlannedSound[] = [];
  for (const clip of timeline.audio) {
    const path = media.get(clip.mediaId);
    if (!path) continue;
    let gain = clip.volume;
    let startMs = clip.startMs;
    let durationMs = clip.durationMs;
    let sourceStartMs = clip.sourceStartMs;
    let fadeInMs = clip.fadeInMs;
    let fadeOutMs = clip.fadeOutMs;
    let loop = !!clip.loop;
    // A sound's own edits (an effect's; a film's music clip cut or moved by hand too).
    const own = staged.sfx[clip.id];
    if (clip.role === "sfx" || (clip.role === "music" && own)) {
      const edit = own;
      if (edit?.remove) continue;
      gain = edit?.volume ?? gain;
      startMs += edit?.shiftMs ?? 0;
      durationMs = edit?.durationMs ?? durationMs;
      sourceStartMs = Math.max(0, sourceStartMs + (edit?.sourceDeltaMs ?? 0));
      fadeInMs = edit?.fadeInMs ?? fadeInMs;
      fadeOutMs = edit?.fadeOutMs ?? fadeOutMs;
      loop = edit?.loop ?? loop;
    } else if (clip.role === "music" && !isAmbience(clip)) {
      if (stretches.length) {
        const cue = cueAt(stretches, clip.startMs);
        const edit = cue ? stretchEdit(cue) : undefined;
        if (edit?.off || edit?.systemId) continue;
        gain *= edit?.scale ?? 1;
      } else {
        if (staged.music.off || staged.music.systemId) continue;
        gain *= staged.music.scale ?? 1;
      }
    }
    out.push({
      url: mediaUrl(videoId, path),
      startMs,
      durationMs,
      sourceStartMs,
      ...(loop ? { loop: true } : {}),
      ...(crossfadesLoop({ role: clip.role, id: clip.id, loop }) ? { crossfade: true } : {}),
      gain,
      ...(fadeInMs ? { fadeInMs } : {}),
      ...(fadeOutMs ? { fadeOutMs } : {}),
      ...(clip.speed ? { speed: clip.speed } : {}),
      ...(clip.volumeKeyframes?.length ? { keyframes: clip.volumeKeyframes } : {}),
    });
  }
  const library = (id: string) => apiClient.assets.systemSounds.audioUrl(id);
  // Another track on a stretch, under the whole video, or on a new stretch.
  for (const cue of stretches) {
    const edit = stretchEdit(cue);
    if (edit?.systemId && !edit.off)
      out.push({ url: library(edit.systemId), startMs: cue.startMs, durationMs: cue.endMs - cue.startMs, sourceStartMs: 0, gain: 0.45 * (edit.scale ?? 1), fadeInMs: 600, fadeOutMs: 900 });
  }
  if (!stretches.length && staged.music.systemId && !staged.music.off)
    out.push({ url: library(staged.music.systemId), startMs: 0, durationMs: timeline.durationMs, sourceStartMs: 0, gain: 0.35 * (staged.music.scale ?? 1), fadeInMs: 600, fadeOutMs: 1200 });
  for (const add of staged.musicAdds) {
    const from = timeOfAnchor(lines, add.from);
    const to = timeOfAnchor(lines, add.to);
    if (from === null || to === null || to <= from) continue;
    out.push({ url: library(add.systemId), startMs: from, durationMs: to - from, sourceStartMs: 0, gain: 0.45 * add.volume, fadeInMs: 600, fadeOutMs: 900 });
  }
  for (const add of staged.adds) {
    const at = timeOfAnchor(lines, { cueId: add.cueId, offsetMs: add.offsetMs });
    if (at === null) continue;
    const url = addUrl(videoId, add);
    const fades = { ...(add.fadeInMs ? { fadeInMs: add.fadeInMs } : {}), ...(add.fadeOutMs ? { fadeOutMs: add.fadeOutMs } : {}) };
    if (add.ambience) out.push({ url, startMs: at, durationMs: add.durationMs ?? 10_000, sourceStartMs: add.sourceStartMs ?? 0, gain: add.volume, loop: true, fadeInMs: add.fadeInMs ?? 400, fadeOutMs: add.fadeOutMs ?? 400 });
    // Library music is levelled by the server; the preview plays it at the music stretches' level.
    else out.push({ url, startMs: at, durationMs: addLength(add), sourceStartMs: add.sourceStartMs ?? 0, gain: add.leveled ? 0.45 * add.volume : add.volume, ...(add.loop ? { loop: true, ...(add.music ? { crossfade: true } : {}) } : {}), ...(add.leveled ? { fadeInMs: 600, fadeOutMs: 900 } : {}), ...fades });
  }
  return out;
}

/** Where an added sound is played from: the library, or the file of the timeline sound it copies. */
export function addUrl(videoId: string, add: StagedAdd): string {
  return add.file ? mediaUrl(videoId, add.file.path) : apiClient.assets.systemSounds.audioUrl(add.systemId);
}

/**
 * Plays the video's sounds through Web Audio from a moment: each one is scheduled on the audio clock (one fetched late
 * starts part-way in, in step), so the picture — drawn from `now()` — follows the sound and never drifts. A meter reads
 * the mix.
 */
export class TimelinePlayer {
  private sounds: PlannedSound[];
  private nodes: AudioScheduledSourceNode[] = [];
  private fromMs = 0;
  private ctxStart = 0;
  private run = 0;
  private master: GainNode | null = null;
  private meter: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  playing = false;

  constructor(sounds: PlannedSound[]) {
    this.sounds = sounds;
  }

  /** Where the playhead is (ms of the video). */
  now(): number {
    if (!this.playing) return this.fromMs;
    return this.fromMs + Math.max(0, audioContext().currentTime - this.ctxStart) * 1000;
  }

  /** The mix's level now, 0–1. */
  level(): number {
    if (!this.playing || !this.meter || !this.samples) return 0;
    this.meter.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const v of this.samples) peak = Math.max(peak, Math.abs(v));
    return Math.min(1, peak * 1.4);
  }

  /** New sounds (an edit staged): played from where the playhead is. */
  setSounds(sounds: PlannedSound[]): void {
    this.sounds = sounds;
    if (this.playing) void this.play(this.now());
  }

  async play(fromMs: number): Promise<void> {
    const ctx = audioContext();
    if (ctx.state !== "running") await ctx.resume();
    this.stopNodes();
    if (!this.master) {
      this.master = ctx.createGain();
      this.meter = ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.samples = new Float32Array(this.meter.fftSize);
      this.master.connect(this.meter);
      this.meter.connect(ctx.destination);
    }
    const run = ++this.run;
    this.fromMs = fromMs;
    this.ctxStart = ctx.currentTime + 0.06;
    this.playing = true;
    for (const sound of this.sounds) {
      if (sound.startMs + (Number.isFinite(sound.durationMs) ? sound.durationMs : 600_000) <= fromMs) continue;
      void loadUrlBuffer(sound.url).then((buffer) => {
        if (run === this.run && buffer) this.schedule(sound, buffer);
      });
    }
  }

  pause(): void {
    this.fromMs = this.now();
    this.playing = false;
    this.run++;
    this.stopNodes();
  }

  /** Moves the playhead (playing on from there if it was playing). */
  seek(ms: number): void {
    if (this.playing) void this.play(ms);
    else this.fromMs = ms;
  }

  dispose(): void {
    this.pause();
    this.master?.disconnect();
    this.meter?.disconnect();
  }

  private stopNodes(): void {
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        // Not started yet, or already over.
      }
      node.disconnect();
    }
    this.nodes = [];
  }

  private schedule(s: PlannedSound, buffer: AudioBuffer): void {
    const ctx = audioContext();
    const speed = s.speed ?? 1;
    let when = this.ctxStart + (s.startMs - this.fromMs) / 1000;
    let into = Math.max(0, this.fromMs - s.startMs);
    // Fetched late: start part-way in, where the video now is.
    if (when < ctx.currentTime) {
      into += (ctx.currentTime - when) * 1000;
      when = ctx.currentTime;
    }
    const fileMs = s.loop && Number.isFinite(s.durationMs) ? Infinity : (buffer.duration * 1000 - s.sourceStartMs) / speed;
    const lengthMs = Math.min(Number.isFinite(s.durationMs) ? s.durationMs : fileMs, fileMs);
    const left = lengthMs - into;
    if (left <= 20) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const end = when + left / 1000;
    // Fades on one gain, the level over the clip on another.
    const fade = ctx.createGain();
    const fadeIn = s.fadeInMs ?? 0;
    const fadeOut = s.fadeOutMs ?? 0;
    fade.gain.setValueAtTime(into < fadeIn ? into / fadeIn : 1, when);
    if (into < fadeIn) fade.gain.linearRampToValueAtTime(1, when + (fadeIn - into) / 1000);
    if (fadeOut > 0 && left > fadeOut) {
      fade.gain.setValueAtTime(1, end - fadeOut / 1000);
      fade.gain.linearRampToValueAtTime(0, end);
    }
    const level = ctx.createGain();
    const points = s.keyframes ?? [];
    const levelAt = (t: number) => {
      if (!points.length) return 1;
      if (t <= points[0]!.atMs) return points[0]!.volume;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        if (t <= b.atMs) return a.volume + (b.volume - a.volume) * ((t - a.atMs) / Math.max(1, b.atMs - a.atMs));
      }
      return points.at(-1)!.volume;
    };
    level.gain.setValueAtTime(s.gain * levelAt(into), when);
    for (const k of points) if (k.atMs > into && k.atMs < into + left) level.gain.linearRampToValueAtTime(s.gain * k.volume, when + (k.atMs - into) / 1000);
    fade.connect(level).connect(this.master!);
    if (s.loop && s.crossfade) {
      this.schedulePasses(s, buffer, fade, when, into, left);
      return;
    }
    source.connect(fade);
    const offset = (s.sourceStartMs + into * speed) / 1000;
    source.loop = s.loop === true;
    source.start(when, source.loop ? offset % buffer.duration : offset, (left * speed) / 1000);
    this.nodes.push(source);
  }

  /**
   * Music on a loop: the track played pass after pass, each ending before its fade-out (`loopEndMs`) and coming in
   * over the last `loopCrossfadeMs` of the one before, equal-power — what the MP4's sound graph does.
   */
  private schedulePasses(s: PlannedSound, buffer: AudioBuffer, into: GainNode, when: number, intoMs: number, leftMs: number): void {
    const ctx = audioContext();
    const speed = s.speed ?? 1;
    let passMs = passEnds.get(buffer);
    if (passMs === undefined) {
      passMs = Math.min(buffer.duration * 1000, loopEndMs(levelsOf(buffer.getChannelData(0), buffer.sampleRate)));
      passEnds.set(buffer, passMs);
    }
    const fadeMs = loopCrossfadeMs(passMs);
    const step = passMs - fadeMs;
    if (step <= 0) return;
    // Positions along the looped track (ms of the track, speed applied), from where playing starts to where it stops.
    const from = s.sourceStartMs + intoMs * speed;
    const to = from + leftMs * speed;
    for (let k = Math.max(0, Math.floor((from - fadeMs) / step)); k * step < to; k++) {
      const passStart = k * step;
      const a = Math.max(from, passStart);
      const b = Math.min(to, passStart + passMs);
      if (b - a < 20) continue;
      const at = when + (a - from) / speed / 1000;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      const gain = ctx.createGain();
      // Each ramp as far as this pass plays it: a pass met part-way through its ramp starts at the ramp's level there.
      const ramp = (startPos: number, up: boolean) => {
        const begin = Math.max(a, startPos);
        const end = Math.min(b, startPos + fadeMs);
        if (end - begin < 5) return;
        const u0 = (begin - startPos) / fadeMs;
        const u1 = (end - startPos) / fadeMs;
        const values = Float32Array.from({ length: 16 }, (_, i) => {
          const u = u0 + ((u1 - u0) * i) / 15;
          return Math.sin((up ? u : 1 - u) * (Math.PI / 2));
        });
        gain.gain.setValueCurveAtTime(values, when + (begin - from) / speed / 1000, (end - begin) / speed / 1000);
      };
      // A ramp may not share its start with another event: the steady level is set only when no ramp starts here.
      const fadingIn = k > 0 && a < passStart + fadeMs;
      const fadingOut = a >= passStart + passMs - fadeMs;
      if (!fadingIn && !fadingOut) gain.gain.setValueAtTime(1, at);
      if (k > 0) ramp(passStart, true);
      ramp(passStart + passMs - fadeMs, false);
      source.connect(gain).connect(into);
      source.start(at, (a - passStart) / 1000, (b - a) / 1000);
      this.nodes.push(source);
    }
  }
}

/** Where a looped track's pass ends, per decoded file. */
const passEnds = new WeakMap<AudioBuffer, number>();
