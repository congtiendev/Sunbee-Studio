import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import {
  INSTAGRAM_LIBRARY_CATEGORY,
  instagramCodeOf,
  type InstagramItem,
  type InstagramPost,
} from "../../../shared/capcut-templates.js";
import type { LibraryAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { saveFile } from "../../services/storage/files.js";
import {
  createLibraryAsset,
  getLibraryAsset,
  searchLibrary,
} from "../assets/repo.js";
import { instagramSignedIn, withBrowser } from "../threads-video/browser.js";

/**
 * "Ảnh từ Instagram" (4/12/2026, the user: paste a post's link, see its pictures, tick the ones to download). One link
 * at a time, read the way a visitor sees it: the post's page opened in the app's hidden Chrome (the Threads profile, so
 * a signed-in Instagram works too), its pictures taken from the data the page itself carries — no private API, no forged
 * headers, no crawling of anything else. Only small previews are fetched to show the post; a picture is downloaded in
 * full only when ticked, into the library's "Instagram" folder (once: a ticked picture already there is given back).
 * The user answers for having the right to use what they download.
 */

export class InstagramError extends Error {
  /** Instagram shows this post to signed-in people only (and the app's browser is not signed in to Instagram). */
  needsLogin = false;
}

/** What a read post keeps on this machine: its items with their links (the page's, they expire after some days). */
interface CachedItem extends Omit<InstagramItem, "asset"> {
  full: string;
  preview: string;
}
interface CachedPost {
  code: string;
  url: string;
  author?: string;
  items: CachedItem[];
  readAt: number;
}

/** A read post is used again for this long (its links last longer; past it the page is read afresh). */
const FRESH_MS = 6 * 60 * 60 * 1000;

const postDir = (code: string) => join(dataDir(), "cache", "instagram", code);
const postFile = (code: string) => join(postDir(code), "post.json");
const thumbFile = (code: string, index: number) =>
  join(postDir(code), `thumb-${index}.jpg`);

const itemTag = (code: string, index: number) => `ig:${code}:${index}`;

function readCached(code: string): CachedPost | null {
  try {
    return JSON.parse(readFileSync(postFile(code), "utf8")) as CachedPost;
  } catch {
    return null;
  }
}

/** The user's pictures already downloaded from this post, by their place in it. */
function downloaded(userId: string, code: string): Map<number, LibraryAsset> {
  const byIndex = new Map<number, LibraryAsset>();
  const prefix = `ig:${code}:`;
  for (const asset of searchLibrary(userId, false, {
    category: INSTAGRAM_LIBRARY_CATEGORY,
    limit: 5000,
  }))
    for (const tag of asset.tags)
      if (tag.startsWith(prefix))
        byIndex.set(Number(tag.slice(prefix.length)), asset);
  return byIndex;
}

// ---- the page's own data ----

interface Candidate {
  url?: string;
  width?: number;
  height?: number;
}
interface RawMedia {
  code?: string;
  media_type?: number;
  original_width?: number;
  original_height?: number;
  display_uri?: string;
  image_versions2?: { candidates?: Candidate[] };
  video_versions?: Candidate[];
  carousel_media?: RawMedia[];
  user?: { username?: string };
  owner?: { username?: string };
}

/** A candidate's size from its link when the page gives none ("p1080x1080", "s640x640"). */
function sizeInUrl(url: string): number | null {
  try {
    const stp = new URL(url).searchParams.get("stp") ?? "";
    const m = /(?:^|_)[ps](\d+)x\d+/.exec(stp);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}
/** A square crop of the picture ("c0.437.2690.2690a_…"): never the picture itself. */
const cropped = (url: string) => {
  try {
    return /(?:^|_)c\d/.test(new URL(url).searchParams.get("stp") ?? "");
  } catch {
    return false;
  }
};

function itemOf(media: RawMedia, index: number): CachedItem | null {
  const candidates = (media.image_versions2?.candidates ?? []).filter(
    (c): c is Candidate & { url: string } => typeof c.url === "string",
  );
  const whole = candidates.filter((c) => !cropped(c.url));
  // The full picture: the widest the page names, else the one with no size in its link (the page lists it first).
  const widest = [...whole].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  const full =
    widest?.width !== undefined
      ? widest
      : (whole.find((c) => sizeInUrl(c.url) === null) ?? whole[0]);
  // A small preview to show: the smallest uncropped one from 400 px up, else the page's own display picture.
  const preview =
    whole
      .map((c) => ({ c, w: c.width ?? sizeInUrl(c.url) ?? 0 }))
      .filter(({ w }) => w >= 400 && w <= 720)
      .sort((a, b) => a.w - b.w)[0]?.c.url ??
    media.display_uri ??
    full?.url;
  const video = (media.video_versions ?? [])
    .filter((v): v is Candidate & { url: string } => typeof v.url === "string")
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  const kind = media.media_type === 2 && video ? "video" : "image";
  const fullUrl = kind === "video" ? video?.url : full?.url;
  if (!fullUrl || !preview) return null;
  return {
    index,
    kind,
    width: media.original_width ?? full?.width ?? 0,
    height: media.original_height ?? full?.height ?? 0,
    full: fullUrl,
    preview,
  };
}

/** The post with this code among the page's data blocks (the page also carries other posts of the same author). */
function findPost(blocks: string[], code: string): RawMedia | null {
  let found: RawMedia | null = null;
  const walk = (value: unknown) => {
    if (found || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const v of value) walk(v);
      return;
    }
    const media = value as RawMedia;
    if (
      media.code === code &&
      (media.image_versions2 || media.carousel_media)
    ) {
      found = media;
      return;
    }
    for (const v of Object.values(value)) walk(v);
  };
  for (const text of blocks) {
    try {
      walk(JSON.parse(text));
    } catch {
      // not JSON: skip
    }
  }
  return found;
}

/** A loaded answer as JSON text (some start with a guard like "for (;;);"). */
const jsonOf = (text: string) => {
  const start = text.search(/[[{]/);
  return start > 0 ? text.slice(start) : text;
};

/** The page's data blocks that carry pictures (run in the page; the server has no DOM types). */
const DATA_BLOCKS_SCRIPT = `Array.from(document.querySelectorAll('script[type="application/json"]'), (s) => s.textContent || "").filter((t) => t.includes("image_versions2"))`;

async function readPage(
  context: BrowserContext,
  page: Page,
  code: string,
): Promise<CachedPost> {
  const url = `https://www.instagram.com/p/${code}/`;
  // What the page itself loads after it opens (a signed-in page fetches the post instead of carrying it).
  const loaded: string[] = [];
  page.on("response", (res) => {
    if (!/json|javascript|text/.test(res.headers()["content-type"] ?? ""))
      return;
    res
      .text()
      .then((text) => {
        if (text.includes(code) && text.includes("image_versions2"))
          loaded.push(text);
      })
      .catch(() => undefined);
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  let media: RawMedia | null = null;
  for (let i = 0; i < 12 && !media; i++) {
    await page.waitForTimeout(i === 0 ? 1500 : 800);
    const blocks = (await page.evaluate(DATA_BLOCKS_SCRIPT)) as string[];
    media = findPost([...blocks, ...loaded.map(jsonOf)], code);
  }
  if (!media) {
    if (await instagramSignedIn(context))
      throw new InstagramError(
        "Không đọc được ảnh của bài này: bài riêng tư, đã xoá, hoặc tài khoản Instagram đang đăng nhập không xem được.",
      );
    const err = new InstagramError(
      "Instagram chỉ cho người đã đăng nhập xem bài này. Bấm “Đăng nhập Instagram” (một lần) rồi đọc lại.",
    );
    err.needsLogin = true;
    throw err;
  }
  const list = media.carousel_media?.length ? media.carousel_media : [media];
  const items = list
    .map((m, i) => itemOf(m, i))
    .filter((it): it is CachedItem => it !== null);
  if (!items.length)
    throw new InstagramError("Bài này không có ảnh nào đọc được.");
  const post: CachedPost = {
    code,
    url,
    author: media.user?.username ?? media.owner?.username,
    items,
    readAt: Date.now(),
  };
  mkdirSync(postDir(code), { recursive: true });
  // The previews come through the page (its cookies), a few at a time.
  for (const item of items) {
    const res = await page.request.get(item.preview).catch(() => null);
    if (res?.ok()) writeFileSync(thumbFile(code, item.index), await res.body());
  }
  writeFileSync(postFile(code), JSON.stringify(post, null, 1));
  return post;
}

const reading = new Map<string, Promise<CachedPost>>();

/** The post (read from its page unless read a moment ago). */
function postOf(
  userId: string,
  code: string,
  fresh = false,
): Promise<CachedPost> {
  const cached = readCached(code);
  if (
    !fresh &&
    cached &&
    Date.now() - cached.readAt < FRESH_MS &&
    cached.items.every((it) => existsSync(thumbFile(code, it.index)))
  )
    return Promise.resolve(cached);
  const running = reading.get(code);
  if (running) return running;
  const job = withBrowser(userId, "đọc bài Instagram", (context, page) =>
    readPage(context, page, code),
  ).finally(() => reading.delete(code));
  reading.set(code, job);
  return job;
}

const codeOrThrow = (link: string) => {
  const code = instagramCodeOf(link);
  if (!code)
    throw new InstagramError(
      "Link không phải một bài Instagram (dạng instagram.com/p/… hoặc /reel/…).",
    );
  return code;
};

/** Reads a post from its link: its pictures with previews, none downloaded. */
export async function readInstagramPost(
  userId: string,
  link: string,
): Promise<InstagramPost> {
  const post = await postOf(userId, codeOrThrow(link));
  const have = downloaded(userId, post.code);
  return {
    code: post.code,
    url: post.url,
    ...(post.author ? { author: post.author } : {}),
    items: post.items.map(({ index, kind, width, height }) => ({
      index,
      kind,
      width,
      height,
      ...(have.has(index) ? { asset: have.get(index)! } : {}),
    })),
  };
}

/** Where a read post's preview is on this machine, or null. */
export function instagramThumbPath(code: string, index: number): string | null {
  if (!/^[\w-]+$/.test(code) || !Number.isInteger(index) || index < 0)
    return null;
  const path = thumbFile(code, index);
  return existsSync(path) && statSync(path).size > 0 ? path : null;
}

/** A picture/clip by its link (the page's links are signed; no cookie or header is needed). */
async function fetchMedia(
  url: string,
): Promise<{ bytes: Buffer; mime: string } | null> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return null;
  return {
    bytes: Buffer.from(await res.arrayBuffer()),
    mime: res.headers.get("content-type")?.split(";")[0] ?? "",
  };
}

/**
 * Downloads the ticked pictures of a post into the library's "Instagram" folder, in the post's order; one already
 * downloaded is given back as it is. The page's links expire after some days: a link that no longer answers has the
 * page read again once.
 */
export async function downloadInstagramItems(
  userId: string,
  link: string,
  indexes: number[],
): Promise<LibraryAsset[]> {
  const code = codeOrThrow(link);
  const wanted = [...new Set(indexes)]
    .filter((i) => Number.isInteger(i) && i >= 0)
    .sort((a, b) => a - b);
  if (!wanted.length) throw new InstagramError("Chưa tích ảnh nào.");
  let post = await postOf(userId, code);
  if (wanted.some((i) => !post.items.some((it) => it.index === i)))
    throw new InstagramError("Bài này không có ảnh ở vị trí đã chọn.");
  const have = downloaded(userId, code);
  const out: LibraryAsset[] = [];
  let reread = false;
  for (const index of wanted) {
    const known = have.get(index);
    if (known) {
      out.push(known);
      continue;
    }
    let item = post.items.find((it) => it.index === index)!;
    let media = await fetchMedia(item.full);
    if (!media && !reread) {
      reread = true;
      post = await postOf(userId, code, true);
      item = post.items.find((it) => it.index === index) ?? item;
      media = await fetchMedia(item.full);
    }
    if (!media || !media.bytes.length)
      throw new InstagramError(
        `Không tải được ảnh ${index + 1} của bài (Instagram không trả ảnh).`,
      );
    const video = item.kind === "video";
    const mime = media.mime || (video ? "video/mp4" : "image/jpeg");
    const ext = video
      ? "mp4"
      : mime === "image/png"
        ? "png"
        : mime === "image/webp"
          ? "webp"
          : "jpg";
    const count = post.items.length;
    const name = `${post.author ? `@${post.author} ` : ""}${code}${count > 1 ? ` (${index + 1}/${count})` : ""}`;
    const stored = await saveFile(
      userId,
      "asset",
      media.bytes,
      `instagram-${code}-${index + 1}.${ext}`,
      mime,
    );
    const assetId = createLibraryAsset(userId, {
      fileId: stored.id,
      mediaType: video ? "video" : "image",
      name,
      category: INSTAGRAM_LIBRARY_CATEGORY,
      tags: ["instagram", itemTag(code, index)],
      description: `${video ? "Video" : "Ảnh"} ${index + 1}/${count} của bài Instagram ${post.url}${post.author ? ` (@${post.author})` : ""}, ${item.width}×${item.height}. Chỉ dùng khi có quyền dùng ảnh này.`,
    });
    out.push(getLibraryAsset(userId, false, assetId)!);
  }
  return out;
}
