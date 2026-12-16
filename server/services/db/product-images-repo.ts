import { randomUUID } from "node:crypto";
import {
  type ProductPhotoNeed,
  type ProductPhotoPlan,
  type VideoProductImage,
} from "../../../shared/product-images.js";
import { getDb } from "./client.js";

interface Row {
  id: string;
  video_id: string;
  file_id: string;
  name: string;
  slot: number | null;
  original_file_id: string | null;
  reference: number;
  created_at: string;
}

const toImage = (row: Row): VideoProductImage => ({
  id: row.id,
  videoId: row.video_id,
  fileId: row.file_id,
  name: row.name,
  slot: row.slot,
  cutout: row.original_file_id !== null,
  reference: row.reference === 1,
  createdAt: row.created_at,
});

/** The photos that fill the plan's places (reference photos are not among them: see `listProductReferences`). */
export function listProductImages(videoId: string): VideoProductImage[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM video_product_images WHERE video_id = ? AND reference = 0 ORDER BY created_at, rowid",
    )
    .all(videoId) as Row[];
  return rows.map(toImage);
}

/** The user's own photos of the product, attached to the ChatGPT prompts; never laid in a shot. */
export function listProductReferences(videoId: string): VideoProductImage[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM video_product_images WHERE video_id = ? AND reference = 1 ORDER BY created_at, rowid",
    )
    .all(videoId) as Row[];
  return rows.map(toImage);
}

export function getProductImage(
  videoId: string,
  id: string,
): VideoProductImage | null {
  const row = getDb()
    .prepare("SELECT * FROM video_product_images WHERE id = ? AND video_id = ?")
    .get(id, videoId) as Row | undefined;
  return row ? toImage(row) : null;
}

export function addProductImage(
  videoId: string,
  fileId: string,
  name: string,
  slot: number | null = null,
  reference = false,
): VideoProductImage {
  const row: Row = {
    id: randomUUID(),
    video_id: videoId,
    file_id: fileId,
    name,
    slot,
    original_file_id: null,
    reference: reference ? 1 : 0,
    created_at: new Date().toISOString(),
  };
  getDb()
    .prepare(
      "INSERT INTO video_product_images (id, video_id, file_id, name, slot, original_file_id, reference, created_at) VALUES (@id, @video_id, @file_id, @name, @slot, @original_file_id, @reference, @created_at)",
    )
    .run(row);
  return toImage(row);
}

/** Removes one photo of the video; gives the files it held (to delete them), or null when it isn't the video's. */
export function removeProductImage(
  videoId: string,
  id: string,
): string[] | null {
  const row = getDb()
    .prepare("SELECT * FROM video_product_images WHERE id = ? AND video_id = ?")
    .get(id, videoId) as Row | undefined;
  if (!row) return null;
  getDb().prepare("DELETE FROM video_product_images WHERE id = ?").run(id);
  return [row.file_id, ...(row.original_file_id ? [row.original_file_id] : [])];
}

/** The photo's background was taken out: the new picture takes its place, the photo as added is kept to put back. */
export function setProductImageCutout(
  videoId: string,
  id: string,
  cutoutFileId: string,
): void {
  getDb()
    .prepare(
      "UPDATE video_product_images SET original_file_id = file_id, file_id = ? WHERE id = ? AND video_id = ? AND original_file_id IS NULL",
    )
    .run(cutoutFileId, id, videoId);
}

/** Puts the photo as added back; gives the cutout's file (to delete it), or null when it had none. */
export function restoreProductImage(
  videoId: string,
  id: string,
): string | null {
  const row = getDb()
    .prepare("SELECT * FROM video_product_images WHERE id = ? AND video_id = ?")
    .get(id, videoId) as Row | undefined;
  if (!row?.original_file_id) return null;
  getDb()
    .prepare(
      "UPDATE video_product_images SET file_id = original_file_id, original_file_id = NULL WHERE id = ?",
    )
    .run(id);
  return row.file_id;
}

export function setProductImageSlot(
  videoId: string,
  id: string,
  slot: number | null,
): void {
  getDb()
    .prepare(
      "UPDATE video_product_images SET slot = ? WHERE id = ? AND video_id = ?",
    )
    .run(slot, id, videoId);
}

export function getProductPhotoPlan(videoId: string): ProductPhotoPlan | null {
  const row = getDb()
    .prepare(
      "SELECT version_id, plan_json FROM video_product_photo_plans WHERE video_id = ?",
    )
    .get(videoId) as { version_id: string; plan_json: string } | undefined;
  if (!row) return null;
  return {
    scriptKey: row.version_id,
    photos: JSON.parse(row.plan_json) as ProductPhotoNeed[],
  };
}

/** Keeps what the scenes ask for; a photo whose place no longer exists loses it (it fills the first empty one instead). */
export function saveProductPhotoPlan(
  videoId: string,
  scriptKey: string,
  photos: ProductPhotoNeed[],
): ProductPhotoPlan {
  const db = getDb();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO video_product_photo_plans (video_id, version_id, plan_json, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(video_id) DO UPDATE SET version_id = excluded.version_id, plan_json = excluded.plan_json, updated_at = excluded.updated_at`,
    ).run(videoId, scriptKey, JSON.stringify(photos), new Date().toISOString());
    db.prepare(
      "UPDATE video_product_images SET slot = NULL WHERE video_id = ? AND slot >= ?",
    ).run(videoId, photos.length);
  })();
  return { scriptKey, photos };
}
