import type { BrowserContext, Page } from "playwright-core";
import type { ThreadsAccount } from "../../../shared/threads-video.js";

const HOME = "https://www.threads.com/";
/** A profile picture bigger than this is not kept (the marker file stays small). */
const MAX_AVATAR_BYTES = 300_000;

/**
 * The signed-in user's own username, from the page's sidebar: the "Profile" icon links to `/@<name>`. Not signed in,
 * that icon is no link at all. Plain JavaScript in a string, run in the page.
 */
const NAV_USERNAME_SCRIPT = `(() => {
  const byTitle = (names) => [...document.querySelectorAll("svg[title]")].find((s) => names.includes((s.getAttribute("title") || "").toLowerCase()));
  const userOf = (a) => { const m = (a.getAttribute("href") || "").match(/^\\/@([^/?#]+)\\/?$/); return m ? m[1] : null; };
  const own = byTitle(["profile", "hồ sơ", "trang cá nhân"]);
  const direct = own && own.closest("a");
  if (direct && userOf(direct)) return userOf(direct);
  // Otherwise: the smallest block holding the Home and Profile icons; the profile link inside it is the user's own.
  const home = byTitle(["home", "trang chủ"]);
  if (own && home) {
    let box = home;
    while (box.parentElement && !box.contains(own)) box = box.parentElement;
    const link = [...box.querySelectorAll("a")].map(userOf).find(Boolean);
    if (link) return link;
  }
  return null;
})()`;

/** A profile page: its title ("Name (@user) • Threads"), the follower count and the profile picture. */
const PROFILE_SCRIPT = `(() => {
  const m = document.body.innerText.match(/([\\d.,]+\\s?[KMB]?)\\s+(?:followers?|người theo dõi)/i);
  const img = [...document.querySelectorAll("img")].find((i) => /profile picture|ảnh đại diện/i.test(i.alt || "") && i.getBoundingClientRect().width >= 40);
  return { title: document.title, followers: m ? m[1].replace(/\\s/g, "") : null, avatarUrl: img ? img.src : null };
})()`;

interface PageProfile {
  title: string;
  followers: string | null;
  avatarUrl: string | null;
}

/** The picture as a data URL, so it shows without hot-linking Instagram's image servers (their links expire). */
async function avatarDataUrl(
  context: BrowserContext,
  url: string,
): Promise<string | undefined> {
  try {
    const res = await context.request.get(url, { timeout: 15_000 });
    if (!res.ok()) return undefined;
    const body = await res.body();
    if (body.length === 0 || body.length > MAX_AVATAR_BYTES) return undefined;
    const type = res.headers()["content-type"] ?? "image/jpeg";
    return `data:${type};base64,${body.toString("base64")}`;
  } catch {
    return undefined;
  }
}

/** Opens a profile and reads its name, picture and followers. */
export async function readProfile(
  context: BrowserContext,
  page: Page,
  username: string,
): Promise<ThreadsAccount> {
  await page.goto(`${HOME}@${encodeURIComponent(username)}`, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.waitForTimeout(3500);
  const profile = (await page.evaluate(PROFILE_SCRIPT)) as PageProfile;
  const named = profile.title.match(/^(.*?)\s*\(@([^)]+)\)/);
  const displayName = named?.[1]?.trim();
  const avatar = profile.avatarUrl
    ? await avatarDataUrl(context, profile.avatarUrl)
    : undefined;
  return {
    username: named?.[2] ?? username,
    ...(displayName ? { displayName } : {}),
    ...(avatar ? { avatarDataUrl: avatar } : {}),
    ...(profile.followers ? { followers: profile.followers } : {}),
  };
}

/**
 * Who is signed in: the sidebar's own profile link gives the username, the profile page the rest. Null when the page
 * shows no such link (not signed in, or Threads changed its page); the caller then just knows somebody is signed in.
 */
export async function readAccount(
  context: BrowserContext,
  page: Page,
): Promise<ThreadsAccount | null> {
  let host = "";
  try {
    host = new URL(page.url()).hostname;
  } catch {
    // A blank page: open the home below.
  }
  if (!host.endsWith("threads.com")) {
    await page.goto(HOME, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForTimeout(3500);
  }
  const username = (await page.evaluate(NAV_USERNAME_SCRIPT)) as string | null;
  if (!username) return null;
  return readProfile(context, page, username);
}
