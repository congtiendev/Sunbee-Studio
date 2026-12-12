import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type {
  CapcutTemplate,
  CapcutTemplateBuildRequest,
  CapcutTemplateBuildResponse,
  CapcutTemplateCheck,
  CapcutTemplateDraft,
  CapcutTemplateMedia,
  CapcutTemplatePeek,
  CapcutTemplateProject,
  CapcutTemplatePull,
  CapcutTemplateVersion,
  CapcutTemplateWork,
  TemplateMusic,
  TemplateSegment,
  TemplateText,
  TemplateCoverInfo,
} from "../../../shared/capcut-templates.js";
import {
  duckDbOf,
  duckLevelOf,
  duckWindows,
  musicSpeedOf,
  projectNameOf,
  templateLinkIn,
  voiceBalance,
} from "../../../shared/capcut-templates.js";
import type { User } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import {
  defaultCapcutDraftsRoot,
  draftFolderName,
} from "../../services/capcut/paths.js";
import { capcutExportDir } from "../../services/capcut/video-sync.js";
import { getDb } from "../../services/db/client.js";
import { logger } from "../../services/logger.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { capcutRunning } from "../edit-plan/draft-versions.js";
import { openDraftInCapcut } from "../edit-plan/capcut-launch.js";
import { ssimMedian } from "./compare.js";
import { downloadPackage, packageDirIn, packageUrlOf } from "./cptboost.js";
import { mediaFiller } from "./photo-catalog.js";
import { updateTemplateDraft, writeTemplateDraft } from "./draft-writer.js";
import {
  capcutEdits,
  liveDraft,
  lockedByCapcut,
  readSyncMap,
  type TemplateSyncMap,
} from "./sync.js";
import {
  findCacheFolder,
  isTemplatePath,
  listTemplateMedia,
  originalIn,
  templateSegments,
  type DraftJson,
} from "./media.js";
import { cleanTexts, templateTexts } from "./texts.js";
import { readVoiceLines } from "./voice.js";
import { renameCapcutProject } from "./rename.js";
import { coverDraftOf, coverInfoOf, coverPictureOf } from "./cover.js";
import { startJob, type Progress } from "./progress.js";
import {
  downloadTo,
  fetchTemplateDraft,
  fetchTemplatePage,
  templateIdOf,
  type TemplatePageInfo,
} from "./resolve.js";

/** Templates a user added (migration 76); files in data/capcut-templates/<id>/. Rules: skill capcut-templates. */

interface Row {
  id: string;
  user_id: string;
  template_id: string;
  link: string;
  info_json: string;
  media_json: string;
  project_json: string | null;
  draft_json: string | null;
  check_json: string | null;
  /** The user's own name for it (absent = CapCut's title). */
  name: string | null;
  created_at: string;
  updated_at: string;
}

type Info = TemplatePageInfo & {
  hasCover: boolean;
  hasPreview: boolean;
  cacheFolder: string | null;
  /** Made by "Tạo template" (`auto/as-template.ts`). */
  made?: CapcutTemplate["made"];
};

export const templateDir = (id: string) =>
  join(dataDir(), "capcut-templates", id.replace(/[^\w-]/g, ""));
export const templateFiles = (id: string) => ({
  draft: join(templateDir(id), "template.json"),
  preview: join(templateDir(id), "preview.mp4"),
  sound: join(templateDir(id), "preview-sound.m4a"),
  cover: join(templateDir(id), "cover.jpg"),
  package: packageDirIn(templateDir(id)),
});

/** The template's whole package was downloaded (cptboost) and unpacked. */
const hasPackage = (id: string) => {
  try {
    return readdirSync(templateFiles(id).package).length > 0;
  } catch {
    return false;
  }
};

/** Where the template's originals are: its own package first, else CapCut PC's template cache, else nowhere. */
export function originalsDir(id: string, draft: DraftJson): string | null {
  return hasPackage(id) ? templateFiles(id).package : findCacheFolder(draft);
}

/**
 * Downloads the template's whole package through cptboost (rules §4) as one live step. Never fatal: without it the
 * project falls back to CapCut PC's cache and stand-ins. Returns whether the package is there.
 */
async function fetchPackage(
  id: string,
  templateId: string,
  link: string,
  progress: Progress,
): Promise<boolean> {
  // A template made in Sunbee has no CapCut link: its package is its own, never fetched.
  if (!link) {
    progress.step("package", "skipped", "mẫu tự tạo");
    return false;
  }
  progress.step("package", "working");
  try {
    const url = await packageUrlOf(templateId, link);
    const count = await downloadPackage(url, templateFiles(id).package);
    progress.step("package", "done", `${count} file`);
    return true;
  } catch (error) {
    logger.warn("capcut template package", {
      id,
      templateId,
      error: error instanceof Error ? error.message : String(error),
    });
    progress.step("package", "failed", "không lấy được gói");
    return false;
  }
}

const api = (id: string, file: string) =>
  `/api/capcut-templates/templates/${encodeURIComponent(id)}/${file}`;

/** Each template's own words (`templateTexts`), read from its template.json once per change of the file. */
const textsCache = new Map<string, { mtimeMs: number; list: TemplateText[] }>();
function textsOf(id: string): TemplateText[] {
  const file = templateFiles(id).draft;
  if (!existsSync(file)) return [];
  const mtimeMs = statSync(file).mtimeMs;
  const known = textsCache.get(id);
  if (known?.mtimeMs === mtimeMs) return known.list;
  let list: TemplateText[] = [];
  try {
    list = templateTexts(JSON.parse(readFileSync(file, "utf8")) as DraftJson);
  } catch {
    // an unreadable template.json: no words to edit
  }
  textsCache.set(id, { mtimeMs, list });
  return list;
}
/** The work's text edits kept: only the template's own texts. */
const keptTexts = (id: string, value: unknown) =>
  cleanTexts(value, new Set(textsOf(id).flatMap((t) => t.ids)));

/** Each template's segments, read from its template.json once per change of the file. */
const segmentsCache = new Map<
  string,
  { mtimeMs: number; list: TemplateSegment[] }
>();
function segmentsOf(id: string): TemplateSegment[] {
  const file = templateFiles(id).draft;
  if (!existsSync(file)) return [];
  const mtimeMs = statSync(file).mtimeMs;
  const known = segmentsCache.get(id);
  if (known?.mtimeMs === mtimeMs) return known.list;
  let list: TemplateSegment[] = [];
  try {
    list = templateSegments(
      JSON.parse(readFileSync(file, "utf8")) as DraftJson,
    );
  } catch {
    // an unreadable template.json: no segments (the page then has no overlay/voice starts)
  }
  segmentsCache.set(id, { mtimeMs, list });
  return list;
}

