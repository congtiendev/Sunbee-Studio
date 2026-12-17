/**
 * "Tạo template" (8/12/2026, the user: "I'll only hand over N photos + music"): 2 library photos + a library song →
 * one CapCut project per learned style picked (`data/capcut-styles/<key>`, made by `scripts/import-capcut-styles.ts`),
 * each laid on the song's beats (`retime.ts`), written as a project of its own (`write-draft.ts`) and exported by
 * CapCut in the background, so the page plays CapCut's own render. Rules: skill capcut-editing
 * `template-2-anh-remix.md` §8, skill capcut-templates.
 */
import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  type AutoRatio,
  type AutoTemplateBuild,
  type AutoTemplateRequest,
  type AutoTemplateStyle,
  autoRequestProblems,
  projectNameOf,
} from "../../../../shared/capcut-templates.js";
import type { User } from "../../../../shared/types.js";
import { dataDir } from "../../../env.js";
import { getDb } from "../../../services/db/client.js";
import { loadedPath, storedPath } from "../../../services/storage/portable-path.js";
import { capcutExportDir } from "../../../services/capcut/video-sync.js";
import { getFileForUser } from "../../../services/storage/files.js";
import { openDraftInCapcut } from "../../edit-plan/capcut-launch.js";
import { capcutRunning } from "../../edit-plan/draft-versions.js";
import { bringDraftFirst } from "../publish.js";
import { forgetTemplate } from "../service.js";
import { giveExport, madeTemplate } from "./as-template.js";
import { logger } from "../../../services/logger.js";
import { quitCapcut } from "../publish-form.js";
import { defaultCapcutDraftsRoot } from "../../../services/capcut/paths.js";
import { startJob } from "../progress.js";
import { songBeats, type SongBeats } from "./beats.js";
import type { Recipe2, StyleMeta } from "./recipe.js";
import { retime } from "./retime.js";
import { probeMedia, writeAutoDraft, type MediaInfo } from "./write-draft.js";

export class AutoTemplateError extends Error {}

const stylesDir = () => join(dataDir(), "capcut-styles");
const buildsDir = () => join(dataDir(), "capcut-auto");
const safeKey = (key: string) => (/^[\w-]+$/.test(key) ? key : "");

function readMeta(key: string): StyleMeta | null {
  const file = join(stylesDir(), safeKey(key), "style.json");
  try {
    return safeKey(key)
      ? (JSON.parse(readFileSync(file, "utf8")) as StyleMeta)
      : null;
  } catch {
    return null;
  }
}

/** The learned styles, as the page offers them. */
export function listStyles(): AutoTemplateStyle[] {
  let keys: string[];
  try {
    keys = readdirSync(stylesDir());
  } catch {
    return [];
  }
  const out: AutoTemplateStyle[] = [];
  for (const key of keys) {
    const meta = readMeta(key);
    if (!meta) continue;
    let lyrics: boolean;
    try {
      const recipe = JSON.parse(
        readFileSync(join(stylesDir(), key, "recipe.json"), "utf8"),
      ) as Recipe2;
      lyrics = recipe.tracks.some(
        (t) => t.kind === "text" && t.segments.length > 0,
      );
    } catch {
      continue;
    }
    out.push({
      key,
      label: meta.label,
      seconds: Math.round(meta.durationUs / 1e5) / 10,
      bpm: meta.grid === "none" ? null : meta.bpm,
      cutShare: Math.round((meta.cutUs / meta.durationUs) * 100) / 100,
      photos: 2,
      lyrics,
    });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "vi"));
}

/** A style's cover picture (the learned template's own), or null. */
export function styleCover(key: string): string | null {
  const file = join(stylesDir(), safeKey(key), "cover.jpg");
  return safeKey(key) && existsSync(file) ? file : null;
}

/** The canvas of a ratio: 1080 on the short side. */
export function canvasOf(ratio: AutoRatio): {
  width: number;
  height: number;
  ratio: string;
} {
  const [w, h] = ratio.split(":").map(Number) as [number, number];
  return w >= h
    ? { width: Math.round((1080 * w) / h / 2) * 2, height: 1080, ratio }
    : { width: 1080, height: Math.round((1080 * h) / w / 2) * 2, ratio };
}

