import { getDb } from "../../../services/db/client.js";

/**
 * The lines of step 3's "pictures to make again" the user marked done or skipped (user 26/11/2026: "cần có nút đánh dấu
 * đã xử lý hoặc bỏ qua"). A line's key holds the picture picked when it was marked, so a new picture brings it back.
 */
export type RedoMark = "done" | "skipped";

export function redoMarksOf(videoId: string): Map<string, RedoMark> {
  const rows = getDb()
    .prepare("SELECT mark_key, status FROM picture_redo_marks WHERE video_id = ?")
    .all(videoId) as { mark_key: string; status: RedoMark }[];
  return new Map(rows.map((r) => [r.mark_key, r.status]));
}

export function setRedoMarks(videoId: string, keys: string[], status: RedoMark | null): void {
  const db = getDb();
  const remove = db.prepare("DELETE FROM picture_redo_marks WHERE video_id = ? AND mark_key = ?");
  const put = db.prepare(
    "INSERT OR REPLACE INTO picture_redo_marks (video_id, mark_key, status, created_at) VALUES (?, ?, ?, ?)",
  );
  const now = new Date().toISOString();
  db.transaction(() => {
    for (const key of keys) {
      if (status === null) remove.run(videoId, key);
      else put.run(videoId, key, status, now);
    }
  })();
}
