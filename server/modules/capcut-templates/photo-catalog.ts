import {
  existsSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  PHOTO_LIBRARY_CATEGORY,
  photoCatalogTag,
  photoGroupTag,
  type PhotoCatalogEntry,
  type PhotoOffer,
} from "../../../shared/photo-catalog.js";
import type { LibraryAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { getSettings } from "../../settings-store.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import {
  createLibraryAsset,
  getLibraryAsset,
  searchLibrary,
} from "../assets/repo.js";
import {
  backdropOffers,
  installBackdrop,
} from "../threads-video/backdrop-catalog.js";

/**
 * "Ảnh nền" (3/12/2026): the free background photos offered online, as Threads' backdrop clips are
 * (`threads-video/backdrop-catalog.ts`): `data/photo-catalog/catalog.json` + `thumbs/`, made by
 * `scripts/build-photo-catalog.ts`. The picker shows them by thumbnail; picking one downloads it into the library's
 * "Ảnh nền" folder, once per user.
 */

const root = () => join(dataDir(), "photo-catalog");

export class PhotoCatalogError extends Error {}

let cached: { entries: PhotoCatalogEntry[]; mtimeMs: number } | null = null;
function entries(): PhotoCatalogEntry[] {
  const path = join(root(), "catalog.json");
  if (!existsSync(path)) return [];
  const blockedPath = join(root(), "blocked.json");
  const mtimeMs =
    statSync(path).mtimeMs +
    (existsSync(blockedPath) ? statSync(blockedPath).mtimeMs : 0);
  if (cached?.mtimeMs !== mtimeMs) {
    const blocked = new Set(
      existsSync(blockedPath)
        ? (JSON.parse(readFileSync(blockedPath, "utf8")) as { ids: string[] })
            .ids
        : [],
    );
    cached = {
      entries: (
        JSON.parse(readFileSync(path, "utf8")) as PhotoCatalogEntry[]
      ).filter((e) => !blocked.has(e.id)),
      mtimeMs,
    };
  }
  return cached.entries;
}

/** The user's downloaded background photos, by the catalog id they came from. */
function installed(userId: string): Map<string, LibraryAsset> {
  const byId = new Map<string, LibraryAsset>();
  const prefix = photoCatalogTag("");
  for (const asset of searchLibrary(userId, false, {
    mediaType: "image",
    category: PHOTO_LIBRARY_CATEGORY,
    limit: 5000,
  }))
    for (const tag of asset.tags)
      if (tag.startsWith(prefix)) byId.set(tag.slice(prefix.length), asset);
  return byId;
}

/** The photos the catalog offers that the user has not downloaded yet. */
export function photoOffers(userId: string): PhotoOffer[] {
  const have = installed(userId);
  return entries()
    .filter((e) => !have.has(e.id))
    .map(({ id, source, title, group, width, height, author }) => ({
      id,
      source,
      title,
      group,
      width,
      height,
      ...(author ? { author } : {}),
    }));
}

/** Where a photo's thumbnail is on this machine, or null. */
export function photoThumbPath(id: string): string | null {
  if (!/^[\w-]+$/.test(id)) return null;
  const path = join(root(), "thumbs", `${id}.jpg`);
  return existsSync(path) ? path : null;
}

/** Takes a photo out of the catalog for good (`blocked.json`, followed by later scans); false when there is none. */
export function blockPhoto(id: string): boolean {
  if (!entries().some((e) => e.id === id)) return false;
  const path = join(root(), "blocked.json");
  const file = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as { ids: string[] })
    : { ids: [] };
  file.ids = [...new Set([...file.ids, id])];
  writeFileSync(path, JSON.stringify(file, null, 1) + "\n");
  rmSync(join(root(), "thumbs", `${id}.jpg`), { force: true });
  return true;
}

/**
 * The full picture's link: Pexels' lasting one, or Pixabay's asked again by id with the user's key (its links expire;
 * the largest it gives is 1280 on the long side, a 720×1280 slot's size).
 */