/** A song's beats, kept per file (the same song picked again costs nothing). */
async function beatsOf(fileId: string, file: string): Promise<SongBeats> {
  const dir = join(dataDir(), "cache", "auto-beats");
  const cached = join(dir, `${fileId.replace(/[^\w-]/g, "")}.json`);
  try {
    return JSON.parse(readFileSync(cached, "utf8")) as SongBeats;
  } catch {
    const beats = await songBeats(file);
    mkdirSync(dir, { recursive: true });
    writeFileSync(cached, JSON.stringify(beats));
    return beats;
  }
}

interface Row {
  id: string;
  user_id: string;
  name: string;
  style: string;
  folder_name: string;
  request_json: string;
  info_json: string;
  video_path: string | null;
  created_at: string;
}
type Info = Pick<
  AutoTemplateBuild,
  | "styleLabel"
  | "seconds"
  | "ratio"
  | "songStart"
  | "cutAt"
  | "bpm"
  | "note"
  | "templateRowId"
>;

function toBuild(row: Row): AutoTemplateBuild {
  const info = JSON.parse(row.info_json) as Info;
  return {
    id: row.id,
    name: row.name,
    style: row.style,
    folderName: row.folder_name,
    ...info,
    hasVideo: Boolean(row.video_path && existsSync(row.video_path)),
    createdAt: row.created_at,
  };
}

export function listBuilds(user: User): AutoTemplateBuild[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM capcut_auto_builds WHERE user_id = ? ORDER BY created_at DESC",
    )
    .all(user.id) as Row[];
  return rows.map((row) => toBuild(onThisMachine(row)));
}

/** The row with its video as a file of this machine (the database keeps it relative to data/). */
const onThisMachine = (row: Row): Row => ({ ...row, video_path: row.video_path ? loadedPath(row.video_path) : null });

function rowOf(user: User, id: string): Row | null {
  const row = getDb()
    .prepare("SELECT * FROM capcut_auto_builds WHERE id = ? AND user_id = ?")
    .get(id, user.id) as Row | undefined;
  return row ? onThisMachine(row) : null;
}

export function buildVideo(user: User, id: string): string | null {
  const row = rowOf(user, id);
  return row?.video_path && existsSync(row.video_path) ? row.video_path : null;
}

/**
 * Deletes a made template: its CapCut project too (8/12/2026, the user: "deleted in Sunbee, deleted in CapCut") — the
 * project's folder and its entry in CapCut's list (`root_meta_info.json`) — and the MP4 copy Sunbee kept. CapCut is
 * closed first when it runs (it keeps its list in memory and writes it back; never delete under it). The MP4 CapCut
 * exported into its own videos folder stays. False when there is no such template.
 */
export function deleteBuild(user: User, id: string): Promise<boolean> {
  const row = rowOf(user, id);
  if (!row) return Promise.resolve(false);
  return inTurn(async () => {
    const root = defaultCapcutDraftsRoot();
    const folderPath = root ? join(root, row.folder_name) : "";
    if (root && existsSync(folderPath)) {
      if (capcutRunning() && !(await quitCapcut()))
        throw new AutoTemplateError(
          "CapCut chưa đóng được (có thể đang hỏi gì đó): đóng CapCut rồi xoá lại.",
        );
      rmSync(folderPath, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 300,
      });
      dropFromCapcutList(root, folderPath);
    }
    if (row.video_path) rmSync(row.video_path, { force: true });
    const { templateRowId } = JSON.parse(row.info_json) as Info;
    if (templateRowId) await forgetTemplate(templateRowId);
    getDb().prepare("DELETE FROM capcut_auto_builds WHERE id = ?").run(id);
    return true;
  });
}

/**
 * Every made template of the user's not taken in as a template yet (made before 8/12/2026, or the take-in failed) gets
 * its template — when its CapCut project is still there. Quick when there is nothing to do.
 */
