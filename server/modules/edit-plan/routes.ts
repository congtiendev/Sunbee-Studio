import { PicturesNotReadyError, pictureGatedRange } from "./picture-gate.js";
import { exportToCapcut, ExportRefusedError } from "./capcut-export.js";
import { exportCodeMp4 } from "./code-export.js";
import { MP4_RESOLUTIONS } from "../../../shared/edit-plan.js";
import { Router } from "express";
import multer from "multer";
import type { OverlayImage } from "../../../shared/film-overlays.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { probeMedia } from "../../services/capcut/probe.js";
import type {
  EditPlanResponse,
  EditReviewPictureNote,
  CapcutExportRequest,
  CapcutExportResponse,
  EditRecipeChoices,
  EditStyleLearnRequest,
  SavedEditPlanResponse,
  EditPlanBuildRequest,
  EditApproveRequest,
  EditReviewApplyRequest,
  EditReviewExportRequest,
  EditReviewExportResponse,
  EditReviewExportsResponse,
  EditPicturesToRedoMarkRequest,
  EditReviewIssuesResolveRequest,
  EditReviewIssuesResponse,
  EditReviewApplyResponse,
  EditReviewPicturesRequest,
  EditExportFixRequest,
  EditExportFixResponse,
} from "../../../shared/edit-plan.js";
import type { User } from "../../../shared/types.js";
import {
  applyReview,
  currentReview,
  ReviewGoneError,
  setPictureRedo,
  dismissPictureNotes,
} from "./review/review-loop.js";
import {
  issuesMarkdown,
  listIssues,
  markIssuesByUser,
  resolveIssues,
} from "./review/issues-repo.js";
import { picturesToRedo, redoKeyOf } from "./review/pictures-to-redo.js";
import { redoMarksOf, setRedoMarks } from "./review/redo-marks-repo.js";
import { EDITED_MARK, editOf } from "../image-tools/service.js";
import { isSurfacePart } from "../../../shared/image-tools.js";
import { pictureCheckProblems } from "../assets/picture-check.js";
import { earlierPicksOf, listSceneResources } from "../assets/repo.js";
import { filmFingerprint } from "./code-film/export.js";
import { deleteExport, exportSlug, findExport, listExports, type ExportFile } from "./review/export-files.js";
import { liveExportLookOf } from "./review/export-review-live.js";
import { reviewExport } from "./review/export-review.js";
import { fixExportIssues } from "./review/export-fix.js";
import {
  buildOnce,
  buildReviewedAndSave,
  isBuilding,
} from "./build-service.js";
import { buildEventsAfter, buildProgressKey, getBuildProgress } from "./build-progress.js";
import {
  approvedScenesOf,
  buildKeysOf,
  buildStatusOf,
  planInputsKey,
  voiceMissingScenes,
  voicesOnBuild,
} from "./build-inputs.js";
import { loadSavedPlan, savePlan } from "./saved-plans.js";
import { captureGolden, readGolden, removeGolden } from "./golden-frames.js";
import { listScores } from "./quality-score.js";
import { getVideo, setApprovedScenes } from "../../services/db/videos-repo.js";
import { loadPlanSetup } from "./plan-setup.js";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { dataDir, isInsideDir } from "../../env.js";
import { capcutChoices } from "../../services/capcut/lookup.js";
import { requireCapcut } from "../../services/capcut/support.js";
import { countAssetsBySourcePack } from "../assets/repo.js";
import { isSpriteSheetText } from "../../../shared/prompt-lock.js";
import type { BuildPreviewResponse, CodeMp4ExportRequest, CodeMp4ExportResponse, SpritePreviewResponse, SpriteRef } from "../../../shared/edit-plan.js";
import { gridFromDescription } from "./sprites.js";
import { spritePreview } from "./sprite-preview.js";
import { priorEvents } from "./build-events.js";
import { listSfxKitCategories } from "../assets/sound-effects/sfx-kit-catalog.js";
import { learnEditingStyle } from "./learn/service.js";
import { addEditOps, deleteEditOp, listEditOps } from "./overrides-repo.js";
import {
  applyPulledChanges,
  assertDataPaths,
  buildEditedPlan,
  listCapcutDrafts,
  prepareOps,
  pullFromCapcut,
} from "./overrides-service.js";

const router = Router();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A scene number from the query/body, or undefined when absent or not a positive integer. */
function sceneNumber(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : undefined;
}

/**
 * GET /api/edit-plan/timeline/saved?videoId= — the plan last built for the video (null: never built), without
 * building: the page opens on it, and builds only when asked. `readyTo` says how far a build would reach now.
 */
