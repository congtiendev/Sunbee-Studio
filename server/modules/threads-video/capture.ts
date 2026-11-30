import type { Page } from "playwright-core";
import { withBrowser } from "./browser.js";
import type { ThreadsCardMask } from "../../../shared/threads-video.js";
import { parsePostUrl } from "./crawl.js";

/**
 * Screenshots of posts as Threads' mobile site draws them, light mode — the cards of a vertical video. Each post is
 * found on the page by the code in its address, the way `extract.ts` finds it (the smallest block around its time
 * link that also holds the Like button), and that block alone is photographed at triple density.
 */

const GOTO_TIMEOUT_MS = 45_000;

/** A network failure of the browser (timed out, connection reset, no internet…), worth one more try. */
const NET_ERROR = /net::ERR_|Timeout \d+ms exceeded/;

/**
 * Opens the post, trying once more after a network failure (Threads or the connection hiccups now and then), and says
 * so in plain words when it still fails instead of the browser's log.
 */
async function openPost(
  page: {
    goto: (
      url: string,
      options: { waitUntil: "domcontentloaded"; timeout: number },
    ) => Promise<unknown>;
  },
  url: string,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: GOTO_TIMEOUT_MS,
      });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!NET_ERROR.test(message)) throw err;
      if (attempt >= 2)
        throw new CardCaptureError(
          `Không mở được bài trên Threads: mạng hoặc Threads không trả lời (${message.match(/net::ERR_[A-Z_]+/)?.[0] ?? "hết thời gian chờ"}). Kiểm tra mạng rồi bấm Thử lại.`,
        );
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
const SCROLL_STEP = 640;
/**
 * How far down the page the walk goes (steps of `SCROLL_STEP`): far, since the phone layout lists a viral post's liked
 * comments deep down (29/11: at the 53rd and 63rd step).
 */
const WALK_SCROLLS = 180;
const SETTLE_MS = 700;

