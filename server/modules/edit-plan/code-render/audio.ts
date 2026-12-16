import { existsSync } from "node:fs";
import type { Timeline } from "../../../../shared/timeline.js";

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

export function soundGraph(timeline: Timeline, fromMs: number, toMs: number, firstInput: number, limiter = "alimiter=limit=0.95"): SoundGraph {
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
    inputs.push(...(loops ? ["-stream_loop", "-1"] : []), "-i", path);
    files.push(path);
    const start = Math.max(0, a.startMs - fromMs);
    const skip = Math.max(0, fromMs - a.startMs);
    const dur = Math.min(a.durationMs - skip, toMs - Math.max(a.startMs, fromMs));
    const speed = a.speed && a.speed > 0 ? a.speed : 1;
    const parts = [
      "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo",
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
    chains.push(`[${firstInput + i}:a]${parts.join(",")}[a${i}]`);
  });
  const mix = clips.length ? `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:duration=longest,${limiter}[aout]` : "";
  return { inputs, files, filter: [...chains, mix].filter(Boolean).join(";"), count: clips.length };
}
