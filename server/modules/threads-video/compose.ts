import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  THREADS_VIDEO_FPS,
  THREADS_VIDEO_HEIGHT,
  THREADS_VIDEO_WIDTH,
  type ThreadsVideoSettings,
  THREADS_FAST,
  TIKTOK_SAFE,
} from "../../../shared/threads-video.js";
import { type BuildPlan, type PlanStage } from "./build-plan.js";

/**
 * Puts a Threads video together with ffmpeg in one go: the backdrop (a looped clip, blurred), each card's picture
 * from its start to its end (a thread's card in stages), the memes, the closing screen; the voices placed where they
 * are read and the music softly under them, all evened to −13 LUFS like the sample.
 */

const LUFS = -13;

/** A bold sans with Vietnamese: Segoe UI Bold on Windows, DejaVu on Linux. */
export function closingFont(): string | null {
  const segoe = join(
    process.env.WINDIR ?? "C:\\Windows",
    "Fonts",
    "segoeuib.ttf",
  );
  return [segoe, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find((font) => existsSync(font)) ?? null;
}

/**
 * The credit badge's size and place, in pixels of the 1080×1920 picture: in the bottom-right corner, out of the way
 * (2/12/2026, the user: "cre just sits in the corner, nobody needs to look at it") — only far enough in from the side
 * that a tall phone's zoom (`TIKTOK_SAFE.zoomRight`) does not cut it off.
 */
export const BADGE_FONT_SIZE = 32;
export const BADGE_PAD_X = 16;
export const BADGE_HEIGHT = 52;
export const BADGE_RADIUS = 14;
export const BADGE_MARGIN_X =
  Math.round(THREADS_VIDEO_WIDTH * (1 - TIKTOK_SAFE.zoomRight)) + 16;
export const BADGE_MARGIN_Y = 34;

/** Runs ffmpeg with some arguments; its error output, or null when it failed. */
function ffmpegLog(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-y", ...args]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => resolve(null));
    child.on("close", (code) => resolve(code === 0 ? err : null));
  });
}

/**
 * The credit badge as a picture: the words in white on a see-through dark box with round corners. The words are
 * measured first (drawn alone, their edges found by cropdetect) so the box fits them.
 */
export async function renderBadge(
  text: string,
  font: string,
  workDir: string,
): Promise<{ path: string } | null> {
  const textFile = join(workDir, "author.txt");
  await writeFile(textFile, text, "utf8");
  const words = `drawtext=fontfile='${inFilter(font)}':textfile='${inFilter(textFile)}':fontsize=${BADGE_FONT_SIZE}:fontcolor=white`;
  const log = await ffmpegLog([
    "-f",
    "lavfi",
    "-i",
    "color=c=black:s=1400x120",
    "-vf",
    `${words}:x=20:y=30,cropdetect=limit=24:round=2:reset=0`,
    "-frames:v",
    "3",
    "-f",
    "null",
    "-",
  ]);
  const crop = log ? [...log.matchAll(/crop=(\d+):(\d+):/g)].pop() : undefined;
  if (!crop) return null;
  const w = Number(crop[1]) + 2 * BADGE_PAD_X;
  const h = BADGE_HEIGHT;
  const r = BADGE_RADIUS;
  const inside = `lte(hypot(max(0,abs(X-W/2)-(W/2-${r})),max(0,abs(Y-H/2)-(H/2-${r}))),${r})`;
  const path = join(workDir, "author-badge.png");
  const made = await ffmpegLog([
    "-f",
    "lavfi",
    "-i",
    `color=c=black:s=${w}x${h}`,
    "-vf",
    `format=rgba,geq=r=0:g=0:b=0:a='if(${inside},120,0)',${words}:x=(w-text_w)/2:y=(h-text_h)/2`,
    "-frames:v",
    "1",
    path,
  ]);
  return made !== null && existsSync(path) ? { path } : null;
}

/** A path inside a filter: forward slashes, the drive's colon escaped. */
const inFilter = (path: string) =>
  path.replace(/\\/g, "/").replace(/:/g, "\\:");