/** What the page script says about the block it marked. */
interface MarkedBlock {
  found: boolean;
  /** CSS pixel size of the block. */
  width: number;
  height: number;
  /** 0 (black) – 1 (white): the block's own background, so a dark page is caught before it reaches a video. */
  brightness: number;
  /** CSS pixels from the top of the block to the row of buttons under the post (null when it could not be told). */
  bodyBottom: number | null;
  /** The card's box in page coordinates (a thread's blocks together), and how many posts it holds. */
  clip: { x: number; y: number; width: number; height: number } | null;
  parts: number;
  /** CSS pixels from the card's top to where each answer starts. */
  partTops: number[];
  /** Where the posters' names and pictures are, in CSS pixels from the card's top-left corner. */
  masks: {
    kind: "name";
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
}

/**
 * Finds the block of the post `code`, marks it `data-sunbee-card`, and hides what floats over the page (a bottom bar, a
 * banner, a dialog) so it cannot cover the block in the picture. Plain JavaScript in a string, like `extract.ts`.
 */
const MARK_BLOCK_SCRIPT = `((codes) => {
  for (const el of document.querySelectorAll("[data-sunbee-hid]")) {
    el.style.visibility = el.getAttribute("data-sunbee-hid") || "";
    el.removeAttribute("data-sunbee-hid");
  }
  for (const el of document.querySelectorAll("[data-sunbee-gone]")) {
    el.style.display = el.getAttribute("data-sunbee-gone") || "";
    el.removeAttribute("data-sunbee-gone");
  }
  for (const el of document.querySelectorAll("[data-sunbee-card]")) el.removeAttribute("data-sunbee-card");
  for (const el of document.querySelectorAll("[data-sunbee-part]")) el.removeAttribute("data-sunbee-part");
  const ROLE_LIKE = ["like", "thích"];
  const isLike = (s) => ROLE_LIKE.includes((s.getAttribute("title") || "").trim().toLowerCase());
  const hasLike = (el) => [...el.querySelectorAll("svg[title]")].some(isLike);
  const nothing = { found: false, width: 0, height: 0, brightness: 1, bodyBottom: null, clip: null, parts: 0 };
  // The block of one post: the smallest block around its time link that also holds the Like button.
  const blockOf = (code) => {
    const href = new RegExp("^/@[^/]+/post/" + code + "$");
    const stamp = [...document.querySelectorAll('a[href*="/post/"]')].find((a) => href.test(a.getAttribute("href") || "") && a.querySelector("time"));
    if (!stamp) return null;
    let block = stamp;
    while (block.parentElement && !hasLike(block)) block = block.parentElement;
    return hasLike(block) ? { stamp, block } : null;
  };
  // The card is its post and, for a thread, the answers right under it (found in order; one that is missing ends the card).
  const found = [];
  for (const code of codes) {
    const one = blockOf(code);
    if (!one) break;
    found.push({ code, ...one });
  }
  if (found.length === 0) return nothing;
  const last = found.length - 1;
  // A thread card skips the quieter answers between its parts: their blocks are taken out of the page while it is
  // photographed, so the card's posts touch.
  if (last > 0) {
    const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const own = new Set(found.map((f) => f.block));
    const POST = /^[/]@[^/]+[/]post[/]([A-Za-z0-9_-]+)$/;
    for (const a of document.querySelectorAll('a[href*="/post/"]')) {
      const m = (a.getAttribute("href") || "").match(POST);
      if (!m || !a.querySelector("time") || codes.includes(m[1])) continue;
      const other = blockOf(m[1]);
      if (!other || own.has(other.block) || [...own].some((b) => other.block.contains(b) || b.contains(other.block))) continue;
      if (!follows(found[0].block, other.block) || !follows(other.block, found[last].block)) continue;
      other.block.setAttribute("data-sunbee-gone", other.block.style.display || "");
      other.block.style.display = "none";
    }
  }
  found.forEach((one, i) => {
    one.block.setAttribute(i === 0 ? "data-sunbee-card" : "data-sunbee-part", one.code);
    // The picture is the blocks on white with some margin, like a card; a thread's blocks touch, so the line between the
    // pictures runs on unbroken. The "Translate" link is the page's, not the post's.
    one.block.style.background = "#fff";
    one.block.style.padding = last === 0 ? "14px 16px" : i === 0 ? "14px 16px 0" : i === last ? "0 16px 14px" : "0 16px";
    one.block.style.boxSizing = "border-box";
    for (const el of one.block.querySelectorAll("span, div, a")) {
      if (el.children.length === 0 && /^(translate|dịch|show translation|xem bản dịch)$/i.test((el.textContent || "").trim())) el.style.display = "none";
    }
  });
  const block = found[0].block;
  const end = found[last];
  // Where the post itself ends: the row of Like / Reply / Repost / Share (and the "Top / View activity" bar below it) is not
  // part of the video, so the picture keeps its full height here and the video shows only what is above this line. For a
  // thread it is the row under the last answer. The row is the smallest piece around the Like button that holds the other
  // buttons too (Reply, Repost, Share).
  let bodyBottom = null;
  const likeIcon = [...end.block.querySelectorAll("svg[title]")].find(isLike);
  if (likeIcon) {
    let row = likeIcon;
    while (row.parentElement && row !== end.block && row.querySelectorAll("svg[title]").length < 3) row = row.parentElement;
    if (row !== end.block && !row.contains(end.stamp)) bodyBottom = row.getBoundingClientRect().top - block.getBoundingClientRect().top;
  }
  // What floats (fixed or sticky) and does not hold the block is hidden while the picture is taken.
  for (const el of document.querySelectorAll("body *")) {
    const pos = getComputedStyle(el).position;
    if ((pos === "fixed" || pos === "sticky") && !el.contains(block)) {
      el.setAttribute("data-sunbee-hid", el.style.visibility || "");
      el.style.visibility = "hidden";
    }
  }
  // The block's own background: the first one up the tree that is not see-through.
  let brightness = 1;
  for (let el = block; el; el = el.parentElement) {
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\\(([^)]+)\\)/);
    if (!m) continue;
    const [r, g, b, a = 1] = m[1].split(",").map((v) => parseFloat(v));
    if (a < 0.5) continue;
    brightness = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    break;
  }
  const first = block.getBoundingClientRect();
  const bottom = end.block.getBoundingClientRect().bottom;
  const clip = { x: first.left + scrollX, y: first.top + scrollY, width: first.width, height: bottom - first.top };
  const partTops = found.slice(1).map((one) => one.block.getBoundingClientRect().top - first.top);
  // Who wrote each post: the name (the link to the profile that comes before the time link).
  const masks = [];
  const place = (rect, kind) => masks.push({ kind, x: rect.left - first.left, y: rect.top - first.top, width: rect.width, height: rect.height });
  for (const one of found) {
    const user = (one.stamp.getAttribute("href") || "").split("/")[1] || "";
    const before = (el) => !!(el.compareDocumentPosition(one.stamp) & Node.DOCUMENT_POSITION_FOLLOWING);
    const link = [...one.block.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === "/" + user && before(a) && (a.textContent || "").trim());
    if (link) {
      const range = document.createRange();
      range.selectNodeContents(link);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) place(rect, "name");
    }
  }
  return { found: true, width: first.width, height: bottom - first.top, brightness, bodyBottom, clip, parts: found.length, partTops, masks };
})`;

export class CardCaptureError extends Error {}

export interface Shot {
  code: string;
  /** The answers that share the picture (a thread's later posts), in order; empty for a single post. */
  replyCodes: string[];
  /** Pixels of the picture, from its top, where each answer starts: the video shows the card down to each as it is read. */
  partTops: number[];
  /** Where the posters' names and pictures are, in pixels of the picture. */
  masks: ThreadsCardMask[];
  png: Buffer;
  /** Pixel size of the picture. */
  width: number;
  height: number;
  /** Pixels of the picture, from its top, that are the post itself (above the row of buttons); the video shows only these. */
  bodyHeight: number;
}

/** A PNG's pixel size, from its header. */
export function pngSize(png: Buffer): { width: number; height: number } {
  if (png.length < 24 || png.toString("ascii", 1, 4) !== "PNG")
    throw new CardCaptureError("Ảnh chụp không phải PNG.");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Waits for the pictures inside the marked block (avatar, attached photos) to finish drawing. */
async function waitForImages(page: Page): Promise<void> {
  await page
    .evaluate(
      `Promise.race([
        Promise.all([...document.querySelectorAll("[data-sunbee-card] img, [data-sunbee-part] img")].map((i) => i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; }))),
        new Promise((r) => setTimeout(r, 4000)),
      ])`,
    )
    .catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);
}

/**
 * Pictures and words a post hides behind a "Spoiler" cover (blurred until clicked) are shown before the picture is
 * taken: each cover inside the marked card is clicked like a reader would. A click that opened the picture viewer
 * instead is closed again.
 */
async function revealSpoilers(page: Page): Promise<void> {
  for (let round = 0; round < 6; round++) {
    const at = (await page
      .evaluate(
        `(() => {
          const scope = [...document.querySelectorAll("[data-sunbee-card], [data-sunbee-part]")];
          for (const root of scope) {
            for (const el of root.querySelectorAll("*")) {
              const label = (el.getAttribute("aria-label") || "").toLowerCase();
              const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("");
              if (!/^spoiler$/i.test(own) && !/spoiler/.test(label)) continue;
              if (el.dataset.sunbeeRevealed) continue;
              el.dataset.sunbeeRevealed = "1";
              const r = el.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) continue;
              return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }
          }
          return null;
        })()`,
      )
      .catch(() => null)) as { x: number; y: number } | null;
    if (!at) return;
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(700);
    if (
      await page
        .locator('[role="dialog"]')
        .count()
        .catch(() => 0)
    ) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    }
  }
}

