import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import type {
  ThreadsAccount,
  ThreadsConnection,
} from "../../../shared/threads-video.js";
import { onPath } from "../../services/on-path.js";
import { dataDir } from "../../env.js";
import { readAccount } from "./account.js";

/**
 * The Chrome the app drives to read Threads. It is the user's own Chrome (or Edge), started with a profile folder of
 * its own under `data/threads-profile/<user>/`, so the Threads sign-in lives there and nowhere else. The user types
 * their password in that window; the app never sees it, only the cookies the browser keeps. One browser at a time.
 */

export class ThreadsBusyError extends Error {}
export class ThreadsBrowserMissingError extends Error {}

const HOME = "https://www.threads.com/";
const LOGIN = "https://www.threads.com/login";
/** The cookies Instagram/Threads set once somebody is signed in. */
const SESSION_COOKIES = ["sessionid", "ds_user_id"];

interface BrowserExe {
  path: string;
  name: string;
}

function candidates(): BrowserExe[] {
  const env = process.env;
  if (env.THREADS_BROWSER_PATH)
    return [{ path: env.THREADS_BROWSER_PATH, name: "browser" }];
  if (process.platform === "win32") {
    const roots = [
      env.ProgramFiles,
      env["ProgramFiles(x86)"],
      env.LOCALAPPDATA,
    ].filter((p): p is string => !!p);
    return roots.flatMap((root) => [
      {
        path: join(root, "Google", "Chrome", "Application", "chrome.exe"),
        name: "Chrome",
      },
      {
        path: join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
        name: "Edge",
      },
    ]);
  }
  if (process.platform === "darwin") {
    return [
      {
        path: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        name: "Chrome",
      },
      {
        path: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        name: "Edge",
      },
    ];
  }
  return onPath(
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "microsoft-edge",
  ).map((path) => ({ path, name: path.includes("edge") ? "Edge" : "Chrome" }));
}

export function findBrowser(): BrowserExe | null {
  return candidates().find((c) => existsSync(c.path)) ?? null;
}

function profileDir(userId: string): string {
  return join(dataDir(), "threads-profile", userId);
}

interface Marker {
  loggedIn: boolean;
  checkedAt: string;
  account?: ThreadsAccount;
}

const markerFile = (userId: string) =>
  join(profileDir(userId), "sunbee-signin.json");

function readMarker(userId: string): Marker | null {
  try {
    return JSON.parse(readFileSync(markerFile(userId), "utf8")) as Marker;
  } catch {
    return null;
  }
}

function writeMarker(
  userId: string,
  loggedIn: boolean,
  account?: ThreadsAccount | null,
): void {
  mkdirSync(profileDir(userId), { recursive: true });
  const marker: Marker = {
    loggedIn,
    checkedAt: new Date().toISOString(),
    ...(loggedIn && account ? { account } : {}),
  };
  writeFileSync(markerFile(userId), JSON.stringify(marker));
}

/** What is using the browser right now (one thing at a time, across users: it is a whole Chrome). */
let active: { userId: string; what: string; login: boolean } | null = null;
/** The visible sign-in window while it is open. */
let loginContext: BrowserContext | null = null;

export function connectionOf(userId: string): ThreadsConnection {
  const exe = findBrowser();
  const marker = readMarker(userId);
  return {
    browserFound: exe !== null,
    ...(exe ? { browserName: exe.name } : {}),
    loggedIn: marker?.loggedIn ?? false,
    ...(marker?.loggedIn && marker.account ? { account: marker.account } : {}),
    ...(marker ? { checkedAt: marker.checkedAt } : {}),
    loginWindowOpen: active?.login === true && active.userId === userId,
    busy: active !== null,
    ...(active ? { busyWith: active.what } : {}),
  };
}

/**
 * `desktop`: a tall hidden page that reads long lists in one go (the default). `phone`: a phone-sized, light-mode page
 * at triple pixel density, the way the mobile site draws a post — what a screenshot for a vertical video is taken from.
 */
export type ThreadsDevice = "desktop" | "phone";

/** The phone page's size in CSS pixels (a card is as wide as this) and its pixel density. */
export const PHONE_WIDTH = 390;
export const PHONE_HEIGHT = 844;
export const PHONE_SCALE = 3;

