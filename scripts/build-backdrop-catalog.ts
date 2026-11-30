// The catalog of backdrop clips offered online (30/11/2026, the user: "keep the download links ready and download only
// when needed — don't store many videos, it takes the machine's space — but keep the thumbnails"). Reads Mixkit's
// upright (9:16) clips — free for commercial use, no credit needed (Mixkit Stock Video Free License) — and keeps each
// one's links, words and a small thumbnail in `data/backdrop-catalog/` (catalog.json + thumbs/), nothing else: the clip
// is downloaded into the library (its 720p copy, ~7 MB) only when a video picks it
// (`server/modules/threads-video/backdrop-catalog.ts`). Coverr has almost no upright clips (its ~30 are in the library).
//
//   npx tsx scripts/build-backdrop-catalog.ts [--pages N]   read N pages (default all) and add new clips (kept ones stay)
//   npx tsx scripts/build-backdrop-catalog.ts --topics      add upright clips of the topics in TOPICS (crafts, cleaning …)
//   npx tsx scripts/build-backdrop-catalog.ts --pixabay     add Pixabay's upright filmed clips by topic (the key from Settings)
//   npx tsx scripts/build-backdrop-catalog.ts --pexels      add Pexels' upright clips by topic (the key from Settings)
//   npx tsx scripts/build-backdrop-catalog.ts --games       add screen recordings of free games (Wikimedia Commons)
//   npx tsx scripts/build-backdrop-catalog.ts --names f     put Vietnamese names from f ({id: {name, use}}) on clips
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { BackdropCatalogEntry } from "../shared/threads-video.js";
import { dataDir } from "../server/env.js";

const root = join(dataDir(), "backdrop-catalog");
const thumbs = join(root, "thumbs");
const catalogPath = join(root, "catalog.json");
mkdirSync(thumbs, { recursive: true });
/** Clips left out for good (`blocked.json`: ones that looked AI-made to the user); removed with their thumbnails. */
const blockedPath = join(root, "blocked.json");
const blocked = new Set(
  existsSync(blockedPath)
    ? (JSON.parse(readFileSync(blockedPath, "utf8")) as { ids: string[] }).ids
    : [],
);
/** Groups no longer offered (the user, 30/11/2026: "daily life, travel, pets, mood, abstract — delete them, junk"). */
const DROPPED_GROUPS = new Set(["daily", "travel", "pets", "mood", "abstract"]);
/** Words that name a person in a clip's title or description. */
const PEOPLE =
  /\b(woman|women|man|men|girl|girls|boy|boys|person|people|couple|child|children|kid|kids|baby|family|friends?|face|faces|portrait|model|lady|guy|teen|teenager|student|students|worker|workers|chef|he|she|his|her|him|crowd|dancer|athlete|player|businessman|businesswoman|mother|father|daughter|son)\b/i;
/** Words that say only hands are seen (a POV clip). */
const HANDS = /\b(hands?|fingers?|pov|close[- ]?up)\b/i;
/**
 * Why a clip is not wanted, or null (30/11/2026, the user): no real people and no whole people on a backdrop, only hands
 * may be seen; cleaning means POV clips of two hands at work. Game recordings are not held to it.
 */
function unwanted(
  title: string,
  description: string,
  group: BackdropCatalogEntry["group"],
): string | null {
  const words = `${title} ${description}`;
  if (DROPPED_GROUPS.has(group)) return "dropped group";
  if (group === "gaming") return null;
  if (group === "cleaning" && !HANDS.test(words))
    return "cleaning without hands";
  // A person named in the title is the clip's subject: "hands" further on doesn't save it (a woman posing with
  // chopsticks "in her hand" got in, 30/11).
  if (PEOPLE.test(title) && !HANDS.test(title)) return "people";
  if (PEOPLE.test(description) && !HANDS.test(words)) return "people";
  return null;
}