/** One stage of a card as a picture: cut at the height shown, the names blurred lightly, the corners rounded. */
export async function renderStage(
  stage: PlanStage,
  width: number,
  radius: number,
  file: string,
): Promise<void> {
  const parts: string[] = [];
  let from = "c0";
  // The part shown: from `cropTop` (a stacked box of a "fast" thread starts at its own answer) down to `cropHeight`.
  const cropTop = stage.cropTop ?? 0;
  const shown = Math.max(2, stage.cropHeight - cropTop);
  parts.push(`[0:v]crop=iw:${shown}:0:${cropTop}[${from}]`);
  stage.blurs.forEach((b, j) => {
    const pad = Math.round(b.height * 0.12);
    const x = Math.max(0, b.x - pad);
    const y = Math.max(0, b.y - pad);
    const w = Math.max(2, Math.min(b.width + 2 * pad, stage.imageWidth - x));
    const h = Math.max(2, Math.min(b.height + 2 * pad, shown - y));
    // A light blur — the name cannot be read, but it does not smear the card — in a rounded place of its own.
    const sigma = Math.max(5, Math.round(Math.min(h, 90) * 0.2));
    const r = Math.max(2, Math.round(Math.min(h * 0.3, w / 2)));
    const next = `c${j + 1}`;
    parts.push(
      `[${from}]split[k${j}][p${j}]`,
      `[p${j}]crop=${w}:${h}:${x}:${y},gblur=sigma=${sigma}:steps=3,format=rgba,${roundedAlpha(w, h, r)}[b${j}]`,
      `[k${j}][b${j}]overlay=x=${x}:y=${y}:format=auto[${next}]`,
    );
    from = next;
  });
  const height = Math.max(2, Math.round((shown * width) / stage.imageWidth));
  const r = Math.min(radius, Math.floor(Math.min(width, height) / 2));
  parts.push(
    `[${from}]scale=${width}:${height},format=rgba,${roundedAlpha(width, height, r)}[out]`,
  );
  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      stage.image,
      "-filter_complex",
      parts.join(";"),
      "-map",
      "[out]",
      "-frames:v",
      "1",
      file,
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `ffmpeg không vẽ được thẻ: ${err.trim().slice(-400) || code}`,
            ),
          ),
    );
  });
}

/**
 * The alpha of a rounded rectangle `w`×`h` with corners of radius `r`: a pixel is opaque while its distance to the
 * rectangle's inner box stays within the radius (a soft pixel at the edge). `r` = 0 leaves the picture square.
 */
function roundedAlpha(w: number, h: number, r: number): string {
  if (r <= 0) return "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255'";
  return `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(${r}+1-hypot(max(max(${r}-X,X-(${w - 1}-${r})),0),max(max(${r}-Y,Y-(${h - 1}-${r})),0)),0,1)'`;
}

/** The loudness the music is brought to before the mix (the voice is near −16 LUFS: the bed sits well under it). */
export const MUSIC_BED_LUFS = -33;
/** A track's measured loudness, once per file and run of the server. */
const loudness = new Map<string, number>();

/** The integrated loudness of a file (LUFS, ffmpeg's ebur128); −14 when it can't be measured (the old fixed gain). */
export function loudnessOf(path: string): Promise<number> {
  const known = loudness.get(path);
  if (known !== undefined) return Promise.resolve(known);
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-hide_banner",
      "-nostats",
      "-i",
      path,
      "-vn",
      "-af",
      "ebur128",
      "-f",
      "null",
      "-",
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => resolve(-14));
    child.on("close", () => {
      const found = [...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
      const value = found ? Number(found[1]) : -14;
      const lufs = Number.isFinite(value) && value > -70 ? value : -14;
      loudness.set(path, lufs);
      resolve(lufs);
    });
  });
}

/** A clip's picture into RGB, and the finished RGB picture back, both as BT.709 (what the clips and the MP4 are). */
const FROM_YUV = "in_color_matrix=bt709:in_range=tv";
const TO_YUV = "out_color_matrix=bt709:out_range=tv";