async function launch(
  userId: string,
  headless: boolean,
  device: ThreadsDevice = "desktop",
): Promise<BrowserContext> {
  const exe = findBrowser();
  if (!exe) {
    throw new ThreadsBrowserMissingError(
      "Không tìm thấy Chrome hoặc Edge trên máy. Cài Chrome, hoặc đặt đường dẫn trình duyệt vào biến THREADS_BROWSER_PATH.",
    );
  }
  mkdirSync(profileDir(userId), { recursive: true });
  return chromium.launchPersistentContext(profileDir(userId), {
    executablePath: exe.path,
    headless,
    // English labels ("Like", "Reply" …) keep the page's buttons easy to tell apart.
    locale: "en-US",
    // The hidden browser reads tall pages in one go. A window the user looks at must follow its own size: a fixed
    // 1600 px page inside a smaller window pushes the sign-in form out of sight.
    viewport:
      device === "phone"
        ? { width: PHONE_WIDTH, height: PHONE_HEIGHT }
        : headless
          ? { width: 1200, height: 1600 }
          : null,
    ...(device === "phone"
      ? {
          deviceScaleFactor: PHONE_SCALE,
          isMobile: true,
          hasTouch: true,
          colorScheme: "light" as const,
        }
      : {}),
    args: [
      "--disable-blink-features=AutomationControlled",
      ...(headless ? [] : ["--window-size=1100,900"]),
    ],
  });
}

/**
 * True when the page shows Threads to somebody signed in: the app's own sidebar is there and no "log in" link or
 * join dialog is. Run on a threads.com page that has finished loading.
 */
const SIGNED_IN_SCRIPT = `(() => {
  const loginLink = document.querySelector('a[href*="/login"]');
  const joinDialog = document.querySelector('[role="dialog"] a[href*="/login"]');
  const nav = [...document.querySelectorAll("svg[title]")].some((s) => ["Home", "Search", "Profile"].includes(s.getAttribute("title")));
  return nav && !loginLink && !joinDialog;
})()`;

async function looksSignedIn(
  context: BrowserContext,
  page: Page,
): Promise<boolean> {
  const cookies = await context.cookies([HOME, "https://www.instagram.com/"]);
  if (cookies.some((c) => SESSION_COOKIES.includes(c.name) && c.value))
    return true;
  try {
    if (!new URL(page.url()).hostname.endsWith("threads.com")) return false;
    return (await page.evaluate(SIGNED_IN_SCRIPT)) === true;
  } catch {
    return false;
  }
}

/** Which site the sign-in window is for: Threads (its readers), or Instagram (posts the app reads pictures from). */
export type LoginSite = "threads" | "instagram";

const INSTAGRAM_LOGIN = "https://www.instagram.com/accounts/login/";

/**
 * Signed in to Instagram itself: its own session cookie on instagram.com (a Threads sign-in sets threads.com's only,
 * and Instagram shows some posts — "sensitive" ones — to signed-in people alone).
 */
export async function instagramSignedIn(
  context: BrowserContext,
): Promise<boolean> {
  const cookies = await context.cookies(["https://www.instagram.com/"]);
  return cookies.some(
    (c) => c.name === "sessionid" && c.value && c.domain.includes("instagram"),
  );
}

/**
 * The Instagram sign-in is over: signed in (its cookies) AND the window has left every sign-in step — the password
 * form, the code ("two_factor"), a check ("challenge"), "save your login info" (`/accounts/…`). A cookie can be there
 * before the code is typed; closing then cut the person off mid-code (4/12/2026).
 */
async function instagramLoginDone(
  context: BrowserContext,
  page: Page,
): Promise<boolean> {
  const cookies = await context.cookies(["https://www.instagram.com/"]);
  const has = (name: string) => cookies.some((c) => c.name === name && c.value);
  if (!has("sessionid") || !has("ds_user_id")) return false;
  try {
    const url = new URL(page.url());
    return (
      url.hostname.endsWith("instagram.com") &&
      !/\/(accounts|challenge|two_factor|auth_platform)(\/|$)/.test(
        url.pathname,
      )
    );
  } catch {
    return false;
  }
}

/**
 * Opens the Threads (or Instagram) sign-in in a visible window and returns at once. The window closes itself a few seconds after
 * the sign-in is seen (so the browser has saved its cookies), or when the user closes it.
 */