const catalog: BackdropCatalogEntry[] = (
  existsSync(catalogPath)
    ? (JSON.parse(readFileSync(catalogPath, "utf8")) as BackdropCatalogEntry[])
    : []
).filter((e) => {
  if (!blocked.has(e.id)) return true;
  rmSync(join(thumbs, `${e.id}.jpg`), { force: true });
  return false;
});
const save = () =>
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + "\n");
const arg = (name: string) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
};

const namesFile = arg("--names");
if (namesFile) {
  const names = JSON.parse(readFileSync(namesFile, "utf8")) as Record<
    string,
    { name: string; use?: string }
  >;
  let named = 0;
  for (const entry of catalog) {
    const n = names[entry.id];
    if (!n) continue;
    entry.name = n.name;
    if (n.use) entry.use = n.use;
    named++;
  }
  save();
  console.log("named", named, "of", catalog.length);
  process.exit(0);
}

/** Titles of game videos that are not someone playing: trailers, teasers, previews, showcases, announcements. */
const NOT_PLAYING =
  /\b(trailer|teaser|preview|showcase|announcement|announce|promo|reveal|intro|cinematic|impressions|e3|tutorial|aprenda|learn|new features|novedades|cambios|benchmark|bug|demo|making|overview)\b/i;

// --pixabay: Pixabay's upright filmed clips by topic (30/11/2026, the user gave a key: Pexels stopped giving keys). The
// API has no orientation filter, so each query reads up to 3 pages of 200 and keeps the upright ones; AI-made and
// low-quality uploads are left out by `searchPixabayVideos`, people and dropped groups by `unwanted`.
if (process.argv.includes("--pixabay")) {
  const { getDb } = await import("../server/services/db/client.js");
  const { getSettings } = await import("../server/settings-store.js");
  const { searchPixabayVideos } =
    await import("../server/modules/assets/research/pixabay.js");
  const { id: userId } = getDb()
    .prepare(
      "SELECT id FROM users ORDER BY (role = 'admin') DESC, created_at LIMIT 1",
    )
    .get() as { id: string };
  const key = getSettings(userId).researchApiKeys?.pixabay;
  if (!key) {
    console.error("No Pixabay key: add it in Settings → API keys.");
    process.exit(1);
  }
  const QUERIES: Record<string, BackdropCatalogEntry["group"]> = {
    "cleaning hands": "cleaning",
    wiping: "cleaning",
    "washing dishes": "cleaning",
    "folding laundry": "cleaning",
    scrubbing: "cleaning",
    "cleaning kitchen": "cleaning",
    "hands cooking": "food",
    cooking: "food",
    "cutting vegetables": "food",
    baking: "food",
    "pouring coffee": "food",
    frying: "food",
    "hands crafting": "crafts",
    knitting: "crafts",
    pottery: "crafts",
    "drawing hands": "crafts",
    sewing: "crafts",
    painting: "crafts",
    woodworking: "crafts",
    origami: "crafts",
    satisfying: "satisfying",
    "slow motion water": "satisfying",
    "paint pouring": "satisfying",
    "ink water": "satisfying",
    soap: "satisfying",
    waterfall: "nature",
    "ocean vertical": "nature",
    "forest vertical": "nature",
    "clouds timelapse": "nature",
    flowers: "nature",
    "city vertical": "city",
    "city night timelapse": "city",
  };
  const known = new Set([...catalog.map((e) => e.id), ...blocked]);
  let added = 0;
  for (const [query, group] of Object.entries(QUERIES)) {
    for (const page of [1, 2, 3]) {
      let found: Awaited<ReturnType<typeof searchPixabayVideos>>;
      try {
        found = await searchPixabayVideos(key, query, { perPage: 200, page });
      } catch (err) {
        console.warn(query, err instanceof Error ? err.message : err);
        break;
      }
      for (const v of found.videos) {
        const id = `pixabay-${v.id}`;
        const download = v.videos.medium;
        const preview = v.videos.tiny ?? v.videos.small;
        if (known.has(id) || !download || !preview || v.duration < 8) continue;
        if (download.height <= download.width) continue; // Only upright clips.
        const tags = v.tags;
        const title = tags
          .split(",")
          .slice(0, 3)
          .map((t) => t.trim())
          .join(", ");
        if (unwanted(title, `${tags} ${query}`, group)) continue;
        try {
          // A small thumbnail (Pixabay's is the clip's full size).
          execFileSync("ffmpeg", [
            "-v",
            "error",
            "-y",
            "-i",
            download.thumbnail,
            "-vf",
            "scale=360:-2",
            "-frames:v",
            "1",
            join(thumbs, `${id}.jpg`),
          ]);
        } catch {
          continue;
        }
        catalog.push({
          id,
          source: "pixabay",
          title: title.charAt(0).toUpperCase() + title.slice(1),
          description: `${tags}; ${v.duration} s, by ${v.user ?? "Pixabay"}.`,
          group,
          page: v.pageURL,
          preview: preview.url,
          download: download.url,
        });
        known.add(id);
        added++;
      }
      save();
      if (page * 200 >= found.total) break;
    }
    console.log(query, "→", added);
  }
  console.log("added", added, "— catalog", catalog.length);
  process.exit(0);
}

