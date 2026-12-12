/**
 * "Ảnh nền": free background photos offered online (3/12/2026, the user: "a library of its own for background pictures,
 * like Threads' backdrop videos"). As the backdrop catalog: only each photo's links, words and a small thumbnail are
 * kept (`data/photo-catalog/`, made by `scripts/build-photo-catalog.ts`); picking one downloads it into the library's
 * "Ảnh nền" folder, once per user. Upright photos only (they fill a 9:16 template slot), no people, no AI-made ones.
 */

export const PHOTO_GROUPS = [
  "nature",
  "sky",
  "sea",
  "flowers",
  "city",
  "festive",
  "texture",
] as const;

export type PhotoGroup = (typeof PHOTO_GROUPS)[number];

export interface PhotoCatalogEntry {
  id: string;
  source: "pixabay" | "pexels";
  /** The photo's id at its source (Pixabay's links expire, so they are asked again by id on download). */
  sourceId: number;
  /** A few words of what it shows (the source's tags or alt text, English). */
  title: string;
  group: PhotoGroup;
  width: number;
  height: number;
  author?: string;
  /** Its page at the source. */
  page: string;
  /** A lasting link to the full picture (Pexels); absent when the source must be asked again (Pixabay). */
  download?: string;
}

/** What the picker shows of a catalog photo (its thumbnail: `GET /api/capcut-templates/photos/:id/thumb`). */
export type PhotoOffer = Pick<
  PhotoCatalogEntry,
  "id" | "source" | "title" | "group" | "width" | "height" | "author"
>;

/** The library folder downloaded photos go to. */
export const PHOTO_LIBRARY_CATEGORY = "Ảnh nền";

/** The tag a library item downloaded from the photo catalog carries (so the catalog no longer offers it). */
export const photoCatalogTag = (id: string) => `photo-catalog-${id}`;

export const photoGroupTag = (group: PhotoGroup) => `anh-nen-${group}`;
