import { randomUUID } from "node:crypto";
import { isFrameRatio } from "../../../shared/frame-ratio.js";
import type { FrameRatio, ScriptChoices, Video, VideoSummary } from "../../../shared/types.js";
import { codeStyleOf } from "../../../shared/code-styles.js";
import { DEFAULT_VIDEO_FORMAT, GENRE_DEFAULT_FRAME_RATIO, isVideoFormat, isVideoGenre, type VideoFormat, type VideoGenre } from "../../../shared/video-format.js";
import { getDb } from "./client.js";

interface VideoRow {
  id: string;
  category_id: string;
  name: string;
  created_at: string;
  updated_at: string;
  user_id: string | null;
  frame_ratio: string | null;
  script_version_id: string | null;
  target_duration_sec: number | null;
  voice_profile_id: string | null;
  graphics_skill_id: string | null;
  steps_json: string | null;
  edit_skill_id: string | null;
  video_format: string | null;
  code_style: string | null;
  video_genre: string | null;
  setting_document_id: string | null;
  real_backgrounds: number | null;
  real_background_percent: number | null;
  real_items: number | null;
  real_item_percent: number | null;
  review_auto_fix: number | null;
  subtitles_off: number | null;
  swarm_scenes_json: string | null;
  script_choices_json: string | null;
  owner_email: string | null;
  category_name: string;
  project_id: string;
  project_name: string;
}

/** The scenes with a swarm of cursors (absent when off or unreadable). */
/** Keeps only the known, well-formed parts of step 1's picks (the client's JSON is never trusted as it is). */
export function cleanScriptChoices(value: unknown): ScriptChoices {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const vendor = (x: unknown) => (x === "openai" || x === "claude" ? x : undefined);
  const model = (x: unknown) => (typeof x === "string" && x.length > 0 && x.length <= 100 ? x : undefined);
  const out: ScriptChoices = {};
  const writeProvider = vendor(v.writeProvider);
  const writeModel = model(v.writeModel);
  const provider = vendor(v.provider);
  const analysisModel = model(v.model);
  if (writeProvider) out.writeProvider = writeProvider;
  if (writeModel) out.writeModel = writeModel;
  if (provider) out.provider = provider;
  if (analysisModel) out.model = analysisModel;
  if (v.effort === "low" || v.effort === "medium" || v.effort === "high") out.effort = v.effort;
  if (v.language === "vi" || v.language === "en") out.language = v.language;
  return out;
}

function scriptChoicesOf(json: string | null): { scriptChoices?: ScriptChoices } {
  if (!json) return {};
  try {
    const choices = cleanScriptChoices(JSON.parse(json));
    return Object.keys(choices).length ? { scriptChoices: choices } : {};
  } catch {
    return {};
  }
}

function swarmScenesOf(json: string | null): { swarmScenes?: number[] } {
  if (!json) return {};
  try {
    const scenes = JSON.parse(json) as unknown;
    const valid = Array.isArray(scenes) ? scenes.filter((n): n is number => Number.isInteger(n) && n > 0) : [];
    return valid.length ? { swarmScenes: valid } : {};
  } catch {
    return {};
  }
}

function rowToVideo(row: VideoRow): VideoSummary {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    userId: row.user_id ?? undefined,
    ownerEmail: row.owner_email ?? undefined,
    frameRatio: isFrameRatio(row.frame_ratio) ? row.frame_ratio : undefined,
    scriptVersionId: row.script_version_id ?? undefined,
    targetDurationSec: row.target_duration_sec ?? undefined,
    voiceProfileId: row.voice_profile_id ?? undefined,
    graphicsSkillId: row.graphics_skill_id ?? undefined,
    completedSteps: parseCompletedSteps(row.steps_json),
    editSkillId: row.edit_skill_id ?? undefined,
    videoFormat: isVideoFormat(row.video_format) ? row.video_format : DEFAULT_VIDEO_FORMAT,
    codeStyle: row.video_format === "code" ? codeStyleOf(row.code_style).id : null,
    videoGenre: isVideoGenre(row.video_genre) ? row.video_genre : undefined,
    ...(row.setting_document_id ? { settingDocumentId: row.setting_document_id } : {}),
    ...(row.real_backgrounds ? { realBackgrounds: true } : {}),
    realBackgroundPercent: row.real_background_percent ?? 50,
    ...(row.real_items ? { realItems: true } : {}),
    realItemPercent: row.real_item_percent ?? 50,
    ...(row.review_auto_fix ? { reviewAutoFix: true } : {}),
    ...(row.subtitles_off ? { subtitlesOff: true } : {}),
    ...swarmScenesOf(row.swarm_scenes_json),
    ...scriptChoicesOf(row.script_choices_json),
    categoryName: row.category_name,
    projectId: row.project_id,
    projectName: row.project_name,
  };
}

