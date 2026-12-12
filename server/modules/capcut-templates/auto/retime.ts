/**
 * A learned template's edit laid on another song ("Tạo template", skill capcut-editing `template-2-anh-remix.md` §8):
 * every time of the recipe is moved from the template's beat grid to the user's song's, so what sat on a beat stays
 * on a beat.
 *
 * - The intro (photo 1) keeps its count of beats: the song is started so the cut lands on a bar start of the song,
 *   the loudest rise found (or the bar nearest the start the user typed). A video too short for the template's intro
 *   gets an intro of whole bars (~45% of it) instead.
 * - The drop (photo 2) is stretched to the video's end in beats. Things that recur on the beat (overlays, flashes,
 *   blur hits, per-beat keyframes) are laid again on every beat of the user's drop, taken bar for bar from the
 *   template (bars repeated or skipped when the drop is longer or shorter), so they never fall between beats; long
 *   things (photos, light layers, filters, intro effects) are stretched.
 * - The photos and music are the user's, the canvas the ratio picked (every picture's cover kept), lyric lines laid
 *   on the template's own text styles 8 beats each — or no text without lines.
 */
import {
  mainTrack,
  type Anim2,
  type ESeg2,
  type Keyframe2,
  type Recipe2,
  type StyleMeta,
  type Track2,
  type TSeg2,
  type VSeg2,
} from "./recipe.js";

import type { DraftJson as Obj } from "../media.js";

/** A beat grid (µs) that answers a fractional beat index for a time and back, extended past both ends. */
export class Grid {
  readonly t: number[];
  readonly period: number;
  /** Index (in `t`) of the original first beat. */
  readonly offset: number;
  constructor(beats: number[], lo: number, hi: number) {
    const sorted = [...beats].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((b, i) => b - sorted[i]!);
    this.period = median(gaps) || 500_000;
    const t = [...sorted];
    let offset = 0;
    while (t.length === 0 || t[0]! > lo - this.period) {
      t.unshift((t[0] ?? lo) - this.period);
      offset++;
    }
    while (t[t.length - 1]! < hi + this.period)
      t.push(t[t.length - 1]! + this.period);
    this.t = t;
    this.offset = offset;
  }
  idx(time: number): number {
    const t = this.t;
    let a = 0;
    let b = t.length - 1;
    if (time <= t[0]!) return (time - t[0]!) / this.period;
    if (time >= t[b]!) return b + (time - t[b]!) / this.period;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (t[m]! <= time) a = m;
      else b = m;
    }
    return a + (time - t[a]!) / (t[a + 1]! - t[a]!);
  }
  time(x: number): number {
    const t = this.t;
    const last = t.length - 1;
    if (x <= 0) return t[0]! + x * this.period;
    if (x >= last) return t[last]! + (x - last) * this.period;
    const i = Math.floor(x);
    return t[i]! + (x - i) * (t[i + 1]! - t[i]!);
  }
}

function median(xs: number[]): number {
  const s = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
}

/**
 * The template's grid as its edit was cut: a track that recurs on a steady beat (≥ 8 hits, 86–200 BPM) is the grid
 * the author laid the effects on — 4 of 13 templates kept effects laid on another song's tempo (§4) — else the
 * template's music grid.
 */
export function templateGrid(recipe: Recipe2, meta: StyleMeta): Grid {
  const music = new Grid(meta.beatsUs, 0, recipe.durationUs);
  let best: { period: number; anchor: number; hits: number } | null = null;
  for (const track of recipe.tracks) {
    if (track.kind !== "video" && track.kind !== "effect") continue;
    if (track.kind === "video" && track.flag === 0) continue;
    const starts = (track.segments as { startUs: number }[])
      .map((s) => s.startUs)
      .sort((a, b) => a - b);
    if (starts.length < 8) continue;
    const gaps = starts.slice(1).map((s, i) => s - starts[i]!);
    const p = median(gaps);
    if (p < 300_000 || p > 700_000) continue;
    const steady =
      gaps.filter((g) => Math.abs(g / p - Math.round(g / p)) < 0.12).length /
      gaps.length;
    if (steady < 0.7) continue;
    if (!best || starts.length > best.hits)
      best = { period: p, anchor: starts[0]!, hits: starts.length };
  }
  if (!best || Math.abs(best.period / music.period - 1) < 0.03) return music;
  const beats: number[] = [];
  for (
    let k = -Math.ceil(best.anchor / best.period) - 1;
    best.anchor + k * best.period < recipe.durationUs + best.period;
    k++
  )
    beats.push(best.anchor + k * best.period);
  return new Grid(beats, 0, recipe.durationUs);
}

