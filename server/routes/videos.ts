import { codeStyleProblem } from "../../shared/code-styles.js";
import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { getCategory } from "../services/db/categories-repo.js";
import {
  cleanScriptChoices,
  createVideo,
  duplicateVideo,
  getVideo,
  listProjectVideos,
  listRecentVideos,
  listVideos,
  renameVideo,
  setVideoFrameRatio,
  softDeleteVideo,
  updateVideoPipeline,
  type VideoPipelinePatch,
} from "../services/db/videos-repo.js";
import { getDb } from "../services/db/client.js";
import { getTemplateById } from "../services/db/style-templates-repo.js";
import { getDocument } from "../services/db/documents-repo.js";
import { setProjectSetting } from "../services/db/projects-repo.js";
import { getScriptAnalysisById } from "../modules/script/repo.js";
import { isFrameRatio } from "../../shared/frame-ratio.js";
import type { VideoCreateRequest, VideoUpdateRequest } from "../../shared/types.js";
import { DEFAULT_VIDEO_FORMAT, ENABLED_VIDEO_FORMATS, STUDIO_STEP_KEYS, isVideoGenre, type VideoFormat } from "../../shared/video-format.js";

const router = Router();

const RECENT_DEFAULT = 8;
const RECENT_MAX = 50;

/** GET /api/videos?categoryId=… or ?projectId=… */
router.get("/", requireAuth, (req, res) => {
  const isAdmin = req.user!.role === "admin";
  const { categoryId, projectId } = req.query;
  if (typeof categoryId === "string" && categoryId) {
    res.json(listVideos(req.user!.id, isAdmin, categoryId));
    return;
  }
  if (typeof projectId === "string" && projectId) {
    res.json(listProjectVideos(req.user!.id, isAdmin, projectId));
    return;
  }
  res.status(400).json({ error: "Thiếu categoryId hoặc projectId." });
});

/** GET /api/videos/recent?limit=… — most recently updated videos across projects. */
router.get("/recent", requireAuth, (req, res) => {
  const requested = Number(req.query.limit);
  const limit =
    Number.isInteger(requested) && requested > 0
      ? Math.min(requested, RECENT_MAX)
      : RECENT_DEFAULT;
  res.json(listRecentVideos(req.user!.id, req.user!.role === "admin", limit));
});