/**
 * Live videos joined with their category and project. A video counts as gone
 * when it, its category or its project is soft-deleted.
 */
const SELECT_VIDEOS = `
  SELECT v.id, v.category_id, v.name, v.created_at, v.updated_at, v.user_id, v.frame_ratio,
    v.script_version_id, v.target_duration_sec, v.voice_profile_id, v.graphics_skill_id, v.steps_json, v.edit_skill_id,
    v.video_format, v.code_style, v.video_genre, v.setting_document_id, v.real_backgrounds, v.real_background_percent, v.real_items, v.real_item_percent,
    v.review_auto_fix, v.subtitles_off, v.swarm_scenes_json, v.script_choices_json, u.email AS owner_email, c.name AS category_name, p.id AS project_id, p.name AS project_name
  FROM videos v
  JOIN categories c ON c.id = v.category_id AND c.deleted_at IS NULL
  JOIN projects p ON p.id = c.project_id AND p.deleted_at IS NULL
  LEFT JOIN users u ON u.id = v.user_id
  WHERE v.deleted_at IS NULL
`;

/** Runs SELECT_VIDEOS with an extra filter, scoped to the user's own rows unless admin. */
function queryVideos(
  userId: string,
  isAdmin: boolean,
  filter: string,
  params: unknown[],
  tail = "ORDER BY v.updated_at DESC",
): VideoSummary[] {
  const owner = isAdmin ? "" : "AND v.user_id = ?";
  const rows = getDb()
    .prepare(`${SELECT_VIDEOS} ${filter} ${owner} ${tail}`)
    .all(...params, ...(isAdmin ? [] : [userId])) as VideoRow[];
  return rows.map(rowToVideo);
}

export function listVideos(
  userId: string,
  isAdmin: boolean,
  categoryId: string,
): VideoSummary[] {
  return queryVideos(userId, isAdmin, "AND v.category_id = ?", [categoryId]);
}

export function listProjectVideos(
  userId: string,
  isAdmin: boolean,
  projectId: string,
): VideoSummary[] {
  return queryVideos(userId, isAdmin, "AND p.id = ?", [projectId]);
}

export function listRecentVideos(
  userId: string,
  isAdmin: boolean,
  limit: number,
): VideoSummary[] {
  return queryVideos(
    userId,
    isAdmin,
    "",
    [],
    `ORDER BY v.updated_at DESC LIMIT ${limit}`,
  );
}

export function getVideo(
  userId: string,
  isAdmin: boolean,
  id: string,
): VideoSummary | null {
  return queryVideos(userId, isAdmin, "AND v.id = ?", [id])[0] ?? null;
}

/** A video's saved drawing style (null: not a code video, or no such video). No access check: callers have one. */
export function getVideoCodeStyle(id: string): string | null {
  const row = getDb().prepare("SELECT code_style FROM videos WHERE id = ? AND video_format = 'code'").get(id) as { code_style: string | null } | undefined;
  return row?.code_style ?? null;
}

/**
 * Whether the user may work on this video: their own (or any, for admins), and
 * not soft-deleted along with its category/project. Same rule as `getVideo`.
 */
export function canAccessVideo(
  userId: string,
  isAdmin: boolean,
  videoId: string,
): boolean {
  return getVideo(userId, isAdmin, videoId) !== null;
}

export function createVideo(
  userId: string,
  categoryId: string,
  name: string,
  options: { videoFormat?: VideoFormat; codeStyle?: string; videoGenre?: VideoGenre; settingDocumentId?: string } = {},
): Video {
  const now = new Date().toISOString();
  const frameRatio = options.videoGenre ? (GENRE_DEFAULT_FRAME_RATIO[options.videoGenre] ?? null) : null;
  const record = {
    id: randomUUID(),
    categoryId,
    name,
    createdAt: now,
    updatedAt: now,
    videoFormat: options.videoFormat ?? DEFAULT_VIDEO_FORMAT,
    // Only a code video has a drawing style.
    codeStyle: options.videoFormat === "code" ? codeStyleOf(options.codeStyle).id : null,
    ...(options.videoGenre ? { videoGenre: options.videoGenre } : {}),
    ...(options.settingDocumentId ? { settingDocumentId: options.settingDocumentId } : {}),
  };

  getDb()
    .prepare(
      `INSERT INTO videos (id, category_id, user_id, name, created_at, updated_at, video_format, code_style, video_genre, setting_document_id, frame_ratio)
       VALUES (@id, @categoryId, @userId, @name, @createdAt, @updatedAt, @videoFormat, @codeStyle, @videoGenre, @settingDocumentId, @frameRatio)`,
    )
    .run({
      id: record.id,
      categoryId: record.categoryId,
      userId,
      name: record.name,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      videoFormat: record.videoFormat,
      codeStyle: record.codeStyle,
      videoGenre: options.videoGenre ?? null,
      settingDocumentId: options.settingDocumentId ?? null,
      frameRatio,
    });

  return { ...record, userId, ...(frameRatio ? { frameRatio } : {}) };
}