export interface SongGrid {
  /** Seconds of the song file. */
  beats: number[];
  downbeat: number;
  energy: number[];
  duration: number;
}

export interface RetimeInput {
  recipe: Recipe2;
  meta: StyleMeta;
  song: SongGrid;
  /** The song file (absolute). */
  songFile: string;
  photos: { file: string; width: number; height: number }[];
  /** Width/height of every recipe media key (and the photos' files). */
  sizeOf: (media: string) => {
    width: number;
    height: number;
    durationUs: number;
  };
  seconds: number;
  canvas: { width: number; height: number; ratio: string };
  lines: string[];
  /** Song start the user typed (s). */
  songStart?: number;
}

export interface RetimeResult {
  recipe: Recipe2;
  songStart: number;
  cutAt: number;
  bpm: number;
  seconds: number;
}

/** The user's song: where the video starts, where the cut falls, how long it can be. */
export function planSong(
  input: Pick<RetimeInput, "song" | "seconds" | "songStart">,
  introBeats: number,
) {
  const { song } = input;
  const beatsUs = song.beats.map((s) => s * 1e6);
  const grid = new Grid(beatsUs, 0, song.duration * 1e6);
  const period = grid.period;
  const wanted = input.seconds * 1e6;
  // The intro in beats: the template's own count, or whole bars near 45% of a video too short for it.
  const fits = introBeats * period <= 0.62 * wanted;
  const intro = fits
    ? introBeats
    : Math.max(4, 4 * Math.round((0.45 * wanted) / period / 4));
  const isBar = (i: number) =>
    i >= 0 && (((i - song.downbeat) % 4) + 4) % 4 === 0;
  const energyAt = (i: number) => song.energy[i] ?? 0;
  const mean = (a: number, b: number) => {
    let sum = 0;
    let n = 0;
    for (let i = a; i < b; i++) {
      if (i < 0 || i >= song.energy.length) continue;
      sum += energyAt(i);
      n++;
    }
    return n ? sum / n : 0;
  };
  const startOf = (drop: number) => grid.time(drop + grid.offset - intro) / 1e6;
  let drop = -1;
  if (input.songStart !== undefined) {
    const target = grid.idx(input.songStart * 1e6) - grid.offset + intro;
    let bestGap = Infinity;
    for (let i = 0; i < song.beats.length; i++) {
      if (!isBar(i) || Math.abs(i - target) >= bestGap || startOf(i) < -0.05)
        continue;
      bestGap = Math.abs(i - target);
      drop = i;
    }
  } else {
    let best = -Infinity;
    for (let i = 0; i < song.beats.length; i++) {
      if (!isBar(i)) continue;
      const start = startOf(i);
      if (start < -0.05) continue;
      // The whole video fits the song (else only the longest fitting start counts, below).
      if (start + input.seconds > song.duration + 0.2) continue;
      const rise = mean(i, i + 8) - mean(i - 8, i);
      const score = rise + 0.3 * mean(i, i + 16);
      if (score > best) {
        best = score;
        drop = i;
      }
    }
    if (drop < 0)
      for (let i = 0; i < song.beats.length && drop < 0; i++)
        if (isBar(i) && startOf(i) >= -0.05) drop = i;
  }
  if (drop < 0) throw new Error("Bài nhạc quá ngắn cho mẫu này.");
  const start = Math.max(0, startOf(drop));
  const seconds = Math.min(input.seconds, song.duration - start);
  if (seconds < 6) throw new Error("Bài nhạc quá ngắn cho mẫu này.");
  return {
    grid,
    drop: drop + grid.offset,
    intro,
    start,
    seconds,
    bpm: Math.round((60e6 / period) * 10) / 10,
  };
}

