// The catalog of free background photos (3/12/2026, the user: "a library of its own for background pictures, like
// Threads' backdrop videos"): upright photos from Pixabay (free for commercial use, no credit needed — Pixabay Content
// License) and Pexels (Pexels License), kept as links + words + a small thumbnail in `data/photo-catalog/` (catalog.json
// + thumbs/), nothing else: a photo is downloaded into the library's "Ảnh nền" folder only when someone picks it
// (`server/modules/capcut-templates/photo-catalog.ts`). No people (only hands may be seen), no AI-made uploads.
//
//   npx tsx scripts/build-photo-catalog.ts [--pixabay]   add Pixabay's upright photos by topic (the key from Settings)
//   npx tsx scripts/build-photo-catalog.ts --pexels      add Pexels' upright photos by topic (the key from Settings)
//   npx tsx scripts/build-photo-catalog.ts --pages N     pages of 200 (Pixabay) / 80 (Pexels) per topic (default 1)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PhotoCatalogEntry, PhotoGroup } from "../shared/photo-catalog.js";
import { dataDir } from "../server/env.js";

const root = join(dataDir(), "photo-catalog");
const thumbs = join(root, "thumbs");
const catalogPath = join(root, "catalog.json");
mkdirSync(thumbs, { recursive: true });
/** Photos left out for good (the picker's delete). */
const blockedPath = join(root, "blocked.json");
const blocked = new Set(
  existsSync(blockedPath)
    ? (JSON.parse(readFileSync(blockedPath, "utf8")) as { ids: string[] }).ids
    : [],
);
const catalog: PhotoCatalogEntry[] = existsSync(catalogPath)
  ? (JSON.parse(readFileSync(catalogPath, "utf8")) as PhotoCatalogEntry[])
  : [];
const save = () =>
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + "\n");
const known = new Set([...catalog.map((e) => e.id), ...blocked]);
const pagesArg = process.argv.indexOf("--pages");
const PAGES =
  pagesArg > 0 ? Math.max(1, Number(process.argv[pagesArg + 1]) || 1) : 1;

/** Topics searched, by group (English: the sources' words). */
const QUERIES: Record<string, PhotoGroup> = {
  "mountain lake": "nature",
  mountains: "nature",
  "misty mountains": "nature",
  forest: "nature",
  waterfall: "nature",
  "rice field": "nature",
  "autumn leaves": "nature",
  "sky clouds": "sky",
  sunset: "sky",
  "starry night sky": "sky",
  "milky way": "sky",
  moon: "sky",
  "ocean waves": "sea",
  beach: "sea",
  "sea sunset": "sea",
  flowers: "flowers",
  "cherry blossom": "flowers",
  "peach blossom": "flowers",
  "flower field": "flowers",
  "city night": "city",
  "city lights bokeh": "city",
  "street at night": "city",
  "red lanterns": "festive",
  fireworks: "festive",
  "christmas lights": "festive",
  "new year": "festive",
  "paper texture": "texture",
  "wood texture": "texture",
  "marble texture": "texture",
  "pastel background": "texture",
};

/** Words that name a person: a background shows a place or a thing, never someone (only hands may be seen). */
const PEOPLE =
  /\b(woman|women|man|men|girl|girls|boy|boys|person|people|couple|child|children|kid|kids|baby|family|friends?|face|faces|portrait|model|lady|guy|teen|bride|groom|wedding|selfie|crowd|dancer|mother|father)\b/i;
/** Words of AI-made pictures (both sources also flag them; Pexels takes none). */
const AI = /\b(ai|generated|midjourney|stable diffusion|dall-?e)\b/i;

const MIN_HEIGHT = 1280;

