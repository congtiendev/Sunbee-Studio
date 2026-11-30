import { randomUUID } from "node:crypto";
import { isFrameRatio } from "../../../shared/frame-ratio.js";
import type {
  AssetCandidate,
  AssetPromptRecord,
  FrameRatio,
  ImageLayer,
  LibraryAsset,
  LibraryMediaType,
  SceneResource,
  SelectionBatch,
} from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";

// ---------- library ----------

interface AssetRow {
  id: string;
  user_id: string;
  file_id: string;
  media_type: LibraryMediaType;
  name: string;
  category: string | null;
  source_pack_id: string | null;
  tags_json: string;
  description: string;
  created_at: string;
  mime: string;
  size: number;
  owner_email: string | null;
}

function rowToAsset(row: AssetRow): LibraryAsset {
  return {
    id: row.id,
    fileId: row.file_id,
    mediaType: row.media_type,
    name: row.name,
    category: row.category ?? undefined,
    tags: JSON.parse(row.tags_json) as string[],
    description: row.description,
    mime: row.mime,
    size: row.size,
    createdAt: row.created_at,
    ownerEmail: row.owner_email ?? undefined,
    sourcePackId: row.source_pack_id ?? undefined,
  };
}

const ASSET_SELECT = `
  SELECT a.id, a.user_id, a.file_id, a.media_type, a.name, a.category, a.source_pack_id,
         a.tags_json, a.description, a.created_at, f.mime, f.size, u.email AS owner_email
  FROM assets a
  JOIN files f ON f.id = a.file_id
  LEFT JOIN users u ON u.id = a.user_id
`;