export function touchVideo(id: string): void {
  getDb()
    .prepare(`UPDATE videos SET updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), id);
}

export function renameVideo(
  userId: string,
  isAdmin: boolean,
  id: string,
  name: string,
): void {
  const now = new Date().toISOString();
  if (isAdmin) {
    getDb()
      .prepare(`UPDATE videos SET name = ?, updated_at = ? WHERE id = ?`)
      .run(name, now, id);
  } else {
    getDb()
      .prepare(
        `UPDATE videos SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      )
      .run(name, now, id, userId);
  }
}

function parseCompletedSteps(json: string | null): string[] | undefined {
  if (!json) return undefined;
  try {
    const value = JSON.parse(json) as { completed?: unknown };
    return Array.isArray(value.completed)
      ? value.completed.filter((step): step is string => typeof step === "string")
      : undefined;
  } catch {
    return undefined;
  }
}

/** A video's pipeline settings; `null` clears one, an absent key leaves it as is. */
export interface VideoPipelinePatch {
  scriptVersionId?: string | null;
  targetDurationSec?: number | null;
  voiceProfileId?: string | null;
  graphicsSkillId?: string | null;
  completedSteps?: string[];
  editSkillId?: string | null;
  videoGenre?: VideoGenre | null;
  /** A code video's drawing style (the caller checked it with `codeStyleProblem`). */
  codeStyle?: string;
  settingDocumentId?: string | null;
  realBackgrounds?: boolean;
  realBackgroundPercent?: number;
  realItems?: boolean;
  realItemPercent?: number;
  reviewAutoFix?: boolean;
  subtitlesOff?: boolean;
  scriptChoices?: ScriptChoices;
  swarmScenes?: number[];
}

/** Writes the given pipeline settings (caller has checked access). Doesn't touch `updated_at`: these are settings, not edits. */
export function updateVideoPipeline(id: string, patch: VideoPipelinePatch): void {
  const columns: [string, unknown][] = [];
  if (patch.scriptVersionId !== undefined) columns.push(["script_version_id", patch.scriptVersionId]);
  if (patch.targetDurationSec !== undefined) columns.push(["target_duration_sec", patch.targetDurationSec]);
  if (patch.voiceProfileId !== undefined) columns.push(["voice_profile_id", patch.voiceProfileId]);
  if (patch.graphicsSkillId !== undefined) columns.push(["graphics_skill_id", patch.graphicsSkillId]);
  if (patch.editSkillId !== undefined) columns.push(["edit_skill_id", patch.editSkillId]);
  if (patch.videoGenre !== undefined) columns.push(["video_genre", patch.videoGenre]);
  if (patch.codeStyle !== undefined) columns.push(["code_style", patch.codeStyle]);
  if (patch.settingDocumentId !== undefined) columns.push(["setting_document_id", patch.settingDocumentId]);
  if (patch.realBackgrounds !== undefined) columns.push(["real_backgrounds", patch.realBackgrounds ? 1 : 0]);
  if (patch.realBackgroundPercent !== undefined) columns.push(["real_background_percent", patch.realBackgroundPercent]);
  if (patch.realItems !== undefined) columns.push(["real_items", patch.realItems ? 1 : 0]);
  if (patch.realItemPercent !== undefined) columns.push(["real_item_percent", patch.realItemPercent]);
  if (patch.reviewAutoFix !== undefined) columns.push(["review_auto_fix", patch.reviewAutoFix ? 1 : 0]);
  if (patch.subtitlesOff !== undefined) columns.push(["subtitles_off", patch.subtitlesOff ? 1 : 0]);
  if (patch.scriptChoices !== undefined) {
    const choices = cleanScriptChoices(patch.scriptChoices);
    columns.push(["script_choices_json", Object.keys(choices).length ? JSON.stringify(choices) : null]);
  }
  if (patch.swarmScenes !== undefined) {
    columns.push(["swarm_scenes_json", patch.swarmScenes.length ? JSON.stringify([...new Set(patch.swarmScenes)].sort((a, b) => a - b)) : null]);
  }
  if (patch.completedSteps !== undefined) {
    columns.push(["steps_json", JSON.stringify({ completed: [...new Set(patch.completedSteps)] })]);
  }
  if (columns.length === 0) return;
  getDb()
    .prepare(`UPDATE videos SET ${columns.map(([name]) => `${name} = ?`).join(", ")} WHERE id = ?`)
    .run(...columns.map(([, value]) => value), id);
}