/**
 * Opens the answers folded under the marked card ("Show replies", "View 2 more replies"): the first such link right
 * below its last part is clicked. False when there is none.
 */
async function showMoreReplies(page: Page): Promise<boolean> {
  const at = (await page
    .evaluate(
      `(() => {
        const parts = [...document.querySelectorAll("[data-sunbee-card], [data-sunbee-part]")];
        const last = parts[parts.length - 1];
        if (!last) return null;
        const bottom = last.getBoundingClientRect().bottom;
        const SHOW = /^(show|view)( [0-9]+)?( more)? repl(y|ies)$|^xem( thêm)?( [0-9]+)?( câu)? trả lời$/i;
        for (const el of document.querySelectorAll("div[role=button], span, a")) {
          if (!SHOW.test((el.textContent || "").trim())) continue;
          const r = el.getBoundingClientRect();
          if (r.top < bottom - 4 || r.top > bottom + 160 || r.width <= 0) continue;
          el.scrollIntoView({ block: "center" });
          const c = el.getBoundingClientRect();
          return { x: c.left + c.width / 2, y: c.top + c.height / 2 };
        }
        return null;
      })()`,
    )
    .catch(() => null)) as { x: number; y: number } | null;
  if (!at) return false;
  const before = page.url();
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(1500);
  // On the phone layout the link can open the answer's own page instead of unfolding it: back to the post, and the
  // card stays as it is.
  if (page.url() !== before) {
    await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => undefined);
    await page.waitForTimeout(1200);
    return false;
  }
  return true;
}

