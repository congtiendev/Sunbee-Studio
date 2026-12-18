import { CHARACTER_STYLES } from "../../../shared/puppet.js";
import { Router } from "express";
import multer from "multer";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { taskContextFor } from "../../services/ai/task.js";
import { saveFile } from "../../services/storage/files.js";
import type {
  FetchTranscriptRequest,
  AssetSourceSwapRequest,
  RealBackgroundsApplyRequest,
  ScriptAnalyzeRequest,
  ScriptApproveRequest,
  ScriptNarrationRequest,
  ScriptFromDocumentRequest,
  ScriptFromIdeaRequest,
  ScriptFromTemplateRequest,
  ScriptSaveTextRequest,
  ScriptPlanSharedRequest,
  ScriptPlanShotsRequest,
  ScriptPlanAmbienceRequest,
  ScriptCaptionRequest,
  ScriptPackageRequest,
} from "../../../shared/types.js";
import {
  deleteScriptAnalysis,
  getScriptAnalysisById,
  listAnalyzedSummaries,
  listScriptAnalysesLight,
  listVersionsForVideo,
  saveScriptVersion,
  updateDraftScriptText,
} from "./repo.js";
import { analyzeScriptForUser, approveScriptVersion, extractNarrationForVersion } from "./service.js";
import { liveAnalysisOf, liveWritingOf, withLiveAnalysis, withLiveWriting } from "../../services/live-writing.js";
import { planEditForVideo } from "./plan-edit-service.js";
import { captionsFor, captionVideo, getCaption } from "./caption-service.js";
import { getPackaging, packageVideo } from "./packaging-service.js";
import { applyRealBackgroundsForVideo, swapAssetSourceForVideo } from "./real-backgrounds-service.js";
import { planSharedForVersion, planShotsForRange } from "./shot-plan-service.js";
import { planAmbienceForScenes } from "./ambience-service.js";
import { writeScriptFromDocuments } from "./sources/document.js";
import { writeScriptFromIdea } from "./sources/idea.js";
import { fetchScriptFromLink } from "./sources/link.js";
import { writeScriptFromTemplate } from "./sources/template.js";
import { MAX_UPLOAD_BYTES, transcribeVideoFile } from "./sources/upload.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const MAX_ROSTER_IMAGE_BYTES = 10 * 1024 * 1024;
const uploadRosterImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ROSTER_IMAGE_BYTES },
});

/** A character or object roster entry's reference photo — just a file store write; the fileId is saved into `characterRoster`/`objectRoster` via /approve or /save-text like any other hand edit. */
router.post(
  "/reference-image",
  requireAuth,
  (req, res, next) => {
    uploadRosterImage.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({ error: errorMessage(err) });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Chưa chọn ảnh." });
      return;
    }
    if (!req.file.mimetype.startsWith("image/")) {
      res.status(400).json({ error: "Chỉ nhận file ảnh." });
      return;
    }
    const stored = await saveFile(
      req.user!.id,
      "character-reference",
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
    );
    res.json({ fileId: stored.id });
  },
);

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