// --pexels: Pexels' upright clips by topic (30/11/2026, the user: "find more sources"). Pexels takes no AI-made uploads;
// the key is the one saved in Settings → API keys (the first account's). 200 requests an hour: 2 pages of 40 per query.
if (process.argv.includes("--pexels")) {
  const { getDb } = await import("../server/services/db/client.js");
  const { getSettings } = await import("../server/settings-store.js");
  const { searchPexelsVideos, pexelsFileNear, pexelsThumb } =
    await import("../server/modules/assets/research/pexels.js");
  const { id: userId } = getDb()
    .prepare(
      "SELECT id FROM users ORDER BY (role = 'admin') DESC, created_at LIMIT 1",
    )
    .get() as { id: string };
  const key = getSettings(userId).researchApiKeys?.pexels;
  if (!key) {
    console.error("No Pexels key: add it in Settings → API keys.");
    process.exit(1);
  }
  const QUERIES: Record<string, BackdropCatalogEntry["group"]> = {
    "ocean waves": "nature",
    forest: "nature",
    waterfall: "nature",
    clouds: "nature",
    flowers: "nature",
    sunset: "nature",
    "city night": "city",
    "street walking": "city",
    traffic: "city",
    cooking: "food",
    "cooking hands": "food",
    baking: "food",
    coffee: "food",
    "street food": "food",
    dessert: "food",
    crafts: "crafts",
    knitting: "crafts",
    pottery: "crafts",
    drawing: "crafts",
    sewing: "crafts",
    diy: "crafts",
    "cleaning hands": "cleaning",
    "cleaning pov": "cleaning",
    "wiping table": "cleaning",
    "washing dishes hands": "cleaning",
    "folding clothes hands": "cleaning",
    scrubbing: "cleaning",
    satisfying: "satisfying",
    slime: "satisfying",
    "paint mixing": "satisfying",
    "kinetic sand": "satisfying",
  };
  const known = new Set([...catalog.map((e) => e.id), ...blocked]);
  let added = 0;
  for (const [query, group] of Object.entries(QUERIES)) {
    for (const page of [1, 2]) {
      let videos: Awaited<ReturnType<typeof searchPexelsVideos>>;
      try {
        videos = await searchPexelsVideos(key, query, {
          orientation: "portrait",
          perPage: 40,
          page,
        });
      } catch (err) {
        console.warn(query, err instanceof Error ? err.message : err);
        continue;
      }
      for (const v of videos) {
        const id = `pexels-${v.id}`;
        if (known.has(id) || v.height <= v.width || v.duration < 8) continue;
        const download = pexelsFileNear(v, 1280);
        const preview = pexelsFileNear(v, 640);
        if (!download || !preview || download.height! <= download.width!)
          continue;
        try {
          execFileSync("curl.exe", [
            "-s",
            "-f",
            "-m",
            "40",
            "-o",
            join(thumbs, `${id}.jpg`),
            pexelsThumb(v.image),
          ]);
        } catch {
          continue;
        }
        const words =
          v.url
            .split("/")
            .filter(Boolean)
            .pop()
            ?.replace(/-\d+$/, "")
            .replace(/-/g, " ") ?? query;
        const title = words.charAt(0).toUpperCase() + words.slice(1);
        if (unwanted(title, query, group)) {
          rmSync(join(thumbs, `${id}.jpg`), { force: true });
          continue;
        }
        catalog.push({
          id,
          source: "pexels",
          title,
          description: `${query}, ${v.duration} s, by ${v.user?.name ?? "Pexels"}.`,
          group,
          page: v.url,
          preview: preview.link,
          download: download.link,
        });
        known.add(id);
        added++;
      }
    }
    save();
    console.log(query, "→", added);
  }
  console.log("added", added, "— catalog", catalog.length);
  process.exit(0);
}

