import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { Router } from "express";
import { dataDir } from "../env.js";
import { requireAuth } from "../middleware/require-auth.js";
import { waveformOf } from "../modules/capcut-templates/timeline-media.js";
import { getFileForUser } from "../services/storage/files.js";

const router = Router();

/** How wide (pixels) a video's poster is made: enough for a tile or a timeline thumb. */
const POSTER_PX = 360;

/** Poster files being made now, so two asks for one wait for the same ffmpeg. */
const making = new Map<string, Promise<boolean>>();

/** Makes (once, kept in the cache) a JPEG of a video's frame at half a second. */
function makePoster(input: string, out: string): Promise<boolean> {
  const running = making.get(out);
  if (running) return running;
  mkdirSync(dirname(out), { recursive: true });
  const job = new Promise<boolean>((resolve) => {
    const child = spawn("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      "0.5",
      "-i",
      input,
      "-frames:v",
      "1",
      "-vf",
      `scale=${POSTER_PX}:-2`,
      "-q:v",
      "5",
      out,
    ]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0 && existsSync(out)));
  }).finally(() => making.delete(out));
  making.set(out, job);
  return job;
}

/**
 * GET /:id/poster — a still of a video file (a picture file answers itself). Tiles and thumbs show this instead of a
 * <video>: every <video> holds one of the browser's 6 connections to the server, and a page with many of them left the
 * clip that had to play waiting forever (2/12/2026: the phone preview played black).
 */
router.get("/:id/poster", requireAuth, async (req, res) => {
  const file = getFileForUser(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  if (!file) {
    res.status(404).json({ error: "Không tìm thấy file." });
    return;
  }
  if (!file.mime.startsWith("video/")) {
    res.setHeader("Content-Type", file.mime);
    res.sendFile(file.absolutePath);
    return;
  }
  const out = join(dataDir(), "cache", "posters", `${file.id}.jpg`);
  if (!existsSync(out) && !(await makePoster(file.absolutePath, out))) {
    res.status(500).json({ error: "Không lấy được ảnh từ video." });
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(out);
});

/** Bars a sound's waveform is asked in (`?bars=`), at most. */
const MAX_BARS = 1200;

/**
 * GET /:id/waveform?bars=96 — a sound's (or a video's sound's) waveform as `bars` peaks 0–1, for the music rows
 * (8/12/2026, the user: "the music items should show their sound waves"). Measured once with ffmpeg (1200 peaks, kept in
 * `cache/waveforms/<file id>/`), cut down to the bars asked — each the loudest of its share.
 */
router.get("/:id/waveform", requireAuth, async (req, res) => {
  const file = getFileForUser(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  if (!file || !/^(audio|video)\//.test(file.mime)) {
    res.status(404).json({ error: "Không tìm thấy file âm thanh." });
    return;
  }
  const asked = Number(req.query.bars);
  const bars = Number.isFinite(asked)
    ? Math.max(8, Math.min(MAX_BARS, Math.round(asked)))
    : 96;
  const dir = join(dataDir(), "cache", "waveforms", file.id);
  mkdirSync(dir, { recursive: true });
  const peaks = await waveformOf(dir, file.absolutePath);
  const out: number[] = [];
  if (peaks.length)
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((i * peaks.length) / bars);
      const to = Math.max(
        from + 1,
        Math.floor(((i + 1) * peaks.length) / bars),
      );
      out.push(Math.max(...peaks.slice(from, to)));
    }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.json(out);
});

router.get("/:id", requireAuth, (req, res) => {
  const file = getFileForUser(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  if (!file) {
    res.status(404).json({ error: "Không tìm thấy file." });
    return;
  }
  res.setHeader("Content-Type", file.mime);
  // `?download=<name>` saves the file under that name (path and control characters dropped) instead of showing it.
  const asked =
    typeof req.query.download === "string"
      ? req.query.download.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim()
      : "";
  res.setHeader(
    "Content-Disposition",
    asked
      ? `attachment; filename*=UTF-8''${encodeURIComponent(asked.slice(0, 120))}`
      : `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
  );
  res.sendFile(file.absolutePath);
});

export default router;