export function createLibraryAsset(
  userId: string,
  input: {
    fileId: string;
    mediaType: LibraryMediaType;
    name: string;
    tags: string[];
    description: string;
    category?: string;
    sourcePackId?: string;
  },
): string {
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO assets (id, user_id, file_id, media_type, name, category, source_pack_id, tags_json, description, created_at)
       VALUES (@id, @user_id, @file_id, @media_type, @name, @category, @source_pack_id, @tags_json, @description, @created_at)`,
    )
    .run({
      id,
      user_id: userId,
      file_id: input.fileId,
      media_type: input.mediaType,
      name: input.name,
      category: input.category ?? null,
      source_pack_id: input.sourcePackId ?? null,
      tags_json: JSON.stringify(input.tags),
      description: input.description,
      created_at: new Date().toISOString(),
    });
  return id;
}

/** Whether `sourcePackId` was already installed for this user (install is idempotent). */
export function countAssetsBySourcePack(
  userId: string,
  sourcePackId: string,
): number {
  return (
    getDb()
      .prepare(
        "SELECT COUNT(*) AS n FROM assets WHERE user_id = ? AND source_pack_id = ?",
      )
      .get(userId, sourcePackId) as { n: number }
  ).n;
}

/** The user's asset saved from `sourcePackId` (one system sound = one source id), if any. */
export function findAssetIdBySourcePack(
  userId: string,
  sourcePackId: string,
): string | null {
  const row = getDb()
    .prepare(
      "SELECT id FROM assets WHERE user_id = ? AND source_pack_id = ? LIMIT 1",
    )
    .get(userId, sourcePackId) as { id: string } | undefined;
  return row?.id ?? null;
}

export function getLibraryAsset(
  userId: string,
  isAdmin: boolean,
  id: string,
): LibraryAsset | null {
  const row = getDb().prepare(`${ASSET_SELECT} WHERE a.id = ?`).get(id) as
    AssetRow | undefined;
  if (!row || (!isAdmin && row.user_id !== userId)) return null;
  return rowToAsset(row);
}

/** The caller's library items of one file, newest first (an edit's own item, or the item a picture came from). */
export function libraryAssetsOfFile(
  userId: string,
  isAdmin: boolean,
  fileId: string,
): LibraryAsset[] {
  const rows = getDb()
    .prepare(`${ASSET_SELECT} WHERE a.file_id = ? ORDER BY a.created_at DESC`)
    .all(fileId) as AssetRow[];
  return rows.filter((row) => isAdmin || row.user_id === userId).map(rowToAsset);
}

export function updateLibraryAsset(
  userId: string,
  isAdmin: boolean,
  id: string,
  patch: { name?: string; tags?: string[]; description?: string },
): LibraryAsset | null {
  const current = getLibraryAsset(userId, isAdmin, id);
  if (!current) return null;
  getDb()
    .prepare(
      "UPDATE assets SET name = ?, tags_json = ?, description = ? WHERE id = ?",
    )
    .run(
      patch.name ?? current.name,
      JSON.stringify(patch.tags ?? current.tags),
      patch.description ?? current.description,
      id,
    );
  return getLibraryAsset(userId, isAdmin, id);
}

/** Deletes the library entry; returns its file id so the caller can remove the file. */
export function deleteLibraryAsset(
  userId: string,
  isAdmin: boolean,
  id: string,
): string | null {
  const asset = getLibraryAsset(userId, isAdmin, id);
  if (!asset) return null;
  getDb().prepare("DELETE FROM assets WHERE id = ?").run(id);
  return asset.fileId;
}

/**
 * Library search. Every query word is matched against name, tags and
 * description; results are ranked by how many words matched. An empty
 * query lists everything (newest first).
 */
export function searchLibrary(
  userId: string,
  isAdmin: boolean,
  options: {
    query?: string;
    mediaType?: LibraryMediaType;
    category?: string;
    limit?: number;
  } = {},
): LibraryAsset[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!isAdmin) {
    where.push("a.user_id = ?");
    params.push(userId);
  }
  if (options.mediaType) {
    where.push("a.media_type = ?");
    params.push(options.mediaType);
  }
  if (options.category) {
    where.push("a.category = ?");
    params.push(options.category);
  }
  const rows = getDb()
    .prepare(
      `${ASSET_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY a.created_at DESC`,
    )
    .all(...params) as AssetRow[];
  const assets = rows.map(rowToAsset);

  const words = (options.query ?? "")
    .toLowerCase()
    .split(/[\s,.;:!?()"'[\]]+/)
    .filter((word) => word.length >= 2);
  const limit = options.limit ?? 50;
  if (words.length === 0) return assets.slice(0, limit);

  return assets
    .map((asset) => {
      const haystack =
        `${asset.name} ${asset.tags.join(" ")} ${asset.description}`.toLowerCase();
      return {
        asset,
        score: words.filter((word) => haystack.includes(word)).length,
      };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.asset);
}

// ---------- AI-written image prompts per required asset ----------

/** The key a required asset's prompt is stored under — the same normalization the batch dialog dedupes on. */
export function assetPromptKey(description: string): string {
  return description.trim().toLowerCase();
}

/** Prompts saved for a video — always reused regardless of when they were written; a rewrite overwrites the same row in place. */
export function listAssetPrompts(videoId: string): AssetPromptRecord[] {
  return (
    getDb()
      .prepare(
        `SELECT description, prompt, frame_ratio, layer, updated_at FROM asset_prompts
         WHERE video_id = ? ORDER BY updated_at`,
      )
      .all(videoId) as {
      description: string;
      prompt: string;
      frame_ratio: string | null;
      layer: string | null;
      updated_at: string;
    }[]
  ).map((row) => ({
    description: row.description,
    prompt: row.prompt,
    frameRatio: isFrameRatio(row.frame_ratio) ? row.frame_ratio : undefined,
    layer:
      row.layer === "scene" || row.layer === "cutout" ? row.layer : undefined,
    updatedAt: row.updated_at,
  }));
}

export function saveAssetPrompt(
  userId: string,
  input: {
    videoId: string;
    description: string;
    prompt: string;
    frameRatio?: FrameRatio;
    layer?: ImageLayer;
  },
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO asset_prompts (video_id, description_key, user_id, description, prompt, frame_ratio, layer, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (video_id, description_key) DO UPDATE SET
         description = excluded.description,
         prompt = excluded.prompt,
         frame_ratio = excluded.frame_ratio,
         layer = excluded.layer,
         updated_at = excluded.updated_at`,
    )
    .run(
      input.videoId,
      assetPromptKey(input.description),
      userId,
      input.description,
      input.prompt,
      input.frameRatio ?? null,
      input.layer ?? null,
      now,
      now,
    );
}