export async function ensureMadeTemplates(user: User): Promise<void> {
  const root = defaultCapcutDraftsRoot();
  if (!root) return;
  const rows = (getDb()
    .prepare("SELECT * FROM capcut_auto_builds WHERE user_id = ?")
    .all(user.id) as Row[]).map(onThisMachine);
  for (const row of rows) {
    const info = JSON.parse(row.info_json) as Info;
    if (info.templateRowId) {
      const there = getDb()
        .prepare("SELECT 1 FROM capcut_templates WHERE id = ?")
        .get(info.templateRowId);
      if (there) continue;
    }
    if (!existsSync(join(root, row.folder_name))) continue;
    await takeIn(user, row).catch(() => undefined);
  }
}

/** A made template's project taken in as a template (`as-template.ts`); its row id kept on the build. */
async function takeIn(user: User, row: Row): Promise<string> {
  const info = JSON.parse(row.info_json) as Info;
  const req = JSON.parse(row.request_json) as AutoTemplateRequest;
  const song = getFileForUser(
    user.id,
    user.role === "admin",
    req.musicFileId,
  )?.absolutePath;
  const templateRowId = await madeTemplate(user, {
    buildId: row.id,
    style: row.style,
    styleLabel: info.styleLabel,
    name: row.name,
    folderName: row.folder_name,
    seconds: info.seconds,
    ...(song ? { song: { file: song, startS: info.songStart } } : {}),
    video: row.video_path,
    cover: styleCover(row.style),
    photos: req.photoFileIds
      .map(
        (fileId) =>
          getFileForUser(user.id, user.role === "admin", fileId)
            ?.absolutePath ?? "",
      )
      .filter(Boolean),
  });
  getDb()
    .prepare("UPDATE capcut_auto_builds SET info_json = ? WHERE id = ?")
    .run(JSON.stringify({ ...info, templateRowId }), row.id);
  return templateRowId;
}

/** A project's entry taken out of CapCut's list of projects (CapCut closed). */
function dropFromCapcutList(root: string, folderPath: string) {
  const listFile = join(root, "root_meta_info.json");
  if (!existsSync(listFile)) return;
  const forward = (p: string) => p.split("\\").join("/").toLowerCase();
  const same = (p: unknown) =>
    typeof p === "string" && forward(p) === forward(folderPath);
  try {
    const list = JSON.parse(readFileSync(listFile, "utf8")) as {
      all_draft_store?: { draft_fold_path?: unknown }[];
    };
    const store = list.all_draft_store ?? [];
    const kept = store.filter((entry) => !same(entry.draft_fold_path));
    if (kept.length === store.length) return;
    list.all_draft_store = kept;
    writeFileSync(listFile, JSON.stringify(list), "utf8");
  } catch {
    // An unreadable list: CapCut drops a project whose folder is gone when it reads its folder again.
  }
}

/** CapCut's export of a project: "<name>.mp4", or "<name>/<name>.mp4" (a project with a cover). */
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

/** One CapCut job at a time (opening to watch, exporting): CapCut has one window and one project list. */
let capcutTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = capcutTurn.then(job, job);
  capcutTurn = next.catch(() => undefined);
  return next;
}

/** Opens a project in CapCut's editor, in front, for the person to play it (CapCut closed first, as for an export). */
async function showInCapcut(
  folderPath: string,
  folderName: string,
  ms: number,
): Promise<{ opened: boolean; note: string }> {
  let note = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (capcutRunning()) await quitCapcut();
    if (!capcutRunning())
      await bringDraftFirst(dirname(folderPath), folderPath);
    const result = await openDraftInCapcut(folderPath, folderName, {
      expectedMs: ms,
      show: true,
    });
    if (result.opened) return { opened: true, note: "" };
    note = result.note;
  }
  return { opened: false, note };
}

/** The CapCut project of a made template, or why not. */
function projectOf(row: Row): { folderPath: string; ms: number } {
  const root = defaultCapcutDraftsRoot();
  const folderPath = root ? join(root, row.folder_name) : "";
  if (!folderPath || !existsSync(folderPath))
    throw new AutoTemplateError(
      `Không còn dự án "${row.folder_name}" trong CapCut (đã xoá hoặc đổi tên?).`,
    );
  const info = JSON.parse(row.info_json) as Info;
  return { folderPath, ms: Math.round(info.seconds * 1000) };
}