// --dedupe (30/11/2026, the user: "filter out the repeats, pick more varied clips"): a clip that looks like another (their
// thumbnails a few bits apart, as a difference hash) is left out, and of one series (the same title once its numbers
// are taken out, e.g. "Minetest 5.6.1 2022.12…", "Labyrinth Minetest …") at most SERIES_KEEP stay, the most unlike ones.
// What is left out goes into blocked.json, so later scans don't bring it back.
if (process.argv.includes("--dedupe")) {
  const SAME_BITS = 10;
  const SERIES_KEEP = 3;
  const hashOf = (id: string): bigint | null => {
    try {
      const px = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        join(thumbs, `${id}.jpg`),
        "-frames:v",
        "1",
        "-vf",
        "scale=9:8:flags=area,format=gray",
        "-f",
        "rawvideo",
        "-",
      ]);
      if (px.length < 72) return null;
      let key = 0n;
      for (let row = 0; row < 8; row++)
        for (let col = 0; col < 8; col++)
          key =
            (key << 1n) |
            (px[row * 9 + col]! > px[row * 9 + col + 1]! ? 1n : 0n);
      return key;
    } catch {
      return null;
    }
  };
  const apart = (a: bigint, b: bigint) => {
    let x = a ^ b;
    let n = 0;
    while (x) {
      n += Number(x & 1n);
      x >>= 1n;
    }
    return n;
  };
  const hashes = new Map<string, bigint>();
  for (const e of catalog) {
    const h = hashOf(e.id);
    if (h !== null) hashes.set(e.id, h);
  }
  const drop = new Set<string>();
  // 0. Game trailers, previews and showcases: not someone playing (the user, 30/11/2026: "a game being played, not an
  // ad for it").
  for (const e of catalog)
    if (e.group === "gaming" && NOT_PLAYING.test(e.title)) drop.add(e.id);
  // 0c. Clips the rules no longer want (dropped groups, people, cleaning without hands).
  for (const e of catalog)
    if (unwanted(e.title, e.description ?? "", e.group)) drop.add(e.id);
  // 0b. At most GAME_KEEP clips of one game (its name is in the description the scan wrote), the first ones met.
  const GAME_KEEP = 5;
  const perGame = new Map<string, number>();
  for (const e of catalog) {
    if (e.source !== "wikimedia" || drop.has(e.id)) continue;
    const game = e.description?.match(/^Gameplay (.+?),/)?.[1] ?? e.title;
    const n = (perGame.get(game) ?? 0) + 1;
    perGame.set(game, n);
    if (n > GAME_KEEP) drop.add(e.id);
  }
  // 1. Look-alikes: the first one met stays.
  const kept: string[] = [];
  for (const e of catalog) {
    const h = hashes.get(e.id);
    if (h === undefined) continue;
    if (kept.some((k) => apart(hashes.get(k)!, h) <= SAME_BITS)) drop.add(e.id);
    else kept.push(e.id);
  }
  // 2. Series: the same title without its numbers and dates; the most unlike ones stay (each next one the farthest from
  // those already kept).
  const seriesOf = (title: string) =>
    title
      .toLowerCase()
      .replace(/[0-9]+/g, " ")
      .replace(/[^a-zà-ỹ ]+/gi, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 3)
      .join(" ");
  const series = new Map<string, BackdropCatalogEntry[]>();
  for (const e of catalog) {
    if (drop.has(e.id)) continue;
    const key = seriesOf(e.title);
    if (!key) continue;
    series.set(key, [...(series.get(key) ?? []), e]);
  }
  for (const list of series.values()) {
    if (list.length <= SERIES_KEEP) continue;
    const chosen = [list[0]!];
    while (chosen.length < SERIES_KEEP) {
      let best: BackdropCatalogEntry | null = null;
      let bestGap = -1;
      for (const e of list) {
        if (chosen.includes(e)) continue;
        const h = hashes.get(e.id);
        const gap =
          h === undefined
            ? 0
            : Math.min(
                ...chosen.map((c) =>
                  hashes.has(c.id) ? apart(hashes.get(c.id)!, h) : 64,
                ),
              );
        if (gap > bestGap) {
          bestGap = gap;
          best = e;
        }
      }
      if (!best) break;
      chosen.push(best);
    }
    for (const e of list) if (!chosen.includes(e)) drop.add(e.id);
  }
  const file = existsSync(blockedPath)
    ? (JSON.parse(readFileSync(blockedPath, "utf8")) as {
        note?: string;
        ids: string[];
      })
    : { ids: [] };
  file.ids = [...new Set([...file.ids, ...drop])];
  file.note =
    "Clips left out of the catalog for good: ones that looked AI-made to the user (the old man playing chess series) and repeats (--dedupe: look-alike thumbnails, more than 3 of a series), 30/11/2026.";
  writeFileSync(blockedPath, JSON.stringify(file, null, 1) + "\n");
  for (const id of drop) rmSync(join(thumbs, `${id}.jpg`), { force: true });
  const left = catalog.filter((e) => !drop.has(e.id));
  writeFileSync(catalogPath, JSON.stringify(left, null, 1) + "\n");
  const g: Record<string, number> = {};
  for (const e of left) g[e.group] = (g[e.group] ?? 0) + 1;
  console.log("dropped", drop.size, "— left", left.length, g);
  process.exit(0);
}