router.get(
  "/timeline/saved",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const videoId = req.query.videoId;
    if (typeof videoId !== "string" || !videoId) {
      res.status(400).json({ error: "Thiếu video." });
      return;
    }
    try {
      let range: { fromScene: number; toScene: number } | null = null;
      try {
        range = pictureGatedRange(req.user!, videoId, {}).range;
      } catch (err) {
        if (!(err instanceof PicturesNotReadyError)) throw err;
      }
      const saved = await loadSavedPlan(videoId);
      // The AI's proposals and picture notes as they are now (answered, retired by a new picture…), not as saved.
      const shown = saved?.plan.review
        ? {
            ...saved.plan,
            review: {
              ...saved.plan.review,
              ...(await currentReview(req.user!, videoId)),
            },
          }
        : (saved?.plan ?? null);
      res.json({
        plan: shown,
        readyTo: range?.toScene ?? null,
        stale:
          saved !== null &&
          saved.inputsKey !== planInputsKey(req.user!, videoId),
        exported:
          saved !== null &&
          saved.exportedKey === saved.inputsKey &&
          saved.inputsKey === planInputsKey(req.user!, videoId),
        voiceMissing:
          range && voicesOnBuild(req.user!, videoId)
            ? voiceMissingScenes(req.user!, videoId, range)
            : [],
        scenes: range
          ? buildStatusOf(req.user!, videoId, range.toScene, {
              ...(saved?.keys ? { keys: saved.keys } : {}),
              sceneIndices:
                saved?.plan.scenes.map((scene) => scene.sceneIndex) ?? [],
            })
          : [],
      } satisfies SavedEditPlanResponse);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/**
 * POST /api/edit-plan/build — the page's "Dựng": an image video's missing narration is read aloud first (in the
 * video's voice, else its genre's), then the whole video is built (scenes already built reuse the AI's answers)
 * and saved as what the page opens on.
 */
router.post("/build", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, fromScene, toScene, fresh } =
    req.body as EditPlanBuildRequest;
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    // The scenes asked for (else all that are ready); never past the last scene with all its pictures.
    const asked = {
      fromScene: sceneNumber(fromScene),
      toScene: sceneNumber(toScene),
    };
    if (
      asked.fromScene !== undefined &&
      asked.toScene !== undefined &&
      asked.fromScene > asked.toScene
    ) {
      res
        .status(400)
        .json({ error: "Cảnh bắt đầu phải nhỏ hơn hoặc bằng cảnh kết thúc." });
      return;
    }
    res.json(
      await buildReviewedAndSave(
        req.user! as User,
        videoId,
        asked,
        fresh === true,
      ),
    );
  } catch (err) {
    res
      .status(err instanceof PicturesNotReadyError ? 409 : 400)
      .json({ error: errorMessage(err) });
  }
});

/**
 * POST /api/edit-plan/review/apply — the user's answer to the AI's proposals (switch "AI tự sửa" off): the accepted
 * ones are saved as the video's edits, the video is built again and the AI looks at it again (next round); the others
 * are remembered and never proposed again. Nothing accepted: nothing is built (`plan` null).
 */
router.post(
  "/review/apply",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, accept } = req.body as Partial<EditReviewApplyRequest>;
    if (
      !videoId ||
      !Array.isArray(accept) ||
      !accept.every((id) => typeof id === "string")
    ) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const user = req.user! as User;
      // A build running now writes its own proposals: an answer to the old ones would be lost or answered twice.
      if (isBuilding(user.id, videoId)) {
        res.status(409).json({
          error:
            "Video đang được dựng — đợi dựng xong rồi trả lời các đề xuất mới.",
        });
        return;
      }
      const answered = await applyReview(user, videoId, accept);
      if (answered.applied === 0) {
        // The saved plan no longer has proposals waiting.
        const saved = await loadSavedPlan(videoId);
        if (saved?.plan.review)
          await savePlan(videoId, {
            ...saved,
            plan: {
              ...saved.plan,
              review: { ...saved.plan.review, proposals: [] },
            },
          });
        res.json({ plan: null } satisfies EditReviewApplyResponse);
        return;
      }
      const plan = await buildReviewedAndSave(
        user,
        videoId,
        answered.range,
        false,
        answered.round + 1,
      );
      res.json({ plan } satisfies EditReviewApplyResponse);
    } catch (err) {
      res
        .status(
          err instanceof ReviewGoneError || err instanceof PicturesNotReadyError
            ? 409
            : 400,
        )
        .json({ error: errorMessage(err) });
    }
  },
);

/**
 * GET /api/edit-plan/approve?videoId= — the scenes approved and unchanged since (step 2 starts its scene range after
 * them: an approved scene is not picked again).
 */
router.get("/approve", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    res.json({ approved: [...approvedScenesOf(req.user!, videoId)].sort((a, b) => a - b) });
  } catch {
    // No analysed script yet: nothing approved.
    res.json({ approved: [] });
  }
});

/**
 * Golden frames ("khung hình chuẩn"): GET /api/edit-plan/golden?videoId= lists them; POST /api/edit-plan/golden
 * {videoId, shots: ["12/1", …], source?} keeps those shots of the saved build as golden; POST /api/edit-plan/golden/remove
 * {videoId, shots} drops them. Every build after is compared with them (`QA_GOLDEN_SCORE`, `QA_GOLDEN_DRIFT`).
 */
