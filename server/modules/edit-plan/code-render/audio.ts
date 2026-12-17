import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { crossfadesLoop, levelsOf, loopCrossfadeMs, loopEndMs, type Timeline } from "../../../../shared/timeline.js";

const LEVEL_RATE = 8000;
const loopEnds = new Map<string, number>();
/** Where each looped music file's pass ends (before its fade-out), measured once per file version. */
export async function loopEndsOf(timeline: Timeline): Promise<Map<string, number>> {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const out = new Map<string, number>();
  for (const clip of timeline.audio) {
    const path = media.get(clip.mediaId)?.path;
    if (!path || !crossfadesLoop(clip) || out.has(path) || !existsSync(path)) continue;
    const key = `${path}|${statSync(path).mtimeMs}`;
    let end = loopEnds.get(key);
    if (end === undefined) {
      const chunks: Buffer[] = [];
      const run = spawn("ffmpeg", ["-v", "error", "-i", path, "-ac", "1", "-ar", String(LEVEL_RATE), "-f", "f32le", "-"], { stdio: ["ignore", "pipe", "ignore"] });
      run.stdout.on("data", (c: Buffer) => chunks.push(c));
      const code = await new Promise<number | null>((done) => run.on("close", done));
      const bytes = Buffer.concat(chunks);
      if (code !== 0 || bytes.length < 4) continue;
      const samples = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 4));
      end = loopEndMs(levelsOf(new Float32Array(samples), LEVEL_RATE));
      loopEnds.set(key, end);
    }
    out.set(path, end);
  }
  return out;
}

/**
 * The sound of a stretch of the Timeline as an ffmpeg graph: every voice / effect / music clip cut from its file,
 * levelled, faded and delayed to where it plays, then mixed (no automatic gain: levels were decided by the builder),
 * with a peak limiter at the end. `firstInput` is the index the first sound file will have among ffmpeg's inputs.
 */
export interface SoundGraph {
  /** `-i <file>` pairs, in input order. */
  inputs: string[];
  /** The files, for the cache key. */
  files: string[];
  filter: string;
  count: number;
}

/** `loopEnds`: where a looped music file's pass ends (`loopEndsOf`); a file missing there loops whole. */
export function soundGraph(timeline: Timeline, fromMs: number, toMs: number, firstInput: number, limiter = "alimiter=limit=0.95", loopEnds?: Map<string, number>): SoundGraph {
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const clips = timeline.audio.filter((a) => a.startMs < toMs && a.startMs + a.durationMs > fromMs && media.get(a.mediaId) && existsSync(media.get(a.mediaId)!.path));
  const inputs: string[] = [];
  const files: string[] = [];
  const chains: string[] = [];
  clips.forEach((a, i) => {
    const path = media.get(a.mediaId)!.path;
    // Looped only when the clip outlasts its file: an endlessly looped input keeps ffmpeg reading it.
    const fileMs = media.get(a.mediaId)!.durationMs;
    const loops = a.loop && (!fileMs || a.sourceStartMs + a.durationMs * (a.speed ?? 1) > fileMs);
    const start = Math.max(0, a.startMs - fromMs);
    const skip = Math.max(0, fromMs - a.startMs);
    const dur = Math.min(a.durationMs - skip, toMs - Math.max(a.startMs, fromMs));
    const speed = a.speed && a.speed > 0 ? a.speed : 1;
    // Music on a loop: the file laid again and again, each pass crossfaded into the one before (no hard cut at the join).
    // Each pass ends before the track's fade-out (`loopEndMs`), and the next comes in over its last `fade` ms.
    const passMs = loops && fileMs ? Math.min(fileMs, loopEnds?.get(path) ?? fileMs) : 0;
    const fade = passMs && crossfadesLoop(a) ? loopCrossfadeMs(passMs) : 0;
    const passes = fade > 0 ? Math.min(60, Math.max(2, Math.ceil((a.sourceStartMs + (skip + dur) * speed - fade) / (passMs - fade)))) : 0;
    inputs.push(...(loops && !passes ? ["-stream_loop", "-1"] : []), "-i", path);
    files.push(path);
    const format = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
    let from = `[${firstInput + i}:a]`;
    if (passes) {
      const names = Array.from({ length: passes }, (_, k) => `[l${i}p${k}]`);
      const cut = (passMs / 1000).toFixed(3);
      const joins = [`${from}${format},atrim=end=${cut},asetpts=PTS-STARTPTS,asplit=${passes}${names.join("")}`];
      let last = names[0]!;
      for (let k = 1; k < passes; k++) {
        const out = `[l${i}x${k}]`;
        joins.push(`${last}${names[k]}acrossfade=d=${(fade / 1000).toFixed(3)}:c1=qsin:c2=qsin${out}`);
        last = out;
      }
      chains.push(joins.join(";"));
      from = last;
    }
    const parts = [
      ...(passes ? [] : [format]),
      `atrim=start=${((a.sourceStartMs + skip * speed) / 1000).toFixed(3)}:duration=${((dur * speed) / 1000).toFixed(3)}`,
      "asetpts=PTS-STARTPTS",
      ...(speed !== 1 ? [`atempo=${speed}`] : []),
      `volume=${a.volume}`,
    ];
    // Volume over the clip: a steady level between keyframes (the builder's ducking steps), as a time expression.
    if (a.volumeKeyframes?.length) {
      const k = [...a.volumeKeyframes].sort((x, y) => x.atMs - y.atMs);
      let expr = String(k[k.length - 1]!.volume);
      for (let j = k.length - 1; j > 0; j--) {
        const from = k[j - 1]!;
        const to = k[j]!;
        const span = Math.max(1, to.atMs - from.atMs);
        expr = `if(lt(t,${(to.atMs / 1000).toFixed(3)}),${from.volume}+(${to.volume - from.volume})*(t-${(from.atMs / 1000).toFixed(3)})/${(span / 1000).toFixed(3)},${expr})`;
      }
      parts.push(`volume='if(lt(t,${(k[0]!.atMs / 1000).toFixed(3)}),${k[0]!.volume},${expr})':eval=frame`);
    }
    if (a.fadeInMs) parts.push(`afade=t=in:st=0:d=${(a.fadeInMs / 1000).toFixed(3)}`);
    if (a.fadeOutMs) parts.push(`afade=t=out:st=${Math.max(0, (dur - a.fadeOutMs) / 1000).toFixed(3)}:d=${(a.fadeOutMs / 1000).toFixed(3)}`);
    parts.push(`adelay=${start}|${start}`);
    chains.push(`${from}${parts.join(",")}[a${i}]`);
  });
  const mix = clips.length ? `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:duration=longest,${limiter}[aout]` : "";
  return { inputs, files, filter: [...chains, mix].filter(Boolean).join(";"), count: clips.length };
}
