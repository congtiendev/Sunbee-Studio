import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AssetBox, RequiredAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { logger } from "../../services/logger.js";
import { runImageTool } from "../image-tools/eraser.js";
import { gridFromDescription, isSpriteSheet, sheetGridInImage, type SpriteGrid } from "./sprites.js";

/**
 * Finding a layer's picture in its shot's SCENE THUMBNAIL by its pixels (`eraser.py locate`): the one measure the builder
 * lays a layer by (`layer-boxes.ts`, `shot-layout/drawing.ts`) and step 2's picture check measures every picked layer with
 * (`assets/thumbnail-check.ts`) — so a layer drawn differently from its thumbnail is caught when it is picked, not at the
 * build. Both share the thresholds, the way `locate` is asked and the cache of its answers.
 */

/** A picked picture on disk (`fileId` names it: a new pick is a new layout). */
export interface PickedPicture {
  fileId: string;
  path: string;
  /** Its size, to read a sprite sheet's grid off the picture when its words call it a single one. */
  width?: number;
  height?: number;
}

/** The grid of a picture's frames: from its words, else (a cutout) the one seen in it (`sheetGridInImage`). */
export async function gridOf(picture: PickedPicture, asset: RequiredAsset): Promise<SpriteGrid | null> {
  if (isSpriteSheet(asset.description)) return gridFromDescription(asset.description);
  if (asset.layer !== "cutout" || !picture.width || !picture.height) return null;
  return sheetGridInImage(picture.path, picture.width, picture.height).catch(() => null);
}

const hashOf = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);

/** Where each layer was found in its shot's scene thumbnail by its pixels (`locate`), per thumbnail + picture + box. */
const locatedFile = () => join(dataDir(), "cache", "layer-boxes", "located.json");
/** A pixel match this good is where the layer is (correlation of its outline's grey; a wrong place scores ~0.2–0.4). */
export const LOCATE_MIN_SCORE = 0.55;
/** A match moved further than this from the AI's box (share of the frame) is another thing that looks alike: not taken. */
export const LOCATE_MAX_SHIFT = 0.15;
/**
 * A weaker pixel match still counts when an AI, looking at the same thumbnail, put the layer in the same place at the
 * same size (two independent readings agree): the thumbnail is drawn separately from the layer's picture, so the same
 * drawing redrawn scores 0.4–0.55 (measured on "Nếu - Thì" s4/1, s5/1, s5/2), a wrong place 0.2–0.4 — and a small item on
 * a look-alike (the bouquet of s4/2 on a flower pillar) up to 0.55, which the AI's box then disagrees with.
 */
export const LOCATE_AGREED_SCORE = 0.4;
export const LOCATE_AGREED_SHIFT = 0.08;
export const LOCATE_AGREED_SIZE = 1.3;
/**
 * A redrawn person in another pose of the thumbnail scores lower still (the groom of s3/2 and s4/1, 2/12/2026: 0.36 on
 * the right spot): counted when the two readings agree closely — a wrong spot that low lands this near the AI's box
 * only by chance.
 */
export const LOCATE_CLOSE_SCORE = 0.3;
export const LOCATE_CLOSE_SHIFT = 0.04;
export const LOCATE_CLOSE_SIZE = 1.15;

export interface Located {
  found: boolean;
  score?: number;
  flipped?: boolean;
  box?: [number, number, number, number];
  /** Which frame of the sheet matched (row by row from the top left). */
  frame?: number;
  /** The thumbnail's size in pixels (its box is in shares of it). */
  size?: [number, number];
}

/**
 * How `locate` is asked around an AI's box: the drawing of the picture's first frame cut to what is drawn (`trim` — the
 * builder lays a sprite by its drawing, not by the sheet cell), every frame of a sheet tried (`frame: "all"` — the
 * thumbnail may draw any of its poses), allowed past the thumbnail's edges (`edge`), at sizes 0.6–1.6 of the box. Part of
 * the cache key: a new way re-measures.
 */
export const LOCATE_WAY = { trim: true, edge: 0.35, frame: "all", scales: Array.from({ length: 21 }, (_, i) => Math.round((0.6 + 0.05 * i) * 100) / 100) };
/** Around a box nobody read off the thumbnail (the shot plan's): a wider window and more sizes. */
export const LOCATE_WAY_PLANNED = { ...LOCATE_WAY, pad: 0.3, scales: Array.from({ length: 33 }, (_, i) => Math.round((0.4 + 0.05 * i) * 100) / 100) };
/**
 * With no box at all: the whole thumbnail, the picture 20–100% of its width (smaller, a template matches the grain of
 * anything: a sprite found at 10% of the width scored 0.53–0.56 on the wrong spot, 2/12/2026). The weakest search — used
 * only when neither the thumbnail's reading nor the shot plan gives a box.
 */
export const LOCATE_WAY_WIDE = { ...LOCATE_WAY, pad: 0, scales: Array.from({ length: 17 }, (_, i) => Math.round((0.2 + 0.05 * i) * 100) / 100) };
/** The search box of a wide search: the whole thumbnail. */
export const WHOLE_THUMBNAIL: AssetBox = { left: 0, top: 0, width: 1, height: 1 };

/**
 * The thumbnail laid over the frame the way a background is (cover, centred): a box in its shares → the frame's, and
 * back. Without its size, the thumbnail is taken to be the frame's shape.
 */