router.get("/golden", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = String(req.query.videoId ?? "");
  const set = await readGolden(videoId);
  res.json({ shots: set.shots.map(({ frame: _frame, ...rest }) => ({ ...rest, hasFrame: Boolean(_frame) })) });
});

router.post("/golden", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, shots, source } = req.body as { videoId?: string; shots?: unknown; source?: unknown };
  if (!videoId || !Array.isArray(shots) || !shots.every((s) => typeof s === "string" && /^\d+\/\d+$/.test(s))) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ: cần danh sách shot dạng \"cảnh/shot\"." });
    return;
  }
  try {
    const saved = await loadSavedPlan(videoId);
    if (!saved) {
      res.status(409).json({ error: "Chưa có bản dựng đã lưu — dựng ở bước 3 trước." });
      return;
    }
    const { version } = loadPlanSetup(req.user! as User, videoId);
    const label = typeof source === "string" && source.trim() ? source.trim().slice(0, 80) : `bản dựng ${saved.plan.builtAt?.slice(0, 16) ?? ""}`;
    res.json(await captureGolden(videoId, saved.plan, version.scenes, shots as string[], label));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** GET /api/edit-plan/scores?videoId= — the video's build scores, newest first (plan giai đoạn 6). */
router.get("/scores", requireAuth, requireVideoAccess, (req, res) => {
  res.json({ scores: listScores(String(req.query.videoId ?? "")) });
});

router.post("/golden/remove", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, shots } = req.body as { videoId?: string; shots?: unknown };
  if (!videoId || !Array.isArray(shots) || !shots.every((s) => typeof s === "string")) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ." });
    return;
  }
  res.json({ removed: await removeGolden(videoId, shots as string[]) });
});

/**
 * POST /api/edit-plan/approve — the scenes the user has approved (the list replaces the old one): the AI's review
 * leaves them alone while what they are made from stays the same. Returns the scenes' status as the build dialog lists it.
 */