/** Each template's cover (its text layers and own picture), read from its template.json once per change of the file. */
const coverCache = new Map<
  string,
  { mtimeMs: number; info: TemplateCoverInfo | null; picture: string | null }
>();
function coverOf(id: string): {
  info: TemplateCoverInfo | null;
  picture: string | null;
} {
  const file = templateFiles(id).draft;
  if (!existsSync(file)) return { info: null, picture: null };
  const mtimeMs = statSync(file).mtimeMs;
  const known = coverCache.get(id);
  if (known?.mtimeMs === mtimeMs) return known;
  let entry = {
    mtimeMs,
    info: null as TemplateCoverInfo | null,
    picture: null as string | null,
  };
  try {
    const draft = JSON.parse(readFileSync(file, "utf8")) as DraftJson;
    const cover = coverDraftOf(draft);
    const photo = cover ? coverPictureOf(cover.sub) : null;
    const dir = originalsDir(id, draft);
    // No cover of its own: the first slot's picture, as the project's cover gets when one is laid.
    const firstSlot = cover
      ? null
      : listTemplateMedia(draft, dir).find((m) => m.slot === 1)?.path;
    const own = photo?.path ?? firstSlot;
    const picture =
      own && dir && isTemplatePath(own) ? originalIn(dir, own) : null;
    entry = {
      mtimeMs,
      info: coverInfoOf(draft, picture ? api(id, "cover-picture") : ""),
      picture,
    };
  } catch {
    // an unreadable template.json: no cover
  }
  coverCache.set(id, entry);
  return entry;
}

/** The template's own cover picture (from its package), or null. */
export function coverPictureFile(user: User, id: string): string | null {
  if (!rowFor(user, id)) return null;
  const picture = coverOf(id).picture;
  return picture && existsSync(picture) ? picture : null;
}

/** A draft saved before voices existed has no `voice`. */
function draftOf(json: string | null): CapcutTemplateDraft | null {
  if (!json) return null;
  const d = JSON.parse(json) as Partial<CapcutTemplateDraft>;
  return {
    photoFileIds: d.photoFileIds ?? [],
    voice: d.voice ?? null,
    music: d.music ?? null,
    cover: d.cover ?? null,
    savedAt: d.savedAt ?? "",
  };
}

