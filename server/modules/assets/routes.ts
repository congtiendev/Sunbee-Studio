import {
  folderKeys,
  libraryFolders,
  withoutStudioPictures,
} from "./folders.js";
import { TELEGRAM_BOT_KEY, importStickerPack } from "./telegram-stickers.js";
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import multer from "multer";
import { rmSync } from "node:fs";
import { dirname } from "node:path";
import type {
  AssetCandidate,
  AssetPromptBatchRequest,
  AssetPromptSaveRequest,
  AssetQuerySuggestRequest,
  RealBackgroundFindRequest,
  AssetResearchRequest,
  LibraryMediaType,
  SceneResourceSelectRequest,
  PickRestoreRequest,
  PictureCheckRequest,
  PictureCheckRosterRequest,
  SelectionBatchRollbackRequest,
  ThumbnailReadingsRequest,
  User,
} from "../../../shared/types.js";
import { plainImageQuery } from "../../../shared/image-query.js";
import {
  downloadWebImage,
  imageNameFromUrl,
  resolveImageUrl,
  saveWebImage,
} from "./web-image.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { probeMedia } from "../../services/capcut/probe.js";
import {
  firstAvailableProvider,
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { canAccessVideo, getVideo } from "../../services/db/videos-repo.js";
import { getScriptAnalysisById } from "../script/repo.js";
import {
  findResearchSource,
  listResearchSources,
} from "../../services/research/registry.js";
import {
  deleteFile,
  getFileForUser,
  saveFile,
} from "../../services/storage/files.js";
import { getSettings } from "../../settings-store.js";
import {
  createLibraryAsset,
  deleteLibraryAsset,
  getLibraryAsset,
  listAssetPrompts,
  listSelectionBatches,
  rollbackSelectionBatch,
  listSceneResources,
  saveAssetPrompt,
  searchLibrary,
  setSceneResource,
  updateLibraryAsset,
} from "./repo.js";
import {
  installSoundPack,
  listSoundPacks,
  saveSystemSound,
} from "./sound-effects/install.js";
import {
  addSystemSound,
  deleteSystemSound,
  findSystemSound,
  getSystemSoundLibrary,
  renameSystemSound,
  systemSoundPath,
} from "./sound-effects/system-catalog.js";
import { loadPlanSetup } from "../edit-plan/plan-setup.js";
import { settlePictureIssues } from "../edit-plan/review/picture-sync.js";
import {
  cleanOlderFullBackups,
  createPickBackup,
  listPickBackups,
  olderFullBackups,
} from "../../services/db/pick-backups.js";
import {
  diffPicksAgainstBackup,
  restorePicksFromBackup,
} from "./pick-restore.js";
import {
  applyRosterLook,
  checkPictures,
  storedPictureChecks,
} from "./picture-check.js";
import { liveCheckOf } from "./picture-check-live.js";
import { thumbnailOrderSheets } from "./thumbnail-check.js";
import { findRealBackground } from "./real-background-finder.js";
import { findRealItem } from "./real-item-finder.js";
import { imagePromptTask } from "./tasks/image-prompt.js";
import { searchQueryTask } from "./tasks/search-query.js";
import {
  extractWorkDir,
  musicFromLink,
  musicFromVideo,
  MusicExtractError,
} from "./music-extract.js";

const router = Router();

const MAX_ASSET_BYTES = 200 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ASSET_BYTES },
});

const isAdmin = (user: User) => user.role === "admin";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Multer decodes multipart filenames as latin1; browsers send UTF-8. */
function decodeFilename(name: string): string {
  const decoded = Buffer.from(name, "latin1").toString("utf-8");
  return decoded.includes("�") ? name : decoded;
}

function mediaTypeOf(mime: string): LibraryMediaType | null {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return null;
}

