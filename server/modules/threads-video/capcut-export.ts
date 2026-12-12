import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  THREADS_VIDEO_FPS,
  THREADS_VIDEO_HEIGHT,
  THREADS_VIDEO_WIDTH,
  THREADS_FAST,
  type ThreadsBuildStatus,
  type ThreadsVideoSettings,
} from "../../../shared/threads-video.js";
import {
  IDENTITY_TRANSFORM,
  MIN_CLIP_MS,
  TIMELINE_VERSION,
  DEFAULT_SUBTITLE_STYLE,
  type AudioClip,
  type TextClip,
  type Timeline,
  type TimelineKeyframe,
  type TimelineMedia,
  type VisualClip,
} from "../../../shared/timeline.js";
import { dataDir } from "../../env.js";
import { draftFolderName } from "../../services/capcut/paths.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { writeCapcutDraft } from "../../services/capcut/writer.js";
import type { BuildPlan } from "./build-plan.js";
import { buildStatus, prepareBuild } from "./build-job.js";
import {
  BACKDROP_DIM,
  BACKDROP_TRIM_HEAD,
  BACKDROP_TRIM_TAIL,
  BADGE_MARGIN_X,
  BADGE_MARGIN_Y,
  CARD_IN_SECONDS,
  CARD_OUT_SECONDS,
  CARD_RISE_PX,
  MUSIC_BED_LUFS,
  SOUND_FADE_SECONDS,
  closingFont,
  loudnessOf,
  renderBadge,
  renderStage,
} from "./compose.js";
import { getPost } from "./repo.js";
import { getVideo } from "./video-repo.js";

/**
 * "Xuất sang CapCut" for a Threads video (30/11/2026): the same plan the MP4 build makes (`prepareBuild` — the memes
 * and sounds picked, every part read aloud, when everything happens), written as a CapCut project instead of an MP4,
 * so the video can be finished by hand there. The pictures are the build's own (each card stage drawn as the build
 * draws it: cut, names blurred, corners rounded; the credit badge), placed and timed the same; the sound keeps every
 * level and trim the build gives it. CapCut has no looping, so the backdrop and the music are laid end to end.
 */

export interface ThreadsCapcutResult {
  folderName: string;
  folderPath: string;
  durationMs: number;
  tracks: { video: number; audio: number; text: number };
}

const W = THREADS_VIDEO_WIDTH;
const H = THREADS_VIDEO_HEIGHT;
const ms = (seconds: number) => Math.round(seconds * 1000);
/** Pixels of the 1080×1920 picture to the timeline's units ((0, 0) the centre, ±1 the edges). */
const nx = (px: number) => (px / W) * 2 - 1;
const ny = (py: number) => (py / H) * 2 - 1;

/**
 * Video layers, bottom up. A "fast" thread's boxes are on screen together, one layer each (`cards` + the part's
 * number), so the layers above move up by the most boxes a card has.
 */
const layersFor = (cardLayers: number) => ({
  backdrop: 0,
  cards: 1,
  memes: 1 + cardLayers,
  badge: 2 + cardLayers,
  outro: 3 + cardLayers,
});