const coverFactor = (media: number, canvas: number) =>
  Math.max(media / canvas, canvas / media);

export function retime(input: RetimeInput): RetimeResult {
  const { recipe, meta } = input;
  const T = templateGrid(recipe, meta);
  const main = mainTrack(recipe);
  if (!main || main.segments.length < 2)
    throw new Error("Kiểu này không phải mẫu 2 ảnh.");
  const x0 = T.idx(0);
  const cT = T.idx(meta.cutUs);
  const nT = Math.round(cT);
  const eT = T.idx(recipe.durationUs);
  const song = planSong(input, nT - x0);
  const U = song.grid;
  const S = song.start * 1e6;
  const N = Math.round(song.seconds * 1e6);
  const d = song.drop;
  const y0 = U.idx(S);
  const eU = U.idx(S + N);
  /** Template time → user timeline (continuous, section by section). */
  const mapX = (x: number) =>
    x <= nT
      ? d - (nT - x) * ((d - y0) / (nT - x0))
      : d + (x - nT) * ((eU - d) / (eT - nT));
  const toU = (y: number) => U.time(y) - S;
  const mapT = (t: number) => Math.round(toU(mapX(T.idx(t))));
  /** Template bar → user bar, per section: the drop's bars spread over the user's drop, the intro's kept. */
  const barsT = (eT - nT) / 4;
  const barsU = (eU - d) / 4;
  const introRatio = (nT - x0) / Math.max(1e-6, d - y0);
  /** The template beat a user beat (integer index) takes its recurring things from. */
  const sourceBeat = (j: number) => {
    const rel = j - d;
    const J = Math.floor(rel / 4);
    const q = rel - 4 * J;
    const K =
      rel >= 0
        ? Math.min(
            Math.floor(J * (barsT / Math.max(barsU, 1e-6))),
            Math.max(0, Math.ceil(barsT) - 1),
          )
        : Math.floor(J * introRatio);
    return nT + 4 * K + q;
  };
  /** Every user beat in [a, b) (timeline µs) with the template beat it copies. */
  const userBeats = (a: number, b: number) => {
    const out: { j: number; k: number }[] = [];
    for (let j = Math.ceil(U.idx(a + S) - 1e-6); toU(j) < b - 1; j++)
      out.push({ j, k: sourceBeat(j) });
    return out;
  };
  const scaleAt = (t: number) => {
    const x = T.idx(t);
    const y = mapX(x);
    return (
      (U.time(y + 0.5) - U.time(y - 0.5)) /
      Math.max(1, T.time(x + 0.5) - T.time(x - 0.5))
    );
  };
  const beatLenT = (t: number) =>
    T.time(T.idx(t) + 0.5) - T.time(T.idx(t) - 0.5);

  // ---------- canvas: every picture keeps how much of the frame it covers ----------
  const oldAspect = recipe.canvas.width / recipe.canvas.height;
  const newAspect = input.canvas.width / input.canvas.height;
  const aspectOf = (media: string) => {
    const s = input.sizeOf(media);
    return s.width > 0 && s.height > 0 ? s.width / s.height : oldAspect;
  };
  const scaleFix = (oldMedia: string, newMedia: string) =>
    coverFactor(aspectOf(newMedia), newAspect) /
    coverFactor(aspectOf(oldMedia), oldAspect);
  const fixScaleKeys = (keys: Keyframe2[], f: number) =>
    f === 1
      ? keys
      : keys.map((k) =>
          /Scale/.test(k.prop)
            ? {
                ...k,
                points: k.points.map((p) => ({
                  ...p,
                  v: p.v.map((v) => v * f),
                })),
              }
            : k,
        );

  // ---------- keyframes ----------
  const retimeKeys = (
    keys: Keyframe2[],
    oldStart: number,
    oldDur: number,
    newStart: number,
    newDur: number,
  ): Keyframe2[] =>
    keys
      .map((k) => {
        const beatsIn = oldDur / beatLenT(oldStart + oldDur / 2);
        const perBeat = k.points.length >= 0.8 * beatsIn && beatsIn >= 4;
        let points: Keyframe2["points"];
        if (!perBeat) {
          points = k.points.map((p) => ({
            ...p,
            t: Math.round(mapT(oldStart + p.t) - newStart),
          }));
        } else {
          // Each user beat takes the points of its template beat, at the same place in the beat.
          const byBeat = new Map<number, Keyframe2["points"]>();
          for (const p of k.points) {
            const x = T.idx(oldStart + p.t);
            const kk = Math.floor(x + 1e-6);
            (byBeat.get(kk) ?? byBeat.set(kk, []).get(kk)!).push({
              ...p,
              t: x - kk,
            });
          }
          points = [];
          for (const { j, k: src } of userBeats(newStart, newStart + newDur)) {
            for (const p of byBeat.get(src) ?? [])
              points.push({ ...p, t: Math.round(toU(j + p.t) - newStart) });
          }
          // The very first and last template points hold the ends (a photo's start/end values).
          const first = k.points[0];
          const last = k.points[k.points.length - 1];
          if (first && !points.some((p) => p.t <= 1000))
            points.unshift({
              ...first,
              t: Math.max(0, Math.round(mapT(oldStart + first.t) - newStart)),
            });
          if (
            last &&
            oldStart + last.t >=
              oldStart + oldDur - beatLenT(oldStart + oldDur) &&
            !points.some((p) => p.t >= newDur - 1000)
          )
            points.push({
              ...last,
              t: Math.min(
                newDur,
                Math.round(mapT(oldStart + last.t) - newStart),
              ),
            });
        }
        points = points
          .filter((p) => p.t >= 0 && p.t <= newDur)
          .sort((a, b) => a.t - b.t);
        const seen = new Set<number>();
        points = points.filter((p) =>
          seen.has(p.t) ? false : (seen.add(p.t), true),
        );
        return { ...k, points };
      })
      .filter((k) => k.points.length > 0);

  const retimeAnims = (
    anims: Anim2[],
    oldStart: number,
    oldDur: number,
    newStart: number,
    newDur: number,
  ): Anim2[] =>
    anims.map((a) => {
      if (a.type === "group" || a.durUs >= oldDur - 1000)
        return { ...a, startUs: 0, durUs: newDur };
      const s = Math.max(0, Math.round(mapT(oldStart + a.startUs) - newStart));
      const e = Math.min(
        newDur,
        Math.round(mapT(oldStart + a.startUs + a.durUs) - newStart),
      );
      const dur = Math.max(100_000, e - s);
      return a.type === "out"
        ? {
            ...a,
            startUs: Math.max(0, newDur - dur),
            durUs: Math.min(dur, newDur),
          }
        : {
            ...a,
            startUs: a.type === "in" ? 0 : s,
            durUs: Math.min(dur, newDur),
          };
    });

  /** Recurring = a track of ≥ 6 hits each at most ~1.3 beats long. */
  const recurring = (segs: { startUs: number; durUs: number }[]) =>
    segs.length >= 6 &&
    segs.filter((s) => s.durUs <= 1.3 * beatLenT(s.startUs)).length >=
      0.8 * segs.length;

  /** Lays a track's segments in user time: recurring hits beat by beat, the rest stretched. */
  function relay<S extends { startUs: number; durUs: number }>(
    segs: S[],
    copy: (s: S, start: number, dur: number, n: number) => S | null,
  ): S[] {
    const out: S[] = [];
    if (recurring(segs)) {
      const byBeat = new Map<number, S[]>();
      for (const s of segs) {
        const k = Math.floor(T.idx(s.startUs) + 1e-6);
        (byBeat.get(k) ?? byBeat.set(k, []).get(k)!).push(s);
      }
      const first = Math.min(...segs.map((s) => s.startUs));
      const last = Math.max(...segs.map((s) => s.startUs + s.durUs));
      let n = 0;
      for (const { j, k } of userBeats(
        Math.max(0, mapT(first) - 1000),
        Math.min(N, mapT(last) + 1000),
      )) {
        for (const s of byBeat.get(k) ?? []) {
          const x = T.idx(s.startUs) - k;
          const xe = T.idx(s.startUs + s.durUs) - k;
          const start = Math.round(toU(j + x));
          const end = Math.round(toU(j + xe));
          const made = copy(s, start, Math.max(33_000, end - start), n++);
          if (made) out.push(made);
        }
      }
    } else {
      segs.forEach((s, n) => {
        const start = mapT(s.startUs);
        const end = mapT(s.startUs + s.durUs);
        const made = copy(s, start, Math.max(33_000, end - start), n);
        if (made) out.push(made);
      });
    }
    // In the video, never over each other on one track (bars repeated or skipped can bring two together).
    out.sort((a, b) => a.startUs - b.startUs);
    const kept: S[] = [];
    for (const s of out) {
      if (s.startUs >= N - 33_000) continue;
      if (s.startUs + s.durUs > N) s.durUs = N - s.startUs;
      const prev = kept[kept.length - 1];
      if (prev && prev.startUs + prev.durUs > s.startUs)
        prev.durUs = s.startUs - prev.startUs;
      if (prev && prev.durUs < 33_000) kept.pop();
      kept.push(s);
    }
    return kept;
  }

  const tracks: Track2[] = [];
  const photoMedia = (i: number) => input.photos[i]!.file;

  for (const track of recipe.tracks) {
    if (track.kind === "video") {
      const isMain = track === main;
      const segments = relay(
        track.segments,
        (s, start, dur, n): VSeg2 | null => {
          const media = isMain ? (n < 2 ? photoMedia(n) : null) : s.media;
          if (!media) return null;
          const f = scaleFix(s.media, media);
          let speed = s.speed;
          let sourceDur = s.photo ? dur : Math.round(dur * speed);
          if (!s.photo) {
            const avail =
              (s.materialDurUs ?? input.sizeOf(s.media).durationUs) -
              s.sourceStartUs;
            if (avail > 0 && sourceDur > avail) {
              speed = avail / dur;
              sourceDur = avail;
            }
          }
          return {
            ...s,
            media,
            ...(isMain ? { crop: undefined, materialName: "" } : {}),
            startUs: start,
            durUs: dur,
            sourceStartUs: s.photo ? 0 : s.sourceStartUs,
            sourceDurUs: sourceDur,
            speed,
            clip: {
              ...s.clip,
              scale: { x: s.clip.scale.x * f, y: s.clip.scale.y * f },
            },
            animations: retimeAnims(
              s.animations,
              s.startUs,
              s.durUs,
              start,
              dur,
            ),
            ...(s.transitionOut
              ? {
                  transitionOut: {
                    ...s.transitionOut,
                    durUs: Math.round(
                      s.transitionOut.durUs * scaleAt(s.startUs + s.durUs),
                    ),
                  },
                }
              : {}),
            keyframes: fixScaleKeys(
              retimeKeys(s.keyframes, s.startUs, s.durUs, start, dur),
              f,
            ),
            effectRefs: [...s.effectRefs],
          };
        },
      );
      // The photos meet at the cut exactly (a transition overlaps them, CapCut needs them end to start).
      if (isMain && segments.length === 2) {
        segments[0]!.durUs = segments[1]!.startUs - segments[0]!.startUs;
        segments[1]!.durUs = N - segments[1]!.startUs;
        segments[0]!.sourceDurUs = segments[0]!.durUs;
        segments[1]!.sourceDurUs = segments[1]!.durUs;
      }
      if (segments.length) tracks.push({ ...track, segments });
    } else if (track.kind === "effect") {
      const segments = relay(track.segments, (s, start, dur, n): ESeg2 => ({
        ...s,
        key: n === 0 || !recurring(track.segments) ? s.key : `${s.key}#${n}`,
        startUs: start,
        durUs: dur,
      }));
      // A recurring hit laid twice needs its own material each time: same look, new key.
      tracks.push({ ...track, segments });
    } else if (track.kind === "filter") {
      const segments = relay(track.segments, (s, start, dur) => ({
        ...s,
        startUs: start,
        durUs: dur,
        keyframes: retimeKeys(s.keyframes, s.startUs, s.durUs, start, dur),
      }));
      tracks.push({ ...track, segments });
    }
  }

  // ---------- the song ----------
  const music = recipe.tracks
    .flatMap((t) => (t.kind === "audio" ? t.segments : []))
    .sort((a, b) => b.durUs - a.durUs)[0];
  tracks.push({
    kind: "audio",
    flag: 0,
    attribute: 0,
    segments: [
      {
        media: input.songFile,
        materialType: "extract_music",
        name: "Nhạc",
        startUs: 0,
        durUs: N,
        sourceStartUs: Math.round(S),
        sourceDurUs: N,
        speed: 1,
        volume: 1,
        layer: 0,
        fadeInUs: music?.fadeInUs ?? 0,
        fadeOutUs: Math.max(music?.fadeOutUs ?? 0, 800_000),
      },
    ],
  });

  // ---------- lyric lines on the template's own text styles ----------
  const lines = input.lines.map((l) => l.trim()).filter(Boolean);
  const textTracks = recipe.tracks.filter(
    (t): t is Extract<Track2, { kind: "text" }> => t.kind === "text",
  );
  const samples = textTracks
    .flatMap((t) => t.segments.map((s) => ({ track: t, seg: s })))
    .sort((a, b) => a.seg.startUs - b.seg.startUs);
  if (lines.length && samples.length) {
    const firstY = Math.ceil(
      U.idx(Math.max(0, mapT(samples[0]!.seg.startUs)) + S) - 1e-6,
    );
    const avail = eU - firstY;
    const per = Math.max(2, Math.min(8, Math.floor(avail / lines.length)));
    const out = new Map<Extract<Track2, { kind: "text" }>, TSeg2[]>();
    lines.forEach((line, i) => {
      const sample = samples[i % samples.length]!;
      const start = Math.round(toU(firstY + i * per));
      if (start >= N - 200_000) return;
      const end =
        i === lines.length - 1
          ? Math.min(N, Math.round(toU(firstY + (i + 1) * per)))
          : Math.round(toU(firstY + (i + 1) * per));
      const dur = Math.min(N, end) - start;
      const s = sample.seg;
      // A template line decorated "~ … ~" or "“ … ”" keeps its marks around the user's words.
      const deco = s.text.match(/^\s*([~“"«*•♡♥-]+)\s.*\s([~”"»*•♡♥-]+)\s*$/u);
      const text = deco ? `${deco[1]} ${line} ${deco[2]}` : line;
      const style: Obj = {
        ...(s.styles[0] ?? {}),
        range: [0, Array.from(text).length],
      };
      const seg: TSeg2 = {
        ...s,
        text,
        styles: [style],
        startUs: start,
        durUs: dur,
        animations: retimeAnims(s.animations, s.startUs, s.durUs, start, dur),
        keyframes: [],
      };
      (
        out.get(sample.track) ?? out.set(sample.track, []).get(sample.track)!
      ).push(seg);
    });
    for (const t of textTracks)
      if (out.get(t)?.length) tracks.push({ ...t, segments: out.get(t)! });
  }

  return {
    recipe: {
      ...recipe,
      canvas: {
        ...recipe.canvas,
        width: input.canvas.width,
        height: input.canvas.height,
        ratio: input.canvas.ratio,
      },
      durationUs: N,
      tracks,
    },
    songStart: Math.round(song.start * 1000) / 1000,
    cutAt: Math.round(toU(d)) / 1e6,
    bpm: song.bpm,
    seconds: N / 1e6,
  };
}
