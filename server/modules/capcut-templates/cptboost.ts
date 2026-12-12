import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { templateLinkIn } from "../../../shared/capcut-templates.js";
import { findBrowser } from "../threads-video/browser.js";

/**
 * A template's whole package (template.json + every clip, picture and sound) through cptboost.com, chosen by the user
 * (3/12/2026) so the fixed clips come without opening CapCut. cptboost refuses calls to its API from outside its own
 * page, so Sunbee opens the page in a hidden Chrome and uses it as a person does (rules §1): the page asks for the
 * template and its answer names the package — a public file on CapCut's CDN — which is then downloaded as is.
 * Never forge its headers or call its API directly.
 */

export class TemplatePackageError extends Error {}

const HOME = "https://cptboost.com/";
const ANSWER_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 180_000;
/** A package bigger than this is refused (a template's media are a few MB to a few hundred). */
const MAX_PACKAGE_BYTES = 1024 * 1024 * 1024;
/** The package must be on CapCut's own CDN. */
const CDN_HOST = /(^|\.)capcutstatic\.com$/i;

/** The package's link for a template, read from cptboost's page (its link box). */
export async function packageUrlOf(
  templateId: string,
  link: string,
): Promise<string> {
  const exe = findBrowser();
  if (!exe)
    throw new TemplatePackageError(
      "Không tìm thấy Chrome hoặc Edge để mở cptboost.",
    );
  const browser = await chromium.launch({
    executablePath: exe.path,
    headless: true,
  });
  try {
    const page = await browser.newPage();
    const answer = page
      .waitForResponse(
        (res) =>
          res.url().includes(`/api/capcut/template/${templateId}`) &&
          res.status() === 200,
        { timeout: ANSWER_TIMEOUT_MS },
      )
      .then(
        (res) => res.json() as Promise<{ template?: { templateUrl?: string } }>,
      )
      .catch(() => null);
    // The home page's box, as a person pastes a link (wait for the page's script, or Enter does nothing).
    await page
      .goto(HOME, { waitUntil: "networkidle", timeout: ANSWER_TIMEOUT_MS })
      .catch(() => {});
    const box = page
      .locator("input[type=text], input[type=url], input:not([type])")
      .first();
    // Only the link: CapCut's share text around it makes cptboost find nothing.
    await box.fill(templateLinkIn(link) || templateId, { timeout: 15_000 });
    await box.press("Enter");
    const json = await answer;
    const url = json?.template?.templateUrl ?? "";
    if (!url)
      throw new TemplatePackageError(
        "cptboost không trả gói của mẫu này (có thể mẫu đã bị gỡ hoặc trang cptboost đổi).",
      );
    if (!CDN_HOST.test(new URL(url).hostname))
      throw new TemplatePackageError("Gói mẫu không nằm trên CDN của CapCut.");
    return url;
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Downloads the package and unpacks it into `dir` (replaced): the same paths as in template.json ("video/…",
 * "audio/…"), so the folder serves as a template cache. Entries leaving the folder are skipped. Returns the file count.
 */
export async function downloadPackage(
  url: string,
  dir: string,
): Promise<number> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!res.ok)
    throw new TemplatePackageError(
      `Không tải được gói mẫu (HTTP ${res.status}).`,
    );
  const size = Number(res.headers.get("content-length") ?? 0);
  if (size > MAX_PACKAGE_BYTES)
    throw new TemplatePackageError("Gói mẫu quá lớn.");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_PACKAGE_BYTES)
    throw new TemplatePackageError("Gói mẫu quá lớn.");
  const zip = await JSZip.loadAsync(bytes).catch(() => {
    throw new TemplatePackageError("Gói mẫu không phải file zip.");
  });
  const root = resolve(dir);
  const temp = `${root}.part`;
  await rm(temp, { recursive: true, force: true });
  await mkdir(temp, { recursive: true });
  let count = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const target = resolve(temp, entry.name.replace(/^[/\\]+/, ""));
    if (!target.startsWith(resolve(temp) + sep)) continue;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, await entry.async("nodebuffer"));
    count++;
  }
  if (count === 0) throw new TemplatePackageError("Gói mẫu rỗng.");
  await rm(root, { recursive: true, force: true });
  await rename(temp, root);
  return count;
}

/** The unpacked package of a saved template. */
export const packageDirIn = (templateDir: string) =>
  join(templateDir, "package");