/** Writes a Threads video as a new CapCut project; the voice parts not read yet are read first (as a build does). */
export async function exportThreadsCapcut(
  userId: string,
  videoId: string,
): Promise<ThreadsCapcutResult> {
  const video = getVideo(userId, videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  if (buildStatus(videoId).running)
    throw new Error("Video đang dựng: chờ dựng xong rồi xuất sang CapCut.");
  // A status nobody watches: the preparation reports into it as the build's does.
  const status: ThreadsBuildStatus = { running: true, done: 0, total: 0 };
  const { plan, background, music } = await prepareBuild(userId, video, status);
  const work = join(dataDir(), "cache", "threads-capcut", randomUUID());
  await mkdir(work, { recursive: true });
  try {
    const author =
      video.cards.find((c) => c.kind === "post")?.username ??
      getPost(userId, video.postId)?.username ??
      "threads";
    const timeline = await timelineOf(plan, video.settings, {
      videoId,
      name: `Threads ${author}`,
      background,
      music,
      workDir: work,
    });
    // The writer copies every file into the project, so the work folder can go afterwards.
    return await writeCapcutDraft(timeline, {
      folderName: draftFolderName(timeline.name),
    });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The plan as a renderer-neutral timeline (`shared/timeline.ts`), with the pictures it needs drawn into `workDir`. */
async function timelineOf(
  plan: BuildPlan,
  settings: ThreadsVideoSettings,
  files: {
    videoId: string;
    name: string;
    background: string | null;
    music: string | null;
    workDir: string;
  },
): Promise<Timeline> {
  const total = ms(plan.duration);
  const fast = plan.style === "fast";
  const LAYER = layersFor(
    fast ? Math.max(1, ...plan.cards.map((c) => c.stages.length)) : 1,
  );
  const media: TimelineMedia[] = [];
  const mediaIds = new Map<string, string>();
  const probes = new Map<string, Awaited<ReturnType<typeof probeMedia>>>();
  const probe = async (path: string) => {
    let known = probes.get(path);
    if (!known) {
      known = await probeMedia(path);
      probes.set(path, known);
    }
    return known;
  };
  /** One media entry per file and kind (its size and length probed once). */
  const mediaOf = async (
    path: string,
    kind: TimelineMedia["kind"],
    extra: Partial<TimelineMedia> = {},
  ): Promise<{
    id: string;
    width: number;
    height: number;
    durationMs: number;
  }> => {
    const key = `${kind}:${path}`;
    const info = await probe(path);
    let id = mediaIds.get(key);
    if (!id) {
      id = `m${media.length + 1}`;
      mediaIds.set(key, id);
      media.push({
        id,
        kind,
        path,
        ...(info.width ? { width: info.width } : {}),
        ...(info.height ? { height: info.height } : {}),
        ...(info.durationMs ? { durationMs: info.durationMs } : {}),
        ...extra,
      });
    }
    return {
      id,
      width: info.width ?? 0,
      height: info.height ?? 0,
      durationMs: info.durationMs ?? 0,
    };
  };
  const visual: VisualClip[] = [];
  const audio: AudioClip[] = [];
  const texts: TextClip[] = [];
  let clipNo = 0;
  const clipId = (what: string) => `${what}${++clipNo}`;

  /**
   * A video clip from `startMs` for `durationMs`, laid end to end from `fromMs` of the source as often as it takes
   * (CapCut does not loop a clip): the ffmpeg build plays it with -stream_loop.
   */
  const repeated = (
    durationMs: number,
    sourceMs: number,
    fromMs: number,
    startMs: number,
    make: (part: {
      startMs: number;
      durationMs: number;
      sourceStartMs: number;
    }) => void,
  ) => {
    const piece = Math.max(MIN_CLIP_MS, sourceMs - fromMs);
    for (let at = 0; at < durationMs; at += piece) {
      const length = Math.min(piece, durationMs - at);
      if (length < MIN_CLIP_MS) break;
      make({
        startMs: startMs + at,
        durationMs: length,
        sourceStartMs: fromMs,
      });
    }
  };

  // ---- the backdrop: the clip without its first and last seconds, end to end, dimmed (the build's `eq`)
  if (files.background) {
    const bg = await mediaOf(files.background, "video");
    const keep =
      bg.durationMs - (BACKDROP_TRIM_HEAD + BACKDROP_TRIM_TAIL) * 1000;
    const from = keep >= 8000 ? BACKDROP_TRIM_HEAD * 1000 : 0;
    const usable = keep >= 8000 ? from + keep : bg.durationMs;
    repeated(total, usable, from, 0, (part) => {
      visual.push({
        id: clipId("bg"),
        mediaId: bg.id,
        role: "background",
        ...part,
        layer: LAYER.backdrop,
        fit: "cover",
        transform: { ...IDENTITY_TRANSFORM },
        volume: 0,
        // "fast" keeps the backdrop as it is (the build does not dim it).
        ...(fast
          ? {}
          : {
              keyframes: [
                { atMs: 0, brightness: -BACKDROP_DIM, saturation: 0.1 },
                {
                  atMs: part.durationMs,
                  brightness: -BACKDROP_DIM,
                  saturation: 0.1,
                },
              ],
            }),
      });
    });
  } else {
    // A plain dark backdrop, as the build's.
    const plain = await solidPicture("#16161d", files.workDir, "plain.png");
    const bg = await mediaOf(plain, "image");
    visual.push({
      id: clipId("bg"),
      mediaId: bg.id,
      role: "background",
      startMs: 0,
      durationMs: total,
      layer: LAYER.backdrop,
      fit: "cover",
      transform: { ...IDENTITY_TRANSFORM },
    });
  }

  // ---- the cards: each stage as the build draws it, at its own pixel size, where the card sits; a card fades in
  // rising CARD_RISE_PX into place and fades out as it leaves.
  const radius = Math.max(0, Math.min(80, settings.cardRadius));
  let stageNo = 0;
  for (const c of plan.cards) {
    for (const [k, stage] of c.stages.entries()) {
      const file = join(files.workDir, `stage-${++stageNo}.png`);
      await renderStage(stage, c.box.width, radius, file);
      const pic = await mediaOf(file, "image", { hasAlpha: true });
      const startMs = ms(stage.start);
      const durationMs = Math.max(MIN_CLIP_MS, ms(stage.end) - startMs);
      const height =
        pic.height ||
        Math.round(
          ((stage.cropHeight - (stage.cropTop ?? 0)) * c.box.width) /
            stage.imageWidth,
        );
      // A "fast" thread's box sits under the ones before it (`offsetY`).
      const top = c.box.y + (stage.offsetY ?? 0);
      const x = nx(c.box.x + c.box.width / 2);
      const y = ny(top + height / 2);
      const keyframes: TimelineKeyframe[] = [];
      const inMs = ms(CARD_IN_SECONDS);
      const outMs = ms(CARD_OUT_SECONDS);
      // "fast" cuts cards in and out: no fade, no rise.
      if (!fast && k === 0 && durationMs > inMs) {
        keyframes.push(
          { atMs: 0, opacity: 0, y: ny(top + CARD_RISE_PX + height / 2) },
          { atMs: inMs, opacity: 1, y, easing: "cubicOut" },
        );
      }
      if (!fast && k === c.stages.length - 1 && durationMs > inMs + outMs) {
        keyframes.push(
          { atMs: durationMs - outMs, opacity: 1 },
          { atMs: durationMs, opacity: 0 },
        );
      }
      visual.push({
        id: clipId("card"),
        mediaId: pic.id,
        role: "cutout",
        startMs,
        durationMs,
        layer: LAYER.cards + (fast ? k : 0),
        fit: "none",
        transform: { ...IDENTITY_TRANSFORM, x, y },
        ...(keyframes.length ? { keyframes } : {}),
      });
    }
  }

  // ---- the memes: fitted into their area off the card (centred at its top, on its bottom edge, or in a corner),
  // fading in; a clip with its own sound plays it, a silent one gets the sound of its feeling.
  for (const meme of plan.memes) {
    const src = await mediaOf(meme.image, meme.video ? "video" : "image", {
      ...(meme.video ? {} : { hasAlpha: true }),
    });
    if (!src.width || !src.height) continue;
    const { left, top, width, height, alignBottom, corner } = meme.area;
    const fitScale = Math.min(width / src.width, height / src.height);
    const shownW = src.width * fitScale;
    const shownH = src.height * fitScale;
    // A picture is laid at its own pixel size at scale 1 (shrunk to fit the canvas when bigger); a clip at its own.
    const base = meme.video
      ? 1
      : Math.min(1, Math.min(W / src.width, H / src.height));
    const scale = fitScale / base;
    const px = corner ? left + width - shownW : left + (width - shownW) / 2;
    const py = alignBottom ? top + height - shownH : top;
    const transform = {
      ...IDENTITY_TRANSFORM,
      x: nx(px + shownW / 2),
      y: ny(py + shownH / 2),
      scale,
    };
    const startMs = ms(meme.start);
    const durationMs = Math.max(MIN_CLIP_MS, ms(meme.seconds));
    const fade: TimelineKeyframe[] =
      !fast && durationMs > 300
        ? [
            { atMs: 0, opacity: 0 },
            { atMs: 300, opacity: 1 },
          ]
        : [];
    const place = (part: {
      startMs: number;
      durationMs: number;
      sourceStartMs?: number;
    }) =>
      visual.push({
        id: clipId("meme"),
        mediaId: src.id,
        role: "cutout",
        ...part,
        layer: LAYER.memes,
        fit: "none",
        transform,
        ...(meme.video ? { volume: meme.audio ? 0.8 : 0 } : {}),
        ...(part.startMs === startMs && fade.length ? { keyframes: fade } : {}),
      });
    if (meme.video && src.durationMs)
      repeated(durationMs, src.durationMs, 0, startMs, place);
    else place({ startMs, durationMs });
    if (!meme.audio && meme.sound) {
      const sfx = await mediaOf(meme.sound.path, "audio");
      const length = Math.min(
        sfx.durationMs,
        ms(Math.max(1.2, meme.seconds)),
        total - startMs,
      );
      if (length >= MIN_CLIP_MS)
        audio.push({
          id: clipId("memesfx"),
          mediaId: sfx.id,
          role: "sfx",
          startMs,
          durationMs: length,
          sourceStartMs: 0,
          volume: meme.sound.volume,
          fadeOutMs: Math.min(200, length),
        });
    }
  }

  // ---- the author's credit badge, bottom-right, until the closing screen
  const author = plan.author?.trim().replace(/^@/, "");
  const font = closingFont();
  const badge =
    author && font
      ? await renderBadge(`cre: @${author}`, font, files.workDir)
      : null;
  if (badge) {
    const pic = await mediaOf(badge.path, "image", { hasAlpha: true });
    if (pic.width && pic.height)
      visual.push({
        id: clipId("badge"),
        mediaId: pic.id,
        role: "cutout",
        startMs: 0,
        durationMs: ms(plan.mainEnd),
        layer: LAYER.badge,
        fit: "none",
        transform: {
          ...IDENTITY_TRANSFORM,
          x: nx(W - BADGE_MARGIN_X - pic.width / 2),
          y: ny(H - BADGE_MARGIN_Y - pic.height / 2),
        },
      });
  }

  // ---- the closing screen: black, the channel's name in the middle
  if (settings.outro && plan.duration > plan.mainEnd) {
    const black = await solidPicture("#000000", files.workDir, "black.png");
    const pic = await mediaOf(black, "image");
    const startMs = ms(plan.mainEnd);
    visual.push({
      id: clipId("outro"),
      mediaId: pic.id,
      role: "cutout",
      startMs,
      durationMs: total - startMs,
      layer: LAYER.outro,
      fit: "cover",
      transform: { ...IDENTITY_TRANSFORM },
    });
    const name = settings.channel.trim().replace(/^@/, "");
    if (name)
      texts.push({
        id: clipId("text"),
        startMs,
        durationMs: total - startMs,
        text: `@${name}`,
        transform: { ...IDENTITY_TRANSFORM },
        // The build's 84 px on the 1920 px picture.
        style: { size: 84 / H, bold: true, color: "#ffffff" },
        maxWidth: 0.9,
      });
  }

  // ---- the voice: each part where it is read, at the video's voice level
  for (const c of plan.cards) {
    for (const part of c.parts) {
      if (!part.audio) continue;
      const take = await mediaOf(part.audio, "audio");
      const durationMs = Math.min(take.durationMs, ms(part.seconds));
      if (durationMs < MIN_CLIP_MS) continue;
      audio.push({
        id: clipId("voice"),
        mediaId: take.id,
        role: "voice",
        startMs: ms(part.start),
        durationMs,
        sourceStartMs: 0,
        volume: settings.voiceVolume / 100,
      });
    }
  }

  // ---- the pops and the cards' sound effects, cut and faded where the build cuts them
  for (const sound of plan.sounds) {
    const sfx = await mediaOf(sound.path, "audio");
    const startMs = ms(sound.start);
    const durationMs = Math.min(
      sfx.durationMs,
      sound.seconds ? ms(sound.seconds) : sfx.durationMs,
      total - startMs,
    );
    if (durationMs < MIN_CLIP_MS) continue;
    audio.push({
      id: clipId("sfx"),
      mediaId: sfx.id,
      role: "sfx",
      startMs,
      durationMs,
      sourceStartMs: 0,
      volume: sound.volume,
      ...(sound.seconds
        ? { fadeOutMs: Math.min(ms(SOUND_FADE_SECONDS), durationMs) }
        : {}),
    });
  }

  // ---- the music: levelled to the bed's loudness, end to end over the whole video, faded in and out
  if (files.music) {
    const track = await mediaOf(files.music, "audio");
    const gain =
      10 **
        (((fast ? THREADS_FAST.musicLufs : MUSIC_BED_LUFS) -
          (await loudnessOf(files.music))) /
          20) *
      (settings.musicVolume / 100);
    const parts: AudioClip[] = [];
    for (
      let at = 0;
      at < total && track.durationMs >= MIN_CLIP_MS;
      at += track.durationMs
    ) {
      const durationMs = Math.min(track.durationMs, total - at);
      if (durationMs < MIN_CLIP_MS) break;
      parts.push({
        id: clipId("music"),
        mediaId: track.id,
        role: "music",
        startMs: at,
        durationMs,
        sourceStartMs: 0,
        volume: gain,
      });
    }
    if (parts.length) {
      parts[0]!.fadeInMs = Math.min(1000, parts[0]!.durationMs);
      const last = parts[parts.length - 1]!;
      last.fadeOutMs = Math.min(1500, last.durationMs);
      audio.push(...parts);
    }
  }

  return {
    version: TIMELINE_VERSION,
    videoId: files.videoId,
    name: files.name,
    canvas: { ratio: "9:16", width: W, height: H, fps: THREADS_VIDEO_FPS },
    durationMs: total,
    media,
    visual,
    audio,
    subtitles: [],
    subtitleStyle: DEFAULT_SUBTITLE_STYLE,
    ...(texts.length ? { texts } : {}),
  };
}

/** A 1080×1920 picture of one colour (the plain backdrop, the closing screen). */
function solidPicture(
  color: string,
  dir: string,
  name: string,
): Promise<string> {
  const out = join(dir, name);
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color.replace("#", "0x")}:s=${W}x${H}`,
      "-frames:v",
      "1",
      out,
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(
            new Error(`ffmpeg không tạo được ảnh nền: ${err.trim() || code}`),
          ),
    );
  });
}
