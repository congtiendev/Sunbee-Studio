import { readyNote, readyRange, skippedScenes } from "./export-gate.js";
import {
  nextDraftVersion,
  recordDraftVersion,
  removeOlderDrafts,
} from "./draft-versions.js";
import { PicturesNotReadyError, pictureGatedRange } from "./picture-gate.js";
import { Router } from "express";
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
  EditReviewIssuesResolveRequest,
  EditReviewIssuesResponse,
  EditReviewApplyResponse,
  EditReviewPicturesRequest,
} from "../../../shared/edit-plan.js";
import type { User } from "../../../shared/types.js";
import { restartCapcut } from "./capcut-launch.js";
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
  resolveIssues,
} from "./review/issues-repo.js";
import { picturesToRedo } from "./review/pictures-to-redo.js";
import { EDITED_MARK } from "../image-tools/service.js";
import { pictureCheckProblems } from "../assets/picture-check.js";
import { earlierPicksOf, listSceneResources } from "../assets/repo.js";
import { exportSlug, listExports } from "./review/export-files.js";
import { reviewExport } from "./review/export-review.js";
import {
  buildOnce,
  buildReviewedAndSave,
  isBuilding,
} from "./build-service.js";
import { buildProgressKey, getBuildProgress } from "./build-progress.js";
import {
  approvedScenesOf,
  buildKeysOf,
  buildStatusOf,
  planInputsKey,
  voiceMissingScenes,
  voicesOnBuild,
} from "./build-inputs.js";
import { loadSavedPlan, savePlan } from "./saved-plans.js";
import { setApprovedScenes } from "../../services/db/videos-repo.js";
import { loadPlanSetup } from "./plan-setup.js";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { dataDir, isInsideDir } from "../../env.js";
import { versionedDraftName } from "../../services/capcut/paths.js";
import { writeCapcutDraft } from "../../services/capcut/writer.js";
import { QA_REPORT_FILE, qaReportMarkdown } from "./qa-report.js";
import { capcutChoices } from "../../services/capcut/lookup.js";
import { countAssetsBySourcePack } from "../assets/repo.js";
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