router.post("/approve", requireAuth, requireVideoAccess, (req, res) => {
  const { videoId, scenes } = req.body as Partial<EditApproveRequest>;
  if (
    !videoId ||
    !Array.isArray(scenes) ||
    !scenes.every((n) => Number.isInteger(n))
  ) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ." });
    return;
  }
  try {
    const user = req.user! as User;
    const { version } = loadPlanSetup(user, videoId);
    const keys = buildKeysOf(user, videoId).scenes;
    const known = new Set(version.scenes.map((s) => s.index));
    const approved: Record<number, string> = {};
    for (const index of scenes)
      if (known.has(index) && keys[index]) approved[index] = keys[index];
    setApprovedScenes(videoId, approved);
    res.json({ approved: Object.keys(approved).map(Number) });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * GET /api/edit-plan/review/issues?videoId=[&all=1] — the box of problems the AI's look at the builds could not put
 * right (open ones; `all`: the resolved too), and the same as a report to paste.
 */
router.get("/review/issues", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  const issues = listIssues(videoId, req.query.all === "1");
  res.json({
    issues,
    markdown: issuesMarkdown(videoId, issues),
  } satisfies EditReviewIssuesResponse);
});

/**
 * POST /api/edit-plan/review/issues/auto-fix — "AI tự sửa" the problems seen in an exported video: each looked at
 * again on the latest build and fixed by an edit (kept on the next build), sent to step 2, or closed when not there.
 */
router.post("/review/issues/auto-fix", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, ids } = req.body as Partial<EditExportFixRequest>;
  if (!videoId || !Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ." });
    return;
  }
  try {
    const result = await fixExportIssues(req.user!, videoId, ids.slice(0, 60));
    const issues = listIssues(videoId, req.query.all === "1");
    res.json({ ...result, issues, markdown: issuesMarkdown(videoId, issues) } satisfies EditExportFixResponse);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** POST /api/edit-plan/review/issues/resolve — marks problems done (or opens them again). */
router.post(
  "/review/issues/resolve",
  requireAuth,
  requireVideoAccess,
  (req, res) => {
    const { videoId, ids, resolved, skipped } =
      req.body as Partial<EditReviewIssuesResolveRequest>;
    if (
      !videoId ||
      !Array.isArray(ids) ||
      !ids.every((id) => typeof id === "string") ||
      typeof resolved !== "boolean"
    ) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    resolveIssues(videoId, ids, resolved);
    // The user's own mark: later looks leave these closed (and are told not to raise them again).
    markIssuesByUser(videoId, ids, resolved, skipped === true);
    const issues = listIssues(videoId, req.query.all === "1");
    res.json({
      issues,
      markdown: issuesMarkdown(videoId, issues),
    } satisfies EditReviewIssuesResponse);
  },
);

/**
 * The name exports of this video carry: the saved plan's, or, for a film exported before any plan was saved (code
 * videos are exported by the film's own builder), the video's own name, which `buildEditedPlan` falls back to too.
 */
async function exportSlugOf(user: User, videoId: string): Promise<string | null> {
  const saved = await loadSavedPlan(videoId);
  const name = saved?.plan.timeline.name ?? getVideo(user.id, user.role === "admin", videoId)?.name;
  return name ? exportSlug(name) : null;
}

/**
 * Whether a code video's newest export no longer shows the film as it is now: drawn from another fingerprint, or —
 * drawn before fingerprints were kept — older than the last saved hand edit.
 */
async function newestOutdated(user: User, videoId: string, newest: ExportFile | undefined): Promise<boolean> {
  if (!newest || !newest.name.endsWith("_code.mp4") || getVideo(user.id, user.role === "admin", videoId)?.videoFormat !== "code") return false;
  if (newest.madeFrom) return newest.madeFrom !== (await filmFingerprint(user, videoId).catch(() => newest.madeFrom));
  const lastEdit = listEditOps(videoId).at(-1)?.createdAt;
  return !!lastEdit && lastEdit > newest.modifiedAt;
}

/**
 * GET /api/edit-plan/review/exports?videoId= — the videos exported from CapCut for this video (named like its
 * projects, "V<n>_…mp4", in the project's videos/ folder or CapCut's own), newest first.
 */
router.get(
  "/review/exports",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const videoId = req.query.videoId;
    if (typeof videoId !== "string" || !videoId) {
      res.status(400).json({ error: "Thiếu video." });
      return;
    }
    try {
      const saved = await loadSavedPlan(videoId);
      const slug = await exportSlugOf(req.user! as User, videoId);
      const found = slug ? await listExports(slug) : [];
      const outdated = await newestOutdated(req.user! as User, videoId, found[0]);
      res.json({
        exports: found.map(({ path: _path, madeFrom: _madeFrom, ...file }, i) => ({ ...file, ...(i === 0 && outdated ? { outdated: true } : {}) })),
        ...(saved?.plan.builtAt ? { planBuiltAt: saved.plan.builtAt } : {}),
      } satisfies EditReviewExportsResponse);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/**
 * DELETE /api/edit-plan/review/exports?videoId=&name= — deletes one CapCut export of this video (every copy: the
 * project's videos/ folder and CapCut's own). Only a name from the list; returns the list again.
 */
router.delete(
  "/review/exports",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, name } = req.query;
    if (typeof videoId !== "string" || typeof name !== "string" || !name) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const saved = await loadSavedPlan(videoId);
      const slug = await exportSlugOf(req.user! as User, videoId);
      if (!slug || !(await findExport(slug, name))) {
        res.status(404).json({ error: "Không tìm thấy video đã xuất." });
        return;
      }
      if (liveExportLookOf(videoId).active && liveExportLookOf(videoId).name === name) {
        res.status(409).json({ error: "AI đang xem video này — đợi xong rồi xoá." });
        return;
      }
      await deleteExport(slug, name);
      res.json({
        exports: (await listExports(slug)).map(({ path: _path, madeFrom: _madeFrom, ...file }) => file),
        ...(saved?.plan.builtAt ? { planBuiltAt: saved.plan.builtAt } : {}),
      } satisfies EditReviewExportsResponse);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** GET /api/edit-plan/review/exports/live?videoId= — the AI's look at an exported video under way (polled by the page). */
router.get("/review/exports/live", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
  res.json(liveExportLookOf(videoId));
});

/** GET /api/edit-plan/review/exports/sheet?videoId=&index= — one frame sheet the look cut (4 frames), as it shows live. */
router.get("/review/exports/sheet", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
  const index = Number(req.query.index);
  if (!videoId || !Number.isInteger(index) || index < 0) {
    res.status(400).json({ error: "Yêu cầu không hợp lệ." });
    return;
  }
  const file = join(dataDir(), "cache", "review-export", videoId.replace(/[^\w-]/g, ""), `sheet${index}.jpg`);
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Không có khung này." });
  });
});

/**
 * GET /api/edit-plan/exports/video?videoId=&name= — one CapCut export as a video the editor can play (`name` from the
 * list above; Range requests work, so it can be seeked). Only a name from the list is served, never a path.
 */
router.get(
  "/exports/video",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, name } = req.query;
    if (typeof videoId !== "string" || typeof name !== "string" || !name) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const slug = await exportSlugOf(req.user! as User, videoId);
      const file = slug ? await findExport(slug, name) : null;
      if (!file) {
        res.status(404).json({ error: "Không tìm thấy video đã xuất." });
        return;
      }
      res.type("video/mp4");
      res.sendFile(file.path, { acceptRanges: true });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/**
 * POST /api/edit-plan/review/exports — the AI looks at one exported video (by its name from the list above): frames
 * and the facts of its sound, read against the saved build. Changes nothing in the video; what it finds goes to the
 * box of problems.
 */
router.post(
  "/review/exports",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, name } = req.body as Partial<EditReviewExportRequest>;
    if (!videoId || typeof name !== "string" || !name) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      const done = await reviewExport(req.user! as User, videoId, name);
      const issues = listIssues(videoId);
      res.json({
        ...done,
        box: { issues, markdown: issuesMarkdown(videoId, issues) },
      } satisfies EditReviewExportResponse);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/**
 * GET /api/edit-plan/review/pictures-to-redo?videoId= — the pictures that need making (again): none picked yet, sent back
 * by the AI's look at a build, or a seated sprite on a furnished background (a hint). Read from the data, no AI call.
 */