router.post("/fetch-transcript", requireAuth, requireVideoAccess, async (req, res) => {
  try {
    const body = req.body as FetchTranscriptRequest;
    const { scriptText, frames, origin, noSpeechDetected } =
      await fetchScriptFromLink(body.url, taskContextFor(req.user!.id), {
        useAi: body.useAi ?? true,
        provider: body.provider,
        model: body.model,
        effort: body.effort,
        language: body.language,
      });
    const version = saveScriptVersion(
      req.user!.id,
      "youtube",
      body.url,
      scriptText,
      frames,
      "draft",
      undefined,
      body.videoId,
      // "captions" means the raw captions were kept as-is — no AI call made.
      origin === "captions"
        ? {}
        : { provider: body.provider, model: body.model, language: body.language },
    );
    res.json({
      scriptText,
      frames,
      versionId: version.id,
      origin,
      noSpeechDetected,
      aiDescribed: origin === "framesDescribed",
    });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post(
  "/transcribe-upload",
  requireAuth,
  (req, res, next) => {
    upload.single("video")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          error: `File video quá lớn. Giới hạn ${MAX_UPLOAD_BYTES / 1024 / 1024}MB.`,
        });
        return;
      }
      if (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : "Tải file video thất bại.",
        });
        return;
      }
      next();
    });
  },
  // After multer: only now is the multipart `videoId` in req.body.
  requireVideoAccess,
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "Chưa chọn file video." });
        return;
      }
      const body = req.body as {
        videoId?: string;
        provider?: "openai" | "claude";
        model?: string;
        effort?: "low" | "medium" | "high";
        language?: "vi" | "en";
      };
      const { scriptText, frames, noSpeechDetected, aiDescribed } =
        await transcribeVideoFile(
          req.file.buffer,
          req.file.originalname,
          taskContextFor(req.user!.id),
          {
            describeProvider: body.provider,
            describeModel: body.model,
            describeEffort: body.effort,
            language: body.language,
          },
        );
      const version = saveScriptVersion(
        req.user!.id,
        "import",
        req.file.originalname,
        scriptText,
        frames,
        "draft",
        undefined,
        body.videoId,
        { provider: body.provider, model: body.model, language: body.language },
      );
      res.json({
        scriptText,
        frames,
        versionId: version.id,
        noSpeechDetected,
        aiDescribed,
      });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** Source "document": AI writes the script from reference documents; saved as a draft. */
