import { Router } from "express";
import type { RetentionReportsResponse, RetentionUploadRequest } from "../../../shared/retention.js";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { RetentionCsvError } from "./parse.js";
import { createReport, deleteReport, getReport, listReports, planDurationSec } from "./service.js";

const router = Router();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The video named in the query (`requireVideoAccess` checked it), or null. */
function queryVideo(videoId: unknown): string | null {
  return typeof videoId === "string" && videoId ? videoId : null;
}

/** GET /api/retention/reports?videoId= — the video's reports (newest first) and the last build's length. */
router.get("/reports", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = queryVideo(req.query.videoId);
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  res.json({ reports: listReports(videoId), planDurationSec: await planDurationSec(req.user!, videoId) } satisfies RetentionReportsResponse);
});

/** POST /api/retention/reports — reads a YouTube Studio retention CSV, diagnoses it and keeps the report. */
router.post("/reports", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<RetentionUploadRequest>;
  if (!body.videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    res.json(
      await createReport(req.user!, {
        videoId: body.videoId,
        fileName: typeof body.fileName === "string" ? body.fileName : "retention.csv",
        csv: typeof body.csv === "string" ? body.csv : "",
        ...(typeof body.durationSec === "number" ? { durationSec: body.durationSec } : {}),
      }),
    );
  } catch (err) {
    res.status(err instanceof RetentionCsvError ? 422 : 400).json({ error: errorMessage(err) });
  }
});

/** GET /api/retention/reports/:id?videoId= */
router.get("/reports/:id", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = queryVideo(req.query.videoId);
  const report = videoId ? getReport(videoId, req.params.id as string) : null;
  if (!report) {
    res.status(404).json({ error: "Không tìm thấy báo cáo này." });
    return;
  }
  res.json(report);
});

/** DELETE /api/retention/reports/:id?videoId= */
router.delete("/reports/:id", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = queryVideo(req.query.videoId);
  if (!videoId || !deleteReport(videoId, req.params.id as string)) {
    res.status(404).json({ error: "Không tìm thấy báo cáo này." });
    return;
  }
  res.json({ ok: true });
});

export default router;