function toTemplate(row: Row): CapcutTemplate {
  const info = JSON.parse(row.info_json) as Info;
  return {
    id: row.id,
    templateId: row.template_id,
    link: row.link,
    ...(info.made ? { made: info.made } : {}),
    title: row.name || info.title,
    originalTitle: info.title,
    description: info.description,
    coverUrl: info.hasCover ? api(row.id, "cover") : "",
    previewUrl: info.hasPreview ? api(row.id, "preview") : "",
    soundUrl: existsSync(templateFiles(row.id).sound)
      ? api(row.id, "sound")
      : "",
    width: info.width,
    height: info.height,
    durationMs: info.durationMs,
    slots: info.slots,
    media: JSON.parse(row.media_json) as CapcutTemplateMedia[],
    segments: segmentsOf(row.id),
    texts: textsOf(row.id),
    cover: coverOf(row.id).info,
    cacheFolder: info.cacheFolder ? basename(info.cacheFolder) : null,
    originals: !info.cacheFolder
      ? null
      : info.cacheFolder === templateFiles(row.id).package
        ? "package"
        : "capcut",
    draft: draftOf(row.draft_json),
    project: row.project_json
      ? (JSON.parse(row.project_json) as CapcutTemplateProject)
      : null,
    check: row.check_json
      ? (JSON.parse(row.check_json) as CapcutTemplateCheck)
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The row if the user owns it (an admin may read any). */
function rowFor(user: User, id: string): Row | null {
  const row = getDb()
    .prepare("SELECT * FROM capcut_templates WHERE id = ?")
    .get(id) as Row | undefined;
  if (!row || (row.user_id !== user.id && user.role !== "admin")) return null;
  return row;
}

export function listTemplates(user: User): CapcutTemplate[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM capcut_templates WHERE user_id = ? ORDER BY created_at DESC",
    )
    .all(user.id) as Row[];
  return rows.map(toTemplate);
}

export function getTemplate(user: User, id: string): CapcutTemplate | null {
  const row = rowFor(user, id);
  return row ? toTemplate(row) : null;
}

/** A file of the template Sunbee serves (cover, preview, the CapCut export of its project), or null. */
export function templateFile(
  user: User,
  id: string,
  kind: "cover" | "preview" | "export" | "sound",
): string | null {
  const row = rowFor(user, id);
  if (!row) return null;
  const file =
    kind === "export"
      ? ((row.check_json
          ? (JSON.parse(row.check_json) as CapcutTemplateCheck).mp4
          : "") ?? "")
      : templateFiles(id)[kind];
  if (!file) return null;
  return existsSync(file) ? file : null;
}

export async function deleteTemplate(user: User, id: string): Promise<boolean> {
  const row = rowFor(user, id);
  if (!row) return false;
  // A template made by "Tạo template" goes with its build and its CapCut project (8/12/2026, the user: "deleted in
  // Sunbee, deleted in CapCut"); `deleteBuild` forgets this row too. (Loaded late: that module reads this one.)
  const made = (JSON.parse(row.info_json) as Info).made;
  if (made) {
    const auto = await import("./auto/service.js");
    if (await auto.deleteBuild(user, made.buildId)) return true;
  }
  await forgetTemplate(id);
  return true;
}

/**
 * "Đăng thành mẫu mới" (8/12/2026, the user: every saved version may be published as a template of its own, and
 * Sunbee keeps one in step with it): a copy of the template — its files, its last saved work as version 1, no CapCut
 * project yet (the page makes one for it) — named `name`. A made template's copy is a plain template: deleting it
 * never takes the original's build or CapCut project along.
 */
export async function duplicateTemplate(
  user: User,
  id: string,
  name: string,
): Promise<CapcutTemplate | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const newId = randomUUID();
  const from = templateDir(id);
  const to = templateDir(newId);
  if (existsSync(from)) await cp(from, to, { recursive: true });
  // Paths into the old folder (its package as the originals, a made template's media) point into the copy: the
  // folder is named by the row id, which shows nowhere else in these fields.
  const moved = (text: string) => text.split(id).join(newId);
  const info = JSON.parse(moved(row.info_json)) as Info;
  delete info.made;
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO capcut_templates (id, user_id, template_id, link, info_json, media_json, project_json, draft_json, check_json, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?)`,
    ).run(
      newId,
      user.id,
      row.template_id,
      row.link,
      JSON.stringify(info),
      moved(row.media_json),
      row.draft_json,
      projectNameOf(name) || `${row.name || info.title} (2)`,
      now,
      now,
    );
    const draft = draftOf(row.draft_json);
    if (draft) {
      const { savedAt: _savedAt, ...work } = draft;
      db.prepare(
        "INSERT INTO capcut_template_versions (id, template_id, number, work_json, created_at) VALUES (?, ?, 1, ?, ?)",
      ).run(randomUUID(), newId, JSON.stringify(work), now);
    }
  })();
  logger.info("capcut template duplicated", { from: id, id: newId });
  return getTemplate(user, newId);
}

/** A template's row, its versions and its folder gone (no CapCut project touched). */
export async function forgetTemplate(id: string): Promise<void> {
  getDb()
    .prepare("DELETE FROM capcut_template_versions WHERE template_id = ?")
    .run(id);
  getDb().prepare("DELETE FROM capcut_templates WHERE id = ?").run(id);
  await rm(templateDir(id), { recursive: true, force: true });
}

/** The preview video's sound as its own file (stream copy, no re-encode). */
function extractSound(preview: string, out: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      preview,
      "-vn",
      "-c:a",
      "copy",
      out,
    ]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0 && existsSync(out)));
  });
}

/** Runs a job with its live reporter, ending it (with the error, if any) whatever happens. */
async function withJob<T>(
  progress: Progress,
  work: () => Promise<T>,
): Promise<T> {
  try {
    const result = await work();
    progress.end();
    return result;
  } catch (error) {
    progress.end(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

const seconds = (ms: number) => `${Math.round(ms / 100) / 10} giây`;

/** A link read just enough to name the template before it is added: CapCut's title, Sunbee's name when it has it. */
export async function peekTemplate(
  user: User,
  link: string,
): Promise<CapcutTemplatePeek> {
  const templateId = await templateIdOf(link);
  const known = getDb()
    .prepare(
      "SELECT * FROM capcut_templates WHERE user_id = ? AND template_id = ?",
    )
    .get(user.id, templateId) as Row | undefined;
  if (known)
    return {
      templateId,
      title: (JSON.parse(known.info_json) as Info).title,
      name: known.name,
    };
  const page = await fetchTemplatePage(templateId).catch(() => null);
  return { templateId, title: page?.title ?? "", name: null };
}

/** Link → a saved template: page data, its edit, preview + its sound, cover; the cache folder looked up. */
export async function addTemplate(
  user: User,
  link: string,
  name = "",
): Promise<CapcutTemplate> {
  // The name typed before it was read (4/12/2026, the user: "ask the name before cloning"); "" = CapCut's title.
  const named = projectNameOf(name) || null;
  const progress = startJob(user.id, "add");
  return withJob(progress, async () => {
    progress.step("resolve", "working");
    const templateId = await templateIdOf(link);
    progress.step("resolve", "done", templateId);
    const known = getDb()
      .prepare(
        "SELECT * FROM capcut_templates WHERE user_id = ? AND template_id = ?",
      )
      .get(user.id, templateId) as Row | undefined;
    if (known) {
      if (named) {
        getDb()
          .prepare("UPDATE capcut_templates SET name = ? WHERE id = ?")
          .run(named, known.id);
        known.name = named;
      }
      progress.name(
        known.name || (JSON.parse(known.info_json) as Info).title,
        known.id,
      );
      for (const key of ["page", "edit", "preview", "sound"] as const)
        progress.step(key, "skipped", "đã có");
      if (hasPackage(known.id)) progress.step("package", "skipped", "đã có");
      else await fetchPackage(known.id, templateId, link, progress);
      progress.step("cache", "working");
      const template = refreshCache(known);
      progress.step(
        "cache",
        "done",
        template.cacheFolder ? "có bản gốc" : "chưa có",
      );
      progress.step("save", "done", "đã có trong Sunbee");
      return template;
    }

    progress.step("page", "working");
    progress.step("edit", "working");
    const [page, draftText] = await Promise.all([
      fetchTemplatePage(templateId)
        .catch(() => null)
        .then((p) => {
          progress.step(
            "page",
            p ? "done" : "failed",
            p ? p.title : "trang không có dữ liệu",
          );
          if (p) progress.name(p.title);
          return p;
        }),
      fetchTemplateDraft(templateId).then((text) => {
        progress.step("edit", "done", `${Math.round(text.length / 1024)} KB`);
        return text;
      }),
    ]);
    const draft = JSON.parse(draftText) as DraftJson;
    const id = randomUUID();
    const files = templateFiles(id);
    await mkdir(templateDir(id), { recursive: true });
    try {
      await writeFile(files.draft, draftText, "utf8");
      progress.step("preview", page?.videoUrl ? "working" : "skipped");
      const hasPreview = page
        ? await downloadTo(page.videoUrl, files.preview)
        : false;
      const hasCover = page
        ? await downloadTo(page.coverUrl, files.cover)
        : false;
      if (page?.videoUrl)
        progress.step(
          "preview",
          hasPreview ? "done" : "failed",
          hasPreview ? `${page.width}×${page.height}` : "không tải được",
        );
      progress.step("sound", hasPreview ? "working" : "skipped");
      const hasSound = hasPreview
        ? await extractSound(files.preview, files.sound)
        : false;
      if (hasPreview)
        progress.step(
          "sound",
          hasSound ? "done" : "failed",
          hasSound ? seconds(page?.durationMs ?? 0) : "video không có tiếng",
        );
      await fetchPackage(id, templateId, link, progress);
      progress.step("cache", "working");
      const cacheFolder = originalsDir(id, draft);
      progress.step("cache", "done", cacheFolder ? "có bản gốc" : "chưa có");
      progress.step("save", "working");
      const canvas = (draft.canvas_config ?? {}) as {
        width?: number;
        height?: number;
      };
      const info: Info = {
        title: page?.title || String(draft.name ?? "") || `Mẫu ${templateId}`,
        description: page?.description ?? "",
        coverUrl: page?.coverUrl ?? "",
        videoUrl: page?.videoUrl ?? "",
        width: page?.width || canvas.width || 0,
        height: page?.height || canvas.height || 0,
        durationMs:
          page?.durationMs || Math.round(Number(draft.duration ?? 0) / 1000),
        slots: page?.slots ?? 0,
        hasCover,
        hasPreview,
        cacheFolder,
      };
      const media = listTemplateMedia(draft, cacheFolder);
      if (!page?.slots)
        info.slots = media.filter((m) => m.kind === "slot").length;
      const now = new Date().toISOString();
      getDb()
        .prepare(
          `INSERT INTO capcut_templates (id, user_id, template_id, link, info_json, media_json, project_json, check_json, name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
        )
        .run(
          id,
          user.id,
          templateId,
          templateLinkIn(link),
          JSON.stringify(info),
          JSON.stringify(media),
          named,
          now,
          now,
        );
      progress.name(info.title, id);
      progress.step("save", "done", `${media.length} file media`);
      // Its song goes into "Nhạc nền" (group CapCut) by itself; loaded late, as that module reads this one.
      void import("./template-music.js")
        .then((m) => m.importTemplateMusic(user, id))
        .catch((error: unknown) =>
          logger.warn("template music: not taken", { id, error }),
        );
      return getTemplate(user, id)!;
    } catch (error) {
      await rm(templateDir(id), { recursive: true, force: true });
      throw error;
    }
  });
}

