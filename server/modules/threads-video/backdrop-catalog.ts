// The backdrop clips offered online (30/11/2026, the user: "keep the download links ready, download only when needed,
// but keep the thumbnails"): `data/backdrop-catalog/catalog.json` + `thumbs/`, made by
// `scripts/build-backdrop-catalog.ts`. The picker shows them by their thumbnail (and plays the source's small copy while
// the pointer is on one); picking one downloads its clip into the library's "Video nền" folder, once per user.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  backdropCatalogTag,
  backgroundGroupTag,
  type BackdropCatalogEntry,
  type BackdropOffer,
} from "../../../shared/threads-video.js";
import type { LibraryAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { saveFile } from "../../services/storage/files.js";
import {
  createLibraryAsset,
  getLibraryAsset,
  searchLibrary,
} from "../assets/repo.js";

const root = () => join(dataDir(), "backdrop-catalog");

let cached: { entries: BackdropCatalogEntry[]; mtimeMs: number } | null = null;
function entries(): BackdropCatalogEntry[] {
  const path = join(root(), "catalog.json");
  if (!existsSync(path)) return [];
  const blockedPath = join(root(), "blocked.json");
  const mtimeMs =
    statSync(path).mtimeMs +
    (existsSync(blockedPath) ? statSync(blockedPath).mtimeMs : 0);
  if (cached?.mtimeMs !== mtimeMs) {
    // Clips left out for good (`blocked.json`: ones that looked AI-made to the user) never show.
    const blocked = new Set(
      existsSync(blockedPath)
        ? (JSON.parse(readFileSync(blockedPath, "utf8")) as { ids: string[] })
            .ids
        : [],
    );
    cached = {
      entries: (
        JSON.parse(readFileSync(path, "utf8")) as BackdropCatalogEntry[]
      ).filter((e) => !blocked.has(e.id)),
      mtimeMs,
    };
  }
  return cached.entries;
}

/** The user's backdrop clips in the library, by the catalog id they were downloaded from. */
function installed(userId: string): Map<string, LibraryAsset> {
  const byId = new Map<string, LibraryAsset>();
  for (const asset of searchLibrary(userId, false, {
    mediaType: "video",
    category: "Video nền",
    limit: 5000,
  }))
    for (const tag of asset.tags)
      if (tag.startsWith("catalog-")) byId.set(tag.slice(8), asset);
  return byId;
}

/** The clips the catalog offers that the user has not downloaded yet. */
export function backdropOffers(userId: string): BackdropOffer[] {
  const have = installed(userId);
  return entries()
    .filter((e) => !have.has(e.id))
    .map(({ id, title, name, group, description, preview }) => ({
      id,
      title,
      ...(name ? { name } : {}),
      group,
      ...(description ? { description } : {}),
      preview,
    }));
}

/** Where a clip's thumbnail is on this machine, or null. */
export function backdropThumbPath(id: string): string | null {
  if (!/^[\w-]+$/.test(id)) return null;
  const path = join(root(), "thumbs", `${id}.jpg`);
  return existsSync(path) ? path : null;
}

/**
 * Takes a clip out of the catalog for good (the picker's delete, 30/11/2026): its id goes into `blocked.json`, which the
 * scans also follow, and its thumbnail is removed. False when the catalog has no such clip.
 */
export function blockBackdrop(id: string): boolean {
  if (!entries().some((e) => e.id === id)) return false;
  const path = join(root(), "blocked.json");
  const file = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as {
        note?: string;
        ids: string[];
      })
    : { ids: [] };
  file.ids = [...new Set([...file.ids, id])];
  writeFileSync(path, JSON.stringify(file, null, 1) + "\n");
  rmSync(join(root(), "thumbs", `${id}.jpg`), { force: true });
  return true;
}

/** The clip's full-HD copy at its source, when it has one (the catalog keeps a lighter link). */
function fullHdOf(entry: BackdropCatalogEntry): string | null {
  if (entry.source === "mixkit" && /-720\.mp4$/.test(entry.download))
    return entry.download.replace(/-720\.mp4$/, "-1080.mp4");
  if (entry.source === "pixabay" && /_medium\.mp4$/.test(entry.download))
    return entry.download.replace(/_medium\.mp4$/, "_large.mp4");
  if (
    entry.source === "wikimedia" &&
    /\.(480|720)p\.(vp9\.)?webm$/.test(entry.download)
  )
    return entry.download.replace(
      /\.(480|720)p\.(vp9\.)?webm$/,
      ".1080p.vp9.webm",
    );
  return null;
}

/**
 * The clip as the library keeps it (30/11/2026, the user: "the exported video looks blurrier"): its full-HD copy
 * when the source has one (a 720p backdrop is blown up 1.5× in the 1080×1920 video), made lighter for the disk
 * (H.264, CRF 20, no sound, at most 1080 wide: a source's 1080p is 25–55 MB, kept ~5–10 MB). The plain link when
 * there is no full-HD copy; the file as it came when ffmpeg can't read it.
 */
export async function sharpClip(entry: BackdropCatalogEntry): Promise<Buffer> {
  let raw: Buffer | null = null;
  for (const url of [fullHdOf(entry), entry.download]) {
    if (!url) continue;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (res.ok) {
      raw = Buffer.from(await res.arrayBuffer());
      break;
    }
  }
  if (!raw) throw new Error("Không tải được video nền từ nguồn.");
  const work = join(dataDir(), "cache", "backdrop-dl");
  mkdirSync(work, { recursive: true });
  const id = randomUUID();
  const input = join(work, `${id}-in.mp4`);
  const output = join(work, `${id}.mp4`);
  try {
    writeFileSync(input, raw);
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-i",
        input,
        "-an",
        "-vf",
        "scale='min(1080,iw)':-2",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        output,
      ]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    return ok && existsSync(output) ? readFileSync(output) : raw;
  } finally {
    rmSync(input, { force: true });
    rmSync(output, { force: true });
  }
}

const installing = new Map<string, Promise<LibraryAsset>>();

/** Downloads a clip of the catalog into the user's "Video nền" folder (or gives the one already there). */
export function installBackdrop(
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
    const bytes = await sharpClip(entry);
    const name = entry.name ?? entry.title;
    const stored = await saveFile(
      userId,
      "asset",
      bytes,
      `${entry.title}.mp4`,
      "video/mp4",
    );
    const source =
      entry.source === "mixkit"
        ? "Mixkit"
        : entry.source === "wikimedia"
          ? "Wikimedia Commons"
          : entry.source === "pexels"
            ? "Pexels"
            : entry.source === "pixabay"
              ? "Pixabay"
              : "Coverr";
    const assetId = createLibraryAsset(userId, {
      fileId: stored.id,
      mediaType: "video",
      name,
      category: "Video nền",
      tags: [
        "video-nen",
        backgroundGroupTag(entry.group),
        entry.source,
        backdropCatalogTag(entry.id),
      ],
      // A licence with conditions (GPL, CC BY-SA …) is written down with its maker, to credit them.
      description: (entry.license
        ? `${entry.use ?? entry.description ?? ""} Nguồn: ${source} ("${entry.title}"${entry.author ? `, ${entry.author}` : ""}) — giấy phép ${entry.license}: dùng thương mại được, cần ghi nguồn.`
        : `${entry.use ?? entry.description ?? ""} Nguồn: ${source} ("${entry.title}") — miễn phí, dùng thương mại, không cần ghi nguồn.`
      ).trim(),
    });
    return getLibraryAsset(userId, false, assetId)!;
  })().finally(() => installing.delete(key));
  installing.set(key, job);
  return job;
}