/** POST /api/edit-plan/review/issues/resolve — marks problems done (or opens them again). */
router.post(
  "/review/issues/resolve",
  requireAuth,
  requireVideoAccess,
  (req, res) => {
    const { videoId, ids, resolved } =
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
    const issues = listIssues(videoId, req.query.all === "1");
    res.json({
      issues,
      markdown: issuesMarkdown(videoId, issues),
    } satisfies EditReviewIssuesResponse);
  },
);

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
      const found = saved
        ? await listExports(exportSlug(saved.plan.timeline.name))
        : [];
      res.json({
        exports: found.map(({ path: _path, ...file }) => file),
        ...(saved?.plan.builtAt ? { planBuiltAt: saved.plan.builtAt } : {}),
      } satisfies EditReviewExportsResponse);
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
      res.json({
        items: picturesToRedo(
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
        ),
      });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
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
  const progress = getBuildProgress(buildProgressKey(req.user!.id, videoId));
  res.json(
    progress
      ? { running: true, ...progress }
      : { running: false, percent: 0, label: "" },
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

/**
 * The saved plan, when it is the plan of exactly these scenes and what it was built from is as it was (same fingerprint):
 * then it IS what a build now would give, so the export can use it. Null: build.
 */
async function savedPlanFor(
  user: { id: string; role: "user" | "admin" },
  videoId: string,
  range: { fromScene: number; toScene: number },
): Promise<EditPlanResponse | null> {
  const saved = await loadSavedPlan(videoId);
  if (!saved || saved.inputsKey !== planInputsKey(user, videoId)) return null;
  const scenes = saved.plan.scenes.map((scene) => scene.sceneIndex);
  if (
    scenes.length === 0 ||
    Math.min(...scenes) !== range.fromScene ||
    Math.max(...scenes) !== range.toScene
  )
    return null;
  return saved.plan;
}

/** POST /api/edit-plan/capcut — writes the timeline as a new project in CapCut's draft folder. */
router.post("/capcut", requireAuth, requireVideoAccess, async (req, res) => {
  const {
    videoId,
    fromScene,
    toScene,
    restartCapcut: restart,
  } = req.body as CapcutExportRequest;
  if (!videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return;
  }
  try {
    // Made in order: never past the unbroken run of scenes with all their pictures.
    const gated = pictureGatedRange(req.user!, videoId, {
      fromScene: sceneNumber(fromScene),
      toScene: sceneNumber(toScene),
    });
    // The plan just built for these very scenes, when nothing it was made from has changed since: written as it is,
    // not built a second time (the build itself is most of the work).
    const fromSaved = await savedPlanFor(req.user!, videoId, gated.range);
    const asked =
      fromSaved ?? (await buildEditedPlan(req.user!, videoId, gated.range));
    // Scenes with a picture for every shot become a CapCut project (voiced or not): the first run of them.
    const range = readyRange(asked);
    if (!range) {
      res.status(409).json({
        error:
          "Chưa có cảnh nào sẵn sàng để xuất: cần hình cho mọi shot (bước Tài nguyên).",
      });
      return;
    }
    const note = readyNote(asked, range);
    const plan =
      skippedScenes(asked, range).length > 0
        ? await buildEditedPlan(req.user!, videoId, range)
        : asked;
    // Each export is the video's next version, named so CapCut's list shows it: "V3_canh1-5_<video>".
    const version = await nextDraftVersion(videoId);
    const draft = await writeCapcutDraft(plan.timeline, {
      folderName: versionedDraftName(plan.timeline.name, version, {
        from: range.fromScene,
        to: range.toScene,
      }),
    });
    await recordDraftVersion(videoId, version);
    // The saved build now has its CapCut draft: opening the step again exports nothing until something changes.
    if (fromSaved && plan === asked) {
      const saved = await loadSavedPlan(videoId);
      if (saved && saved.inputsKey === planInputsKey(req.user!, videoId))
        await savePlan(videoId, { ...saved, exportedKey: saved.inputsKey });
    }
    // The QA report goes into the new project folder (CapCut ignores it).
    await writeFile(
      join(draft.folderPath, QA_REPORT_FILE),
      qaReportMarkdown(plan, {
        folderName: draft.folderName,
        builtAt: new Date(),
      }),
    );
    // The older versions of this video go (one project per video in CapCut), but never one with hand changes not
    // pulled in yet.
    const cleanup = await removeOlderDrafts(videoId, draft.folderName);
    // Closing and reopening CapCut only when no older project of this video is left with changes not read back yet.
    const restarted =
      restart === true
        ? cleanup.kept.length > 0
          ? {
              note: "Không đóng CapCut: còn bản cũ có chỉnh tay chưa kéo về Sunbee.",
            }
          : await restartCapcut()
        : { note: "" };
    const notes = [
      note,
      restarted.note,
      cleanup.removed.length
        ? `Đã xoá ${cleanup.removed.length} bản cũ của video này trong CapCut.`
        : "",
      cleanup.kept.length
        ? `Giữ lại ${cleanup.kept.join(", ")}: có chỉnh tay trong CapCut chưa kéo về Sunbee (hoặc CapCut đang mở dự án đó) — kéo về ở bước 3 rồi lần xuất sau sẽ xoá.`
        : "",
    ].filter(Boolean);
    const response: CapcutExportResponse = {
      folderName: draft.folderName,
      folderPath: draft.folderPath,
      durationMs: draft.durationMs,
      warnings: plan.warnings,
      ...(notes.length ? { note: notes.join(" ") } : {}),
    };
    res.json(response);
  } catch (err) {
    res
      .status(err instanceof PicturesNotReadyError ? 409 : 400)
      .json({ error: errorMessage(err) });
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
    res.json(addEditOps(req.user!.id, videoId, parsed, "sunbee"));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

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

export default router;
