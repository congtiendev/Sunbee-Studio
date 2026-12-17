import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { CodeMp4ExportResponse, EditPlanResponse } from "../../../../shared/edit-plan.js";
import { shownTimeline, type Timeline } from "../../../../shared/timeline.js";
import { overlayBox } from "../../../../shared/film-overlays.js";
import { dataDir } from "../../../env.js";
import { versionedDraftName } from "../../../services/capcut/paths.js";
import { videosFolder } from "../../../services/capcut/video-sync.js";
import { getVideo } from "../../../services/db/videos-repo.js";
import { coverFontFile } from "../../capcut-templates/draft-writer.js";
import { loopEndsOf, soundGraph } from "../code-render/audio.js";
import { nvencWorks, python } from "../code-render/render.js";
import { nextDraftVersion, recordDraftVersion } from "../draft-versions.js";
import { buildEditedPlan } from "../overrides-service.js";
import type { Caller } from "../plan-setup.js";
import { exportSlug, listExports, madeFromPath } from "../review/export-files.js";
import { MIX_PEAK_CEILING_DB, VOICE_TARGET_LUFS, voiceLoudness } from "../audio-levels.js";

/**
 * "Xuất MP4" of a code video: the film is already drawn, so nothing is drawn again. Its picture is copied as it is, the
 * sound of the edited Timeline is mixed the way the film itself was (levels as written, a peak limiter at 0.89) and laid
 * on it. Subtitles: drawn into the picture (the video is encoded again) or left out, with an .srt beside the MP4.
 */

const SUBTITLES = () => resolve(process.cwd(), "server", "modules", "edit-plan", "code-film", "subtitles.py");
/** The film's own limiter (its mix was made with it). */
const LIMITER = "alimiter=limit=0.89:level=false";
/** Sounds mixed by one ffmpeg: more would not fit on a Windows command line. Their sums are then summed. */
const BATCH = 90;

function finished(child: ChildProcess): Promise<{ code: number; stderr: string }> {
  return new Promise((done) => {
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    child.on("error", (e) => done({ code: 1, stderr: String(e) }));
    child.on("close", (code) => done({ code: code ?? 1, stderr }));
  });
}

async function ffmpeg(args: string[], cwd: string): Promise<void> {
  const run = await finished(spawn("ffmpeg", ["-loglevel", "error", "-y", ...args], { cwd, stdio: ["ignore", "ignore", "pipe"] }));
  if (run.code !== 0) throw new Error(`ffmpeg thất bại (${run.code}): ${run.stderr.trim().split("\n").slice(-3).join(" | ")}`);
}

/** The Timeline's sound mixed into one file (float WAV in, the film's limiter, `outFile` by its extension). */
export async function mixFilmSound(timeline: Timeline, outFile: string, workDir: string): Promise<void> {
  const total = (timeline.durationMs / 1000).toFixed(3);
  const root = dataDir();
  // Paths under the data folder are given from it: a few hundred full paths would overflow the command line.
  const short = (arg: string) => (isAbsolute(arg) && !relative(root, arg).startsWith("..") ? relative(root, arg) : arg);
  const sums: string[] = [];
  const loopEnds = await loopEndsOf(timeline);
  for (let from = 0; from < timeline.audio.length; from += BATCH) {
    const graph = soundGraph({ ...timeline, audio: timeline.audio.slice(from, from + BATCH) }, 0, timeline.durationMs, 0, `apad=whole_dur=${total}`, loopEnds);
    if (graph.count === 0) continue;
    const script = join(workDir, `graph-${from}.txt`);
    const sum = join(workDir, `sum-${from}.wav`);
    await writeFile(script, graph.filter);
    await ffmpeg([...graph.inputs.map(short), "-/filter_complex", script, "-map", "[aout]", "-c:a", "pcm_f32le", "-ar", "48000", "-t", total, sum], root);
    sums.push(sum);
  }
  if (sums.length === 0) {
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", total, outFile], root);
    return;
  }
  const mix = `${sums.map((_, i) => `[${i}:a]`).join("")}amix=inputs=${sums.length}:normalize=0:duration=longest,${LIMITER}[a]`;
  const codec = outFile.endsWith(".wav") ? ["-c:a", "pcm_s16le"] : ["-c:a", "aac", "-b:a", "192k"];
  await ffmpeg([...sums.flatMap((s) => ["-i", s]), "-filter_complex", mix, "-map", "[a]", ...codec, "-t", total, outFile], root);
}