async function downloadUrlOf(
  userId: string,
  entry: PhotoCatalogEntry,
): Promise<string> {
  if (entry.download) return entry.download;
  const key = getSettings(userId).researchApiKeys?.pixabay;
  if (!key)
    throw new PhotoCatalogError(
      "Cần khoá Pixabay (Cài đặt → API keys) để tải ảnh nền này.",
    );
  const params = new URLSearchParams({ key, id: String(entry.sourceId) });
  const res = await fetch(`https://pixabay.com/api/?${params.toString()}`);
  if (!res.ok) throw new PhotoCatalogError(`Pixabay lỗi HTTP ${res.status}.`);
  const body = (await res.json()) as { hits?: { largeImageURL?: string }[] };
  const url = body.hits?.[0]?.largeImageURL;
  if (!url) throw new PhotoCatalogError("Ảnh này không còn trên Pixabay.");
  return url;
}

const installing = new Map<string, Promise<LibraryAsset>>();

/** Downloads a catalog photo into the user's "Ảnh nền" folder (or gives the one already there). */
export function installPhoto(
  userId: string,
  id: string,
): Promise<LibraryAsset> | null {
  const entry = entries().find((e) => e.id === id);
  if (!entry) return null;
  const done = installed(userId).get(id);
  if (done) return Promise.resolve(done);
  const key = `${userId}|${id}`;
  const running = installing.get(key);
  if (running) return running;
  const job = (async () => {
    const url = await downloadUrlOf(userId, entry);
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok)
      throw new PhotoCatalogError("Không tải được ảnh nền từ nguồn.");
    const bytes = Buffer.from(await res.arrayBuffer());
    const mime = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
    const ext = mime === "image/png" ? "png" : "jpg";
    const stored = await saveFile(
      userId,
      "asset",
      bytes,
      `${entry.title}.${ext}`,
      mime,
    );
    const source = entry.source === "pexels" ? "Pexels" : "Pixabay";
    const assetId = createLibraryAsset(userId, {
      fileId: stored.id,
      mediaType: "image",
      name: entry.title,
      category: PHOTO_LIBRARY_CATEGORY,
      tags: [
        "anh-nen",
        photoGroupTag(entry.group),
        entry.source,
        photoCatalogTag(entry.id),
      ],
      description:
        `Ảnh nền dọc ${entry.width}×${entry.height}. Nguồn: ${source}${entry.author ? ` (${entry.author})` : ""} — miễn phí, dùng thương mại, không cần ghi nguồn. ${entry.page}`.trim(),
    });
    return getLibraryAsset(userId, false, assetId)!;
  })().finally(() => installing.delete(key));
  installing.set(key, job);
  return job;
}

const shuffle = <T>(list: T[]) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

/**
 * Free media for a project's missing pictures/clips, a different one per call (3–4/12/2026, the user: "pick from the
 * free library, no V12 boxes" → "just put a picture or a video in"): a clip gets a free background video (the user's
 * "Video nền" clips first, then Threads' backdrop catalog, downloaded into the library on use), a picture — or a clip
 * when no video can be had — a free photo ("Ảnh nền" first, then the photo catalog). Null when nothing can be had.
 */
export function mediaFiller(
  userId: string,
): (kind: "photo" | "video") => Promise<string | null> {
  const pathOf = (asset: LibraryAsset) =>
    getFileForUser(userId, false, asset.fileId)?.absolutePath ?? null;
  const next = async (
    have: LibraryAsset[],
    offers: string[],
    install: (id: string) => Promise<LibraryAsset> | null,
  ) => {
    while (have.length) {
      const path = pathOf(have.shift()!);
      if (path) return path;
    }
    while (offers.length) {
      const asset = await install(offers.shift()!)?.catch(() => null);
      const path = asset ? pathOf(asset) : null;
      if (path) return path;
    }
    return null;
  };
  const photos = shuffle([...installed(userId).values()]);
  const photoIds = shuffle(photoOffers(userId).map((o) => o.id));
  const videos = shuffle(
    searchLibrary(userId, false, {
      mediaType: "video",
      category: "Video nền",
      limit: 5000,
    }),
  );
  const videoIds = shuffle(backdropOffers(userId).map((o) => o.id));
  const photo = () => next(photos, photoIds, (id) => installPhoto(userId, id));
  return async (kind) =>
    (kind === "video"
      ? await next(videos, videoIds, (id) => installBackdrop(userId, id))
      : null) ?? (await photo());
}