export function coverOf(canvas: { width: number; height: number }, size: [number, number] | undefined) {
  const [tw, th] = size ?? [canvas.width, canvas.height];
  const k = Math.max(canvas.width / tw, canvas.height / th);
  const ox = (tw * k - canvas.width) / 2;
  const oy = (th * k - canvas.height) / 2;
  return {
    toFrame: (b: AssetBox): AssetBox => ({
      left: (b.left * tw * k - ox) / canvas.width,
      top: (b.top * th * k - oy) / canvas.height,
      width: (b.width * tw * k) / canvas.width,
      height: (b.height * th * k) / canvas.height,
    }),
    toThumb: (b: AssetBox): AssetBox => ({
      left: (b.left * canvas.width + ox) / (tw * k),
      top: (b.top * canvas.height + oy) / (th * k),
      width: (b.width * canvas.width) / (tw * k),
      height: (b.height * canvas.height) / (th * k),
    }),
  };
}

/** How far a match (frame shares) is from a box someone read off the thumbnail, and whether the two readings agree. */
export function againstBox(score: number, at: AssetBox, box: AssetBox): { shift: number; sizeRatio: number; agreed: boolean } {
  const shift = Math.max(
    Math.abs(at.left + at.width / 2 - (box.left + box.width / 2)),
    Math.abs(at.top + at.height / 2 - (box.top + box.height / 2)),
  );
  const sizeRatio = Math.max(at.height / Math.max(1e-6, box.height), box.height / Math.max(1e-6, at.height));
  const agreed =
    (score >= LOCATE_AGREED_SCORE && shift <= LOCATE_AGREED_SHIFT && sizeRatio <= LOCATE_AGREED_SIZE) ||
    (score >= LOCATE_CLOSE_SCORE && shift <= LOCATE_CLOSE_SHIFT && sizeRatio <= LOCATE_CLOSE_SIZE);
  return { shift, sizeRatio, agreed };
}

/** A layer thinner or smaller than this (share of the frame, its shorter side) is found badly by its pixels. */
const SMALL_SIDE = 0.1;
/** Under this a small layer's match is only taken at about the size the AI read. */
const SMALL_SURE_SCORE = 0.65;

/**
 * Whether the best pixel match is some other thing than the layer the AI read at `box`: far from it — and, for a small
 * or thin layer, further than its own size or at another size. A few pixels of template match any dark blob: a phone
 * the thumbnail drew on the bedside table was "found" on the pillow at half its size with a score of 0.75, within the
 * 15% a whole figure may be off (14/12/2026); a phone lying flat came out a fifth smaller than drawn.
 */
export function anotherThing(score: number, at: AssetBox, box: AssetBox): boolean {
  const { shift, sizeRatio } = againstBox(score, at, box);
  if (shift > LOCATE_MAX_SHIFT) return true;
  if (Math.min(box.width, box.height) >= SMALL_SIDE) return false;
  return shift > Math.max(0.05, box.width, box.height) || sizeRatio > 1.6 || (score < SMALL_SURE_SCORE && sizeRatio > 1.2);
}

/**
 * The cache of `locate`'s answers (and each thumbnail's size), opened once per run: an answer kept for the same
 * thumbnail, picture, grid, search box and way is read back, never measured again. `failed` turns on when the tool can't
 * run here (no Python/OpenCV): every later ask answers null at once.
 */
export class ThumbnailLocator {
  failed = false;
  private added = 0;

  private readonly located: Record<string, Located>;

  private constructor(located: Record<string, Located>) {
    this.located = located;
  }

  static async open(): Promise<ThumbnailLocator> {
    return new ThumbnailLocator(await readLocated());
  }

  /** The thumbnail's size in pixels (read once, kept with the measurements); null when the tool can't run (`failed`). */
  async sizeOf(thumb: { fileId: string; path: string }): Promise<[number, number] | undefined | null> {
    if (this.failed) return null;
    const sizeKey = `size|${thumb.fileId}`;
    if (!this.located[sizeKey]?.size) {
      try {
        this.located[sizeKey] = await runImageTool<Located>({ cmd: "size", image: thumb.path });
        this.added += 1;
      } catch (err) {
        this.failed = true;
        logger.warn("scene thumbnail size", { error: err instanceof Error ? err.message : String(err) });
        return null;
      }
    }
    return this.located[sizeKey]!.size;
  }

  /** Where the picture is in the thumbnail, searched around `search` (shares of the thumbnail); null when the tool can't run. */
  async locate(
    thumb: { fileId: string; path: string },
    picture: { fileId: string; path: string },
    grid: SpriteGrid | null,
    search: AssetBox,
    way: Record<string, unknown> = LOCATE_WAY,
  ): Promise<Located | null> {
    if (this.failed) return null;
    // The picture's path is part of the key: a copy made from it under the same file id is another picture.
    const key = hashOf([thumb.fileId, picture.fileId, picture.path, grid, search, way]);
    if (!(key in this.located)) {
      try {
        this.located[key] = await runImageTool<Located>({
          cmd: "locate",
          scene: thumb.path,
          image: picture.path,
          grid: grid ? [grid.cols, grid.rows] : [1, 1],
          box: [search.left, search.top, search.width, search.height],
          ...way,
        });
        this.added += 1;
      } catch (err) {
        this.failed = true;
        logger.warn("locate in scene thumbnail", { error: err instanceof Error ? err.message : String(err) });
        return null;
      }
    }
    return this.located[key]!;
  }

  /** Writes what was measured (merged with what another run wrote meanwhile). */
  async save(): Promise<void> {
    if (this.added === 0) return;
    const onDisk = await readLocated();
    await mkdir(dirname(locatedFile()), { recursive: true });
    await writeFile(locatedFile(), JSON.stringify({ ...onDisk, ...this.located }));
    this.added = 0;
  }
}

async function readLocated(): Promise<Record<string, Located>> {
  try {
    return JSON.parse(await readFile(locatedFile(), "utf8")) as Record<string, Located>;
  } catch {
    // none yet
    return {};
  }
}