/** Looks in CapCut PC's template cache again (the user may have opened the template there since). */
function refreshCache(row: Row): CapcutTemplate {
  const info = JSON.parse(row.info_json) as Info;
  const draft = JSON.parse(
    readFileSync(templateFiles(row.id).draft, "utf8"),
  ) as DraftJson;
  const cacheFolder = originalsDir(row.id, draft);
  const media = listTemplateMedia(draft, cacheFolder);
  getDb()
    .prepare(
      "UPDATE capcut_templates SET info_json = ?, media_json = ?, updated_at = ? WHERE id = ?",
    )
    .run(
      JSON.stringify({ ...info, cacheFolder }),
      JSON.stringify(media),
      new Date().toISOString(),
      row.id,
    );
  return toTemplate(
    getDb()
      .prepare("SELECT * FROM capcut_templates WHERE id = ?")
      .get(row.id) as Row,
  );
}

/** Looks for the originals again: the package is downloaded when it is missing, then the caches are looked in. */
export async function recheckCache(
  user: User,
  id: string,
): Promise<CapcutTemplate | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  if (!hasPackage(id)) {
    const info = JSON.parse(row.info_json) as Info;
    const progress = startJob(user.id, "add", info.title, id);
    await withJob(progress, async () => {
      for (const key of [
        "resolve",
        "page",
        "edit",
        "preview",
        "sound",
      ] as const)
        progress.step(key, "skipped", "đã có");
      await fetchPackage(id, row.template_id, row.link, progress);
      progress.step("cache", "done");
      progress.step("save", "done");
    });
  }
  return refreshCache(row);
}

/** Writes the template as a new CapCut project (and opens it unless asked not to). */
export async function buildProject(
  user: User,
  id: string,
  req: CapcutTemplateBuildRequest,
): Promise<CapcutTemplateBuildResponse | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const info = JSON.parse(row.info_json) as Info;
  const progress = startJob(user.id, "build", info.title, id);
  return withJob(progress, () => writeProject(user, row, req, progress));
}

/**
 * Updates the template's CapCut project in place (4/12/2026, two-way sync): the edits made in CapCut on Sunbee's parts
 * are taken into the page's work first (`mergeCapcutEdits`), then those parts are laid again from it — every other
 * change made in CapCut stays. Refused while CapCut holds the project open.
 */
export async function updateProject(
  user: User,
  id: string,
  req: CapcutTemplateBuildRequest & { overwrite?: boolean },
): Promise<CapcutTemplateBuildResponse | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const info = JSON.parse(row.info_json) as Info;
  const target = await projectTarget(row);
  if (typeof target === "string") throw new Error(target);
  if (!target.map && !req.overwrite)
    throw new Error(
      "Dự án này được tạo trước khi có đồng bộ: chỉ ghi đè được cả dự án (các chỉnh tay trong CapCut sẽ mất).",
    );
  const progress = startJob(user.id, "update", info.title, id);
  return withJob(progress, () =>
    updateInPlace(user, row, req, progress, target),
  );
}

/**
 * The project updated where it is: the edits made in CapCut taken in, then Sunbee's parts laid again (`patchDraft`);
 * a project made before the sync map existed is written again whole in its own folder (its name kept).
 */
async function updateInPlace(
  user: User,
  row: Row,
  req: CapcutTemplateBuildRequest,
  progress: Progress,
  target: ProjectTarget,
): Promise<CapcutTemplateBuildResponse> {
  if (lockedByCapcut(target.folderPath, capcutRunning()))
    throw new Error(
      "Dự án đang mở trong CapCut: về màn hình chính của CapCut (đóng dự án) rồi bấm lại.",
    );
  const work: CapcutTemplateWork = {
    photoFileIds: req.photoFileIds ?? [],
    voice: req.voice ?? null,
    music: req.music ?? null,
    cover: req.cover ?? null,
    ...(req.texts ? { texts: req.texts } : {}),
  };
  let pulled: { work: CapcutTemplateWork; changes: string[] } = {
    work,
    changes: [],
  };
  if (target.map && existsSync(target.folderPath)) {
    progress.step("pull", "working");
    pulled = await mergeCapcutEdits(
      user,
      target.folderPath,
      target.map,
      work,
      true,
    );
    progress.step(
      "pull",
      "done",
      pulled.changes.length
        ? `${pulled.changes.length} chỉnh sửa`
        : "không có chỉnh sửa mới",
    );
  } else progress.step("pull", "skipped", "ghi đè cả dự án");
  // The page drew the cover it sent: when CapCut's edits changed it, CapCut's list picture is left as it is.
  const sameCover =
    JSON.stringify(pulled.work.cover ?? null) ===
    JSON.stringify(req.cover ?? null);
  const response = await writeProject(
    user,
    row,
    {
      ...req,
      ...pulled.work,
      open: false,
      coverImage: sameCover ? req.coverImage : null,
    },
    progress,
    target.map && existsSync(target.folderPath)
      ? { kind: "update", folderPath: target.folderPath, map: target.map }
      : { kind: "replace", folderPath: target.folderPath },
  );
  return { ...response, work: pulled.work, changes: pulled.changes };
}