export async function startLogin(
  userId: string,
  site: LoginSite = "threads",
): Promise<void> {
  if (active)
    throw new ThreadsBusyError(
      `Trình duyệt Threads đang bận (${active.what}). Đợi xong rồi thử lại.`,
    );
  const instagram = site === "instagram";
  active = {
    userId,
    what: instagram ? "cửa sổ đăng nhập Instagram" : "cửa sổ đăng nhập",
    login: true,
  };
  let context: BrowserContext;
  try {
    context = await launch(userId, false);
  } catch (err) {
    active = null;
    throw err;
  }
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    clearTimeout(giveUp);
    loginContext = null;
    active = null;
  };
  loginContext = context;
  context.on("close", done);

  const page = context.pages()[0] ?? (await context.newPage());
  page
    .goto(instagram ? INSTAGRAM_LOGIN : LOGIN, {
      waitUntil: "domcontentloaded",
    })
    .catch(() => undefined);

  let seenSince = 0;
  let finishing = false;
  const timer = setInterval(() => {
    void (async () => {
      if (finished || finishing) return;
      const activePage = context.pages().find((p) => !p.isClosed()) ?? page;
      const signedIn = await (
        instagram
          ? instagramLoginDone(context, activePage)
          : looksSignedIn(context, activePage)
      ).catch(() => false);
      if (!signedIn) {
        seenSince = 0;
        return;
      }
      seenSince ||= Date.now();
      // A few seconds on, so the cookies reach the disk before the window goes.
      if (Date.now() - seenSince >= 4000) {
        finishing = true;
        if (instagram) {
          await context.close().catch(() => undefined);
          return;
        }
        // Who signed in, read in this same window before it goes.
        const account = await readAccount(context, activePage).catch(
          () => null,
        );
        writeMarker(userId, true, account);
        await context.close().catch(() => undefined);
      }
    })();
  }, 2000);
  // Nobody signs in: don't leave a window open for ever.
  const giveUp = setTimeout(
    () => void context.close().catch(() => undefined),
    15 * 60 * 1000,
  );
}

/** Closes the sign-in window, if it is open. */
export async function cancelLogin(userId: string): Promise<void> {
  if (active?.login && active.userId === userId) {
    // The window's own "close" handler clears `active`.
    await loginContext?.close().catch(() => undefined);
  }
}

/** How long a job waits for the browser to be free before giving up (another read or a capture is using it). */
const WAIT_FOR_BROWSER_MS = 4 * 60 * 1000;
const WAIT_POLL_MS = 400;

/**
 * Takes the hidden browser, waiting for it to be free. There is one browser at a time, and the page itself starts jobs
 * that need it (opening a post reads it again, a capture reads it, then photographs it): a job that finds it in use queues
 * up instead of failing. The sign-in window is different — it stays until the person has typed their password — so it
 * fails at once. The browser is claimed in the same breath it is seen free, so two jobs can never both take it.
 */
async function claimBrowser(userId: string, what: string): Promise<void> {
  const until = Date.now() + WAIT_FOR_BROWSER_MS;
  for (;;) {
    if (!active) {
      active = { userId, what, login: false };
      return;
    }
    if (active.login || Date.now() > until)
      throw new ThreadsBusyError(
        `Trình duyệt Threads đang bận (${active.what}). Đợi xong rồi thử lại.`,
      );
    await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS));
  }
}

/** Runs `work` with a hidden browser that holds the user's Threads sign-in. */
export async function withBrowser<T>(
  userId: string,
  what: string,
  work: (context: BrowserContext, page: Page) => Promise<T>,
  device: ThreadsDevice = "desktop",
): Promise<T> {
  await claimBrowser(userId, what);
  let context: BrowserContext | null = null;
  try {
    context = await launch(userId, true, device);
    const page = context.pages()[0] ?? (await context.newPage());
    return await work(context, page);
  } finally {
    await context?.close().catch(() => undefined);
    active = null;
  }
}

/** Opens Threads' home with the saved sign-in and records whether it still works. */
export async function checkLogin(userId: string): Promise<boolean> {
  return withBrowser(userId, "kiểm tra đăng nhập", async (context, page) => {
    await page.goto(HOME, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForTimeout(4000);
    const ok = await looksSignedIn(context, page);
    // Who is signed in; if the page doesn't say this time, keep what was known.
    const account = ok
      ? ((await readAccount(context, page).catch(() => null)) ??
        readMarker(userId)?.account)
      : null;
    writeMarker(userId, ok, account);
    return ok;
  });
}

/** Forgets the sign-in: deletes the profile folder (cookies and all). */
export function forgetLogin(userId: string): void {
  if (active)
    throw new ThreadsBusyError(
      `Trình duyệt Threads đang bận (${active.what}). Đợi xong rồi thử lại.`,
    );
  rmSync(profileDir(userId), { recursive: true, force: true });
}