function splitTags(value: unknown): string[] {
  const list: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  return list
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

// ---------- research ----------

router.get("/sources", requireAuth, (req, res) => {
  res.json(listResearchSources(req.user!.id));
});

/** Short image-search queries for a picture description (AI when a key is set, else the first clause of it). */
router.post("/suggest-queries", requireAuth, async (req, res) => {
  const body = req.body as AssetQuerySuggestRequest;
  const description = body.description?.trim() ?? "";
  if (!description) {
    res.status(400).json({ error: "Thiếu mô tả tài nguyên." });
    return;
  }
  const ctx = taskContextFor(req.user!.id);
  const provider = firstAvailableProvider(ctx);
  if (!provider) {
    res.json({ queries: [plainImageQuery(description)], aiUsed: false });
    return;
  }
  try {
    const queries = await runTask(
      searchQueryTask,
      {
        description,
        sceneContext: body.sceneContext,
        mediaType: body.mediaType,
        provider,
      },
      ctx,
    );
    res.json(
      queries.length
        ? { queries, aiUsed: true }
        : { queries: [plainImageQuery(description)], aiUsed: false },
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post("/research", requireAuth, async (req, res) => {
  const body = req.body as AssetResearchRequest;
  const source = findResearchSource(body.sourceKey);
  if (!source) {
    res.status(404).json({ error: "Không có nguồn research này." });
    return;
  }
  const query = body.query?.trim() ?? "";
  // An empty library query lists the newest items; every other source needs keywords.
  if (!query && source.kind !== "library") {
    res.status(400).json({ error: "Vui lòng nhập từ khoá." });
    return;
  }
  const apiKey = getSettings(req.user!.id).researchApiKeys?.[source.key];
  if (source.requiresKey && !apiKey) {
    res.status(400).json({
      error: `Chưa thiết lập API key cho ${source.label}. Vào Settings → API Keys.`,
    });
    return;
  }
  try {
    res.json(
      await source.search(
        { query, mediaType: body.mediaType },
        {
          userId: req.user!.id,
          isAdmin: isAdmin(req.user!),
          apiKey,
          ai: taskContextFor(req.user!.id),
          description: body.description,
          sceneContext: body.sceneContext,
          referenceImages: body.referenceImages,
          aspectRatio: body.aspectRatio,
          frameRatio: body.frameRatio,
          graphicsStyle: body.graphicsStyle,
        },
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Ready-to-paste prompts for many required assets at once, for a skill
 * attached directly in an external AI chat — deliberately no graphicsStyle or
 * referenceImages (the attached skill covers style), and never generates an
 * image, only rewrites prompt text. Per-character reference photos (if the
 * roster has any) are the one exception: the external tool has no way to
 * know which specific person that is, so their look is described in anyway.
 * One sequential call per item: modest batch sizes, not a hot path, and
 * keeps this simple.
 */
router.post("/image-prompts", requireAuth, async (req, res) => {
  const body = req.body as AssetPromptBatchRequest;
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    res
      .status(400)
      .json({ error: "Thiếu danh sách tài nguyên cần tạo prompt." });
    return;
  }
  const ctx = taskContextFor(req.user!.id);
  const provider = body.provider ?? "claude";
  if (!hasProviderKey(ctx, provider)) {
    res.status(400).json({ error: `Chưa thiết lập API key cho ${provider}.` });
    return;
  }
  // Prompts for a video are saved one by one as they're written, so a batch
  // cut short (error, closed tab) keeps everything done so far.
  const videoId = body.videoId;
  if (videoId && !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  // The setting details picked at shot planning, of the live breakdown (none when the video has no setting).
  const versionId = videoId
    ? getVideo(req.user!.id, isAdmin(req.user!), videoId)?.scriptVersionId
    : undefined;
  const setting = versionId
    ? getScriptAnalysisById(req.user!.id, isAdmin(req.user!), versionId)
        ?.visualPlan?.setting
    : undefined;
  const settingDetailsOf = (scenes: unknown) => {
    if (!setting || !Array.isArray(scenes)) return undefined;
    const places = setting.places
      .filter(
        (p) => p.details.length > 0 && p.scenes.some((s) => scenes.includes(s)),
      )
      .map((p) => ({ place: p.place, details: p.details }));
    return places.length ? { title: setting.title, places } : undefined;
  };
  try {
    const results = [];
    for (const item of items) {
      const settingDetails = settingDetailsOf(item.scenes);
      const output = await runTask(
        imagePromptTask,
        {
          description: item.description,
          sceneContext: item.sceneContext,
          characterReferenceImages: item.characterImages,
          frameRatio: body.frameRatio,
          layer: item.layer,
          placement: item.placement,
          shot: item.shot,
          overlays: Array.isArray(item.overlays)
            ? item.overlays.filter((o) => typeof o === "string").slice(0, 12)
            : undefined,
          ...(typeof item.backdrop === "string" && item.backdrop.trim()
            ? { backdrop: item.backdrop.trim().slice(0, 1200) }
            : {}),
          ...(typeof item.area === "string" && item.area.trim()
            ? { area: item.area.trim().slice(0, 120) }
            : {}),
          sets: Array.isArray(item.sets)
            ? item.sets
                .filter((s) => typeof s === "string" && s.trim())
                .slice(0, 6)
            : undefined,
          ...(Array.isArray(item.fixNotes)
            ? {
                fixNotes: item.fixNotes
                  .filter((n) => typeof n === "string" && n.trim())
                  .slice(0, 6),
              }
            : {}),
          ...(typeof body.styleAnchor === "string" && body.styleAnchor.trim()
            ? { styleAnchor: body.styleAnchor.trim().slice(0, 900) }
            : {}),
          ...(Array.isArray(item.lockedCharacters)
            ? {
                lockedCharacters: item.lockedCharacters
                  .filter(
                    (c) =>
                      typeof c?.name === "string" &&
                      typeof c?.look === "string" &&
                      c.look.trim(),
                  )
                  .slice(0, 8)
                  .map((c) => ({
                    name: c.name.slice(0, 80),
                    look: c.look.trim().slice(0, 600),
                  })),
              }
            : {}),
          styleFromSkill: true,
          ...(item.thumbnail === true ? { thumbnail: true } : {}),
          ...(typeof item.orderSheet === "string" &&
          item.orderSheet.trim() &&
          item.thumbnail !== true
            ? { orderSheet: item.orderSheet.trim() }
            : {}),
          ...(settingDetails ? { settingDetails } : {}),
          provider,
          model: body.model,
          effort: body.effort,
        },
        ctx,
      );
      if (videoId && output.prompt.trim()) {
        saveAssetPrompt(req.user!.id, {
          videoId,
          description: item.description,
          prompt: output.prompt,
          frameRatio: body.frameRatio,
          layer: output.layer,
        });
      }
      results.push({
        key: item.key,
        prompt: output.prompt,
        count: output.count,
        layer: output.layer,
      });
    }
    res.json({ results });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Finds a real photo for one real background ("nền ảnh thật"): asks the web search for a wide empty photograph of
 * the place, takes the first candidate that is wide enough and shaped like the frame, and picks it for every scene
 * that shows that background.
 */
router.post("/real-background/find", requireAuth, async (req, res) => {
  const body = req.body as Partial<RealBackgroundFindRequest>;
  if (!body.videoId || !body.assetId) {
    res.status(400).json({ error: "Thiếu video hoặc tài nguyên." });
    return;
  }
  if (!canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json(
      await findRealBackground(req.user!, {
        videoId: body.videoId,
        assetId: body.assetId,
      }),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Finds a real photo of an object with its background removed (a transparent PNG) for one real item ("item ảnh
 * thật"), picked for every scene that shows it. Same request/response as the background finder.
 */
router.post("/real-item/find", requireAuth, async (req, res) => {
  const body = req.body as Partial<RealBackgroundFindRequest>;
  if (!body.videoId || !body.assetId) {
    res.status(400).json({ error: "Thiếu video hoặc tài nguyên." });
    return;
  }
  if (!canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json(
      await findRealItem(req.user!, {
        videoId: body.videoId,
        assetId: body.assetId,
      }),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** The prompts already written for a video's required assets. */
router.get("/image-prompts", requireAuth, (req, res) => {
  const videoId = req.query.videoId as string;
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json(listAssetPrompts(videoId));
});

/** Saves a prompt the user fixed by hand (it replaces the AI's for that asset). */
router.put("/image-prompts", requireAuth, (req, res) => {
  const body = req.body as AssetPromptSaveRequest;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  if (
    typeof body.description !== "string" ||
    !body.description.trim() ||
    typeof body.prompt !== "string" ||
    !body.prompt.trim()
  ) {
    res.status(400).json({ error: "Thiếu mô tả hoặc prompt." });
    return;
  }
  saveAssetPrompt(req.user!.id, {
    videoId: body.videoId,
    description: body.description,
    prompt: body.prompt.trim(),
    frameRatio: body.frameRatio,
    layer:
      body.layer === "scene" || body.layer === "cutout"
        ? body.layer
        : undefined,
  });
  res.json({ ok: true });
});

// ---------- picks per scene ----------

router.get("/selections", requireAuth, (req, res) => {
  const videoId = req.query.videoId as string;
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json(listSceneResources(videoId));
});

router.put("/selections", requireAuth, (req, res) => {
  const body = req.body as SceneResourceSelectRequest;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  if (typeof body.assetId !== "string" || !body.assetId) {
    res.status(400).json({ error: "Thiếu mã tài nguyên." });
    return;
  }
  const saved = setSceneResource(req.user!.id, {
    ...body,
    batchId:
      typeof body.batchId === "string" && body.batchId
        ? body.batchId.slice(0, 64)
        : undefined,
  });
  // The missing picture is back: a scene with all its pictures made closes its problems about the old ones.
  if (body.candidate)
    settlePictureIssues(req.user!, body.videoId, body.assetId);
  res.json(saved);
});

/** The imports of a video that can still be rolled back (what each replaced is kept for 30 days). */
router.get("/selection-batches", requireAuth, (req, res) => {
  const videoId = req.query.videoId as string;
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json(listSelectionBatches(videoId));
});

/** Puts every picture an import touched back as it was (an earlier pick, or none). */
router.post("/selection-batches/rollback", requireAuth, (req, res) => {
  const body = req.body as Partial<SelectionBatchRollbackRequest>;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  if (typeof body.batchId !== "string" || !body.batchId) {
    res.status(400).json({ error: "Thiếu mã lần nhập." });
    return;
  }
  const restored = rollbackSelectionBatch(
    req.user!.id,
    body.videoId,
    body.batchId,
  );
  if (restored === 0) {
    res.status(404).json({ error: "Lần nhập này không còn để hoàn tác." });
    return;
  }
  res.json({ restored, batches: listSelectionBatches(body.videoId) });
});

// ---------- the AI's check of the picked pictures against their words ----------

/** Scene range from a body or a query (absent: every scene). */
const rangeOf = (from: unknown, to: unknown) => ({
  ...(Number.isInteger(Number(from)) && from !== undefined && from !== ""
    ? { fromScene: Number(from) }
    : {}),
  ...(Number.isInteger(Number(to)) && to !== undefined && to !== ""
    ? { toScene: Number(to) }
    : {}),
});

/** GET /api/assets/picture-check?videoId=&fromScene=&toScene= — what earlier checks found in the pictures picked now (no AI call). */
router.get("/picture-check", requireAuth, (req, res) => {
  const videoId =
    typeof req.query.videoId === "string" ? req.query.videoId : "";
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json(
      storedPictureChecks(
        req.user!,
        videoId,
        rangeOf(req.query.fromScene, req.query.toScene),
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** GET /api/assets/picture-check/live?videoId= — the picture check under way, as it goes (polled by the page). */
router.get("/picture-check/live", requireAuth, (req, res) => {
  const videoId =
    typeof req.query.videoId === "string" ? req.query.videoId : "";
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json(liveCheckOf(videoId));
});

/** POST /api/assets/picture-check/roster — puts the look the pictures draw into the roster (the user agreed). */
router.post("/picture-check/roster", requireAuth, (req, res) => {
  const body = req.body as Partial<PictureCheckRosterRequest>;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  if (typeof body.name !== "string" || !body.name) {
    res.status(400).json({ error: "Thiếu tên nhân vật." });
    return;
  }
  try {
    applyRosterLook(req.user!, body.videoId, body.name);
    res.json(storedPictureChecks(req.user!, body.videoId));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * POST /api/assets/picture-check — the AI looks at the picked pictures beside their words, the roster and the
 * character's other pictures (only those whose pick or words changed since their last check) and says what is wrong.
 */
router.post("/picture-check", requireAuth, async (req, res) => {
  const body = req.body as Partial<PictureCheckRequest>;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json(
      await checkPictures(
        req.user!,
        body.videoId,
        rangeOf(body.fromScene, body.toScene),
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * GET /api/assets/thumbnail-readings?videoId=&fromScene=&toScene= — the "order sheet" of every layer of a shot whose scene
 * thumbnail is picked, from the readings already made (no AI call).
 */
router.get("/thumbnail-readings", requireAuth, async (req, res) => {
  const videoId =
    typeof req.query.videoId === "string" ? req.query.videoId : "";
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json({
      sheets: await thumbnailOrderSheets(
        req.user!,
        videoId,
        rangeOf(req.query.fromScene, req.query.toScene),
        false,
      ),
    });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** POST /api/assets/thumbnail-readings — reads the picked scene thumbnails not read yet (AI), then answers as the GET. */
router.post("/thumbnail-readings", requireAuth, async (req, res) => {
  const body = req.body as Partial<ThumbnailReadingsRequest>;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    res.json({
      sheets: await thumbnailOrderSheets(
        req.user!,
        body.videoId,
        rangeOf(body.fromScene, body.toScene),
        true,
      ),
    });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

// ---------- backups of the picked pictures ----------

const backupsView = () => ({
  backups: listPickBackups(),
  older: olderFullBackups(),
});

/** The backups pictures can be restored from: the newest 3 (the app deletes older ones it made by itself). */
router.get("/backups", requireAuth, (_req, res) => {
  res.json(backupsView());
});

/** Makes a backup of every pick now. */
router.post("/backups", requireAuth, (_req, res) => {
  try {
    createPickBackup("manual");
    res.json(backupsView());
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Deletes the old whole-database copies beyond the newest 3 backups (admin: they are the app's, not one video's). */
router.post("/backups/cleanup", requireAuth, (req, res) => {
  if (!isAdmin(req.user!)) {
    res
      .status(403)
      .json({ error: "Chỉ quản trị viên được dọn dẹp bản sao lưu." });
    return;
  }
  const freed = cleanOlderFullBackups();
  res.json({ ...backupsView(), ...freed });
});

/** The pictures a backup picked differently from now (for this video). */
router.get("/backups/diff", requireAuth, (req, res) => {
  const videoId = req.query.videoId as string;
  const name = req.query.name as string;
  if (!videoId || !canAccessVideo(req.user!.id, isAdmin(req.user!), videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  try {
    const { version } = loadPlanSetup(req.user!, videoId);
    const items = diffPicksAgainstBackup(videoId, name, version.scenes);
    if (!items) {
      res.status(404).json({ error: "Không thấy bản sao lưu này." });
      return;
    }
    res.json({ items });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Puts the chosen pictures back as the backup had them (a batch: "Hoàn tác lần nhập" undoes it). */
router.post("/backups/restore", requireAuth, (req, res) => {
  const body = req.body as Partial<PickRestoreRequest>;
  if (
    !body.videoId ||
    !canAccessVideo(req.user!.id, isAdmin(req.user!), body.videoId)
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  if (
    typeof body.name !== "string" ||
    !Array.isArray(body.assetIds) ||
    !body.assetIds.every((id) => typeof id === "string")
  ) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ." });
    return;
  }
  try {
    const { version } = loadPlanSetup(req.user!, body.videoId);
    const done = restorePicksFromBackup(
      req.user!.id,
      body.videoId,
      body.name,
      body.assetIds,
      version.scenes,
    );
    if (!done) {
      res.status(404).json({ error: "Không thấy bản sao lưu này." });
      return;
    }
    res.json(done);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

// ---------- internal library ----------

router.get("/library", requireAuth, (req, res) => {
  const type = req.query.type as string | undefined;
  const folder = (req.query.folder as string | undefined) || undefined;
  const found = searchLibrary(req.user!.id, isAdmin(req.user!), {
    query: (req.query.q as string | undefined) ?? "",
    mediaType:
      type === "image" || type === "video" || type === "audio"
        ? type
        : undefined,
    category: (req.query.category as string | undefined) || undefined,
    // A folder is picked from the whole library, then cut to the page's size.
    limit: folder || req.query.noStudio === "1" ? 5000 : 500,
  });
  // A template slot's picker: no studio project's pictures (`noStudio=1`).
  if (req.query.noStudio === "1") {
    res.json(withoutStudioPictures(req.user!.id, found).slice(0, 500));
    return;
  }
  if (!folder) {
    res.json(found);
    return;
  }
  const keys = folderKeys(req.user!.id, found);
  res.json(found.filter((a) => keys.get(a.id) === folder).slice(0, 500));
});

/** GET /library/folders — the library's folders (memes, one per project, audio, the rest) with how much each holds. */
router.get("/library/folders", requireAuth, (req, res) => {
  const all = searchLibrary(req.user!.id, isAdmin(req.user!), {
    query: "",
    limit: 5000,
  });
  res.json(libraryFolders(req.user!.id, all));
});

router.post(
  "/library",
  requireAuth,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          error: `File quá lớn. Giới hạn ${MAX_ASSET_BYTES / 1024 / 1024}MB.`,
        });
        return;
      }
      if (err) {
        res.status(400).json({ error: errorMessage(err) });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Chưa chọn file." });
      return;
    }
    const mediaType = mediaTypeOf(req.file.mimetype);
    if (!mediaType) {
      res.status(400).json({ error: "Chỉ hỗ trợ ảnh, video hoặc âm thanh." });
      return;
    }
    try {
      const filename = decodeFilename(req.file.originalname);
      const body = req.body as {
        name?: string;
        tags?: string;
        description?: string;
      };
      const stored = await saveFile(
        req.user!.id,
        "asset",
        req.file.buffer,
        filename,
        req.file.mimetype,
      );
      const id = createLibraryAsset(req.user!.id, {
        fileId: stored.id,
        mediaType,
        name: body.name?.trim() || filename.replace(/\.[^.]+$/, ""),
        tags: splitTags(body.tags),
        description: body.description?.trim() ?? "",
      });
      res.json(getLibraryAsset(req.user!.id, isAdmin(req.user!), id));
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/**
 * POST /library/telegram { link, token? } — brings a Telegram sticker pack into the library (tagged `meme-ghep`). The
 * token is kept (encrypted) once it works; later imports need only the link. GET tells whether a token is kept.
 */
router.post("/library/telegram", requireAuth, async (req, res) => {
  const body = req.body as { link?: unknown; token?: unknown };
  try {
    res.json(
      await importStickerPack(
        req.user!.id,
        typeof body.link === "string" ? body.link : "",
        typeof body.token === "string" ? body.token : undefined,
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.get("/library/telegram", requireAuth, (req, res) => {
  res.json({
    hasToken: Boolean(
      getSettings(req.user!.id).researchApiKeys?.[TELEGRAM_BOT_KEY],
    ),
  });
});

/**
 * Saves a picture the user found themselves (e.g. on Google Images) into
 * their image library from its link (Google result links are unwrapped).
 * Used by the Studio's research sheet and the video render image picker.
 */
router.post("/library/from-url", requireAuth, async (req, res) => {
  const body = (req.body ?? {}) as {
    url?: unknown;
    description?: unknown;
    name?: unknown;
    tags?: unknown;
  };
  if (typeof body.url !== "string" || !body.url.trim()) {
    res.status(400).json({ error: "Vui lòng dán link ảnh." });
    return;
  }
  try {
    const url = resolveImageUrl(body.url);
    const image = await downloadWebImage(url);
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const asset = await saveWebImage(req.user!, image, {
      name:
        (typeof body.name === "string" && body.name.trim()) ||
        imageNameFromUrl(url),
      tags: Array.isArray(body.tags)
        ? body.tags.filter((tag): tag is string => typeof tag === "string")
        : [],
      description: [description, `Nguồn: ${url}`].filter(Boolean).join("\n"),
    });
    res.json(asset);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * Keeps a research candidate permanently — an AI-generated image, or any
 * other source's pick. Local candidates (already under `/api/files/`, e.g.
 * this module's own AI image sources) just get a library row; anything
 * external is downloaded once and stored the same way uploads are.
 */
router.post("/library/from-candidate", requireAuth, async (req, res) => {
  const body = req.body as {
    candidate?: AssetCandidate;
    name?: string;
    tags?: string;
    description?: string;
  };
  const candidate = body.candidate;
  if (!candidate?.url) {
    res.status(400).json({ error: "Thiếu candidate." });
    return;
  }
  if (
    candidate.mediaType !== "image" &&
    candidate.mediaType !== "video" &&
    candidate.mediaType !== "audio"
  ) {
    res
      .status(400)
      .json({ error: "Chỉ lưu được ảnh, video hoặc âm thanh vào thư viện." });
    return;
  }
  try {
    const localMatch = /^\/api\/files\/([^/?#]+)$/.exec(candidate.url);
    const fileId = localMatch
      ? (() => {
          const existing = getFileForUser(
            req.user!.id,
            isAdmin(req.user!),
            localMatch[1]!,
          );
          if (!existing) throw new Error("Không tìm thấy file.");
          return existing.id;
        })()
      : await (async () => {
          const downloaded = await fetch(candidate.url);
          if (!downloaded.ok)
            throw new Error(`Không tải được file (HTTP ${downloaded.status}).`);
          const buffer = Buffer.from(await downloaded.arrayBuffer());
          const mime =
            downloaded.headers.get("content-type") ??
            "application/octet-stream";
          const stored = await saveFile(
            req.user!.id,
            "asset",
            buffer,
            candidate.title || "asset",
            mime,
          );
          return stored.id;
        })();
    const id = createLibraryAsset(req.user!.id, {
      fileId,
      mediaType: candidate.mediaType,
      name: body.name?.trim() || candidate.title || "Asset",
      tags: splitTags(body.tags),
      description: body.description?.trim() ?? candidate.description ?? "",
    });
    res.json(getLibraryAsset(req.user!.id, isAdmin(req.user!), id));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.patch("/library/:id", requireAuth, (req, res) => {
  const body = req.body as {
    name?: string;
    tags?: string[] | string;
    description?: string;
  };
  if (body.name !== undefined && !body.name.trim()) {
    res.status(400).json({ error: "Vui lòng nhập tên." });
    return;
  }
  const updated = updateLibraryAsset(
    req.user!.id,
    isAdmin(req.user!),
    req.params.id as string,
    {
      name: body.name?.trim(),
      tags: body.tags === undefined ? undefined : splitTags(body.tags),
      description: body.description?.trim(),
    },
  );
  if (!updated) {
    res.status(404).json({ error: "Không tìm thấy tài nguyên." });
    return;
  }
  res.json(updated);
});

router.delete("/library/:id", requireAuth, async (req, res) => {
  const fileId = deleteLibraryAsset(
    req.user!.id,
    isAdmin(req.user!),
    req.params.id as string,
  );
  if (fileId) await deleteFile(req.user!.id, isAdmin(req.user!), fileId);
  res.json({ ok: true });
});

// ---------- system sound library (browse + preview + save single sounds) ----------

router.get("/system-sounds", requireAuth, (_req, res) => {
  try {
    res.json(getSystemSoundLibrary());
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/** Streams one system sound for preview (`sendFile` answers Range requests, so seeking works). */
router.get("/system-sounds/audio", requireAuth, (req, res) => {
  const sound = findSystemSound(String(req.query.id ?? ""));
  if (!sound) {
    res.status(404).json({ error: "Không tìm thấy âm thanh." });
    return;
  }
  res.type(sound.mime);
  res.sendFile(systemSoundPath(sound), { maxAge: "1d" });
});

router.post("/system-sounds/save", requireAuth, async (req, res) => {
  try {
    res.json(
      await saveSystemSound(
        req.user!.id,
        String((req.body as { id?: string }).id ?? ""),
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** The system library is shared by everyone, so only an admin changes it. */
function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || !isAdmin(req.user)) {
    res.status(403).json({
      error: "Chỉ quản trị viên mới sửa được thư viện âm thanh hệ thống.",
    });
    return;
  }
  next();
}

router.patch("/system-sounds", requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { id?: string; name?: string };
  try {
    res.json(renameSystemSound(String(body.id ?? ""), String(body.name ?? "")));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.delete("/system-sounds", requireAuth, requireAdmin, (req, res) => {
  try {
    deleteSystemSound(typeof req.query.id === "string" ? req.query.id : "");
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post(
  "/system-sounds/upload",
  requireAuth,
  requireAdmin,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({
          error:
            err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
              ? `File quá lớn. Giới hạn ${MAX_ASSET_BYTES / 1024 / 1024}MB.`
              : errorMessage(err),
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Chưa chọn file." });
      return;
    }
    const body = req.body as { category?: string; name?: string };
    try {
      res.json(
        await addSystemSound({
          category: String(body.category ?? ""),
          name: String(body.name ?? ""),
          filename: decodeFilename(req.file.originalname),
          data: req.file.buffer,
          measure: async (path) => {
            const { durationMs } = await probeMedia(path);
            return durationMs ? durationMs / 1000 : undefined;
          },
        }),
      );
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

// ---------- sound-effect packs (ready-made, installed into the library) ----------

router.get("/sound-packs", requireAuth, async (req, res) => {
  try {
    res.json(await listSoundPacks(req.user!.id));
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

router.post("/sound-packs/:id/install", requireAuth, async (req, res) => {
  try {
    res.json(await installSoundPack(req.user!.id, req.params.id as string));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

// ---- background music taken from a video (shared by Threads → Video and the CapCut templates) ----

/** POST /api/assets/music/from-link { url } — a video link's sound (YouTube…) into the "Nhạc nền" folder. */
router.post("/music/from-link", requireAuth, async (req, res) => {
  const { url } = (req.body ?? {}) as { url?: unknown };
  try {
    res.json(
      await musicFromLink(req.user!.id, typeof url === "string" ? url : ""),
    );
  } catch (err) {
    res
      .status(err instanceof MusicExtractError ? 422 : 502)
      .json({ error: errorMessage(err) });
  }
});

/** A video uploaded only for its sound: written to a temporary file (never memory, never the library), deleted after. */
const MAX_VIDEO_BYTES = 4 * 1024 * 1024 * 1024;
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, done) => done(null, extractWorkDir()),
    filename: (_req, _file, done) => done(null, "upload"),
  }),
  limits: { fileSize: MAX_VIDEO_BYTES },
});

/** POST /api/assets/music/from-video (multipart `file`) — an uploaded video's sound into "Nhạc nền"; the video is not kept. */
router.post(
  "/music/from-video",
  requireAuth,
  (req, res, next) => {
    videoUpload.single("file")(req, res, (err: unknown) => {
      if (err) {
        if (req.file)
          rmSync(dirname(req.file.path), { recursive: true, force: true });
        res.status(400).json({
          error:
            err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
              ? "Video quá lớn (tối đa 4 GB)."
              : errorMessage(err),
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Chưa chọn video." });
      return;
    }
    try {
      res.json(
        await musicFromVideo(
          req.user!.id,
          file.path,
          decodeFilename(file.originalname),
        ),
      );
    } catch (err) {
      res
        .status(err instanceof MusicExtractError ? 422 : 502)
        .json({ error: errorMessage(err) });
    } finally {
      rmSync(dirname(file.path), { recursive: true, force: true });
    }
  },
);

export default router;