/**
 * What was changed in CapCut on Sunbee's parts of the project, taken into `work` (`apply`: a replaced slot picture is
 * kept in the library; without it, the changes are only listed).
 */
export async function pullFromCapcut(
  user: User,
  id: string,
  work: CapcutTemplateWork,
  apply: boolean,
): Promise<CapcutTemplatePull | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const target = await projectTarget(row);
  if (
    typeof target === "string" ||
    !target.map ||
    !existsSync(target.folderPath)
  )
    return {
      work,
      changes: [],
      open:
        typeof target !== "string" &&
        lockedByCapcut(target.folderPath, capcutRunning()),
      syncable: false,
    };
  const pulled = await mergeCapcutEdits(
    user,
    target.folderPath,
    target.map,
    work,
    apply,
  );
  return {
    ...pulled,
    open: lockedByCapcut(target.folderPath, capcutRunning()),
    syncable: true,
  };
}

interface ProjectTarget {
  folderPath: string;
  /** Null: made before the sync map existed (it can only be written again whole). */
  map: TemplateSyncMap | null;
}

/** The template's last project and its sync map, or why there is none. */
async function projectTarget(row: Row): Promise<ProjectTarget | string> {
  const project = row.project_json
    ? (JSON.parse(row.project_json) as CapcutTemplateProject)
    : null;
  const root = defaultCapcutDraftsRoot();
  if (!project || !root) return "Mẫu này chưa có dự án CapCut: bấm Tạo dự án.";
  const folderPath = join(root, project.folderName);
  return { folderPath, map: await readSyncMap(folderPath) };
}

/** Differences under this are CapCut's frame snapping, not an edit (as in `sync.ts`). */
const EDIT_MS = 70;

/**
 * The page's work with the edits made in CapCut taken in, field by field (what CapCut changed wins; what it left
 * alone keeps the page's value, so edits on both sides meet): voice lines moved, trimmed, louder or deleted; the
 * music likewise (deleted = silent); a slot's picture replaced (kept in the library when `apply`).
 */
async function mergeCapcutEdits(
  user: User,
  folderPath: string,
  map: TemplateSyncMap,
  work: CapcutTemplateWork,
  apply: boolean,
): Promise<{ work: CapcutTemplateWork; changes: string[] }> {
  const live = await liveDraft(folderPath);
  if (!live?.byCapcut) return { work, changes: [] };
  const edits = capcutEdits(live.draft, folderPath, map);
  const changes: string[] = [];
  const next: CapcutTemplateWork = structuredClone(work);
  const differs = (a: number, b: number) => Math.abs(a - b) > EDIT_MS;

  if (next.voice) {
    const voice = next.voice;
    const louder: number[] = [];
    const gone = new Set<string>();
    for (const [lineId, now] of edits.voices) {
      const index = voice.lines.findIndex((l) => l.id === lineId);
      const written = map.voices.find((v) => v.lineId === lineId);
      if (index < 0 || !written) continue;
      const label = `Lời ${index + 1}`;
      if (!now) {
        gone.add(lineId);
        changes.push(`${label}: đã xoá trong CapCut`);
        continue;
      }
      const line = voice.lines[index];
      const what: string[] = [];
      if (differs(now.startMs, written.startMs)) {
        line.startMs = now.startMs;
        what.push(`dời sang ${clock(now.startMs)}`);
      }
      if (
        differs(now.inMs, written.inMs) ||
        differs(now.lengthMs, written.lengthMs)
      ) {
        line.inMs = now.inMs || undefined;
        line.lengthMs = now.lengthMs;
        what.push(`cắt còn ${seconds(now.lengthMs)}`);
      }
      if (Math.abs(now.volume - written.volume) > 0.01) louder.push(now.volume);
      if (what.length) changes.push(`${label}: ${what.join(", ")}`);
    }
    voice.lines = voice.lines.filter((l) => !gone.has(l.id));
    if (louder.length) {
      voice.volume = Math.min(2, Math.max(0, louder[0]));
      changes.push(`Âm lượng voice: ${Math.round(voice.volume * 100)}%`);
    }
  }

  if (edits.music && map.music) {
    const base: TemplateMusic | null =
      next.music ??
      (map.music.own ? { fileId: "", own: true, volume: 1 } : null);
    if (base) {
      if (edits.music === "deleted") {
        next.music = { ...base, volume: 0 };
        changes.push("Nhạc nền: đã xoá trong CapCut → để im (0%)");
      } else {
        const now = edits.music;
        const music: TemplateMusic = { ...base };
        const what: string[] = [];
        if (differs(now.startMs, map.music.startMs)) {
          music.startMs = now.startMs;
          what.push(`dời sang ${clock(now.startMs)}`);
        }
        if (
          differs(now.inMs, map.music.inMs) ||
          differs(now.lengthMs, map.music.lengthMs)
        ) {
          music.inMs = now.inMs || undefined;
          music.lengthMs = now.lengthMs;
          what.push(`cắt còn ${seconds(now.lengthMs)}`);
        }
        if (
          Math.abs(now.volume - map.music.volume) > 0.01 &&
          map.music.volume > 0
        ) {
          music.volume = Math.min(
            2,
            Math.max(0, (base.volume * now.volume) / map.music.volume),
          );
          what.push(`âm lượng ${Math.round(music.volume * 100)}%`);
        }
        if (Math.abs(now.speed - (map.music.speed ?? 1)) > 0.005) {
          const speed = musicSpeedOf(now.speed);
          if (speed === 1) delete music.speed;
          else music.speed = speed;
          what.push(`tốc độ ${speed}×`);
        }
        next.music = music;
        if (what.length) changes.push(`Nhạc nền: ${what.join(", ")}`);
      }
    }
  }

  if (edits.coverTexts.size && map.cover) {
    const texts = [...(next.cover?.texts ?? [])];
    // Lines laid by hand keep their words in the layout (one entry per laid layer, in order).
    const layout = next.cover?.layout?.map((l) => ({ ...l }));
    for (const [i, words] of edits.coverTexts) {
      if (layout) {
        if (layout[i]) layout[i].text = words;
      } else {
        while (texts.length <= i) texts.push(null);
        texts[i] = words;
      }
      changes.push(`Ảnh bìa: chữ ${i + 1} sửa thành “${words}”`);
    }
    next.cover = { ...next.cover, ...(layout ? { layout } : { texts }) };
  }
  if (edits.coverPicture) {
    changes.push(
      `Ảnh bìa: thay ảnh trong CapCut (${basename(edits.coverPicture)})`,
    );
    if (apply)
      next.cover = {
        ...next.cover,
        fileId: await libraryFileOf(user, edits.coverPicture),
      };
  }

  for (const [slot, path] of edits.slots) {
    changes.push(`Ô ${slot + 1}: thay ảnh trong CapCut (${basename(path)})`);
    if (!apply) continue;
    const fileId = await libraryFileOf(user, path);
    const ids = [...next.photoFileIds];
    while (ids.length <= slot) ids.push("");
    ids[slot] = fileId;
    next.photoFileIds = ids;
  }
  return { work: next, changes };
}