const clock = (ms: number) => {
  const at = Math.round(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(at / 3_600_000))}:${two(Math.floor(at / 60_000) % 60)}:${two(Math.floor(at / 1000) % 60)},${String(at % 1000).padStart(3, "0")}`;
};

const srtOf = (timeline: Timeline) =>
  [...timeline.subtitles]
    .sort((a, b) => a.startMs - b.startMs)
    .map((cue, i) => `${i + 1}\n${clock(cue.startMs)} --> ${clock(cue.startMs + cue.durationMs)}\n${cue.text.trim()}\n\n`)
    .join("");

/**
 * Pictures laid over the film by hand, as ffmpeg inputs (from input `first` on) and a filter chain from `[from]` to
 * `[to]`: each shown from its start to its end, at its box, fading in and out. Null when there are none.
 */
function overlayGraph(timeline: Timeline, first: number, from: string, to: string): { inputs: string[]; filter: string } | null {
  const laid = timeline.visual
    .filter((c) => c.overlay)
    .sort((a, b) => a.layer - b.layer)
    .flatMap((clip) => {
      const media = timeline.media.find((m) => m.id === clip.mediaId);
      const box = media?.kind === "image" ? overlayBox(timeline, clip) : null;
      return media && box ? [{ clip, box, path: media.path }] : [];
    });
  if (!laid.length) return null;
  const s = (ms: number) => (ms / 1000).toFixed(3);
  const filter = laid
    .map(({ clip, box }, i) => {
      const start = clip.startMs;
      const end = clip.startMs + clip.durationMs;
      const fadeIn = clip.overlay?.fadeInMs ?? 0;
      const fadeOut = clip.overlay?.fadeOutMs ?? 0;
      const fades = [...(fadeIn ? [`fade=t=in:st=${s(start)}:d=${s(fadeIn)}:alpha=1`] : []), ...(fadeOut ? [`fade=t=out:st=${s(end - fadeOut)}:d=${s(fadeOut)}:alpha=1`] : [])];
      const under = i === 0 ? from : `ov${i - 1}`;
      const out = i === laid.length - 1 ? to : `ov${i}`;
      return (
        `[${first + i}:v]scale=${box.width}:${box.height},format=rgba${fades.map((f) => `,${f}`).join("")}[im${i}];` +
        `[${under}][im${i}]overlay=x=${box.left}:y=${box.top}:enable='between(t,${s(start)},${s(end)})':eof_action=pass[${out}]`
      );
    })
    .join(";");
  // Each picture is looped for the whole film (its fades are timed on the film's clock).
  return { inputs: laid.flatMap((l) => ["-loop", "1", "-t", s(timeline.durationMs), "-i", l.path]), filter };
}

async function videoCodec(): Promise<{ encoder: "nvenc" | "x264"; args: string[] }> {
  const encoder = (await nvencWorks()) ? "nvenc" : "x264";
  return { encoder, args: encoder === "nvenc" ? ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", "19", "-b:v", "0"] : ["-c:v", "libx264", "-preset", "medium", "-crf", "18"] };
}

/** The picture with the overlays laid on it and the sound, encoded again (no subtitles drawn). */
async function withOverlays(picture: string, sound: string, timeline: Timeline, outFile: string, work: string): Promise<"nvenc" | "x264"> {
  const graph = overlayGraph(timeline, 2, "0:v", "v")!;
  const { encoder, args } = await videoCodec();
  const script = join(work, "overlays.txt");
  await writeFile(script, `${graph.filter.replace(/\[v\]$/, ",format=yuv420p[v]")}`);
  await ffmpeg(["-i", picture, "-i", sound, ...graph.inputs, "-/filter_complex", script, "-map", "[v]", "-map", "1:a", ...args, "-c:a", "copy", "-t", (timeline.durationMs / 1000).toFixed(3), "-movflags", "+faststart", outFile], work);
  return encoder;
}

/** The picture with its words drawn in: the band of subtitles piped over it, encoded again. */
async function burnIn(picture: string, sound: string, timeline: Timeline, outFile: string): Promise<"nvenc" | "x264"> {
  const { width, height, fps } = timeline.canvas;
  const style = timeline.subtitleStyle;
  const font = style.font ? await coverFontFile(style.font.resourceId) : null;
  if (!font) throw new Error(`Không tìm thấy file phông chữ phụ đề ${style.font?.name ?? ""} trên máy này.`);
  const size = Math.round(style.size * height);
  const centre = ((style.y + 1) / 2) * height;
  const top = Math.max(0, Math.round(centre - size * 2.5));
  const band = Math.min(height - top, Math.round(size * 5));
  const job = {
    width,
    height: band,
    top,
    fps,
    frames: Math.ceil((timeline.durationMs * fps) / 1000),
    size,
    // The film's captions stand on a baseline a third of the size under the line's middle.
    baseline: centre + size * 0.35,
    color: style.color,
    stroke: style.strokeColor ?? "#000000",
    strokeW: Math.round((style.strokeWidth ?? 0) * size),
    font,
    cues: timeline.subtitles.map(({ startMs, durationMs, text }) => ({ startMs, durationMs, text })),
  };
  const { encoder, args: codec } = await videoCodec();
  // Pictures laid by hand go under the subtitles.
  const overlays = overlayGraph(timeline, 3, "0:v", "pic");
  const encode = spawn(
    "ffmpeg",
    [
      "-loglevel", "error", "-y", "-i", picture, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${band}`, "-r", String(fps), "-i", "-", "-i", sound,
      ...(overlays?.inputs ?? []),
      "-filter_complex", `${overlays ? `${overlays.filter};[pic]` : "[0:v]"}[1:v]overlay=0:${top}:eof_action=pass,format=yuv420p[v]`,
      "-map", "[v]", "-map", "2:a", ...codec, "-c:a", "copy", "-t", (timeline.durationMs / 1000).toFixed(3), "-movflags", "+faststart", outFile,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  const draw = spawn(python(), ["-I", SUBTITLES()], { stdio: ["pipe", encode.stdin, "pipe"] });
  // The drawer holds the encoder's input now; this process's own end must close or ffmpeg never sees the last frame.
  // On Linux the pipe is a socket: end() would shut it for the rasteriser too; destroy() only drops this end.
  if (process.platform === "win32") encode.stdin.end();
  else encode.stdin.destroy();
  draw.stdin.on("error", () => undefined);
  draw.stdin.end(JSON.stringify(job));
  const [enc, words] = await Promise.all([finished(encode), finished(draw)]);
  if (enc.code !== 0 || words.code !== 0)
    throw new Error(`In phụ đề thất bại (ffmpeg ${enc.code}, bộ vẽ chữ ${words.code}): ${(words.stderr || enc.stderr).trim().split("\n").slice(-3).join(" | ")}`);
  return encoder;
}