/** How much darker the backdrop clip is made (each colour × 1 − this, like the preview's brightness()), so the white cards stand out. */
export const BACKDROP_DIM = 0.12;
/** Seconds cut from the start and the end of a backdrop clip before it loops (titles, fades, "START" screens). */
export const BACKDROP_TRIM_HEAD = 3;
export const BACKDROP_TRIM_TAIL = 1;

/**
 * The backdrop clip without its first and last seconds (made once next to the build's files); the clip itself when it
 * is too short to lose them or can't be cut.
 */
async function loopableBackdrop(
  path: string,
  workDir: string,
): Promise<string> {
  const info = await new Promise<number>((resolve) => {
    const child = spawn("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      path,
    ]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.on("error", () => resolve(0));
    child.on("close", () => resolve(Number(out.trim()) || 0));
  });
  const keep = info - BACKDROP_TRIM_HEAD - BACKDROP_TRIM_TAIL;
  if (keep < 8) return path;
  const out = join(workDir, "backdrop-loop.mp4");
  const ok = await new Promise<boolean>((resolve) => {
    const child = spawn("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      String(BACKDROP_TRIM_HEAD),
      "-i",
      path,
      "-t",
      keep.toFixed(2),
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      // A step in between: kept near lossless, the final encode is where the size is decided.
      "-crf",
      "14",
      out,
    ]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
  return ok && existsSync(out) ? out : path;
}

/** A card's way in (fading in while it rises `CARD_RISE_PX` into place) and out (fading), in seconds and pixels. */
export const CARD_IN_SECONDS = 0.22;
export const CARD_OUT_SECONDS = 0.18;
export const CARD_RISE_PX = 36;

/** How long a card's sound takes to fade out when it is cut short for the next card. */
export const SOUND_FADE_SECONDS = 0.35;

export interface ComposeFiles {
  /** The backdrop clip; null = a plain dark one. */
  background: string | null;
  music: string | null;
  /** A folder to write the closing text into. */
  workDir: string;
  output: string;
}

export interface Composition {
  args: string[];
  /** The filter graph (already inside `args`, kept to look at). */
  graph: string;
}

/** The ffmpeg arguments and filter graph for a plan. */
export async function composition(
  plan: BuildPlan,
  settings: ThreadsVideoSettings,
  files: ComposeFiles,
): Promise<Composition> {
  const W = THREADS_VIDEO_WIDTH;
  const H = THREADS_VIDEO_HEIGHT;
  const total = plan.duration;
  const args: string[] = ["-y", "-loglevel", "error", "-nostats"];
  const graph: string[] = [];
  let inputs = 0;
  const input = (...a: string[]): number => {
    args.push(...a);
    return inputs++;
  };

  // ---- the backdrop
  if (files.background) {
    // Looped without its first and last seconds: a game clip opens on its title ("START") and a loop showed it again
    // near the end (29/11/2026).
    const clip = await loopableBackdrop(files.background, files.workDir);
    const bg = input("-stream_loop", "-1", "-i", clip);
    const blur =
      settings.backdropBlur > 0 ? `,gblur=sigma=${settings.backdropBlur}` : "";
    // Dimmed a little: white cards on a bright clip (snow) lost their edges; the cards stand out on any backdrop.
    // Each colour × 0.88, as the preview's CSS brightness(0.88): `eq brightness` took 0.12 off every pixel and with
    // its saturation boost turned the shadows black, so the video looked darker and harsher than the preview (30/11).
    // The picture is put together in RGB: the clip goes in once as BT.709 (`FROM_YUV`) and out once (`TO_YUV`) —
    // ffmpeg's own conversions use BT.601 and shifted the colours, the video looked colour-graded (30/11).
    graph.push(
      // "fast" keeps the backdrop as it is (sample 2: a bright game run behind white cards).
      `[${bg}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:${FROM_YUV},format=rgba,crop=${W}:${H}${blur}${plan.style === "fast" ? "" : `,colorchannelmixer=rr=${1 - BACKDROP_DIM}:gg=${1 - BACKDROP_DIM}:bb=${1 - BACKDROP_DIM}`},fps=${THREADS_VIDEO_FPS},setsar=1[v0]`,
    );
  } else {
    const bg = input(
      "-f",
      "lavfi",
      "-i",
      `color=c=0x16161d:s=${W}x${H}:r=${THREADS_VIDEO_FPS}`,
    );
    graph.push(`[${bg}:v]format=rgba[v0]`);
  }
  let last = "v0";
  let n = 0;
  const overlay = (
    label: string,
    x: number | string,
    y: number | string,
    extra = "",
  ) => {
    const next = `v${++n}`;
    graph.push(
      `[${last}][${label}]overlay=x=${x}:y=${y}:eof_action=pass:format=rgb${extra}[${next}]`,
    );
    last = next;
  };

  // ---- the cards: each picture from its start to its end, cut at the height shown then. Every stage is drawn once
  // (cut, with the names blurred, corners rounded) into a picture of its own that the video then holds.
  const rendered = new Map<PlanStage, string>();
  const stages = plan.cards.flatMap((c) =>
    c.stages.map((stage) => ({ c, stage })),
  );
  const radius = Math.max(0, Math.min(80, settings.cardRadius));
  let nextStage = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let k = nextStage++; k < stages.length; k = nextStage++) {
        const { c, stage } = stages[k]!;
        const file = join(files.workDir, `stage-${k}.png`);
        await renderStage(stage, c.box.width, radius, file);
        rendered.set(stage, file);
      }
    }),
  );
  let s = 0;
  for (const c of plan.cards) {
    for (const [k, stage] of c.stages.entries()) {
      const seconds = Math.max(0.1, stage.end - stage.start);
      // A card comes in rising a little and fading in, and fades out as it leaves (it used to pop on and off: 30/11).
      // "fast" cuts them in and out (sample 2).
      const fades = plan.style !== "fast";
      const first = k === 0 && fades;
      const lastStage = k === c.stages.length - 1 && fades;
      const id = input(
        "-loop",
        "1",
        "-framerate",
        String(THREADS_VIDEO_FPS),
        "-t",
        seconds.toFixed(3),
        "-i",
        rendered.get(stage)!,
      );
      const label = `s${++s}`;
      const fadeFilters = [
        first ? `fade=t=in:st=0:d=${CARD_IN_SECONDS}:alpha=1` : "",
        lastStage && seconds > CARD_IN_SECONDS + CARD_OUT_SECONDS
          ? `fade=t=out:st=${(seconds - CARD_OUT_SECONDS).toFixed(3)}:d=${CARD_OUT_SECONDS}:alpha=1`
          : "",
      ]
        .filter(Boolean)
        .map((f) => `,${f}`)
        .join("");
      graph.push(
        `[${id}:v]format=rgba${fadeFilters},setpts=PTS-STARTPTS+${stage.start.toFixed(3)}/TB[${label}]`,
      );
      // Rising into place: CARD_RISE_PX lower at the start, eased out over CARD_IN_SECONDS. A stacked box sits lower.
      const boxY = c.box.y + (stage.offsetY ?? 0);
      const y = first
        ? `'${boxY}+${CARD_RISE_PX}*pow(max(0,1-(t-${stage.start.toFixed(3)})/${CARD_IN_SECONDS}),2)'`
        : boxY;
      overlay(label, c.box.x, y);
    }
  }

  // ---- the memes: fade in, stay, cut out
  let m = 0;
  const memeSounds: string[] = [];
  for (const meme of plan.memes) {
    const id = meme.video
      ? input(
          // A clip plays from its start; a sticker shorter than its time loops. A webm's see-through needs the vp9 decoder.
          "-stream_loop",
          "-1",
          ...(meme.webm ? ["-c:v", "libvpx-vp9"] : []),
          "-t",
          meme.seconds.toFixed(3),
          "-i",
          meme.image,
        )
      : input(
          "-loop",
          "1",
          "-framerate",
          String(THREADS_VIDEO_FPS),
          "-t",
          meme.seconds.toFixed(3),
          "-i",
          meme.image,
        );
    const label = `m${++m}`;
    // Fitted into its area off the card: centred at the area's top, or on its bottom edge (right above the card);
    // in a corner, to its right.
    const { left, top, width, height, alignBottom, corner } = meme.area;
    graph.push(
      // "fast" cuts a meme in (sample 2); the story style fades it in.
      `[${id}:v]fps=${THREADS_VIDEO_FPS},scale=${width}:${height}:force_original_aspect_ratio=decrease,format=rgba${plan.style === "fast" ? "" : ",fade=t=in:st=0:d=0.3:alpha=1"},setpts=PTS-STARTPTS+${meme.start.toFixed(3)}/TB[${label}]`,
    );
    overlay(
      label,
      corner ? `${left + width}-w` : `${left}+(${width}-w)/2`,
      alignBottom ? `${top + height}-h` : top,
    );
    if (meme.audio) {
      const ms = Math.round(meme.start * 1000);
      graph.push(
        `[${id}:a]atrim=duration=${meme.seconds.toFixed(3)},aresample=44100,aformat=channel_layouts=stereo,afade=t=out:st=${Math.max(0, meme.seconds - 0.25).toFixed(3)}:d=0.25,volume=0.8,adelay=${ms}|${ms}[ms${m}]`,
      );
      memeSounds.push(`[ms${m}]`);
    } else if (meme.sound) {
      // A meme with no sound of its own pops up on the sound effect of its feeling (a short accent, under the voice).
      const sfx = input("-i", meme.sound.path);
      const ms = Math.round(meme.start * 1000);
      graph.push(
        `[${sfx}:a]atrim=duration=${Math.max(1.2, meme.seconds).toFixed(3)},aresample=44100,aformat=channel_layouts=stereo,afade=t=out:st=${Math.max(0, meme.seconds - 0.2).toFixed(3)}:d=0.2,volume=${meme.sound.volume},adelay=${ms}|${ms}[ms${m}]`,
      );
      memeSounds.push(`[ms${m}]`);
    }
  }

  // ---- the author's credit: a small rounded "cre: @name" badge tucked into the bottom-right corner, until the closing
  // screen (30/11/2026, the user: "add 'cre', right down in the corner a little off the edge, round the badge"). drawtext
  // can't round a box, so the badge is drawn once as a picture (`renderBadge`) and laid over the video.
  const author = plan.author?.trim().replace(/^@/, "");
  const badgeFont = closingFont();
  const badge =
    author && badgeFont
      ? await renderBadge(`cre: @${author}`, badgeFont, files.workDir)
      : null;
  if (badge) {
    const id = input(
      "-loop",
      "1",
      "-framerate",
      String(THREADS_VIDEO_FPS),
      "-t",
      plan.mainEnd.toFixed(3),
      "-i",
      badge.path,
    );
    graph.push(
      `[${last}][${id}:v]overlay=x=W-w-${BADGE_MARGIN_X}:y=H-h-${BADGE_MARGIN_Y}:eof_action=pass:format=rgb[v${++n}]`,
    );
    last = `v${n}`;
  }

  // ---- the closing screen
  if (settings.outro && plan.duration > plan.mainEnd) {
    const from = plan.mainEnd.toFixed(3);
    graph.push(
      `[${last}]drawbox=x=0:y=0:w=iw:h=ih:color=black@1:t=fill:enable='gte(t,${from})'[v${++n}]`,
    );
    last = `v${n}`;
    const font = closingFont();
    const name = settings.channel.trim().replace(/^@/, "");
    if (font && name) {
      const textFile = join(files.workDir, "outro.txt");
      await writeFile(textFile, `@${name}`, "utf8");
      graph.push(
        `[${last}]drawtext=fontfile='${inFilter(font)}':textfile='${inFilter(textFile)}':fontsize=84:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:enable='gte(t,${from})'[v${++n}]`,
      );
      last = `v${n}`;
    }
  }
  graph.push(`[${last}]scale=${TO_YUV},format=yuv420p[vout]`);

  // ---- the sound: each voice where it is read, the music under, everything evened out
  const voices: string[] = [...memeSounds];
  // The cards' pops: each file read once and split to every moment it plays.
  const byFile = new Map<string, typeof plan.sounds>();
  for (const sound of plan.sounds)
    byFile.set(sound.path, [...(byFile.get(sound.path) ?? []), sound]);
  let p = 0;
  for (const [path, sounds] of byFile) {
    const id = input("-i", path);
    const copies = sounds.map(() => `[pc${++p}]`);
    graph.push(
      `[${id}:a]aresample=44100,aformat=channel_layouts=stereo${sounds.length > 1 ? `,asplit=${sounds.length}` : ""}${copies.join("")}`,
    );
    sounds.forEach((sound, k) => {
      const ms = Math.round(sound.start * 1000);
      graph.push(
        `${copies[k]}${
          sound.seconds
            ? `atrim=duration=${sound.seconds.toFixed(3)},afade=t=out:st=${Math.max(0, sound.seconds - SOUND_FADE_SECONDS).toFixed(3)}:d=${SOUND_FADE_SECONDS},`
            : ""
        }volume=${sound.volume},adelay=${ms}|${ms}[pd${p - sounds.length + k + 1}]`,
      );
      voices.push(`[pd${p - sounds.length + k + 1}]`);
    });
  }
  let v = 0;
  /** The voice's parts, mixed into one track first. */
  const reads: string[] = [];
  for (const c of plan.cards) {
    for (const part of c.parts) {
      if (!part.audio) continue;
      const id = input("-i", part.audio);
      const label = `a${++v}`;
      const ms = Math.round(part.start * 1000);
      graph.push(
        `[${id}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${(settings.voiceVolume / 100).toFixed(2)},adelay=${ms}|${ms}[${label}]`,
      );
      reads.push(`[${label}]`);
    }
  }
  // The voice as one track.
  if (reads.length > 0) {
    graph.push(
      `${reads.join("")}amix=inputs=${reads.length}:normalize=0:duration=longest[vox]`,
    );
    voices.push("[vox]");
  }
  if (files.music) {
    // Every track sits at one level under the voice, however loud it was made (a quiet one at −24 LUFS was all but
    // silent with the fixed gain it had: 29/11/2026, measured −40 to −51 dB between the cards).
    // "fast" has a louder bed with a beat under the voice (sample 2: the gaps only ~3 dB under the speech).
    const bed = plan.style === "fast" ? THREADS_FAST.musicLufs : MUSIC_BED_LUFS;
    const musicGain = 10 ** ((bed - (await loudnessOf(files.music))) / 20);
    const id = input("-stream_loop", "-1", "-i", files.music);
    graph.push(
      `[${id}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${(musicGain * (settings.musicVolume / 100)).toFixed(4)},afade=t=in:st=0:d=1,atrim=duration=${total.toFixed(3)},afade=t=out:st=${Math.max(0, total - 1.5).toFixed(3)}:d=1.5[music]`,
    );
    voices.push("[music]");
  }
  if (voices.length > 0) {
    graph.push(
      `${voices.join("")}amix=inputs=${voices.length}:normalize=0:duration=longest,loudnorm=I=${LUFS}:TP=-1.5:LRA=7,atrim=duration=${total.toFixed(3)}[aout]`,
    );
  } else {
    graph.push(
      `anullsrc=r=44100:cl=stereo,atrim=duration=${total.toFixed(3)}[aout]`,
    );
  }

  args.push(
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-t",
    total.toFixed(3),
    // Kept sharp for the platform's own re-encode (30/11/2026: CRF 21 "veryfast" gave ~2.7 Mbit/s at 1080×1920, a
    // moving city backdrop looked soft): CRF 18 at "fast" is about twice the bits, for a slower build.
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    // Said in the file, so every player reads the colours as they were made (BT.709).
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_range",
    "tv",
    "-r",
    String(THREADS_VIDEO_FPS),
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    "-progress",
    "pipe:1",
    files.output,
  );
  return { args, graph: graph.join(";\n") };
}

/** Runs ffmpeg for a composition; `onProgress` gets how far it is, 0–1. */
export async function runComposition(
  comp: Composition,
  totalSeconds: number,
  onProgress: (share: number) => void,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", comp.args);
    let err = "";
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
        // `out_time_ms` is in microseconds too (a long-standing ffmpeg quirk).
        if (m) onProgress(Math.min(1, Number(m[1]) / 1e6 / totalSeconds));
      }
    });
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `ffmpeg không dựng được video: ${err.trim().slice(-600) || code}`,
            ),
          ),
    );
  });
}