// --games: screen recordings of video games (30/11/2026, the user: "more gaming videos, recorded from the screen"),
// from Wikimedia Commons, ONLY of free / open-source games (GPL or CC BY-SA, their makers own the game): trailers of
// commercial games re-uploaded under CC BY there are left out, their rights are not the uploader's to give.
if (process.argv.includes("--games")) {
  const clean = (v: string) =>
    v
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&#x27;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  const GAMES = [
    "SuperTuxKart",
    "SuperTux",
    "Tux Racer",
    "Minetest",
    "Luanti",
    "0 A.D.",
    "Xonotic",
    "Red Eclipse",
    "OpenTTD",
    "Wesnoth",
    "Mindustry",
    "Veloren",
    "Hedgewars",
    "Teeworlds",
    "Warzone 2100",
    "Neverball",
    "Frets on Fire",
    "OpenArena",
    "Armagetron",
    "Pingus",
    "Freeciv",
    "Frogatto",
    "Endless Sky",
    "Speed Dreams",
    "Stunt Rally",
    "Yo Frankie",
    "Sintel game",
    "Unvanquished",
    "Gigalomania",
    "Pioneer space",
    "Flare RPG",
    "Cataclysm",
    "Blender game",
    "Godot game",
  ];
  const known = new Set([...catalog.map((e) => e.id), ...blocked]);
  let added = 0;
  for (const game of GAMES) {
    // Commons refuses quick searches in a row: a pause between games.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
    const api =
      "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30" +
      `&gsrsearch=${encodeURIComponent(`filetype:video "${game}"`)}` +
      "&prop=imageinfo|videoinfo&iiprop=url|size|extmetadata&iiurlwidth=360&viprop=derivatives";
    let pages: {
      title: string;
      imageinfo?: {
        url: string;
        thumburl?: string;
        width: number;
        height: number;
        duration?: number;
        descriptionurl: string;
        extmetadata?: Record<string, { value: string }>;
      }[];
      videoinfo?: {
        derivatives?: { src: string; transcodekey?: string; height?: number }[];
      }[];
    }[];
    try {
      const json = JSON.parse(
        execFileSync(
          "curl.exe",
          ["-s", "-m", "60", "-A", "SunbeeStudio/1.0 (backdrop catalog)", api],
          {
            maxBuffer: 64 << 20,
            encoding: "utf8",
          },
        ),
      ) as { query?: { pages?: Record<string, (typeof pages)[number]> } };
      pages = Object.values(json.query?.pages ?? {});
    } catch {
      console.warn("search failed:", game);
      continue;
    }
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.thumburl) continue;
      const meta = info.extmetadata ?? {};
      const license = clean(
        (meta.LicenseShortName?.value ?? "").replace(/<[^>]+>/g, ""),
      );
      // Free licences that allow commercial use; the game must be one searched for (the title names it).
      if (
        !/^(GPL|LGPL|CC BY-SA|CC BY|CC0|Public domain|MIT|BSD)/i.test(license)
      )
        continue;
      const fileName = page.title.replace(/^File:/, "");
      if (!fileName.toLowerCase().includes(game.toLowerCase().split(" ")[0]!))
        continue;
      if ((info.duration ?? 0) < 20 || info.width < 640) continue;
      if (NOT_PLAYING.test(fileName)) continue; // A trailer or showcase, not someone playing.
      const id = `wm-${fileName
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/[^\w]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80)}`;
      if (known.has(id)) continue;
      const derivatives = page.videoinfo?.[0]?.derivatives ?? [];
      const webm = (h: number) =>
        derivatives.find((d) => d.transcodekey === `${h}p.vp9.webm`)?.src ??
        derivatives.find((d) => d.transcodekey === `${h}p.webm`)?.src;
      const preview = webm(240) ?? webm(360) ?? webm(480);
      const download = webm(720) ?? webm(1080) ?? webm(480) ?? info.url;
      if (!preview) continue; // Nothing the picker can play.
      try {
        execFileSync("curl.exe", [
          "-s",
          "-f",
          "-m",
          "40",
          "-A",
          "SunbeeStudio/1.0 (backdrop catalog)",
          "-o",
          join(thumbs, `${id}.jpg`),
          info.thumburl,
        ]);
      } catch {
        continue;
      }
      const author = clean((meta.Artist?.value ?? "").replace(/<[^>]+>/g, ""));
      catalog.push({
        id,
        source: "wikimedia",
        title: fileName.replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " "),
        description: `Gameplay ${game}, ${Math.round(info.duration ?? 0)} s, ${info.width}×${info.height}.`,
        group: "gaming",
        page: info.descriptionurl,
        preview,
        download,
        license,
        ...(author ? { author } : {}),
      });
      known.add(id);
      added++;
    }
    save();
    console.log(game, "→", added);
  }
  console.log("added", added, "— catalog", catalog.length);
  process.exit(0);
}