/** One film MP4 from a plan: `burn` draws the subtitles in; else they go to the .srt beside it. */
export async function renderFilm(plan: EditPlanResponse, timeline: Timeline, outFile: string, burn: boolean): Promise<"nvenc" | "x264"> {
  const picture = timeline.media.find((m) => m.kind === "video")?.path;
  if (!picture) throw new Error("Bản phim không có hình.");
  // (Beside the output, not in the system's temp folder: nothing on C:.)
  await mkdir(join(dataDir(), "cache", "code-film"), { recursive: true });
  const work = await mkdtemp(join(dataDir(), "cache", "code-film", "mix-"));
  const captions = outFile.replace(/\.mp4$/i, ".srt");
  try {
    const sound = join(work, "sound.m4a");
    await mixFilmSound(timeline, sound, work);
    const tmp = `${outFile}.tmp.mp4`;
    let encoder: "nvenc" | "x264" = "x264";
    if (burn && timeline.subtitles.length > 0 && !plan.codeFilm?.pictureHasWords) encoder = await burnIn(picture, sound, timeline, tmp);
    else if (overlayGraph(timeline, 2, "0:v", "v")) encoder = await withOverlays(picture, sound, timeline, tmp, work);
    else
      await ffmpeg(["-i", picture, "-i", sound, "-map", "0:v", "-map", "1:a", "-c", "copy", "-t", (timeline.durationMs / 1000).toFixed(3), "-movflags", "+faststart", tmp], work);
    await rename(tmp, outFile);
    if (!burn && timeline.subtitles.length > 0 && !plan.codeFilm?.pictureHasWords) await writeFile(captions, srtOf(timeline));
    else await rm(captions, { force: true });
    return encoder;
  } finally {
    await rm(work, { recursive: true, force: true });
    await rm(`${outFile}.tmp.mp4`, { force: true });
  }
}

