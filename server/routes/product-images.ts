import { Router } from "express";
import multer from "multer";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_REFERENCES,
  needsProductImages,
  type ProductPhotosState,
} from "../../shared/product-images.js";
import type { Video } from "../../shared/types.js";
import { requireAuth } from "../middleware/require-auth.js";
import { insertProductPhotos } from "../modules/assets/product-photo-insert.js";
import { logger } from "../services/logger.js";
import {
  makeProductPhotoPlan,
  productOf,
  scriptKeyOf,
} from "../modules/assets/product-photo-plan-service.js";
import { loadPlanSetup } from "../modules/edit-plan/plan-setup.js";
import {
  addProductImage,
  getProductImage,
  getProductPhotoPlan,
  listProductImages,
  listProductReferences,
  removeProductImage,
  restoreProductImage,
  saveProductPhotoPlan,
  setProductImageCutout,
} from "../services/db/product-images-repo.js";
import { getVideo } from "../services/db/videos-repo.js";
import { removeBackground } from "../modules/image-tools/service.js";
import { deleteFile, saveFile } from "../services/storage/files.js";

/** A sales video's product photos (`/api/videos/:id/product-images`), added in step 2. */
const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PRODUCT_IMAGE_BYTES },
});

/** Multer decodes multipart filenames as latin1; browsers send UTF-8. */
function decodeFilename(name: string): string {
  const decoded = Buffer.from(name, "latin1").toString("utf-8");
  return decoded.includes("�") ? name : decoded;
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : "Không làm được.";

type Req = Parameters<Parameters<typeof router.get>[1]>[0];
type Res = Parameters<Parameters<typeof router.get>[1]>[1];

/** The video, or a 404 when it isn't the caller's (never trust the id from the client). */
function videoOf(req: Req, res: Res): Video | null {
  const video = getVideo(
    req.user!.id,
    req.user!.role === "admin",
    String(req.params.id),
  );
  if (!video) res.status(404).json({ error: "Không tìm thấy video." });
  return video;
}

/** A plan's key is a hash of the scenes' words (a plan first kept under a script version's id is told apart by that). */
const SCRIPT_KEY = /^[0-9a-f]{40}$/;

/** The photos as they are now go into the planned shots (nothing happens before shots are planned). */
function layInShots(req: Req, video: Video): void {
  if (!video.scriptVersionId) return;
  try {
    insertProductPhotos(req.user!, video.id, video.scriptVersionId);
  } catch (err) {
    logger.warn("product photos into shots", { error: errorMessage(err) });
  }
}

function stateOf(req: Req, video: Video): ProductPhotosState {
  let scriptKey: string | null = null;
  let version: ReturnType<typeof loadPlanSetup>["version"] | null = null;
  try {
    version = loadPlanSetup(req.user!, video.id).version;
    scriptKey = scriptKeyOf(version.scenes);
  } catch {
    /* no analyzed script yet */
  }
  let plan = getProductPhotoPlan(video.id);
  // A plan kept under a script version's id was made from that version's scenes, which are the video's now: keep it under their key.
  if (plan && scriptKey && !SCRIPT_KEY.test(plan.scriptKey)) {
    plan = saveProductPhotoPlan(video.id, scriptKey, plan.photos);
  }
  return {
    required: needsProductImages(video.videoGenre),
    images: listProductImages(video.id),
    references: listProductReferences(video.id),
    plan,
    analyzed: scriptKey !== null,
    stale: plan !== null && scriptKey !== null && plan.scriptKey !== scriptKey,
    product:
      plan && version ? productOf(video.name, plan, version) : video.name,
  };
}

router.get("/:id/product-images", requireAuth, (req, res) => {
  const video = videoOf(req, res);
  if (!video) return;
  res.json(stateOf(req, video));
});

/** Reads the analyzed scenes again and decides how many product photos they ask for (it is also done when step 1 finishes). */
router.post("/:id/product-images/plan", requireAuth, async (req, res) => {
  const video = videoOf(req, res);
  if (!video) return;
  try {
    await makeProductPhotoPlan(
      req.user!,
      video,
      loadPlanSetup(req.user!, video.id).version,
    );
    res.json(stateOf(req, video));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

router.post(
  "/:id/product-images",
  requireAuth,
  (req, res, next) => {
    if (!videoOf(req, res)) return;
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          error: `Ảnh quá lớn. Giới hạn ${MAX_PRODUCT_IMAGE_BYTES / 1024 / 1024}MB.`,
        });
        return;
      }
      if (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Không đọc được ảnh.",
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const video = getVideo(
      req.user!.id,
      req.user!.role === "admin",
      String(req.params.id),
    );
    if (!video) {
      res.status(404).json({ error: "Không tìm thấy video." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "Chưa chọn ảnh." });
      return;
    }
    if (!req.file.mimetype.startsWith("image/")) {
      res.status(400).json({ error: "Chỉ nhận file ảnh." });
      return;
    }
    const name = decodeFilename(req.file.originalname);
    // A reference photo (the user's own, attached to the ChatGPT prompts): fills no place and is never laid in a shot.
    if ((req.body as { reference?: unknown }).reference === "1") {
      if (listProductReferences(video.id).length >= MAX_PRODUCT_REFERENCES) {
        res.status(400).json({
          error: `Tối đa ${MAX_PRODUCT_REFERENCES} ảnh tham chiếu cho một video.`,
        });
        return;
      }
      const stored = await saveFile(
        req.user!.id,
        "product-image",
        req.file.buffer,
        name,
        req.file.mimetype,
      );
      res.json(
        addProductImage(
          video.id,
          stored.id,
          name.replace(/\.[^.]+$/, ""),
          null,
          true,
        ),
      );
      return;
    }
    const images = listProductImages(video.id);
    if (images.length >= MAX_PRODUCT_IMAGES) {
      res.status(400).json({
        error: `Tối đa ${MAX_PRODUCT_IMAGES} ảnh sản phẩm cho một video.`,
      });
      return;
    }
    // The place of the plan this photo is for (sent by that place's button), if it is a free one.
    const asked = Number((req.body as { slot?: unknown }).slot);
    const plan = getProductPhotoPlan(video.id);
    const slot =
      Number.isInteger(asked) &&
      plan &&
      asked >= 0 &&
      asked < plan.photos.length
        ? asked
        : null;
    if (slot !== null && images.some((i) => i.slot === slot)) {
      res.status(400).json({ error: "Chỗ này đã có ảnh: xoá ảnh cũ trước." });
      return;
    }
    const stored = await saveFile(
      req.user!.id,
      "product-image",
      req.file.buffer,
      name,
      req.file.mimetype,
    );
    const image = addProductImage(
      video.id,
      stored.id,
      name.replace(/\.[^.]+$/, ""),
      slot,
    );
    layInShots(req, video);
    res.json(image);
  },
);

/** Takes the plain background out of a photo (a new picture; the photo as added is kept to put back). */
router.post(
  "/:id/product-images/:imageId/background",
  requireAuth,
  async (req, res) => {
    const video = videoOf(req, res);
    if (!video) return;
    const image = getProductImage(video.id, String(req.params.imageId));
    if (!image) {
      res.status(404).json({ error: "Không tìm thấy ảnh." });
      return;
    }
    if (image.cutout) {
      res.status(400).json({ error: "Ảnh này đã xoá nền." });
      return;
    }
    try {
      const result = await removeBackground(req.user!, {
        fileId: image.fileId,
        photo: true,
      });
      setProductImageCutout(video.id, image.id, result.fileId);
      layInShots(req, video);
      res.json(getProductImage(video.id, image.id));
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** Puts a photo back as it was added (its cutout is deleted). */
router.post(
  "/:id/product-images/:imageId/restore",
  requireAuth,
  async (req, res) => {
    const video = videoOf(req, res);
    if (!video) return;
    const cutoutFile = restoreProductImage(
      video.id,
      String(req.params.imageId),
    );
    if (!cutoutFile) {
      res.status(400).json({ error: "Ảnh này chưa xoá nền." });
      return;
    }
    await deleteFile(req.user!.id, req.user!.role === "admin", cutoutFile);
    layInShots(req, video);
    res.json(getProductImage(video.id, String(req.params.imageId)));
  },
);

router.delete("/:id/product-images/:imageId", requireAuth, async (req, res) => {
  const video = videoOf(req, res);
  if (!video) return;
  const files = removeProductImage(video.id, String(req.params.imageId));
  if (!files) {
    res.status(404).json({ error: "Không tìm thấy ảnh." });
    return;
  }
  for (const id of files)
    await deleteFile(req.user!.id, req.user!.role === "admin", id);
  res.json({ ok: true });
});

export default router;