const clock = (ms: number) => {
  const s = Math.round(ms / 100) / 10;
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

/** A picture/video from CapCut kept in the user's files (the same bytes kept once). */
async function libraryFileOf(user: User, path: string): Promise<string> {
  const buffer = await readFile(path);
  const sha = createHash("sha256").update(buffer).digest("hex");
  const known = getDb()
    .prepare("SELECT id FROM files WHERE user_id = ? AND sha256 = ? LIMIT 1")
    .get(user.id, sha) as { id: string } | undefined;
  if (known) return known.id;
  const ext = extname(path).toLowerCase();
  const mime =
    {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".mp4": "video/mp4",
      ".mov": "video/quicktime",
    }[ext] ?? "application/octet-stream";
  return (await saveFile(user.id, "asset", buffer, basename(path), mime)).id;
}

/** Writes the project (the build job's steps up to "open"), then opens it unless asked not to; or updates it in place. */
async function writeProject(
  user: User,
  row: Row,
  req: CapcutTemplateBuildRequest,
  progress: Progress,
  mode?:
    | { kind: "update"; folderPath: string; map: TemplateSyncMap }
    | { kind: "replace"; folderPath: string },
): Promise<CapcutTemplateBuildResponse> {
  const update = mode?.kind === "update" ? mode : undefined;
  const id = row.id;
  const info = JSON.parse(row.info_json) as Info;
  {
    // A template saved before packages were fetched (or whose download failed then): try once more before building,
    // so the project gets the originals instead of stand-ins.
    if (!hasPackage(id))
      await fetchPackage(id, row.template_id, row.link, progress);
    else progress.step("package", "skipped", "đã có");
    progress.step("cache", "working");
    const template = refreshCache(row);
    const cached = template.media.filter((m) => m.cached).length;
    progress.step(
      "cache",
      "done",
      template.cacheFolder
        ? `${cached}/${template.media.length} bản gốc`
        : "chưa có bản gốc",
    );
    const files = templateFiles(id);
    const draft = JSON.parse(readFileSync(files.draft, "utf8")) as DraftJson;
    const cacheDir = originalsDir(id, draft);
    const photos = (req.photoFileIds ?? []).map((fileId) =>
      fileId
        ? (getFileForUser(user.id, user.role === "admin", fileId)
            ?.absolutePath ?? null)
        : null,
    );
    // The voice lines, read before the project is written (a failed read stops the build: no silent voiceless project).
    const voice = req.voice ?? null;
    let voices: Awaited<ReturnType<typeof readVoiceLines>> = [];
    if (voice?.lines.some((l) => l.text.trim())) {
      progress.step("voice", "working");
      voices = await readVoiceLines(user, voice, (done, total) =>
        progress.step("voice", "working", `${done}/${total} lời`),
      );
    }
    // The music lowered under the voice (on unless turned off): it needs the music as one file, so the template's
    // own sound becomes its preview's sound, laid as in the template.
    const ducking = voices.length > 0 && voice?.duck !== false;
    // A voice past 100% lowers the music by as much (`voiceBalance`): the music as one file too.
    const balance = voiceBalance(voices.length ? voice?.volume : 1);
    const music =
      req.music ??
      ((ducking || balance.music < 1) && existsSync(files.sound)
        ? { fileId: "", own: true, volume: 1 }
        : null);
    // Background music picked in place of the template's sound (a library file of the user's),
    // or the template's own sound, when the user moved/trimmed it or it is ducked.
    const musicFile = music
      ? music.own
        ? existsSync(files.sound)
          ? files.sound
          : null
        : (getFileForUser(user.id, user.role === "admin", music.fileId)
            ?.absolutePath ?? null)
      : null;
    // The name typed when making it (4/12/2026, the user: "can I name the project?"), "(2)"… when CapCut has it already.
    // A name typed now, else the template's own name (renamed in Sunbee), else CapCut's title.
    const typed = projectNameOf(req.name) || projectNameOf(row.name ?? "");
    const root = defaultCapcutDraftsRoot();
    let folderName = mode
      ? basename(mode.folderPath)
      : typed || draftFolderName(info.title).replace(/^sunbee_/, "mau_");
    for (
      let n = 2;
      !mode && typed && root && existsSync(join(root, folderName));
      n++
    )
      folderName = `${typed} (${n})`;
    // The cover's picture: the one picked for it, else the first slot's (the draft writer's default).
    const cover = req.cover ?? null;
    const coverPicture = cover?.fileId
      ? (getFileForUser(user.id, user.role === "admin", cover.fileId)
          ?.absolutePath ?? null)
      : null;
    const input = {
      texts: keptTexts(row.id, req.texts),
      cover,
      coverPicture,
      coverImage: req.coverImage ?? null,
      draft,
      folderName,
      cacheDir,
      previewAudio: existsSync(files.sound) ? files.sound : null,
      photos,
      progress,
      filler: mediaFiller(user.id),
      voices,
      voiceVolume: balance.voice,
      music:
        musicFile && music
          ? { ...music, volume: music.volume * balance.music, path: musicFile }
          : null,
      duck: ducking
        ? duckWindows(
            voices.map((v) => ({ startMs: v.startMs, lengthMs: v.durationMs })),
          )
        : [],
      duckLevel: duckLevelOf(duckDbOf(voice?.duckDb)),
    };
    const written = update
      ? await updateTemplateDraft({
          ...input,
          folderPath: update.folderPath,
          old: update.map,
          // Only what changed is laid again: a slot whose picture is the same keeps what CapCut has (one laid before
          // pictures were cut to the slot's shape is laid again once).
          skipSlots: new Set(
            update.map.slots
              .filter(
                (s) =>
                  s.filled === true &&
                  (s.source ?? null) === (photos[s.slot] ?? null),
              )
              .map((s) => s.slot),
          ),
          skipClips: true,
        })
      : await writeTemplateDraft({
          ...input,
          replace: mode?.kind === "replace",
        });
    const project: CapcutTemplateProject = {
      folderName,
      createdAt: new Date().toISOString(),
      work: {
        photoFileIds: req.photoFileIds ?? [],
        voice: voice ?? null,
        music: req.music ?? null,
        cover,
      },
      sources: written.sources,
      standins: written.standins,
      fetchById: written.fetchById,
    };
    let opened = false;
    let note =
      mode?.kind === "update"
        ? "Đã cập nhật dự án CapCut (các chỉnh tay khác trong CapCut giữ nguyên)."
        : mode
          ? "Đã ghi đè dự án CapCut (từ giờ Cập nhật sẽ sửa thẳng vào nó)."
          : "Đã tạo dự án CapCut.";
    if (mode) {
      // An update is not opened: the person opens it in CapCut when they want.
    } else if (req.open !== false) {
      progress.step("open", "working");
      const result = await openDraftInCapcut(written.folderPath, folderName, {
        exportMp4: false,
        expectedMs: written.durationUs / 1000,
      });
      opened = result.opened;
      note = result.note || note;
      progress.step(
        "open",
        opened ? "done" : "failed",
        opened ? "đã mở trong CapCut" : "chưa tự mở được",
      );
    } else progress.step("open", "skipped");
    project.note = note;
    getDb()
      .prepare(
        "UPDATE capcut_templates SET project_json = ?, check_json = NULL, updated_at = ? WHERE id = ?",
      )
      .run(JSON.stringify(project), new Date().toISOString(), id);
    // The name typed for the project is the template's name too (one name in Sunbee and CapCut).
    if (!mode && projectNameOf(req.name))
      getDb()
        .prepare("UPDATE capcut_templates SET name = ? WHERE id = ?")
        .run(projectNameOf(req.name), id);
    logger.info("capcut template project", {
      id,
      folderName,
      standins: written.standins,
      fetchById: written.fetchById,
    });
    return { template: getTemplate(user, id)!, opened, note };
  }
}

/**
 * "Dựng bản CapCut để xem" (4/12/2026, the user: "show every effect exactly as in CapCut"): only CapCut draws its
 * effects, so the project is written (not opened on screen) and exported by CapCut itself, and the page shows that MP4.
 */
export async function renderProject(
  user: User,
  id: string,
  req: CapcutTemplateBuildRequest,
): Promise<CapcutTemplateBuildResponse | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const info = JSON.parse(row.info_json) as Info;
  const progress = startJob(user.id, "render", info.title, id);
  // The template's project is updated in place when it can sync (4/12/2026, the user: "export makes yet another
  // project"); a new one only when there is none (or one made before syncing — never overwritten unasked).
  const target = await projectTarget(row);
  const inPlace =
    typeof target !== "string" &&
    target.map !== null &&
    existsSync(target.folderPath)
      ? target
      : null;
  return withJob(progress, async () => {
    if (inPlace) {
      const updated = await updateInPlace(user, row, req, progress, inPlace);
      const exported = await exportProject(user, id, progress, true);
      return { ...exported, work: updated.work, changes: updated.changes };
    }
    progress.step("pull", "skipped", "dự án mới");
    await writeProject(user, row, { ...req, open: false }, progress);
    return exportProject(user, id, progress);
  });
}