/** "Xem trong CapCut": the made template's project opened in CapCut's editor, in front, to be played there. */
export function openBuild(user: User, id: string): Promise<{ note: string }> {
  const row = rowOf(user, id);
  if (!row) throw new AutoTemplateError("Không tìm thấy template này.");
  const { folderPath, ms } = projectOf(row);
  return inTurn(async () => {
    const shown = await showInCapcut(folderPath, row.folder_name, ms);
    if (!shown.opened)
      throw new AutoTemplateError(
        shown.note || "CapCut chưa mở được dự án: mở CapCut rồi chọn dự án.",
      );
    return { note: "" };
  });
}

/** "Xuất MP4": CapCut exports the made template in the background; the MP4 kept for the page's phone. */
export function exportBuild(
  user: User,
  id: string,
): Promise<AutoTemplateBuild> {
  const row = rowOf(user, id);
  if (!row) throw new AutoTemplateError("Không tìm thấy template này.");
  const { folderPath, ms } = projectOf(row);
  return inTurn(async () => {
    const stale = exportedFile(row.folder_name);
    if (stale) rmSync(stale, { force: true });
    const exported = await exportWithCapcut(folderPath, row.folder_name, ms);
    if (!exported.file)
      throw new AutoTemplateError(
        exported.note ||
          "CapCut chưa xuất được MP4: mở dự án trong CapCut để xuất tay.",
      );
    mkdirSync(buildsDir(), { recursive: true });
    const videoPath = join(buildsDir(), `${row.id}.mp4`);
    copyFileSync(exported.file, videoPath);
    const { note: _note, ...info } = JSON.parse(row.info_json) as Info;
    getDb()
      .prepare(
        "UPDATE capcut_auto_builds SET video_path = ?, info_json = ? WHERE id = ?",
      )
      .run(storedPath(videoPath), JSON.stringify(info), row.id);
    // Its template plays it in the editor.
    if (info.templateRowId)
      await giveExport(info.templateRowId, videoPath).catch(() => undefined);
    return toBuild(rowOf(user, id)!);
  });
}

/** Exports a project with CapCut in the background; the MP4 (CapCut's file), or null with why. */
async function exportWithCapcut(
  folderPath: string,
  folderName: string,
  ms: number,
): Promise<{ file: string | null; note: string }> {
  let note = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    // CapCut opens its newest card. The project is made the newest while CapCut is closed (it reads its list on
    // start): the one exported just before was touched by the export and came first otherwise (8/12/2026: the 2nd
    // style of one run opened the 1st again, "wrongdraft"). A CapCut already running is closed first: running, it
    // neither lists a project written since it started nor puts this one first (it keeps every project saved).
    if (capcutRunning()) await quitCapcut();
    if (!capcutRunning())
      await bringDraftFirst(dirname(folderPath), folderPath);
    const result = await openDraftInCapcut(folderPath, folderName, {
      exportMp4: true,
      expectedMs: ms,
    });
    note = result.note;
    let file =
      result.mp4?.file && existsSync(result.mp4.file) ? result.mp4.file : null;
    // A project with a cover is exported into a folder of its own, maybe still being written: wait for it to settle.
    for (let i = 0; i < 40 && !file && result.opened; i++) {
      const f = exportedFile(folderName);
      const size = f ? statSync(f).size : 0;
      await new Promise((r) => setTimeout(r, 3000));
      if (f && size > 0 && statSync(f).size === size) file = f;
    }
    if (file) return { file, note };
    if (result.opened) break;
  }
  return { file: null, note };
}