/** The scenes the user approved, each with the fingerprint of what it was made from when approved. */
export function getApprovedScenes(videoId: string): Record<number, string> {
  const row = getDb().prepare("SELECT approved_scenes_json FROM videos WHERE id = ?").get(videoId) as { approved_scenes_json: string | null } | undefined;
  try {
    return row?.approved_scenes_json ? (JSON.parse(row.approved_scenes_json) as Record<number, string>) : {};
  } catch {
    return {};
  }
}

export function setApprovedScenes(videoId: string, approved: Record<number, string>): void {
  getDb().prepare("UPDATE videos SET approved_scenes_json = ? WHERE id = ?").run(JSON.stringify(approved), videoId);
}

export function setVideoFrameRatio(
  userId: string,
  isAdmin: boolean,
  id: string,
  frameRatio: FrameRatio,
): void {
  const now = new Date().toISOString();
  if (isAdmin) {
    getDb()
      .prepare(`UPDATE videos SET frame_ratio = ?, updated_at = ? WHERE id = ?`)
      .run(frameRatio, now, id);
  } else {
    getDb()
      .prepare(`UPDATE videos SET frame_ratio = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(frameRatio, now, id, userId);
  }
}

/**
 * A new video in the same category made from another one's writing (the user 13/12/2026: "clone sang v2, lấy kịch
 * bản, phân cảnh và shot, không lấy prompt"): its settings, every script version (script, scenes, shots, rosters, the
 * shared-picture plan) and its voice reads (keyed by the words, so still right). Never its pictures: no image prompts,
 * no picks or their history, no builds, edits, reviews, picture checks or scores — step 2 starts empty. The steps done
 * go back to the script. Caller has checked access to `sourceId`.
 */
export function duplicateVideo(userId: string, sourceId: string, name: string): string {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  /** Every column of a table but the ones given (so a column added later is copied too). */
  const columnsOf = (table: string, except: string[]) =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name).filter((c) => !except.includes(c));
  db.transaction(() => {
    const keep = columnsOf("videos", ["id", "user_id", "name", "created_at", "updated_at", "deleted_at", "steps_json", "approved_scenes_json", "script_version_id"]);
    db.prepare(
      `INSERT INTO videos (id, user_id, name, created_at, updated_at, steps_json, approved_scenes_json, ${keep.join(", ")})
       SELECT ?, ?, ?, ?, ?, '{"completed":["script"]}', '{}', ${keep.join(", ")} FROM videos WHERE id = ?`,
    ).run(id, userId, name, now, now, sourceId);
    const versionCols = columnsOf("script_analyses", ["id", "video_id"]);
    const live = (db.prepare(`SELECT script_version_id FROM videos WHERE id = ?`).get(sourceId) as { script_version_id: string | null }).script_version_id;
    const versions = db.prepare(`SELECT id FROM script_analyses WHERE video_id = ? ORDER BY created_at`).all(sourceId) as { id: string }[];
    let liveCopy: string | null = null;
    for (const v of versions) {
      const copy = randomUUID();
      db.prepare(
        `INSERT INTO script_analyses (id, video_id, ${versionCols.join(", ")}) SELECT ?, ?, ${versionCols.join(", ")} FROM script_analyses WHERE id = ?`,
      ).run(copy, id, v.id);
      if (v.id === live) liveCopy = copy;
    }
    db.prepare(`UPDATE videos SET script_version_id = ? WHERE id = ?`).run(liveCopy, id);
    const voiceCols = columnsOf("voiceover_lines", ["video_id"]);
    db.prepare(
      `INSERT INTO voiceover_lines (video_id, ${voiceCols.join(", ")}) SELECT ?, ${voiceCols.join(", ")} FROM voiceover_lines WHERE video_id = ?`,
    ).run(id, sourceId);
  })();
  return id;
}

export function softDeleteVideo(
  userId: string,
  isAdmin: boolean,
  id: string,
): void {
  const now = new Date().toISOString();
  if (isAdmin) {
    getDb()
      .prepare(`UPDATE videos SET deleted_at = ? WHERE id = ?`)
      .run(now, id);
  } else {
    getDb()
      .prepare(`UPDATE videos SET deleted_at = ? WHERE id = ? AND user_id = ?`)
      .run(now, id, userId);
  }
}
