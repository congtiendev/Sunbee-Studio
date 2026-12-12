import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { User } from "../../../../shared/types.js";
import { defaultCapcutDraftsRoot } from "../../../services/capcut/paths.js";
import { getDb } from "../../../services/db/client.js";
import { logger } from "../../../services/logger.js";
import { listTemplateMedia, type DraftJson } from "../media.js";
import { packageDirIn } from "../cptboost.js";
import { templateDir, templateFiles } from "../service.js";

/**
 * A template made by "Tạo template" taken in as a template of its own (8/12/2026, the user: "a template made opens in
 * the template's own page, `?template=…`"): the project it wrote becomes what a template read from a link is —
 * `template.json` (the project's draft, its own media as paths inside the template), `package/` (those media, so the
 * editor and the draft writer find every original and nothing is fetched), the style's picture as its cover, its
 * sound (the export's, else the song's part), a row in `capcut_templates` whose project IS the project made (so "Mở",
 * "Cập nhật", "Xuất & so", "Đăng làm mẫu" work on it). The user's photos are its slots (`mutable_config`, written by
 * `writeAutoDraft`). Marked `made` in its info: no CapCut link, no CapCut id (`templateId` is Sunbee's own).
 */

/** What a made template's row keeps of the build it came from. */
export interface MadeFrom {
  buildId: string;
  style: string;
  styleLabel: string;
}

const forward = (p: string) => p.split("\\").join("/");

function run(cmd: string, args: string[]): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "ignore", "ignore"],
      windowsHide: true,
    });
    child.on("error", () => done(false));
    child.on("close", (code) => done(code === 0));
  });
}

/** The sound of a file (from `startS`, `seconds` long) as an AAC file. */
const soundOf = (input: string, out: string, startS = 0, seconds = 0) =>
  run("ffmpeg", [
    "-v",
    "error",
    "-y",
    ...(startS > 0 ? ["-ss", String(startS)] : []),
    "-i",
    input,
    ...(seconds > 0 ? ["-t", String(seconds)] : []),
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    out,
  ]);

/** The project's draft as CapCut keeps it (draft_info.json, else draft_content.json), or null. */
function readProject(folderPath: string): DraftJson | null {
  for (const name of ["draft_info.json", "draft_content.json"]) {
    const file = join(folderPath, name);
    if (!existsSync(file)) continue;
    try {
      return JSON.parse(readFileSync(file, "utf8")) as DraftJson;
    } catch {
      /* the other one */
    }
  }
  return null;
}

/**
 * Every media path of the project inside its folder made a path inside the template (`Resources/media/X.jpg`), its file
 * copied into the template's package at that path. Paths outside (CapCut's effects, fonts) stay as they are.
 */
function packMedia(draft: DraftJson, folderPath: string, packageDir: string) {
  // Found by the project's folder name in the path, not the whole path: CapCut's folder may be reached another way
  // (8/12/2026: a junction to E:), and a copy of the project keeps the paths of where it was written.
  const own = `/${forward(basename(folderPath)).toLowerCase()}/`;
  for (const list of Object.values((draft.materials ?? {}) as DraftJson)) {
    if (!Array.isArray(list)) continue;
    for (const m of list as DraftJson[]) {
      if (!m || typeof m.path !== "string") continue;
      let rel = "";
      const path = forward(m.path);
      // CapCut writes in-project paths as "##_draftpath_placeholder_<id>_##/…" once it has saved the project.
      const placeholder = /^##_draftpath_placeholder_[^#]+_##\/(.+)$/.exec(
        path,
      );
      if (placeholder) rel = placeholder[1]!;
      else {
        const at = path.toLowerCase().lastIndexOf(own);
        if (at >= 0) rel = path.slice(at + own.length);
      }
      if (!rel) continue;
      const source = join(folderPath, ...rel.split("/"));
      if (!existsSync(source)) continue;
      const target = join(packageDir, ...rel.split("/"));
      mkdirSync(dirname(target), { recursive: true });
      if (!existsSync(target)) copyFileSync(source, target);
      m.path = rel;
    }
  }
}

const hashOf = (file: string) =>
  createHash("sha1").update(readFileSync(file)).digest("hex");

/**
 * The slots of a project written before `writeAutoDraft` marked them (before 8/12/2026): its pictures whose file is a
 * copy of one of the user's photos (same bytes).
 */
