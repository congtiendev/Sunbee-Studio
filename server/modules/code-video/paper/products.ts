import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { User } from "../../../../shared/types.js";
import { getProductPhotoPlan, listProductImages } from "../../../services/db/product-images-repo.js";
import { getFileForUser } from "../../../services/storage/files.js";

/** One real photo of the product (background taken out), copied beside the scene so the page can load it. */
export interface ProductPhoto {
  /** The file name in the scene's folder, loaded as `./product-1.png`. */
  file: string;
  /** What the photo shows (the view of the product). */
  label: string;
  /** The scenes this view is planned for (empty: not planned for any in particular). */
  scenes: number[];
  width: number;
  height: number;
  /** A transparent PNG (the cut-out); otherwise the photo still has its own background. */
  transparent: boolean;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Size and alpha of a PNG from its header (IHDR); null for any other file. */
function pngInfo(bytes: Buffer): { width: number; height: number; alpha: boolean } | null {
  if (bytes.length < 26 || !bytes.subarray(0, 8).equals(PNG)) return null;
  const colour = bytes[25]!;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), alpha: colour === 4 || colour === 6 || colour === 3 };
}

/**
 * The video's real product photos (step 2 of a sales video: the photos with their background taken out), copied into
 * `dir` as `product-<n>.png` and listed for the AI. The user's reference photos are not among them (they keep the
 * hand or the table they were taken with). Empty for a video without product photos.
 */
export async function productPhotosInto(user: User, videoId: string, dir: string): Promise<ProductPhoto[]> {
  const plan = getProductPhotoPlan(videoId);
  const out: ProductPhoto[] = [];
  await mkdir(dir, { recursive: true });
  for (const image of listProductImages(videoId)) {
    const stored = getFileForUser(user.id, user.role === "admin", image.fileId);
    if (!stored) continue;
    const info = pngInfo(await readFile(stored.absolutePath));
    if (!info) continue;
    const need = image.slot !== null ? plan?.photos[image.slot] : undefined;
    const file = `product-${out.length + 1}.png`;
    await copyFile(stored.absolutePath, join(dir, file));
    out.push({ file, label: need?.label ?? image.name, scenes: need?.scenes ?? [], width: info.width, height: info.height, transparent: info.alpha });
  }
  return out;
}

/** The photos a scene shows: the views planned for it, or every view when none is planned for this scene. */
export const photosOfScene = (photos: ProductPhoto[], index: number): ProductPhoto[] => {
  const own = photos.filter((p) => p.scenes.includes(index));
  return own.length ? own : photos;
};