router.get("/:id", requireAuth, (req, res) => {
  const video = getVideo(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  if (!video) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json(video);
});

router.post("/", requireAuth, (req, res) => {
  const body = req.body as Partial<Record<keyof VideoCreateRequest, unknown>>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (typeof body.categoryId !== "string" || !body.categoryId || !name) {
    res.status(400).json({ error: "Thiếu categoryId hoặc tên video." });
    return;
  }
  // Only formats that have a pipeline today ("clip" is shown as coming soon).
  const videoFormat = body.videoFormat ?? DEFAULT_VIDEO_FORMAT;
  if (!(ENABLED_VIDEO_FORMATS as readonly unknown[]).includes(videoFormat)) {
    res.status(400).json({ error: "Dạng video này chưa hỗ trợ." });
    return;
  }
  if (body.videoGenre !== undefined && !isVideoGenre(body.videoGenre)) {
    res.status(400).json({ error: "Thể loại video không hợp lệ." });
    return;
  }
  // A code video's drawing style (absent = the default); other formats have none, so it is ignored for them.
  const codeStyleError = videoFormat === "code" && body.codeStyle !== undefined ? codeStyleProblem("code", body.codeStyle) : null;
  if (codeStyleError) {
    res.status(400).json({ error: codeStyleError });
    return;
  }
  // Only inside a live category the user may work in — not someone else's by id.
  const category = getCategory(req.user!.id, req.user!.role === "admin", body.categoryId);
  if (!category) {
    res.status(404).json({ error: "Không tìm thấy danh mục." });
    return;
  }
  const settingDocumentId = typeof body.settingDocumentId === "string" && body.settingDocumentId ? body.settingDocumentId : null;
  if (settingDocumentId && !getDocument(req.user!.id, req.user!.role === "admin", settingDocumentId)) {
    res.status(404).json({ error: "Không tìm thấy tài liệu bối cảnh." });
    return;
  }
  // The project remembers it: the next new video there is offered the same setting first.
  setProjectSetting(category.projectId, settingDocumentId);
  res.json(
    createVideo(req.user!.id, body.categoryId, name, {
      videoFormat: videoFormat as VideoFormat,
      ...(videoFormat === "code" && typeof body.codeStyle === "string" ? { codeStyle: body.codeStyle } : {}),
      ...(isVideoGenre(body.videoGenre) ? { videoGenre: body.videoGenre } : {}),
      ...(settingDocumentId ? { settingDocumentId } : {}),
    }),
  );
});

const MAX_TARGET_DURATION_SEC = 4 * 60 * 60;

/** Why a pipeline field can't be set as given (null = fine), and the patch to apply. */
function pipelinePatch(
  userId: string,
  isAdmin: boolean,
  videoId: string,
  videoFormat: VideoFormat,
  body: Partial<Record<keyof VideoUpdateRequest, unknown>>,
): { error: string } | { patch: VideoPipelinePatch } {
  const patch: VideoPipelinePatch = {};
  if (body.scriptVersionId !== undefined) {
    if (body.scriptVersionId !== null) {
      const version =
        typeof body.scriptVersionId === "string"
          ? getScriptAnalysisById(userId, isAdmin, body.scriptVersionId)
          : null;
      if (!version || version.videoId !== videoId || version.kind !== "analyzed") {
        return { error: "Phiên bản kịch bản không thuộc video này hoặc chưa được phân tích." };
      }
    }
    patch.scriptVersionId = body.scriptVersionId as string | null;
  }
  if (body.targetDurationSec !== undefined) {
    const value = body.targetDurationSec;
    if (value !== null && !(Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_TARGET_DURATION_SEC)) {
      return { error: "Thời lượng mục tiêu không hợp lệ." };
    }
    patch.targetDurationSec = value as number | null;
  }
  if (body.voiceProfileId !== undefined) {
    if (body.voiceProfileId !== null) {
      const exists =
        typeof body.voiceProfileId === "string" &&
        getDb()
          .prepare(`SELECT 1 FROM voice_profiles WHERE id = ? ${isAdmin ? "" : "AND user_id = ?"}`)
          .get(...[body.voiceProfileId, ...(isAdmin ? [] : [userId])]);
      if (!exists) return { error: "Không tìm thấy giọng đọc này." };
    }
    patch.voiceProfileId = body.voiceProfileId as string | null;
  }
  if (body.graphicsSkillId !== undefined) {
    // "" = deliberately no graphics skill; null = back to the user's default.
    if (body.graphicsSkillId !== null && body.graphicsSkillId !== "") {
      const skill =
        typeof body.graphicsSkillId === "string"
          ? getTemplateById(userId, isAdmin, body.graphicsSkillId)
          : null;
      if (!skill || skill.type !== "image") return { error: "Không tìm thấy skill đồ hoạ này." };
    }
    patch.graphicsSkillId = body.graphicsSkillId as string | null;
  }
  if (body.editSkillId !== undefined) {
    if (body.editSkillId !== null) {
      const skill =
        typeof body.editSkillId === "string" ? getTemplateById(userId, isAdmin, body.editSkillId) : null;
      if (!skill || skill.type !== "editing") return { error: "Không tìm thấy skill dựng này." };
    }
    patch.editSkillId = body.editSkillId as string | null;
  }
  if (body.videoGenre !== undefined) {
    if (body.videoGenre !== null && !isVideoGenre(body.videoGenre)) return { error: "Thể loại video không hợp lệ." };
    patch.videoGenre = body.videoGenre;
  }
  if (body.codeStyle !== undefined) {
    const problem = codeStyleProblem(videoFormat, body.codeStyle);
    if (problem) return { error: problem };
    patch.codeStyle = body.codeStyle as string;
  }
  if (body.settingDocumentId !== undefined) {
    if (body.settingDocumentId !== null) {
      const document =
        typeof body.settingDocumentId === "string" ? getDocument(userId, isAdmin, body.settingDocumentId) : null;
      if (!document) return { error: "Không tìm thấy tài liệu bối cảnh." };
    }
    patch.settingDocumentId = body.settingDocumentId as string | null;
  }
  if (body.realBackgrounds !== undefined) {
    if (typeof body.realBackgrounds !== "boolean") return { error: "Giá trị nền ảnh thật không hợp lệ." };
    patch.realBackgrounds = body.realBackgrounds;
  }
  if (body.realBackgroundPercent !== undefined) {
    const percent = body.realBackgroundPercent;
    if (typeof percent !== "number" || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      return { error: "Tỉ lệ nền ảnh thật phải là số nguyên từ 0 đến 100." };
    }
    patch.realBackgroundPercent = percent;
  }
  if (body.realItems !== undefined) {
    if (typeof body.realItems !== "boolean") return { error: "Giá trị item ảnh thật không hợp lệ." };
    patch.realItems = body.realItems;
  }
  if (body.realItemPercent !== undefined) {
    const percent = body.realItemPercent;
    if (typeof percent !== "number" || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      return { error: "Tỉ lệ item ảnh thật phải là số nguyên từ 0 đến 100." };
    }
    patch.realItemPercent = percent;
  }
  if (body.reviewAutoFix !== undefined) {
    if (typeof body.reviewAutoFix !== "boolean") return { error: "Giá trị tự sửa không hợp lệ." };
    patch.reviewAutoFix = body.reviewAutoFix;
  }
  if (body.subtitlesOff !== undefined) {
    if (typeof body.subtitlesOff !== "boolean") return { error: "Giá trị phụ đề không hợp lệ." };
    patch.subtitlesOff = body.subtitlesOff;
  }
  if (body.scriptChoices !== undefined) {
    if (typeof body.scriptChoices !== "object" || body.scriptChoices === null || Array.isArray(body.scriptChoices)) {
      return { error: "Lựa chọn kịch bản không hợp lệ." };
    }
    patch.scriptChoices = cleanScriptChoices(body.scriptChoices);
  }
  if (body.swarmScenes !== undefined) {
    const scenes = body.swarmScenes;
    if (!Array.isArray(scenes) || scenes.length > 200 || !scenes.every((n) => Number.isInteger(n) && n > 0 && n < 10_000)) {
      return { error: "Danh sách cảnh có bầy con trỏ không hợp lệ." };
    }
    patch.swarmScenes = scenes;
  }
  if (body.completedSteps !== undefined) {
    // The steps of this video's own format.
    const stepKeys = new Set<string>(STUDIO_STEP_KEYS[videoFormat]);
    if (
      !Array.isArray(body.completedSteps) ||
      !body.completedSteps.every((step) => typeof step === "string" && stepKeys.has(step))
    ) {
      return { error: "Danh sách bước không hợp lệ." };
    }
    patch.completedSteps = body.completedSteps as string[];
  }
  return { patch };
}

/** PATCH /api/videos/:id — any subset of `VideoUpdateRequest`. */
router.patch("/:id", requireAuth, (req, res) => {
  const body = req.body as Partial<Record<keyof VideoUpdateRequest, unknown>> & {
    name?: string;
    frameRatio?: unknown;
    videoFormat?: unknown;
  };
  const isAdmin = req.user!.role === "admin";
  const id = req.params.id as string;
  const video = getVideo(req.user!.id, isAdmin, id);
  if (!video) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  // Its steps, scenes and assets were made for its format: that can't change afterwards.
  if (body.videoFormat !== undefined) {
    res.status(400).json({ error: "Không đổi được dạng video sau khi đã tạo." });
    return;
  }
  const pipeline = pipelinePatch(req.user!.id, isAdmin, id, video.videoFormat, body);
  if ("error" in pipeline) {
    res.status(400).json({ error: pipeline.error });
    return;
  }
  if (body.name === undefined && body.frameRatio === undefined && Object.keys(pipeline.patch).length === 0) {
    res.status(400).json({ error: "Không có gì để cập nhật." });
    return;
  }
  const name = body.name?.trim();
  if (body.name !== undefined && !name) {
    res.status(400).json({ error: "Tên video không được để trống." });
    return;
  }
  if (body.frameRatio !== undefined && !isFrameRatio(body.frameRatio)) {
    res.status(400).json({ error: "Khung hình không hợp lệ." });
    return;
  }
  if (name) renameVideo(req.user!.id, isAdmin, id, name);
  if (isFrameRatio(body.frameRatio)) setVideoFrameRatio(req.user!.id, isAdmin, id, body.frameRatio);
  updateVideoPipeline(id, pipeline.patch);
  // Another drawing style: every world painted so far is to be painted again; its picture stays until then.
  if (pipeline.patch.settingDocumentId !== undefined && video.projectId) {
    setProjectSetting(video.projectId, pipeline.patch.settingDocumentId);
  }
  res.json(getVideo(req.user!.id, isAdmin, id));
});

/**
 * POST /api/videos/:id/duplicate { name? } — a new video in the same category with this one's script, scenes and shots
 * (and voice reads), without its pictures, prompts or builds (`duplicateVideo`). Answers the new video.
 */
router.post("/:id/duplicate", requireAuth, (req, res) => {
  const isAdmin = req.user!.role === "admin";
  const source = getVideo(req.user!.id, isAdmin, req.params.id as string);
  if (!source) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  const typed = typeof (req.body as { name?: unknown })?.name === "string" ? (req.body as { name: string }).name.trim() : "";
  const name = (typed || `${source.name} (bản sao)`).slice(0, 200);
  const id = duplicateVideo(req.user!.id, source.id, name);
  res.json(getVideo(req.user!.id, isAdmin, id));
});

router.delete("/:id", requireAuth, (req, res) => {
  softDeleteVideo(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  res.json({ ok: true });
});

export default router;
