import { randomUUID } from "node:crypto";
import type { EditOp, EditOpSource, StoredEditOp } from "../../../shared/edit-overrides.js";
import { getDb } from "../../services/db/client.js";
import { loadedPath, mapJsonPaths, storedPath } from "../../services/storage/portable-path.js";

interface Row {
  id: string;
  op_json: string;
  source: EditOpSource;
  created_at: string;
}

/** A video's saved hand edits, oldest first (the order they're applied in). Sound paths are kept relative to data/ and come back absolute. */
export function listEditOps(videoId: string): StoredEditOp[] {
  const rows = getDb()
    .prepare("SELECT id, op_json, source, created_at FROM edit_overrides WHERE video_id = ? ORDER BY created_at, rowid")
    .all(videoId) as Row[];
  return rows.map((row) => ({ ...(JSON.parse(mapJsonPaths(row.op_json, loadedPath)) as EditOp), id: row.id, source: row.source, createdAt: row.created_at }));
}

/** Saves operations for a video (the caller has checked the user may edit it). */
export function addEditOps(userId: string, videoId: string, ops: EditOp[], source: EditOpSource): StoredEditOp[] {
  const insert = getDb().prepare("INSERT INTO edit_overrides (id, user_id, video_id, op_json, source, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  const saved: StoredEditOp[] = [];
  getDb().transaction(() => {
    for (const op of ops) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      insert.run(id, userId, videoId, mapJsonPaths(JSON.stringify(op), storedPath), source, createdAt);
      saved.push({ ...op, id, source, createdAt });
    }
  })();
  return saved;
}

/** Forgets one operation of the video; false when there was none. */
export function deleteEditOp(videoId: string, id: string): boolean {
  return getDb().prepare("DELETE FROM edit_overrides WHERE video_id = ? AND id = ?").run(videoId, id).changes > 0;
}