/** Makes one CapCut project per style picked; the job reports live (`GET /live`, job "auto"). */
export async function makeAutoTemplates(
  user: User,
  req: AutoTemplateRequest,
): Promise<AutoTemplateBuild[]> {
  const problems = autoRequestProblems(req);
  if (problems.length) throw new AutoTemplateError(problems.join(" "));
  const name = projectNameOf(req.name);
  const isAdmin = user.role === "admin";
  const photos = req.photoFileIds.map(
    (id) => getFileForUser(user.id, isAdmin, id)?.absolutePath ?? null,
  );
  if (photos.some((p) => !p || !existsSync(p)))
    throw new AutoTemplateError("Không tìm thấy ảnh đã chọn trong thư viện.");
  const song = getFileForUser(user.id, isAdmin, req.musicFileId)?.absolutePath;
  if (!song || !existsSync(song))
    throw new AutoTemplateError(
      "Không tìm thấy bài nhạc đã chọn trong thư viện.",
    );
  const styles = req.styles.map((key) => ({ key, meta: readMeta(key) }));
  const missing = styles.find((s) => !s.meta);
  if (missing) throw new AutoTemplateError(`Không có kiểu "${missing.key}".`);

  const progress = startJob(user.id, "auto", name);
  const made: AutoTemplateBuild[] = [];
  try {
    progress.step("beats", "working");
    const beats = await beatsOf(req.musicFileId, song);
    progress.step(
      "beats",
      "done",
      `${Math.round(beats.tempo)} BPM · ${beats.beats.length} nhịp`,
    );
    const photoInfo = photos.map((file) => ({
      file: file!,
      ...probeMedia(file!),
    }));
    if (photoInfo.some((p) => !p.width || !p.height))
      throw new AutoTemplateError("Không đọc được một trong hai ảnh.");
    const canvas = canvasOf(req.ratio);

    for (const [n, style] of styles.entries()) {
      const meta = style.meta!;
      const count = styles.length > 1 ? `${n + 1}/${styles.length} · ` : "";
      progress.step("plan", "working", `${count}${meta.label}`);
      const dir = join(stylesDir(), style.key);
      const recipe = JSON.parse(
        readFileSync(join(dir, "recipe.json"), "utf8"),
      ) as Recipe2;
      const sizes = new Map<string, MediaInfo>();
      const sizeOf = (media: string) => {
        if (!sizes.has(media)) {
          const file = existsSync(media)
            ? media
            : join(dir, "media", media.replace(/^\/+/, ""));
          sizes.set(media, probeMedia(file));
        }
        return sizes.get(media)!;
      };
      const laid = retime({
        recipe,
        meta,
        song: {
          beats: beats.beats,
          downbeat: beats.downbeat,
          energy: beats.energy,
          duration: beats.duration,
        },
        songFile: song,
        photos: photoInfo,
        sizeOf,
        seconds: req.seconds,
        canvas,
        lines: req.lines ?? [],
        ...(req.songStart !== undefined ? { songStart: req.songStart } : {}),
      });
      progress.step(
        "plan",
        "done",
        `${count}nhạc từ ${laid.songStart.toFixed(1)} s · cắt ở ${laid.cutAt.toFixed(1)} s`,
      );

      progress.step("write", "working", `${count}${meta.label}`);
      const projectName = styles.length > 1 ? `${name} - ${meta.label}` : name;
      const written = await writeAutoDraft(
        laid.recipe,
        join(dir, "media"),
        projectNameOf(projectName),
        photoInfo.map((p) => p.file),
      );
      progress.step("write", "done", `${count}${written.folderName}`);

      const id = randomUUID();
      const info: Info = {
        styleLabel: meta.label,
        seconds: Math.round(laid.seconds * 10) / 10,
        ratio: req.ratio,
        songStart: laid.songStart,
        cutAt: Math.round(laid.cutAt * 100) / 100,
        bpm: laid.bpm,
      };
      const row: Row = {
        id,
        user_id: user.id,
        name: written.folderName,
        style: style.key,
        folder_name: written.folderName,
        request_json: JSON.stringify(req),
        info_json: JSON.stringify(info),
        video_path: null,
        created_at: new Date().toISOString(),
      };
      getDb()
        .prepare(
          "INSERT INTO capcut_auto_builds (id, user_id, name, style, folder_name, request_json, info_json, video_path, created_at) VALUES (@id, @user_id, @name, @style, @folder_name, @request_json, @info_json, @video_path, @created_at)",
        )
        .run(row);
      // Taken in as a template of its own: it opens in the template's page (`?template=…`).
      await takeIn(user, row).catch((error: unknown) =>
        logger.warn("made template: not taken in", { id, error }),
      );
      made.push(toBuild(rowOf(user, id)!));
    }
    progress.end();
    return made;
  } catch (error) {
    progress.end(error instanceof Error ? error.message : String(error));
    throw error;
  }
}