/** What a code video's film is now, as it would be drawn: changes with any saved hand edit, a new assembly, the subtitle switch. */
export function fingerprintOf(timeline: Timeline): string {
  return createHash("sha1").update(JSON.stringify(timeline)).digest("hex");
}
export async function filmFingerprint(caller: Caller, videoId: string): Promise<string> {
  const plan = await buildEditedPlan(caller, videoId);
  return fingerprintOf(shownTimeline(plan.timeline, getVideo(caller.id, caller.role === "admin", videoId)?.subtitlesOff));
}

export async function exportCodeFilm(caller: Caller, videoId: string, burnSubtitles: boolean): Promise<CodeMp4ExportResponse> {
  const began = performance.now();
  const plan = await buildEditedPlan(caller, videoId);
  // The video's subtitle switch: off = no words in the picture and none beside it.
  const timeline = shownTimeline(plan.timeline, getVideo(caller.id, caller.role === "admin", videoId)?.subtitlesOff);
  const scenes = plan.scenes.map((s) => s.sceneIndex);
  // Numbered after every export there is, so the film's own files are never written over.
  const made = await listExports(exportSlug(timeline.name));
  const version = Math.max(await nextDraftVersion(videoId), ...made.map((f) => f.version + 1));
  const name = `${versionedDraftName(timeline.name, version, { from: Math.min(...scenes), to: Math.max(...scenes) })}_code.mp4`;
  const folder = videosFolder();
  await mkdir(folder, { recursive: true });
  const encoder = await renderFilm(plan, timeline, join(folder, name), burnSubtitles);
  // "Phim" draws the film again when it no longer matches this (the user, 17/12/2026: saved in "Dựng", not in "Phim").
  await writeFile(madeFromPath(join(folder, name)), fingerprintOf(timeline));
  // Measured on the MP4 itself (audio-mix §8): over the ceiling, or far from the house loudness, is said.
  const heard = await voiceLoudness(join(folder, name));
  const sound = [
    ...(heard && heard.truePeak > MIX_PEAK_CEILING_DB ? [`Đỉnh âm của MP4 là ${heard.truePeak.toFixed(1)} dBFS, vượt ${MIX_PEAK_CEILING_DB} dBFS: hạ tiếng hiệu ứng to nhất rồi xuất lại.`] : []),
    ...(heard && Math.abs(heard.integrated - VOICE_TARGET_LUFS) > 1.5 ? [`MP4 to ${heard.integrated.toFixed(1)} LUFS, lệch mức chuẩn ${VOICE_TARGET_LUFS} LUFS.`] : []),
  ];
  await recordDraftVersion(videoId, version);
  return {
    file: join(folder, name),
    name,
    durationMs: timeline.durationMs,
    width: timeline.canvas.width,
    height: timeline.canvas.height,
    encoder,
    parts: { total: 1, drawn: 1, kept: 0 },
    seconds: Math.round((performance.now() - began) / 100) / 10,
    capcutOnly: [],
    warnings: plan.warnings,
    ...(plan.edits?.orphaned.length || sound.length
      ? { note: [...(plan.edits?.orphaned.length ? [`${plan.edits.orphaned.length} chỉnh tay không còn khớp bản phim nên không được áp.`] : []), ...sound].join(" ") }
      : {}),
  };
}
