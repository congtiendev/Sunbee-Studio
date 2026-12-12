import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import JSZip from "jszip";
import {
  TEMPLATE_ID_PATTERN,
  templateLinkIn,
} from "../../../shared/capcut-templates.js";

/**
 * Link → id → the template's page data and its edit (skill capcut-templates §2–§3). Public sources only: capcut.com's
 * page (server-rendered data) and CapCut's CDN package `template-draft-<id>` (template.json, no media).
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const DRAFT_URL = (id: string) =>
  `https://lf16-tos-sg.capcutstatic.com/obj/tos-alisg-v-643f9f/template-draft-${id}`;
const PAGE_URL = (id: string) =>
  `https://www.capcut.com/vi-vn/template-detail/${id}`;
const TIMEOUT_MS = 30_000;
/** A template.json bigger than this is not one (they are ~0.1–2 MB). */
const MAX_DRAFT_BYTES = 60 * 1024 * 1024;

export class TemplateLinkError extends Error {}

function idIn(text: string): string | null {
  const trimmed = text.trim();
  if (TEMPLATE_ID_PATTERN.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const fromQuery = url.searchParams.get("template_id");
    if (fromQuery && TEMPLATE_ID_PATTERN.test(fromQuery)) return fromQuery;
    const last = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
    if (/template-detail/.test(url.pathname) && TEMPLATE_ID_PATTERN.test(last))
      return last;
  } catch {
    // not a URL
  }
  return null;
}

/** The template id of a link (full, short — followed — or the bare id). */
export async function templateIdOf(pasted: string): Promise<string> {
  // CapCut's share text carries words around the link: only the link counts.
  const link = templateLinkIn(pasted);
  const direct = idIn(link);
  if (direct) return direct;
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new TemplateLinkError("Đây không phải link mẫu CapCut.");
  }
  if (!/(^|\.)capcut\.com$/i.test(url.hostname))
    throw new TemplateLinkError("Link phải là link mẫu của capcut.com.");
  // A short link (capcut.com/tv2/…, /t/…) answers with a redirect to template-detail/<id>; followed by hand, a few hops.
  let current = url.toString();
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const next = res.headers.get("location");
    if (!next) break;
    current = new URL(next, current).toString();
    const id = idIn(current);
    if (id) return id;
  }
  throw new TemplateLinkError("Không tìm ra mã mẫu từ link này.");
}

export interface TemplatePageInfo {
  title: string;
  description: string;
  coverUrl: string;
  videoUrl: string;
  width: number;
  height: number;
  durationMs: number;
  slots: number;
}

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/** The template's own data on its capcut.com page (`loaderData.$.templateDetail`), or null when the page has none. */
export async function fetchTemplatePage(
  id: string,
): Promise<TemplatePageInfo | null> {
  const res = await fetch(PAGE_URL(id), {
    headers: { "user-agent": UA, "accept-language": "vi-VN,vi;q=0.9" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const html = await res.text();
  const m = html.match(
    /<script type="application\/json" id="__MODERN_ROUTER_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!m) return null;
  let data: unknown;
  try {
    data = JSON.parse(m[1]!);
  } catch {
    return null;
  }
  // The page also lists recommended templates: take the object whose templateId is ours and has a video.
  let found: Obj | null = null;
  const walk = (node: unknown) => {
    if (found || !node || typeof node !== "object") return;
    const o = node as Obj;
    if (
      o.templateId === id &&
      typeof o.videoUrl === "string" &&
      typeof o.title === "string"
    ) {
      found = o;
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(data);
  if (!found) return null;
  const d = found as Obj;
  return {
    title: str(d.title).trim(),
    description: str(d.desc).trim(),
    coverUrl: str(d.coverUrl),
    videoUrl: str(d.videoUrl),
    width: num(d.videoWidth),
    height: num(d.videoHeight),
    durationMs: num(d.templateDuration),
    slots: num(d.segmentAmount),
  };
}

/** The template's edit (`template.json` text) from CapCut's public package; throws when there is none. */
export async function fetchTemplateDraft(id: string): Promise<string> {
  const res = await fetch(DRAFT_URL(id), {
    signal: AbortSignal.timeout(TIMEOUT_MS * 2),
  });
  if (!res.ok)
    throw new TemplateLinkError(
      `CapCut không có khung dựng công khai cho mẫu ${id} (HTTP ${res.status}).`,
    );
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_DRAFT_BYTES)
    throw new TemplateLinkError("Gói khung dựng của mẫu quá lớn.");
  const zip = await JSZip.loadAsync(bytes).catch(() => null);
  if (!zip)
    throw new TemplateLinkError("Gói khung dựng của mẫu không đọc được.");
  // Entry names may start with "/" (rules §3): match the file name only.
  const entry = Object.values(zip.files).find(
    (f) =>
      !f.dir && f.name.replace(/\\/g, "/").split("/").pop() === "template.json",
  );
  if (!entry)
    throw new TemplateLinkError(
      "Gói khung dựng của mẫu không có template.json.",
    );
  const text = await entry.async("string");
  try {
    const draft = JSON.parse(text) as Obj;
    if (!draft.materials || !Array.isArray(draft.tracks))
      throw new Error("shape");
  } catch {
    throw new TemplateLinkError(
      "template.json của mẫu không phải bản dựng CapCut đọc được (có thể đã mã hoá).",
    );
  }
  return text;
}

/** Downloads a URL to a file (written aside, renamed in place); false when it couldn't. */
export async function downloadTo(url: string, file: string): Promise<boolean> {
  if (!url) return false;
  const temp = `${file}.part`;
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(TIMEOUT_MS * 4),
    });
    if (!res.ok || !res.body) return false;
    await mkdir(dirname(file), { recursive: true });
    await pipeline(
      Readable.fromWeb(res.body as never),
      createWriteStream(temp),
    );
    await rename(temp, file);
    return true;
  } catch {
    await rm(temp, { force: true });
    return false;
  }
}