/** CapCut writes "<name>.mp4" in its export folder, or in a "<name>" folder there. */
function exportedFile(folderName: string): string | null {
  const dir = capcutExportDir();
  if (!dir) return null;
  return (
    [
      join(dir, `${folderName}.mp4`),
      join(dir, folderName, `${folderName}.mp4`),
    ].find((f) => existsSync(f)) ?? null
  );
}

/** Exports the project with CapCut (unless already exported) and compares it with the preview. */
export async function exportAndCheck(
  user: User,
  id: string,
): Promise<CapcutTemplateBuildResponse | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const template = toTemplate(row);
  if (!template.project) throw new Error("Chưa tạo dự án CapCut cho mẫu này.");
  const progress = startJob(user.id, "check", template.title, id);
  return withJob(progress, () => exportProject(user, id, progress));
}

/** Exports the template's project with CapCut (once per project) and compares it with the preview. */
async function exportProject(
  user: User,
  id: string,
  progress: Progress,
  /** The project was just updated in place: its earlier export is out of date. */
  fresh = false,
): Promise<CapcutTemplateBuildResponse> {
  const template = getTemplate(user, id)!;
  {
    const { folderName } = template.project!;
    let note = "";
    let opened = true;
    progress.step("export", "working");
    if (fresh) {
      const stale = exportedFile(folderName);
      if (stale) await rm(stale, { force: true });
    }
    let mp4 = exportedFile(folderName);
    if (!mp4) {
      const root = defaultCapcutDraftsRoot();
      const result = await openDraftInCapcut(
        join(root ?? "", folderName),
        folderName,
        {
          exportMp4: true,
          expectedMs: template.durationMs || 30_000,
        },
      );
      opened = result.opened;
      note = result.note;
      mp4 =
        result.mp4?.file && existsSync(result.mp4.file)
          ? result.mp4.file
          : exportedFile(folderName);
    }
    progress.step(
      "export",
      mp4 ? "done" : "failed",
      mp4 ? basename(mp4) : "chưa có MP4",
    );
    if (!mp4) {
      progress.step("compare", "skipped");
      return {
        template,
        opened,
        note: note || "Chưa có MP4: xuất trong CapCut rồi bấm kiểm lại.",
      };
    }
    const preview = templateFiles(id).preview;
    progress.step("compare", existsSync(preview) ? "working" : "skipped");
    const compared = existsSync(preview)
      ? await ssimMedian(mp4, preview)
      : { median: null, samples: 0 };
    if (existsSync(preview))
      progress.step(
        "compare",
        "done",
        compared.median !== null
          ? `SSIM ${compared.median.toFixed(3)}`
          : "không so được",
      );
    const check: CapcutTemplateCheck = {
      mp4,
      ssimMedian: compared.median,
      samples: compared.samples,
      checkedAt: new Date().toISOString(),
      ...(existsSync(preview)
        ? {}
        : { note: "Không có video xem trước để so." }),
    };
    getDb()
      .prepare(
        "UPDATE capcut_templates SET check_json = ?, updated_at = ? WHERE id = ?",
      )
      .run(JSON.stringify(check), new Date().toISOString(), id);
    return {
      template: getTemplate(user, id)!,
      opened,
      note: note || "Đã so bản xuất với video xem trước.",
    };
  }
}