/** The group of a clip by the words of its title and description (first match wins; none = daily life). */
const GROUP_WORDS: [BackdropCatalogEntry["group"], RegExp][] = [
  [
    "pets",
    /\b(cat|cats|kitten|dog|dogs|puppy|pet|pets|parrot|hamster|rabbit|bunny)\b/i,
  ],
  [
    "food",
    /\b(food|cook|cooking|kitchen|coffee|tea|cake|dessert|fruit|drink|cocktail|pizza|burger|meal|breakfast|eating|chef|bread|chocolate|ice cream|juice|wine|beer|salad|noodle|soup)\b/i,
  ],
  [
    "gaming",
    /\b(game|gaming|gamer|console|joystick|controller|arcade|esports)\b/i,
  ],
  [
    "abstract",
    /\b(abstract|ink|smoke|particles|neon|glitter|bokeh|light leak|shapes|liquid|fluid|gradient|lights? (?:in|on) the dark|laser|hologram)\b/i,
  ],
  [
    "satisfying",
    /\b(paint|painting|sand|pouring|slime|soap|bubbles|foam|clay|slow motion|drops?|splash|melting)\b/i,
  ],
  [
    "mood",
    /\b(rain|rainy|raining|snow|snowing|storm|thunder|candle|fireplace|fire|window|fog|foggy|mist|night sky|moon|stars)\b/i,
  ],
  [
    "travel",
    /\b(travel|traveler|tourist|airplane|plane|airport|road trip|highway|car driving|driving|train|boat|ship|suitcase|backpack)\b/i,
  ],
  [
    "city",
    /\b(city|cities|street|streets|building|buildings|skyscraper|traffic|downtown|urban|bridge|subway|metro)\b/i,
  ],
  [
    "nature",
    /\b(sea|ocean|beach|wave|waves|forest|tree|trees|mountain|mountains|lake|river|waterfall|flower|flowers|garden|sky|clouds?|sunset|sunrise|field|grass|leaves|nature|desert|island|palm)\b/i,
  ],
];
const groupOf = (words: string): BackdropCatalogEntry["group"] =>
  GROUP_WORDS.find(([, re]) => re.test(words))?.[0] ?? "daily";