router.get(
  "/review/pictures-to-redo",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const videoId = req.query.videoId;
    if (typeof videoId !== "string" || !videoId) {
      res.status(400).json({ error: "Thiếu video." });
      return;
    }
    try {
      const { version } = loadPlanSetup(req.user!, videoId);
      const resources = listSceneResources(videoId);
      const picked = new Map(
        resources.map(
          (r) =>
            [r.assetId, r.candidate.previewUrl ?? r.candidate.url] as const,
        ),
      );
      // Only notes whose picture is still the one noted: a new image picked since makes a note out of date.
      const { pictures } = await currentReview(req.user!, videoId);
      // Lines the user marked done or skipped are left out, unless asked for (`all=1`).
      const marks = redoMarksOf(videoId);
      const all = req.query.all === "1";
      const listed = picturesToRedo(
          version.scenes,
          picked,
          pictures,
          pictureCheckProblems(req.user!, videoId),
          earlierPicksOf(videoId),
          // Pictures fixed in the image tools: the furniture hint is about the picture before.
          new Set(
            resources
              .filter((r) => r.candidate.description?.startsWith(EDITED_MARK))
              .map((r) => r.assetId),
          ),
          (version.characterRoster ?? []).map((c) => c.name).filter((n) => n.length > 1),
        )
        .map((item) => {
          const key = redoKeyOf(item);
          const mark = marks.get(key);
          // The picture shown is an edit made in the image tools: it can be put back from the line itself.
          const url = item.assetId ? resources.find((r) => r.assetId === item.assetId)?.candidate.url : undefined;
          const fileId = url ? /^\/api\/files\/([^/?#]+)/.exec(url)?.[1] : undefined;
          const edit = fileId ? editOf(req.user!, fileId) : null;
          // Red only when a desk strip was erased from a picture whose desk was already erased (V4 s13/2: the hoodie went).
          const surfaceOf = (note: string | undefined) => {
            const part = note ? /(?:^|\s)bỏ\s+(.+)$/.exec(note)?.[1] : undefined;
            return Boolean(part && isSurfacePart(part));
          };
          const twice = Boolean(edit && surfaceOf(edit.note) && surfaceOf(editOf(req.user!, edit.sourceId)?.note));
          return {
            ...item,
            key,
            ...(mark ? { mark } : {}),
            ...(edit ? { edit: { note: edit.note, surface: twice } } : {}),
          };
        })
        .filter((item) => all || !item.mark);
      res.json({ items: listed });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** POST /api/edit-plan/review/pictures-to-redo/mark — lines of the list marked done or skipped, or unmarked. */
router.post(
  "/review/pictures-to-redo/mark",
  requireAuth,
  requireVideoAccess,
  (req, res) => {
    const { videoId, keys, status } = req.body as Partial<EditPicturesToRedoMarkRequest>;
    if (
      typeof videoId !== "string" ||
      !Array.isArray(keys) ||
      !keys.every((k) => typeof k === "string" && k.length < 600) ||
      !(status === "done" || status === "skipped" || status === null)
    ) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    setRedoMarks(videoId, keys, status);
    res.json({ ok: true });
  },
);

/** GET /api/edit-plan/review/pictures?videoId= — what the AI said only a new picture can fix (still about the pictures picked). */
router.get(
  "/review/pictures",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const videoId = req.query.videoId;
    if (typeof videoId !== "string" || !videoId) {
      res.status(400).json({ error: "Thiếu video." });
      return;
    }
    try {
      // …and what the picture check found wrong (`assets/picture-check.ts`): step 2 writes their prompts again with it.
      const checked: EditReviewPictureNote[] = pictureCheckProblems(
        req.user!,
        videoId,
      ).map((c) => ({
        id: `check-${c.assetId}`,
        sceneIndex: c.sceneIndex,
        shotOrder: c.shotOrder ?? 1,
        problem: c.problems.join(" · "),
        severity: "high",
        assetId: c.assetId,
        asset: c.description.slice(0, 80),
        redo: true,
        notedAt: c.checkedAt,
      }));
      res.json([
        ...(await currentReview(req.user!, videoId)).pictures,
        ...checked,
      ]);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** POST /api/edit-plan/review/pictures — sends picture notes to step 2 to be made again (or takes them back). */
router.post(
  "/review/pictures",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, ids, redo } =
      req.body as Partial<EditReviewPicturesRequest>;
    if (
      !videoId ||
      !Array.isArray(ids) ||
      !ids.every((id) => typeof id === "string") ||
      typeof redo !== "boolean"
    ) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      await setPictureRedo(videoId, ids, redo);
      res.json((await currentReview(req.user!, videoId)).pictures);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** DELETE /api/edit-plan/review/pictures — deletes picture notes the user says are wrong ({ videoId, ids }). */
router.delete(
  "/review/pictures",
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, ids } = req.body as { videoId?: string; ids?: unknown };
    if (!videoId || !Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      await dismissPictureNotes(videoId, ids as string[]);
      res.json((await currentReview(req.user!, videoId)).pictures);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** GET /api/edit-plan/build/progress?videoId= — where the build running now is (not running: `running` false). */
router.get("/build/progress", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  const key = buildProgressKey(req.user!.id, videoId);
  const progress = getBuildProgress(key);
  // The events after the last one the page has (step 3's editor view replays them).
  const after = typeof req.query.after === "string" && /^\d+$/.test(req.query.after) ? Number(req.query.after) : 0;
  res.json(
    progress
      ? { running: true, ...progress, events: buildEventsAfter(key, after) }
      : { running: false, percent: 0, label: "", events: buildEventsAfter(key, after) },
  );
});

/** GET /api/edit-plan/timeline?videoId=&fromScene=&toScene= — builds the video's timeline, with what's missing. */
router.get("/timeline", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    // Made in order: only up to the last scene of the unbroken run of scenes with all their pictures.
    const asked = {
      fromScene: sceneNumber(req.query.fromScene),
      toScene: sceneNumber(req.query.toScene),
    };
    const { range, nextScene } = pictureGatedRange(req.user!, videoId, asked);
    const inputsKey = planInputsKey(req.user!, videoId);
    const keys = buildKeysOf(req.user!, videoId);
    const built = await buildOnce(req.user!, videoId, range);
    const plan: EditPlanResponse = {
      ...built,
      pictureGate: { toScene: range.toScene, nextScene },
      builtAt: new Date().toISOString(),
    };
    // The whole video's build is what the page opens on next time.
    if (asked.fromScene === undefined && asked.toScene === undefined)
      await savePlan(videoId, { plan, inputsKey, keys });
    res.json(plan);
  } catch (err) {
    res
      .status(err instanceof PicturesNotReadyError ? 409 : 400)
      .json({ error: errorMessage(err) });
  }
});

/** POST /api/edit-plan/capcut — writes the timeline as a new project in CapCut's draft folder. */
router.post("/capcut", requireCapcut, requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, ...request } = req.body as CapcutExportRequest;
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    const response: CapcutExportResponse = await exportToCapcut(req.user!, videoId, {
      fromScene: sceneNumber(request.fromScene),
      toScene: sceneNumber(request.toScene),
      restartCapcut: request.restartCapcut,
      renderMp4: request.renderMp4,
      mp4Resolution: request.mp4Resolution,
      force: request.force,
    });
    res.json(response);
  } catch (err) {
    if (err instanceof ExportRefusedError) {
      res.status(409).json({ error: err.message, ...(err.blockers.length ? { blockers: err.blockers } : {}) });
      return;
    }
    res.status(err instanceof PicturesNotReadyError ? 409 : 400).json({ error: errorMessage(err) });
  }
});

/**
 * POST /api/edit-plan/code-mp4 — the plan drawn into an MP4 by Sunbee's own renderer (no CapCut), same gates as
 * `/capcut`; the answer says what only CapCut draws and what hand edits are still in CapCut.
 */
router.post("/code-mp4", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, ...request } = req.body as CodeMp4ExportRequest;
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    const response: CodeMp4ExportResponse = await exportCodeMp4(req.user!, videoId, {
      fromScene: sceneNumber(request.fromScene),
      toScene: sceneNumber(request.toScene),
      ...(request.mp4Resolution && MP4_RESOLUTIONS.includes(request.mp4Resolution) ? { mp4Resolution: request.mp4Resolution } : {}),
      force: request.force === true,
      burnSubtitles: request.burnSubtitles === true,
    });
    res.json(response);
  } catch (err) {
    if (err instanceof ExportRefusedError) {
      res.status(409).json({ error: err.message, ...(err.blockers.length ? { blockers: err.blockers } : {}) });
      return;
    }
    res.status(err instanceof PicturesNotReadyError ? 409 : 400).json({ error: errorMessage(err) });
  }
});