/** One card to photograph: a post, and the answers under it that go in the same picture (a thread). */
export interface CaptureTarget {
  code: string;
  replyCodes?: readonly string[];
}

/** What a run tells while it works; each hook is awaited, so a picture can be kept before the next one is taken. */
export interface CaptureHooks {
  /** The browser is looking for this post on the page. */
  onStart?: (code: string) => void | Promise<void>;
  /** The picture of a post was taken. */
  onShot?: (shot: Shot) => void | Promise<void>;
  /** The post never showed up on the page. */
  onMissing?: (code: string) => void | Promise<void>;
}

/**
 * Photographs the cards `targets`, which must come in the order the page lists them (the post, then what followed it):
 * the page is scrolled down once and each one is taken where it is found. A post that never shows up is left out of
 * the result.
 */
export async function captureShots(
  userId: string,
  postUrl: string,
  targets: readonly CaptureTarget[],
  hooks: CaptureHooks = {},
): Promise<Map<string, Shot>> {
  const target = parsePostUrl(postUrl);
  if (!target)
    throw new CardCaptureError(
      "Đây không phải địa chỉ một bài Threads (dạng threads.com/@tên/post/mã).",
    );
  return withBrowser(
    userId,
    `chụp thẻ bài của @${target.username}`,
    async (_context, page) => {
      await openPost(page, target.url);
      await page
        .waitForSelector('a[href*="/post/"] time', { timeout: 15_000 })
        .catch(() => undefined);
      await page.waitForTimeout(1500);

      const shots = new Map<string, Shot>();
      const mark = async (code: string, replyCodes: readonly string[]) =>
        (await page.evaluate(
          `${MARK_BLOCK_SCRIPT}(${JSON.stringify([code, ...replyCodes])})`,
        )) as MarkedBlock;
      /** Photographs a block that was found and marked on the page. */
      const take = async (
        code: string,
        replyCodes: readonly string[],
        found: MarkedBlock,
      ) => {
        if (found.brightness < 0.6)
          throw new CardCaptureError(
            "Threads đang hiện giao diện tối nên ảnh chụp sẽ bị đen. Đổi Threads sang giao diện sáng rồi chụp lại.",
          );
        const block = page.locator(`[data-sunbee-card="${code}"]`);
        await block.scrollIntoViewIfNeeded({ timeout: 8000 });
        await revealSpoilers(page);
        await waitForImages(page);
        // Pictures above that finished loading (or a cover opened) moved the card since it was measured: measured
        // again here, or a thread's picture is cut at the top.
        const fresh = await mark(code, replyCodes);
        if (fresh.found && fresh.parts === found.parts) found = fresh;
        // A thread is several blocks: the picture is their box on the page, taken whole whatever the window shows.
        const png =
          found.parts > 1 && found.clip
            ? await page.screenshot({
                type: "png",
                animations: "disabled",
                fullPage: true,
                clip: found.clip,
              })
            : await block.screenshot({ type: "png", animations: "disabled" });
        const size = pngSize(png);
        const body =
          found.bodyBottom === null
            ? size.height
            : Math.round((found.bodyBottom / found.height) * size.height);
        const shot = {
          code,
          replyCodes: replyCodes.slice(0, found.parts - 1),
          partTops: (found.partTops ?? []).map((t) =>
            Math.round((t / found.height) * size.height),
          ),
          masks: (found.masks ?? []).map((m) => ({
            kind: m.kind,
            x: Math.round(m.x * (size.width / found.width)),
            y: Math.round(m.y * (size.height / found.height)),
            width: Math.round(m.width * (size.width / found.width)),
            height: Math.round(m.height * (size.height / found.height)),
          })),
          png,
          ...size,
          bodyHeight: Math.min(size.height, Math.max(40, body)),
        };
        shots.set(code, shot);
        await hooks.onShot?.(shot);
      };

      /**
       * Takes a card that was found. Threads draws its list again now and then (a comment loading, a cover opened), and
       * the drawn-again block has lost its mark: the card is looked for once more and taken from there. Still gone:
       * false, it counts as not met.
       */
      const takeFound = async (
        code: string,
        replyCodes: readonly string[],
        found: MarkedBlock,
      ): Promise<boolean> => {
        for (let attempt = 0; ; attempt++) {
          try {
            await take(code, replyCodes, found);
            return true;
          } catch (err) {
            if (err instanceof CardCaptureError || attempt >= 1) {
              if (err instanceof CardCaptureError) throw err;
              return false;
            }
            const again = await mark(code, replyCodes);
            if (!again.found || again.height < 40) return false;
            found = again;
          }
        }
      };

      // The page is walked down ONCE, and at every step each card still wanted is looked for and taken where it is:
      // the phone layout lists comments in its own order and keeps only a few on the page, so looking for one card
      // at a time walked past the others and had to start again from the top (29/11: 96 s for 5 cards).
      const missing: CaptureTarget[] = targets.map((t) => ({
        code: t.code,
        replyCodes: t.replyCodes ?? [],
      }));
      if (missing[0]) await hooks.onStart?.(missing[0].code);
      for (
        let scroll = 0;
        scroll <= WALK_SCROLLS && missing.length > 0;
        scroll++
      ) {
        for (const target of [...missing]) {
          const replyCodes = target.replyCodes ?? [];
          let marked = await mark(target.code, replyCodes);
          if (!marked.found || marked.height < 40) continue;
          // A thread whose later answers are folded away ("Show replies") is opened, so the card holds all its parts.
          for (
            let tries = 0;
            tries < 3 && marked.parts < 1 + replyCodes.length;
            tries++
          ) {
            if (!(await showMoreReplies(page))) break;
            const again = await mark(target.code, replyCodes);
            if (!again.found || again.parts <= marked.parts) break;
            marked = again;
          }
          if (!(await takeFound(target.code, replyCodes, marked))) continue;
          missing.splice(missing.indexOf(target), 1);
          if (missing[0]) await hooks.onStart?.(missing[0].code);
        }
        if (missing.length === 0) break;
        await page.mouse.wheel(0, SCROLL_STEP);
        await page.waitForTimeout(350);
      }
      for (const { code } of missing) await hooks.onMissing?.(code);
      return shots;
    },
    "phone",
  );
}