/** A page fetched with curl (this machine's own fetch fails on some sites). */
const sleep = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/**
 * A page, slowly: Mixkit shuts the door (429, "Just a moment…") on quick reads, so each read waits a few seconds and a
 * shut door is waited out (a minute, then two, then three) before giving up.
 */
function get(url: string): string {
  for (let attempt = 0; attempt < 4; attempt++) {
    sleep(attempt === 0 ? 3000 : attempt * 60_000);
    const html = execFileSync(
      "curl.exe",
      ["-s", "-L", "-m", "40", "-A", "Mozilla/5.0", url],
      { maxBuffer: 64 << 20, encoding: "utf8" },
    );
    if (!html.includes("<title>Just a moment...</title>")) return html;
    console.warn("blocked, waiting:", url);
  }
  throw new Error(`blocked: ${url}`);
}
const text = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const known = new Set([...catalog.map((e) => e.id), ...blocked]);
const pages = Number(arg("--pages") ?? 40);
let added = 0;
let regrouped = 0;
/** Ids taken back out of blocked.json by this scan (written back at its end). */
const unblocked: string[] = [];

/**
 * Topics read with `--topics` (30/11/2026, the user: "add crafts, cleaning, cooking …"): Mixkit's upright clips of each,
 * all put in the topic's group.
 */
const TOPICS: Record<string, BackdropCatalogEntry["group"]> = {
  crafts: "crafts",
  diy: "crafts",
  handmade: "crafts",
  sewing: "crafts",
  knitting: "crafts",
  pottery: "crafts",
  woodworking: "crafts",
  drawing: "crafts",
  cleaning: "cleaning",
  housework: "cleaning",
  laundry: "cleaning",
  washing: "cleaning",
  "washing-dishes": "cleaning",
  cooking: "food",
  baking: "food",
  kitchen: "food",
  recipe: "food",
  chef: "food",
  gardening: "nature",
};