router.post("/from-document", requireAuth, requireVideoAccess, async (req, res) => {
  try {
    const body = req.body as ScriptFromDocumentRequest;
    const { scriptText, documentTitles } = await withLiveWriting(
      req.user!.id,
      body.videoId,
      () => writeScriptFromDocuments(req.user!, body),
    );
    const version = saveScriptVersion(
      req.user!.id,
      "document",
      documentTitles.join(", "),
      scriptText,
      [],
      "draft",
      undefined,
      body.videoId,
      {
        styleTemplateId: body.styleTemplateId,
        provider: body.provider ?? "claude",
        model: body.model,
        language: body.language ?? "vi",
      },
    );
    res.json({ scriptText, frames: [], versionId: version.id });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** The script being written for a video right now, as far as the AI has got (polled by the page while it writes). */
router.get("/live", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : undefined;
  res.json(liveWritingOf(req.user!.id, videoId));
});

/** The analysis of a video's script into scenes under way right now, scene by scene (polled by the page). */
router.get("/analysis-live", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : undefined;
  res.json(liveAnalysisOf(req.user!.id, videoId));
});

/** Source "idea": AI writes the script straight from a short idea; saved as a draft. */
router.post("/from-idea", requireAuth, requireVideoAccess, async (req, res) => {
  try {
    const body = req.body as ScriptFromIdeaRequest;
    const { scriptText } = await withLiveWriting(
      req.user!.id,
      body.videoId,
      () => writeScriptFromIdea(req.user!, body),
    );
    const version = saveScriptVersion(
      req.user!.id,
      "idea",
      body.idea,
      scriptText,
      [],
      "draft",
      undefined,
      body.videoId,
      {
        styleTemplateId: body.styleTemplateId,
        provider: body.provider ?? "claude",
        model: body.model,
        language: body.language ?? "vi",
      },
    );
    res.json({ scriptText, frames: [], versionId: version.id });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Source "template": new script + scenes modelled on an analyzed version; saved as analyzed. */
router.post("/from-template", requireAuth, requireVideoAccess, async (req, res) => {
  try {
    const body = req.body as ScriptFromTemplateRequest;
    res.json(
      await withLiveWriting(req.user!.id, body.videoId, () =>
        writeScriptFromTemplate(req.user!, body),
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post("/analyze", requireAuth, requireVideoAccess, async (req, res) => {
  try {
    res.json(
      await withLiveAnalysis(
        req.user!.id,
        (req.body as ScriptAnalyzeRequest).videoId,
        () => analyzeScriptForUser(req.user!, req.body as ScriptAnalyzeRequest),
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Plans the edit of the video's working analysis (place, bed, voice direction per scene; transition and
 * sounds per shot) — written into its scenes; pictures untouched. Runs on its own after an analysis; this
 * re-runs it (or plans an analysis made before the pass existed).
 */
router.post("/plan-edit", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, versionId } = req.body as { videoId?: string; versionId?: string };
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    res.json(await planEditForVideo(req.user!, videoId, versionId));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Plans the shots and pictures of a few scenes (and then their edit plan) — the prompt step calls this, a
 * batch at a time, before writing the prompts. The first call also reads the whole breakdown once for the
 * pictures it can share. Saved into the same version.
 */
/** Makes the shared pictures + setting details of a breakdown first, so the prompt step plans all its ranges at once. */
router.post("/plan-shared", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<ScriptPlanSharedRequest>;
  if (!body.videoId || !body.versionId) {
    res.status(400).json({ error: "Thiếu video hoặc phiên bản." });
    return;
  }
  try {
    await planSharedForVersion(req.user!, {
      videoId: body.videoId,
      versionId: body.versionId,
      ...(body.rebuild === true ? { rebuild: true } : {}),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post("/plan-shots", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<ScriptPlanShotsRequest>;
  if (!body.videoId || !body.versionId || typeof body.fromScene !== "number" || typeof body.toScene !== "number") {
    res.status(400).json({ error: "Thiếu video, phiên bản hoặc khoảng cảnh." });
    return;
  }
  try {
    res.json(
      await planShotsForRange(req.user!, {
        videoId: body.videoId,
        versionId: body.versionId,
        fromScene: body.fromScene,
        toScene: body.toScene,
        ...(body.fresh === true ? { fresh: true } : {}),
        ...(body.rebuildShared === true ? { rebuildShared: true } : {}),
        ...(body.lightModel === true ? { lightModel: true } : {}),
        ...(body.characterStyle && CHARACTER_STYLES.includes(body.characterStyle) ? { characterStyle: body.characterStyle } : {}),
      }),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Gives the backgrounds of a range of scenes their ambient sprites (the things in them that move in life), without
 * planning the shots again. Answers `{ version, added }`.
 */
router.post("/plan-ambience", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<ScriptPlanAmbienceRequest>;
  if (!body.videoId || !body.versionId || typeof body.fromScene !== "number" || typeof body.toScene !== "number") {
    res.status(400).json({ error: "Thiếu video, phiên bản hoặc khoảng cảnh." });
    return;
  }
  try {
    const from = body.fromScene;
    const to = body.toScene;
    const version = getScriptAnalysisById(req.user!.id, req.user!.role === "admin", body.versionId);
    const indices = (version?.scenes ?? []).map((s) => s.index).filter((i) => i >= from && i <= to);
    const out = await planAmbienceForScenes(req.user!, body.videoId, body.versionId, indices);
    res.json({ version: out.version, added: out.added });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Applies the video's "nền ảnh thật" switch (already saved with PATCH /api/videos/:id) to the scenes planned so far:
 * on — places chosen, their wide/medium backgrounds become real photos; off — every background is drawn again.
 */
router.post("/apply-real-backgrounds", requireAuth, requireVideoAccess, (req, res) => {
  const body = req.body as Partial<RealBackgroundsApplyRequest>;
  if (!body.videoId || !body.versionId) {
    res.status(400).json({ error: "Thiếu video hoặc phiên bản." });
    return;
  }
  try {
    res.json(applyRealBackgroundsForVideo(req.user!, { videoId: body.videoId, versionId: body.versionId }));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** One picture made a real photo or an AI-made picture by hand, and pinned so (the swap button of the Assets step). */
router.post("/swap-asset-source", requireAuth, requireVideoAccess, (req, res) => {
  const body = req.body as Partial<AssetSourceSwapRequest>;
  if (!body.videoId || !body.versionId || !body.assetId || (body.to !== "real" && body.to !== "drawn")) {
    res.status(400).json({ error: "Thiếu video, phiên bản, tài nguyên hoặc nguồn muốn đổi." });
    return;
  }
  try {
    res.json(swapAssetSourceForVideo(req.user!, { videoId: body.videoId, versionId: body.versionId, assetId: body.assetId, to: body.to }));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Auto-save / manual save of hand-edited script text, outside analyze/approve. */
router.post("/save-text", requireAuth, (req, res) => {
  const body = req.body as ScriptSaveTextRequest;
  const isAdmin = req.user!.role === "admin";
  const updated = body.versionId
    ? updateDraftScriptText(req.user!.id, isAdmin, body.versionId, body.scriptText)
    : null;
  if (updated) {
    res.json(updated);
    return;
  }
  const base = body.versionId
    ? getScriptAnalysisById(req.user!.id, isAdmin, body.versionId)
    : null;
  const version = saveScriptVersion(
    req.user!.id,
    base?.sourceType ?? "import",
    base?.sourceUrl,
    body.scriptText,
    base?.frames ?? [],
    "draft",
    undefined,
    body.videoId,
  );
  res.json(version);
});

router.post("/approve", requireAuth, (req, res) => {
  try {
    res.json(approveScriptVersion(req.user!, req.body as ScriptApproveRequest));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Analyzed versions (light summaries) to pick as skill examples or video templates. */
/** POST /api/script/narration — fill in each scene's narration of a version, in place. */
router.post("/narration", requireAuth, async (req, res) => {
  try {
    res.json(await extractNarrationForVersion(req.user!, req.body as ScriptNarrationRequest));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.get("/analyzed", requireAuth, (req, res) => {
  res.json(
    listAnalyzedSummaries(req.user!.id, {
      approvedOnly: req.query.approved === "1",
    }),
  );
});

router.get("/history", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId === "string" && videoId) {
    res.json(listVersionsForVideo(req.user!.id, req.user!.role === "admin", videoId));
    return;
  }
  // No videoId: a dashboard/admin-style list across every video, so only the
  // light projection (no script text/frames/scenes bodies) is sent.
  res.json(listScriptAnalysesLight(req.user!.id, req.user!.role === "admin"));
});

router.delete("/history/:id", requireAuth, (req, res) => {
  deleteScriptAnalysis(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  res.json({ ok: true });
});

/** "Đóng gói": 10 titles, the best 3 with a thumbnail brief, the hook check — from the version's whole script; replaces the last. */
router.post("/package", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<ScriptPackageRequest>;
  if (!body.videoId || !body.versionId) {
    res.status(400).json({ error: "Thiếu video hoặc phiên bản kịch bản." });
    return;
  }
  try {
    res.json(await packageVideo(req.user!, { videoId: body.videoId, versionId: body.versionId, provider: body.provider }));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** GET /api/script/package?videoId= — the video's latest packaging (null: never made). */
router.get("/package", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  res.json(getPackaging(videoId));
});

/** "Caption + hashtag" of the video from its whole live script; replaces the last. */
router.post("/caption", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<ScriptCaptionRequest>;
  if (!body.videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    res.json(await captionVideo(req.user!, { videoId: body.videoId, versionId: body.versionId, provider: body.provider }));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** GET /api/script/captions?videoIds=a,b — the saved captions; the missing ones are written in the background. */
router.get("/captions", requireAuth, (req, res) => {
  const ids = typeof req.query.videoIds === "string" ? req.query.videoIds.split(",").filter(Boolean).slice(0, 200) : [];
  res.json(captionsFor(req.user!, ids));
});

/** GET /api/script/caption?videoId= — the video's latest caption (null: never made). */
router.get("/caption", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  res.json(getCaption(videoId));
});

export default router;