function markSlots(draft: DraftJson, packageDir: string, photos: string[]) {
  if ((draft.mutable_config?.mutable_materials ?? []).length) return;
  const wanted = new Set(
    photos.filter((p) => existsSync(p)).map((p) => hashOf(p)),
  );
  if (!wanted.size) return;
  const ids: string[] = [];
  for (const m of (draft.materials?.videos ?? []) as DraftJson[]) {
    if (m.type !== "photo" || typeof m.path !== "string") continue;
    const file = join(packageDir, ...m.path.split("/"));
    if (existsSync(file) && wanted.has(hashOf(file))) ids.push(String(m.id));
  }
  if (!ids.length) return;
  draft.mutable_config = {
    align_mode: "align_video",
    mutable_materials: ids.map((id) => ({
      cover_path: "",
      freeze_group: "",
      id,
      is_user_modified: false,
      platform: "all",
      relation_segment_id: "",
      relation_video_group: "",
      source_type: 0,
    })),
  };
}

/** Makes the template of a made project; its row id. */
export async function madeTemplate(
  user: User,
  made: MadeFrom & {
    name: string;
    folderName: string;
    seconds: number;
    /** The song's file and the part played, for the template's sound while there is no export. */
    song?: { file: string; startS: number };
    /** CapCut's export of the project, when there is one. */
    video?: string | null;
    /** The style's picture. */
    cover?: string | null;
    /** The user's photos (their pictures are the slots). */
    photos?: string[];
  },
): Promise<string> {
  const root = defaultCapcutDraftsRoot();
  const folderPath = root ? join(root, made.folderName) : "";
  const draft = folderPath ? readProject(folderPath) : null;
  if (!draft) throw new Error(`Không đọc được dự án "${made.folderName}".`);

  const id = randomUUID();
  const files = templateFiles(id);
  const packageDir = packageDirIn(templateDir(id));
  await mkdir(packageDir, { recursive: true });
  try {
    packMedia(draft, folderPath, packageDir);
    markSlots(draft, packageDir, made.photos ?? []);
    await writeFile(files.draft, JSON.stringify(draft), "utf8");
    const hasCover = Boolean(made.cover && existsSync(made.cover));
    if (hasCover) copyFileSync(made.cover!, files.cover);
    const hasPreview = Boolean(made.video && existsSync(made.video));
    if (hasPreview) {
      copyFileSync(made.video!, files.preview);
      await soundOf(files.preview, files.sound);
    } else if (made.song && existsSync(made.song.file))
      await soundOf(
        made.song.file,
        files.sound,
        made.song.startS,
        made.seconds,
      );

    const canvas = (draft.canvas_config ?? {}) as {
      width?: number;
      height?: number;
    };
    const media = listTemplateMedia(draft, packageDir);
    const info = {
      title: made.name,
      description: `Tạo từ kiểu ${made.styleLabel}`,
      coverUrl: "",
      videoUrl: "",
      width: canvas.width ?? 0,
      height: canvas.height ?? 0,
      durationMs: Math.round(Number(draft.duration ?? 0) / 1000),
      slots: media.filter((m) => m.kind === "slot").length,
      hasCover,
      hasPreview,
      cacheFolder: packageDir,
      made: {
        buildId: made.buildId,
        style: made.style,
        styleLabel: made.styleLabel,
      },
    };
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO capcut_templates (id, user_id, template_id, link, info_json, media_json, project_json, check_json, name, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .run(
        id,
        user.id,
        // Sunbee's own id (no CapCut one): unique, and what `?template=<slug>-<id>` ends with.
        `sb${Date.now()}`,
        JSON.stringify(info),
        JSON.stringify(media),
        JSON.stringify({
          folderName: made.folderName,
          createdAt: now,
          sources: {},
          standins: 0,
          fetchById: 0,
        }),
        now,
        now,
      );
    return id;
  } catch (error) {
    await rm(templateDir(id), { recursive: true, force: true });
    logger.warn("made template: not taken in", { build: made.buildId, error });
    throw error;
  }
}

/** A made template's export (and its sound) given to its template, so the editor plays it. */
export async function giveExport(templateId: string, video: string) {
  const files = templateFiles(templateId);
  if (!existsSync(templateDir(templateId))) return;
  copyFileSync(video, files.preview);
  await soundOf(files.preview, files.sound);
  const row = getDb()
    .prepare("SELECT info_json FROM capcut_templates WHERE id = ?")
    .get(templateId) as { info_json: string } | undefined;
  if (!row) return;
  const info = JSON.parse(row.info_json) as Record<string, unknown>;
  info.hasPreview = true;
  getDb()
    .prepare(
      "UPDATE capcut_templates SET info_json = ?, updated_at = ? WHERE id = ?",
    )
    .run(JSON.stringify(info), new Date().toISOString(), templateId);
}