// ---------- scene resources (the pick for each required asset) ----------

interface SceneResourceRow {
  id: string;
  video_id: string;
  asset_id: string;
  asset_description: string;
  candidate_json: string;
  created_at: string;
}

function rowToSceneResource(row: SceneResourceRow): SceneResource {
  return {
    id: row.id,
    videoId: row.video_id,
    assetId: row.asset_id,
    assetDescription: row.asset_description,
    candidate: JSON.parse(row.candidate_json) as AssetCandidate,
    createdAt: row.created_at,
  };
}

/** Every pick of a video, keyed by asset id (picks of other script versions' assets included — they come back if that version is selected again). */
export function listSceneResources(videoId: string): SceneResource[] {
  return (
    getDb()
      .prepare(
        `SELECT id, video_id, asset_id, asset_description, candidate_json, created_at
         FROM scene_resources WHERE video_id = ? ORDER BY created_at`,
      )
      .all(videoId) as SceneResourceRow[]
  ).map(rowToSceneResource);
}

/** Keeps what a batch is about to replace: the asset's current pick, or "none" when it has no pick yet. */
function rememberPick(
  db: ReturnType<typeof getDb>,
  videoId: string,
  batchId: string,
  assetId: string,
): void {
  const before = db
    .prepare(
      "SELECT asset_description, source_key, candidate_json FROM scene_resources WHERE video_id = ? AND asset_id = ?",
    )
    .get(videoId, assetId) as
    | { asset_description: string; source_key: string; candidate_json: string }
    | undefined;
  db.prepare(
    `INSERT INTO scene_resource_history (id, video_id, batch_id, asset_id, asset_description, source_key, candidate_json, replaced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    videoId,
    batchId,
    assetId,
    before?.asset_description ?? null,
    before?.source_key ?? null,
    before?.candidate_json ?? null,
    new Date().toISOString(),
  );
}

/**
 * How many pictures each asset had before the one picked now: the distinct images imports replaced (a re-plan or a
 * roll-back is not a new try). For "made again N times and still wrong" (kept `BATCH_KEEP_DAYS`).
 */
export function earlierPicksOf(videoId: string): Map<string, number> {
  const rows = getDb()
    .prepare(
      `SELECT asset_id, batch_id, candidate_json FROM scene_resource_history
       WHERE video_id = ? AND candidate_json IS NOT NULL`,
    )
    .all(videoId) as { asset_id: string; batch_id: string; candidate_json: string }[];
  const urls = new Map<string, Set<string>>();
  for (const r of rows) {
    if (batchKindOf(r.batch_id) !== "import") continue;
    let url: string | undefined;
    try {
      url = (JSON.parse(r.candidate_json) as { url?: string }).url;
    } catch {
      continue;
    }
    if (!url) continue;
    urls.set(r.asset_id, (urls.get(r.asset_id) ?? new Set()).add(url));
  }
  return new Map([...urls].map(([id, set]) => [id, set.size]));
}

/** Batches older than this are forgotten (their history rows deleted). */
const BATCH_KEEP_DAYS = 30;

/** The imports of a video that can still be rolled back, newest first. */
export function listSelectionBatches(videoId: string): SelectionBatch[] {
  const db = getDb();
  const cutoff = new Date(
    Date.now() - BATCH_KEEP_DAYS * 24 * 3600 * 1000,
  ).toISOString();
  db.prepare(
    "DELETE FROM scene_resource_history WHERE video_id = ? AND replaced_at < ?",
  ).run(videoId, cutoff);
  return (
    db
      .prepare(
        `SELECT batch_id AS batchId, MIN(replaced_at) AS at, COUNT(DISTINCT asset_id) AS count
         FROM scene_resource_history WHERE video_id = ? GROUP BY batch_id ORDER BY at DESC LIMIT 10`,
      )
      .all(videoId) as Omit<SelectionBatch, "kind">[]
  ).map((b) => ({ ...b, kind: batchKindOf(b.batchId) }));
}

/** What made a batch, from its id's prefix ("replan:…", "restore:…"; an import has none). */
export function batchKindOf(batchId: string): SelectionBatch["kind"] {
  if (batchId.startsWith("replan:")) return "replan";
  if (batchId.startsWith("restore:")) return "restore";
  return "import";
}

/**
 * Puts every picture a batch touched back as it was (an earlier pick, or no pick), and forgets the batch. The
 * earliest row of an asset is the real "before" when a batch set it twice, so rows are replayed newest first.
 * Returns how many pictures were put back.
 */
export function rollbackSelectionBatch(
  userId: string,
  videoId: string,
  batchId: string,
): number {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT asset_id, asset_description, source_key, candidate_json FROM scene_resource_history
       WHERE video_id = ? AND batch_id = ? ORDER BY replaced_at DESC, rowid DESC`,
    )
    .all(videoId, batchId) as {
    asset_id: string;
    asset_description: string | null;
    source_key: string | null;
    candidate_json: string | null;
  }[];
  if (rows.length === 0) return 0;
  const restore = db.transaction(() => {
    for (const row of rows) {
      if (row.candidate_json === null) {
        db.prepare(
          "DELETE FROM scene_resources WHERE video_id = ? AND asset_id = ?",
        ).run(videoId, row.asset_id);
        continue;
      }
      db.prepare(
        `INSERT INTO scene_resources (id, user_id, video_id, asset_id, asset_description, source_key, candidate_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (video_id, asset_id) DO UPDATE SET
           asset_description = excluded.asset_description,
           source_key = excluded.source_key,
           candidate_json = excluded.candidate_json,
           created_at = excluded.created_at`,
      ).run(
        randomUUID(),
        userId,
        videoId,
        row.asset_id,
        row.asset_description ?? "",
        row.source_key ?? "library",
        row.candidate_json,
        new Date().toISOString(),
      );
    }
    db.prepare(
      "DELETE FROM scene_resource_history WHERE video_id = ? AND batch_id = ?",
    ).run(videoId, batchId);
  });
  restore();
  return new Set(rows.map((r) => r.asset_id)).size;
}