/** Reads one list of Mixkit clips, page by page, into the catalog (every clip in `group` when given). */
function scan(
  pageUrl: (page: number) => string,
  group?: BackdropCatalogEntry["group"],
) {
  for (let page = 1; page <= pages; page++) {
    let html: string;
    try {
      html = get(pageUrl(page));
    } catch {
      console.warn("page failed:", page);
      continue;
    }
    // One card per clip, from its id to the next one's (the clip's own thumbnail and preview links are in it: older clips
    // live under videos/<n>/, newer ones under active_storage/…).
    const parts = html
      .split('data-item-grid--video-player-item-id-value="')
      .slice(1);
    if (parts.length === 0) break; // Past the last page.
    for (const card of parts) {
      const num = card.match(/^(\d+)"/)?.[1];
      const title = card.match(
        /item-grid-card__title">\s*<a href="([^"]+)">([^<]+)</,
      );
      const about =
        card.match(/item-grid-card__description">([^<]*)</)?.[1] ?? "";
      const thumb = card.match(
        /https:\/\/assets\.mixkit\.co\/[^"' ]+-thumb-360-0\.jpg/,
      )?.[0];
      const preview = card.match(
        /https:\/\/assets\.mixkit\.co\/[^"' ]+-360\.mp4/,
      )?.[0];
      if (!num || !title || !thumb || !preview) continue;
      const id = `mixkit-${num}`;
      const name = text(title[2]!);
      const description = text(about);
      const wantedGroup = group ?? groupOf(`${name} ${description}`);
      if (unwanted(name, description, wantedGroup)) continue;
      // A POV cleaning clip left out with the whole cleaning group (30/11) is let back in.
      if (wantedGroup === "cleaning" && blocked.has(id)) {
        blocked.delete(id);
        known.delete(id);
        unblocked.push(id);
      }
      if (known.has(id)) {
        // Met again under a topic: it belongs to the topic's group (the first read put it by its words).
        const kept = group && catalog.find((e) => e.id === id);
        if (kept && kept.group !== group) {
          kept.group = group;
          regrouped++;
        }
        continue;
      }
      try {
        execFileSync("curl.exe", [
          "-s",
          "-f",
          "-m",
          "40",
          "-A",
          "Mozilla/5.0",
          "-o",
          join(thumbs, `${id}.jpg`),
          thumb,
        ]);
      } catch {
        continue; // No thumbnail, no entry: the picker shows them by it.
      }
      // No AI-made clips as backdrops (the user, 30/11/2026): one said to be generated is left out.
      if (
        /\b(ai|a\.i\.|ai-generated|generated|generative)\b/i.test(
          `${name} ${description}`,
        )
      )
        continue;
      catalog.push({
        id,
        source: "mixkit",
        title: name,
        ...(description ? { description } : {}),
        group: wantedGroup,
        page: `https://mixkit.co${title[1]}`,
        preview,
        download: preview.replace(/-360\.mp4$/, "-720.mp4"),
      });
      known.add(id);
      added++;
    }
    save();
    console.log("page", page, "→", catalog.length);
  }
}

if (process.argv.includes("--topics"))
  for (const [topic, group] of Object.entries(TOPICS)) {
    console.log("topic", topic);
    scan(
      (page) =>
        `https://mixkit.co/free-stock-video/discover/${topic}/?orientation=vertical&page=${page}`,
      group,
    );
  }
else
  scan(
    (page) =>
      `https://mixkit.co/free-stock-video/discover/vertical/?page=${page}`,
  );
if (unblocked.length > 0) {
  const file = JSON.parse(readFileSync(blockedPath, "utf8")) as {
    ids: string[];
  };
  file.ids = file.ids.filter((id) => !unblocked.includes(id));
  writeFileSync(blockedPath, JSON.stringify(file, null, 1) + "\n");
}
console.log(
  "added",
  added,
  "regrouped",
  regrouped,
  "— catalog",
  catalog.length,
);
