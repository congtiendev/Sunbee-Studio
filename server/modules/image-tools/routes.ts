import { liveDuplicatesOf } from "./duplicates-live.js";
import { Router, type Request, type Response } from "express";
import type {
  ImageToolsApplyRequest,
  ImageToolsBackgroundRequest,
  ImageToolsDuplicatesRequest,
  ImageToolsEraseRequest,
  ImageToolsFillRequest,
  ImageToolsMaskRequest,
  ImageToolsProposeRequest,
  ImageToolsRegionsRequest,
  ImageToolsSaveRequest,
} from "../../../shared/image-tools.js";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import {
  NotFoundError,
  applyFix,
  erasePatches,
  fillParts,
  findDuplicates,
  wholeMask,
  imageInfo,
  imageRegions,
  proposeParts,
  removeBackground,
  revertEdit,
  saveEdited,
  surfaceEdits,
  verifyFix,
} from "./service.js";

/** Image tools ("Công cụ ảnh"): element eraser + background remover, mounted at /api/image-tools. */
const router = Router();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Runs a handler; a missing file is a 404, anything else a 400 with its reason. */
const handle =
  (fn: (req: Request) => unknown) =>
  async (req: Request, res: Response) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      res.status(err instanceof NotFoundError ? 404 : 400).json({ error: errorMessage(err) });
    }
  };

const target = (body: Partial<ImageToolsRegionsRequest>) => {
  if (typeof body.fileId !== "string" || !body.fileId) throw new Error("Thiếu ảnh.");
  return {
    fileId: body.fileId,
    ...(typeof body.videoId === "string" && body.videoId ? { videoId: body.videoId } : {}),
    ...(typeof body.assetId === "string" && body.assetId ? { assetId: body.assetId } : {}),
  };
};
const gridOf = (body: Partial<ImageToolsRegionsRequest>) => ({
  grid: { cols: Number(body.grid?.cols) || 1, rows: Number(body.grid?.rows) || 1 },
  frame: Number(body.frame) || 0,
});

/** GET /info?fileId=&videoId=&assetId= — size and sprite grid. */
router.get(
  "/info",
  requireAuth,
  requireVideoAccess,
  handle((req) => imageInfo(req.user!, target(req.query as Partial<ImageToolsRegionsRequest>))),
);

/** POST /regions — one frame split into clickable patches. */
router.post(
  "/regions",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsRegionsRequest>;
    return imageRegions(req.user!, { ...target(body), ...gridOf(body) });
  }),
);

/** POST /propose — the AI picks the patches of the parts named (shown before anything is erased). */
router.post(
  "/propose",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsProposeRequest>;
    return proposeParts(req.user!, {
      ...target(body),
      ...gridOf(body),
      instruction: String(body.instruction ?? "").slice(0, 400),
    });
  }),
);

/** POST /erase — makes the picked patches transparent in every frame (a new picture). */
router.post(
  "/erase",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsEraseRequest>;
    return erasePatches(req.user!, {
      ...target(body),
      ...gridOf(body),
      ids: Array.isArray(body.ids) ? body.ids.map(Number).slice(0, 500) : [],
    });
  }),
);

/** POST /background — makes the plain background transparent (a new picture). */
router.post(
  "/background",
  requireAuth,
  requireVideoAccess,
  handle((req) => removeBackground(req.user!, target(req.body as Partial<ImageToolsBackgroundRequest>))),
);

/** POST /save — keeps the result in the library; from the studio, picks it for the picture. */
router.post(
  "/save",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsSaveRequest>;
    if (typeof body.fileId !== "string" || typeof body.sourceFileId !== "string")
      throw new Error("Thiếu ảnh.");
    return saveEdited(req.user!, {
      fileId: body.fileId,
      sourceFileId: body.sourceFileId,
      ...(typeof body.videoId === "string" && body.videoId ? { videoId: body.videoId } : {}),
      ...(typeof body.assetId === "string" && body.assetId ? { assetId: body.assetId } : {}),
      ...(typeof body.note === "string" ? { note: body.note } : {}),
    });
  }),
);

/** GET /surface-edits?videoId= — the picked pictures that are AI edits which took out a desk strip or edge. */
router.get(
  "/surface-edits",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
    if (!videoId) throw new Error("Thiếu video.");
    return { items: surfaceEdits(req.user!, videoId) };
  }),
);

/** POST /revert — the picture an edit was made from, picked again for every slot that shows the edit. */
router.post(
  "/revert",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as { videoId?: string; assetId?: string; surfaces?: boolean };
    if (!body.videoId || !body.assetId) throw new Error("Thiếu ảnh.");
    return revertEdit(req.user!, { videoId: body.videoId, assetId: body.assetId, surfaces: body.surfaces === true });
  }),
);

/** POST /mask — a whole picture: what SAM takes for the clicked/AI marks (lit before erasing). */
router.post(
  "/mask",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsMaskRequest>;
    return wholeMask(req.user!, { ...target(body), marks: Array.isArray(body.marks) ? body.marks : [] });
  }),
);

/** POST /fill — a whole picture: the marked parts removed, what was behind painted in (a new picture). */
router.post(
  "/fill",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsFillRequest>;
    return fillParts(req.user!, { ...target(body), marks: Array.isArray(body.marks) ? body.marks : [] });
  }),
);

/** POST /verify — the AI compares a picture before and after an automatic fix: is the fault gone, nothing torn? */
router.post(
  "/verify",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as { beforeFileId?: string; afterFileId?: string; grid?: { cols?: number; rows?: number }; problem?: string };
    if (!body.beforeFileId || !body.afterFileId) throw new Error("Thiếu ảnh.");
    return verifyFix(req.user!, {
      beforeFileId: body.beforeFileId,
      afterFileId: body.afterFileId,
      grid: { cols: Number(body.grid?.cols) || 1, rows: Number(body.grid?.rows) || 1 },
      problem: String(body.problem ?? ""),
    });
  }),
);

/** GET /duplicates/live?videoId= — the duplicates look under way, shot by shot (polled by the page). */
router.get("/duplicates/live", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId : "";
  res.json(liveDuplicatesOf(videoId));
});

/** POST /duplicates — the AI looks at each shot's layers for a thing shown twice and proposes which copy goes. */
router.post(
  "/duplicates",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsDuplicatesRequest>;
    if (typeof body.videoId !== "string" || !body.videoId) throw new Error("Thiếu video.");
    return findDuplicates(req.user!, {
      videoId: body.videoId,
      ...(Number.isInteger(body.fromScene) ? { fromScene: body.fromScene } : {}),
      ...(Number.isInteger(body.toScene) ? { toScene: body.toScene } : {}),
    });
  }),
);

/** POST /apply — takes one proposed part out and saves the result, picked for every slot that showed the picture. */
router.post(
  "/apply",
  requireAuth,
  requireVideoAccess,
  handle((req) => {
    const body = req.body as Partial<ImageToolsApplyRequest>;
    if (!body.videoId || !body.assetId || !body.fileId || !Array.isArray(body.marks)) throw new Error("Thiếu ảnh hoặc chỗ cần xoá.");
    return applyFix(req.user!, {
      videoId: body.videoId,
      assetId: body.assetId,
      fileId: body.fileId,
      grid: { cols: Number(body.grid?.cols) || 1, rows: Number(body.grid?.rows) || 1 },
      marks: body.marks,
      ...(typeof body.note === "string" ? { note: body.note.slice(0, 200) } : {}),
    });
  }),
);

export default router;