/** Drops the picks of assets that no longer exist (re-planned away). */
export function clearSceneResources(
  videoId: string,
  assetIds: string[],
  /** Kept as a batch ("replan:…"), so the dropped picks can be put back with "Hoàn tác". */
  batchId?: string,
): void {
  const db = getDb();
  const remove = db.prepare(
    "DELETE FROM scene_resources WHERE video_id = ? AND asset_id = ?",
  );
  const has = db.prepare(
    "SELECT 1 FROM scene_resources WHERE video_id = ? AND asset_id = ?",
  );
  for (const id of assetIds) {
    if (batchId && has.get(videoId, id)) rememberPick(db, videoId, batchId, id);
    remove.run(videoId, id);
  }
}

/** Sets (or, with a null candidate, clears) the pick for one required asset. */
export function setSceneResource(
  userId: string,
  input: {
    videoId: string;
    assetId: string;
    assetDescription: string;
    candidate: AssetCandidate | null;
    /** An import's batch: the pick it replaces (or none) is kept, so the batch can be rolled back. */
    batchId?: string;
  },
): SceneResource | null {
  const db = getDb();
  if (input.batchId)
    rememberPick(db, input.videoId, input.batchId, input.assetId);
  if (!input.candidate) {
    db.prepare(
      "DELETE FROM scene_resources WHERE video_id = ? AND asset_id = ?",
    ).run(input.videoId, input.assetId);
    return null;
  }
  const row: SceneResourceRow = {
    id: randomUUID(),
    video_id: input.videoId,
    asset_id: input.assetId,
    asset_description: input.assetDescription,
    candidate_json: JSON.stringify(input.candidate),
    created_at: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO scene_resources (id, user_id, video_id, asset_id, asset_description, source_key, candidate_json, created_at)
     VALUES (@id, @userId, @video_id, @asset_id, @asset_description, @sourceKey, @candidate_json, @created_at)
     ON CONFLICT (video_id, asset_id) DO UPDATE SET
       asset_description = excluded.asset_description,
       source_key = excluded.source_key,
       candidate_json = excluded.candidate_json,
       created_at = excluded.created_at`,
  ).run({ ...row, userId, sourceKey: input.candidate.sourceKey });
  return (
    listSceneResources(input.videoId).find(
      (r) => r.assetId === input.assetId,
    ) ?? null
  );
}