/** The work as kept: only the user's own files in the slots, as many entries as slots. */
function keptWork(
  user: User,
  row: Row,
  work: CapcutTemplateWork,
): CapcutTemplateWork {
  const slots = (JSON.parse(row.media_json) as CapcutTemplateMedia[]).filter(
    (m) => m.kind === "slot",
  ).length;
  const photoFileIds = Array.from({ length: slots }, (_, i) => {
    const fileId = work.photoFileIds[i] ?? "";
    return fileId && getFileForUser(user.id, user.role === "admin", fileId)
      ? fileId
      : "";
  });
  const music =
    work.music &&
    (work.music.own ||
      getFileForUser(user.id, user.role === "admin", work.music.fileId))
      ? work.music
      : null;
  const cover = work.cover
    ? {
        ...work.cover,
        fileId:
          work.cover.fileId &&
          getFileForUser(user.id, user.role === "admin", work.cover.fileId)
            ? work.cover.fileId
            : undefined,
      }
    : null;
  // Everything the cover sets is kept: its picture, words, style, darkening and the lines laid by hand (4/12/2026, the
  // user: "I edit the cover, save, and it goes back to the original" — the layout and darkening were dropped here).
  const keptCover =
    cover &&
    (cover.fileId ||
      cover.texts?.length ||
      cover.style ||
      cover.dim !== undefined ||
      cover.layout)
      ? {
          ...(cover.fileId ? { fileId: cover.fileId } : {}),
          ...(cover.texts?.length ? { texts: cover.texts } : {}),
          ...(cover.style ? { style: cover.style } : {}),
          ...(cover.dim !== undefined ? { dim: cover.dim } : {}),
          ...(cover.layout ? { layout: cover.layout } : {}),
        }
      : null;
  const texts = keptTexts(row.id, work.texts);
  return {
    photoFileIds,
    voice: work.voice,
    ...(music ? { music } : {}),
    ...(keptCover ? { cover: keptCover } : {}),
    ...(texts ? { texts } : {}),
  };
}

/**
 * Renames a template (4/12/2026, the user: "rename it here — in CapCut too"): one name for the template in Sunbee and
 * its CapCut project. The project — folder, name, every path to it (`renameCapcutProject`) — is renamed when CapCut is
 * closed; while CapCut runs only Sunbee's name changes and the note says so (the project card's pencil retries). A
 * project gone from CapCut follows in Sunbee only.
 */
export async function renameTemplate(
  user: User,
  id: string,
  name: string,
): Promise<{ template: CapcutTemplate; note?: string } | null> {
  const row = rowFor(user, id);
  if (!row) return null;
  const wanted = projectNameOf(name);
  if (!wanted) throw new Error("Tên trống.");
  const project = row.project_json
    ? (JSON.parse(row.project_json) as CapcutTemplateProject)
    : null;
  const root = defaultCapcutDraftsRoot();
  const from = project && root ? join(root, project.folderName) : null;
  const to = root ? join(root, wanted) : null;
  const moving = Boolean(
    project && from && to && wanted !== project.folderName && existsSync(from),
  );
  // A new name only differing in capitals is the same folder on Windows.
  if (moving && existsSync(to!) && from!.toLowerCase() !== to!.toLowerCase())
    throw new Error(`CapCut đã có dự án tên ${wanted}.`);
  let note: string | undefined;
  let folderName = project?.folderName;
  if (moving && capcutRunning())
    note =
      "Đã đổi tên trong Sunbee. Dự án CapCut giữ tên cũ: thoát hẳn CapCut rồi đổi lại (CapCut đang chạy giữ danh sách dự án và sẽ ghi lại tên cũ).";
  else if (moving) {
    try {
      await renameCapcutProject(root!, from!, to!, wanted);
    } catch (error) {
      throw new Error(
        `Không đổi được tên thư mục dự án (có tệp đang mở?): ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    folderName = wanted;
  } else if (project && from && !existsSync(from)) folderName = wanted;
  const db = getDb();
  db.prepare(
    "UPDATE capcut_templates SET name = ?, project_json = ?, updated_at = ? WHERE id = ?",
  ).run(
    wanted,
    project ? JSON.stringify({ ...project, folderName }) : null,
    new Date().toISOString(),
    id,
  );
  logger.info("capcut template renamed", {
    id,
    name: wanted,
    project: folderName ?? null,
  });
  return { template: getTemplate(user, id)!, ...(note ? { note } : {}) };
}

/**
 * Saves the slots' picks and the voice ("Lưu bản nháp") and keeps them as the next version (4/12/2026, the user: "save
 * versions too") — the same work saved twice in a row is one version.
 */
export function saveDraft(
  user: User,
  id: string,
  work: CapcutTemplateWork,
): CapcutTemplate | null {
  const row = rowFor(user, id);
  if (!row) return null;
  const kept = keptWork(user, row, work);
  const now = new Date().toISOString();
  const draft: CapcutTemplateDraft = { ...kept, savedAt: now };
  const db = getDb();
  db.transaction(() => {
    db.prepare(
      "UPDATE capcut_templates SET draft_json = ?, updated_at = ? WHERE id = ?",
    ).run(JSON.stringify(draft), now, id);
    const last = db
      .prepare(
        "SELECT number, work_json FROM capcut_template_versions WHERE template_id = ? ORDER BY number DESC LIMIT 1",
      )
      .get(id) as { number: number; work_json: string } | undefined;
    if (last?.work_json === JSON.stringify(kept)) return;
    db.prepare(
      "INSERT INTO capcut_template_versions (id, template_id, number, work_json, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(randomUUID(), id, (last?.number ?? 0) + 1, JSON.stringify(kept), now);
  })();
  return getTemplate(user, id);
}

/** The template's saved versions, newest first; null when the template isn't the user's. */
export function listVersions(
  user: User,
  id: string,
): CapcutTemplateVersion[] | null {
  if (!rowFor(user, id)) return null;
  const rows = getDb()
    .prepare(
      "SELECT id, number, work_json, created_at FROM capcut_template_versions WHERE template_id = ? ORDER BY number DESC",
    )
    .all(id) as {
    id: string;
    number: number;
    work_json: string;
    created_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    work: JSON.parse(r.work_json) as CapcutTemplateWork,
    createdAt: r.created_at,
  }));
}