/** A 360-wide thumbnail of the photo, or false when it can't be read. */
function thumb(url: string, id: string): boolean {
  try {
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      url,
      "-vf",
      "scale=360:-2",
      "-frames:v",
      "1",
      join(thumbs, `${id}.jpg`),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function firstUserKey(name: "pixabay" | "pexels"): Promise<string> {
  const { getDb } = await import("../server/services/db/client.js");
  const { getSettings } = await import("../server/settings-store.js");
  const { id: userId } = getDb()
    .prepare(
      "SELECT id FROM users ORDER BY (role = 'admin') DESC, created_at LIMIT 1",
    )
    .get() as { id: string };
  const key = getSettings(userId).researchApiKeys?.[name];
  if (!key) {
    console.error(`No ${name} key: add it in Settings → API keys.`);
    process.exit(1);
  }
  return key;
}

interface PixabayPhoto {
  id: number;
  pageURL: string;
  tags: string;
  webformatURL: string;
  imageWidth: number;
  imageHeight: number;
  user?: string;
  isAiGenerated?: boolean;
}

if (!process.argv.includes("--pexels")) {
  const key = await firstUserKey("pixabay");
  let added = 0;
  for (const [query, group] of Object.entries(QUERIES)) {
    for (let page = 1; page <= PAGES; page++) {
      const params = new URLSearchParams({
        key,
        q: query,
        image_type: "photo",
        orientation: "vertical",
        safesearch: "true",
        per_page: "200",
        page: String(page),
      });
      const res = await fetch(`https://pixabay.com/api/?${params.toString()}`);
      if (!res.ok) {
        console.warn(query, `HTTP ${res.status}`);
        break;
      }
      const body = (await res.json()) as {
        totalHits?: number;
        hits?: PixabayPhoto[];
      };
      for (const p of body.hits ?? []) {
        const id = `pixabay-${p.id}`;
        if (known.has(id) || p.isAiGenerated) continue;
        if (p.imageHeight <= p.imageWidth || p.imageHeight < MIN_HEIGHT)
          continue;
        if (PEOPLE.test(p.tags) || AI.test(p.tags)) continue;
        if (!thumb(p.webformatURL, id)) continue;
        const title = p.tags
          .split(",")
          .slice(0, 3)
          .map((t) => t.trim())
          .join(", ");
        catalog.push({
          id,
          source: "pixabay",
          sourceId: p.id,
          title: title.charAt(0).toUpperCase() + title.slice(1),
          group,
          width: p.imageWidth,
          height: p.imageHeight,
          ...(p.user ? { author: p.user } : {}),
          page: p.pageURL,
        });
        known.add(id);
        added++;
      }
      save();
      if (page * 200 >= (body.totalHits ?? 0)) break;
    }
    console.log(query, "→", added);
  }
  console.log("added", added, "— catalog", catalog.length);
}

interface PexelsPhoto {
  id: number;
  url: string;
  width: number;
  height: number;
  alt?: string;
  photographer?: string;
  src: { original: string; medium: string };
}

if (process.argv.includes("--pexels")) {
  const key = await firstUserKey("pexels");
  let added = 0;
  for (const [query, group] of Object.entries(QUERIES)) {
    for (let page = 1; page <= PAGES; page++) {
      const params = new URLSearchParams({
        query,
        orientation: "portrait",
        per_page: "80",
        page: String(page),
      });
      const res = await fetch(`https://api.pexels.com/v1/search?${params.toString()}`, {
        headers: { Authorization: key },
      });
      if (!res.ok) {
        console.warn(query, `HTTP ${res.status}`);
        break;
      }
      const body = (await res.json()) as { photos?: PexelsPhoto[] };
      for (const p of body.photos ?? []) {
        const id = `pexels-${p.id}`;
        const words = `${p.alt ?? ""} ${query}`;
        if (known.has(id) || p.height <= p.width || p.height < MIN_HEIGHT)
          continue;
        if (PEOPLE.test(words) || AI.test(words)) continue;
        if (!thumb(p.src.medium, id)) continue;
        catalog.push({
          id,
          source: "pexels",
          sourceId: p.id,
          title: (p.alt || query).slice(0, 80),
          group,
          width: p.width,
          height: p.height,
          ...(p.photographer ? { author: p.photographer } : {}),
          page: p.url,
          // At most 1920 high: enough for a 1080×1920 slot, a fraction of the original's size.
          download: `${p.src.original}?auto=compress&cs=tinysrgb&h=1920`,
        });
        known.add(id);
        added++;
      }
      save();
      if ((body.photos ?? []).length < 80) break;
    }
    console.log(query, "→", added);
  }
  console.log("added", added, "— catalog", catalog.length);
}
