import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { LibraryAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { saveFile } from "../../services/storage/files.js";
import { MUSIC_TAG } from "./folders.js";
import { createLibraryAsset, getLibraryAsset } from "./repo.js";

/**
 * Background music taken from a video (4/12/2026, the user: "Threads and CapCut share one background-music library; a
 * YouTube link or an uploaded video becomes background music — the music only, the video is not kept"). The sound is
 * pulled out (yt-dlp for a link: audio only; ffmpeg for an upload), made an MP3 and put in the library's "Nhạc nền"
 * folder (`nhac-nen`); the video and every temporary file are deleted at once. The user answers for having the right
 * to use the music.
 */

export class MusicExtractError extends Error {}

/** Longest video taken (a whole album or a stream is not a background track). */
const MAX_SECONDS = 30 * 60;

/** Temporary files of one extraction: under data/, removed when it ends. */
export function extractWorkDir(): string {
  const dir = join(dataDir(), "cache", "music-extract", randomUUID());
  mkdirSync(dir, { recursive: true });
  return dir;
}

function run(
  bin: string,
  args: string[],
): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true });
    } catch {
      resolve({ code: -1, out, err: `${bin} not found` });
      return;
    }
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", () =>
      resolve({ code: -1, out, err: `${bin} not found` }),
    );
    child.on("close", (code) => resolve({ code: code ?? 1, out, err }));
  });
}

/** The sound of a media file as an MP3 (no picture), or why not. */
async function toMp3(input: string, output: string): Promise<void> {
  const res = await run("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    input,
    "-vn",
    "-map",
    "0:a:0",
    "-c:a",
    "libmp3lame",
    "-q:a",
    "2",
    output,
  ]);
  if (res.code !== 0)
    throw new MusicExtractError(
      /matches no streams|does not contain any stream/i.test(res.err)
        ? "Video này không có tiếng."
        : `Không tách được tiếng: ${res.err.trim().split("\n").pop() ?? "ffmpeg lỗi"}`,
    );
}

/** How long a media file plays (seconds), from ffmpeg's own log; null when it can't tell. */
async function durationOf(file: string): Promise<number | null> {
  const res = await run("ffmpeg", ["-hide_banner", "-i", file]);
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(res.err);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

function keep(
  userId: string,
  mp3: string,
  name: string,
  description: string,
  extra: { tags?: string[]; sourcePackId?: string } = {},
): Promise<LibraryAsset> {
  const clean =
    name
      .replace(/[<>:"/\\|?*]+/g, " ")
      .trim()
      .slice(0, 120) || "Nhạc nền";
  return saveFile(
    userId,
    "asset",
    readFileSync(mp3),
    `${clean}.mp3`,
    "audio/mpeg",
  ).then((stored) => {
    const id = createLibraryAsset(userId, {
      fileId: stored.id,
      mediaType: "audio",
      name: clean,
      tags: [MUSIC_TAG, ...(extra.tags ?? ["tach-tu-video"])],
      description,
      ...(extra.sourcePackId ? { sourcePackId: extra.sourcePackId } : {}),
    });
    return getLibraryAsset(userId, false, id)!;
  });
}

/** A link's music (YouTube or another site yt-dlp reads): only the sound is downloaded. */
export async function musicFromLink(
  userId: string,
  link: string,
): Promise<LibraryAsset> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new MusicExtractError("Link không hợp lệ.");
  }
  if (!/^https?:$/.test(url.protocol))
    throw new MusicExtractError("Link không hợp lệ.");
  const dir = extractWorkDir();
  try {
    const res = await run("yt-dlp", [
      "--no-playlist",
      "--no-progress",
      "-f",
      "bestaudio/best",
      "--match-filter",
      `duration <= ${MAX_SECONDS}`,
      "-o",
      join(dir, "source.%(ext)s"),
      "--print",
      "title",
      "--no-simulate",
      url.toString(),
    ]);
    if (res.code === -1)
      throw new MusicExtractError("Máy chưa có yt-dlp để tải từ link.");
    const source = readdirSync(dir).find((f) => f.startsWith("source."));
    if (!source) {
      if (/does not pass filter|duration/i.test(res.out + res.err))
        throw new MusicExtractError(
          `Video dài quá ${MAX_SECONDS / 60} phút — chọn một bài nhạc thôi.`,
        );
      throw new MusicExtractError(
        `Không tải được tiếng từ link: ${res.err.trim().split("\n").pop() ?? "yt-dlp lỗi"}`,
      );
    }
    const mp3 = join(dir, "music.mp3");
    await toMp3(join(dir, source), mp3);
    const title = res.out.trim().split("\n")[0]?.trim() || "Nhạc nền";
    return await keep(
      userId,
      mp3,
      title,
      `Nhạc tách từ ${url.toString()}. Chỉ dùng khi có quyền dùng bản nhạc này.`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** An uploaded video's music: the sound kept, the video deleted (it was only ever a temporary file). */
export async function musicFromVideo(
  userId: string,
  videoPath: string,
  fileName: string,
): Promise<LibraryAsset> {
  const dir = extractWorkDir();
  try {
    const seconds = await durationOf(videoPath);
    if (seconds !== null && seconds > MAX_SECONDS)
      throw new MusicExtractError(
        `Video dài quá ${MAX_SECONDS / 60} phút — cắt lấy đoạn nhạc thôi.`,
      );
    const mp3 = join(dir, "music.mp3");
    await toMp3(videoPath, mp3);
    return await keep(
      userId,
      mp3,
      fileName.replace(/\.[^.]+$/, ""),
      `Nhạc tách từ video tải lên "${fileName}" (video không lưu lại).`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(videoPath, { force: true });
  }
}

/**
 * A sound file already on this machine (a CapCut template's song) made an MP3 in "Nhạc nền", with its own tags instead
 * of `tach-tu-video` and the source it came from (`sourcePackId`, so it is put in once).
 */
export async function musicFromFile(
  userId: string,
  file: string,
  name: string,
  description: string,
  extra: { tags: string[]; sourcePackId: string },
): Promise<LibraryAsset> {
  const dir = extractWorkDir();
  try {
    const mp3 = join(dir, "music.mp3");
    await toMp3(file, mp3);
    return await keep(userId, mp3, name, description, extra);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