/**
 * GET /api/edit-plan/code-film?videoId= — a code video's plan for its "Dựng" step: the film as drawn, with the saved
 * hand edits on top. Nothing is saved (the saved plan stays as "Hình vẽ" and "Phim" read it).
 */
router.get("/code-film", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    if (getVideo(req.user!.id, req.user!.role === "admin", videoId)?.videoFormat !== "code") {
      res.status(400).json({ error: "Video này không phải video vẽ bằng code." });
      return;
    }
    res.json(await buildEditedPlan(req.user!, videoId));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/**
 * GET /api/edit-plan/media?videoId=&path= — a picture or sound of the plan, for the editor's preview. Only files
 * Sunbee itself holds for this user: its caches (cut frames), the system sound library and the user's own files.
 */
router.get("/media", requireAuth, requireVideoAccess, (req, res) => {
  const path = req.query.path;
  if (typeof path !== "string" || !path) {
    res.status(400).json({ error: "Thiếu đường dẫn." });
    return;
  }
  const file = resolve(path);
  const root = resolve(dataDir());
  const allowed = [
    join(root, "cache"),
    join(root, "system-sounds"),
    join(root, "files", req.user!.role === "admin" ? "" : req.user!.id),
  ];
  if (!allowed.some((dir) => isInsideDir(file, dir)) || !existsSync(file)) {
    res.status(404).json({ error: "Không tìm thấy tệp." });
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.sendFile(file);
});

/** GET /api/edit-plan/capcut/drafts?videoId= — the CapCut projects Sunbee wrote for this video. */
router.get(
  "/capcut/drafts",
  requireCapcut,
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const videoId = req.query.videoId;
    if (typeof videoId !== "string" || !videoId) {
      res.status(400).json({ error: "Thiếu video." });
      return;
    }
    try {
      res.json(await listCapcutDrafts(videoId));
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** POST /api/edit-plan/capcut/pull — what a person changed in one of those projects (nothing is saved yet). */
router.post(
  "/capcut/pull",
  requireCapcut,
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, folderName } = req.body as {
      videoId?: string;
      folderName?: string;
    };
    if (!videoId || !folderName) {
      res.status(400).json({ error: "Thiếu video hoặc dự án CapCut." });
      return;
    }
    try {
      res.json(await pullFromCapcut(videoId, folderName));
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** POST /api/edit-plan/capcut/apply — saves the picked changes of a pull as the video's hand edits. */
router.post(
  "/capcut/apply",
  requireCapcut,
  requireAuth,
  requireVideoAccess,
  async (req, res) => {
    const { videoId, folderName, changeIds } = req.body as {
      videoId?: string;
      folderName?: string;
      changeIds?: unknown;
    };
    if (
      !videoId ||
      !folderName ||
      !Array.isArray(changeIds) ||
      !changeIds.every((id) => typeof id === "string")
    ) {
      res.status(400).json({ error: "Yêu cầu không hợp lệ." });
      return;
    }
    try {
      res.json(
        await applyPulledChanges(
          req.user!,
          videoId,
          folderName,
          changeIds as string[],
        ),
      );
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** GET /api/edit-plan/overrides?videoId= — the video's saved hand edits. */
router.get("/overrides", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  res.json(listEditOps(videoId));
});

/** POST /api/edit-plan/overrides — adds hand edits made in Sunbee (sounds from Sunbee's own library only). */
router.post("/overrides", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, ops } = req.body as { videoId?: string; ops?: unknown };
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    const parsed = await prepareOps(ops);
    assertDataPaths(parsed);
    // A picture laid over the film is one of the caller's own uploads (never another person's file).
    const own = join(resolve(dataDir()), "files", req.user!.role === "admin" ? "" : req.user!.id);
    if (parsed.some((op) => op.kind === "overlay.add" && !isInsideDir(resolve(op.image.path), own))) throw new Error("Chỉ dùng được ảnh bạn đã tải lên.");
    res.json(addEditOps(req.user!.id, videoId, parsed, "sunbee"));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

const overlayUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

/** POST /api/edit-plan/overlay-image — a picture to lay over the film (Dựng → "Chèn ảnh"): stored, measured, given back. */
router.post(
  "/overlay-image",
  requireAuth,
  (req, res, next) => {
    overlayUpload.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({ error: errorMessage(err) });
        return;
      }
      next();
    });
  },
  requireVideoAccess,
  async (req, res) => {
    const file = req.file;
    if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.mimetype)) {
      res.status(400).json({ error: "Chỉ nhận ảnh PNG, JPG, WEBP hoặc GIF." });
      return;
    }
    const stored = await saveFile(req.user!.id, "asset", file.buffer, file.originalname, file.mimetype);
    const saved = getFileForUser(req.user!.id, req.user!.role === "admin", stored.id);
    const size = saved ? await probeMedia(saved.absolutePath).catch(() => null) : null;
    if (!saved || !size?.width || !size.height) {
      res.status(400).json({ error: "Không đọc được kích thước ảnh." });
      return;
    }
    const image: OverlayImage = { path: saved.absolutePath, name: file.originalname.replace(/\.[^.]+$/, ""), width: size.width, height: size.height };
    res.json(image);
  },
);

/** DELETE /api/edit-plan/overrides/:id?videoId= — forgets one hand edit. */
router.delete("/overrides/:id", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = req.query.videoId;
  if (
    typeof videoId !== "string" ||
    !videoId ||
    !deleteEditOp(videoId, String(req.params.id))
  ) {
    res.status(404).json({ error: "Không tìm thấy chỉnh sửa." });
    return;
  }
  res.json({ ok: true });
});

/** GET /api/edit-plan/recipe-choices — CapCut built-ins and sound-effect categories a recipe can use. */
router.get("/recipe-choices", requireAuth, (req, res) => {
  const choices: EditRecipeChoices = {
    ...capcutChoices(),
    sfxCategories: listSfxKitCategories().map((category) => ({
      id: category.id,
      title: category.title,
      installed:
        countAssetsBySourcePack(req.user!.id, `sfxkit:${category.id}`) > 0,
    })),
  };
  res.json(choices);
});

/** POST /api/edit-plan/learn-style — an editing skill (guide + recipe) learned from a sample video link. */
router.post("/learn-style", requireAuth, async (req, res) => {
  try {
    res.json(
      await learnEditingStyle(req.user!, req.body as EditStyleLearnRequest),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** The sprite preview's options from the query: `person=1|0` (else the words decide), `talk=pattern|always|never`. */
function spritePreviewQuery(query: Record<string, unknown>) {
  const person = query.person === "1" ? true : query.person === "0" ? false : undefined;
  const talk = query.talk === "always" || query.talk === "never" ? query.talk : "pattern";
  return { person, talk } as const;
}

/** GET /api/edit-plan/sprite-preview?videoId=&assetId=&person=&talk= — step 2's sprite preview (`SpritePreviewResponse`). */
router.get("/sprite-preview", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, assetId } = req.query;
  if (typeof videoId !== "string" || typeof assetId !== "string" || !videoId || !assetId) {
    res.status(400).json({ error: "Thiếu video hoặc ảnh." });
    return;
  }
  try {
    const { paths: _paths, ...preview } = await spritePreview(req.user!, videoId, assetId, spritePreviewQuery(req.query));
    res.json(preview satisfies SpritePreviewResponse);
  } catch (err) {
    res.status(404).json({ error: errorMessage(err) });
  }
});

/** GET /api/edit-plan/sprite-preview/frame?videoId=&assetId=&person=&i= — one cut frame of the preview (PNG). */
router.get("/sprite-preview/frame", requireAuth, requireVideoAccess, async (req, res) => {
  const { videoId, assetId, i } = req.query;
  if (typeof videoId !== "string" || typeof assetId !== "string" || typeof i !== "string" || !/^\d+$/.test(i)) {
    res.status(400).json({ error: "Thiếu video, ảnh hoặc khung." });
    return;
  }
  try {
    const { paths } = await spritePreview(req.user!, videoId, assetId, spritePreviewQuery(req.query));
    const file = paths[Number(i)];
    if (!file || !isInsideDir(resolve(file), resolve(dataDir()))) {
      res.status(404).json({ error: "Không có khung này." });
      return;
    }
    res.setHeader("Cache-Control", "private, max-age=600");
    res.sendFile(resolve(file));
  } catch (err) {
    res.status(404).json({ error: errorMessage(err) });
  }
});

/**
 * GET /api/edit-plan/build-preview?videoId=&fromScene=&toScene= — the scenes a build covers, with each one's length,
 * words and picked pictures (background, a cut-out), for the editor the page animates while the build runs.
 */
router.get("/build-preview", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = req.query.videoId;
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  const num = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : undefined);
  try {
    const { video, version } = loadPlanSetup(req.user!, videoId);
    const from = num(req.query.fromScene) ?? 1;
    const to = num(req.query.toScene) ?? Number.MAX_SAFE_INTEGER;
    const picks = new Map(listSceneResources(videoId).map((p) => [p.assetId, p.candidate.url]));
    // Each pick as the view shows it: a sprite sheet by its grid (its first cell); a sheet whose grid isn't written
    // down is left out (the whole grid would show).
    const refOf = (a: { id: string; description: string }): SpriteRef | null => {
      const src = picks.get(a.id);
      if (!src) return null;
      if (!isSpriteSheetText(a.description)) return { src, cols: 1, rows: 1 };
      const grid = gridFromDescription(a.description);
      return grid ? { src, cols: grid.cols, rows: grid.rows } : null;
    };
    const scenes: BuildPreviewResponse["scenes"] = version.scenes
      .filter((s) => s.index >= from && s.index <= to)
      .map((s) => {
        const backdrop = s.requiredAssets.filter((a) => (a.layer ?? "scene") === "scene").map(refOf).find((r) => r && r.cols * r.rows === 1);
        const sprite = s.requiredAssets.filter((a) => a.layer === "cutout").map(refOf).find(Boolean);
        return {
          index: s.index,
          seconds: Math.max(1, s.estimatedDurationSec || 4),
          narration: (s.narration ?? "").trim(),
          ...(backdrop ? { backdropUrl: backdrop.src } : {}),
          ...(sprite ? { sprite } : {}),
        };
      });
    const pictures: Record<string, SpriteRef> = {};
    for (const s of version.scenes) {
      if (s.index < from || s.index > to) continue;
      for (const a of s.requiredAssets) {
        const ref = refOf(a);
        if (ref) pictures[a.id] = ref;
      }
    }
    // The plan saved last time, cut to the scenes asked for: the view lays it while the new build works.
    const saved = await loadSavedPlan(videoId);
    const prior = saved ? priorEvents(saved.plan, version, picks).filter((e) => !("scene" in e) || (e.scene >= from && e.scene <= to)) : undefined;
    res.json({ videoName: video.name, scenes, pictures, ...(prior?.length ? { prior } : {}) } satisfies BuildPreviewResponse);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
