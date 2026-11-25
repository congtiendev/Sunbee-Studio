import { getDb } from "../../services/db/client.js";

/** What the AI saw in one picked picture (see migration 53). */
export interface PictureCheckRow {
  videoId: string;
  assetId: string;
  /** "scene" (against its words) or "look:<name>" (against the character's other pictures). */
  kind: string;
  /** The picked image + a signature of its words: a new pick or new words make the row out of date. */
  pickKey: string;
  inputKey: string;
  ok: boolean;
  problems: string[];
  seen: string | null;
  checkedAt: string;
}

interface Row {
  video_id: string;
  asset_id: string;
  kind: string;
  pick_url: string;
  input_key: string;
  ok: number;
  problems_json: string;
  seen: string | null;
  checked_at: string;
}

const toRow = (r: Row): PictureCheckRow => ({
  videoId: r.video_id,
  assetId: r.asset_id,
  kind: r.kind,
  pickKey: r.pick_url,
  inputKey: r.input_key,
  ok: r.ok === 1,
  problems: JSON.parse(r.problems_json) as string[],
  seen: r.seen,
  checkedAt: r.checked_at,
});

export function listPictureChecks(videoId: string): PictureCheckRow[] {
  return (getDb().prepare("SELECT * FROM picture_checks WHERE video_id = ?").all(videoId) as Row[]).map(toRow);
}

export function savePictureChecks(rows: Omit<PictureCheckRow, "checkedAt">[]): void {
  const db = getDb();
  const put = db.prepare(
    `INSERT INTO picture_checks (video_id, asset_id, kind, pick_url, input_key, ok, problems_json, seen, checked_at)
     VALUES (@videoId, @assetId, @kind, @pickKey, @inputKey, @ok, @problems, @seen, @checkedAt)
     ON CONFLICT (video_id, asset_id, kind) DO UPDATE SET
       pick_url = excluded.pick_url, input_key = excluded.input_key, ok = excluded.ok,
       problems_json = excluded.problems_json, seen = excluded.seen, checked_at = excluded.checked_at`,
  );
  const checkedAt = new Date().toISOString();
  db.transaction(() => {
    for (const r of rows)
      put.run({ ...r, ok: r.ok ? 1 : 0, problems: JSON.stringify(r.problems), seen: r.seen, checkedAt });
  })();
}

/** Drops the look rows of a character group that was checked again without these pictures. */
export function deletePictureChecks(videoId: string, kind: string, keepAssetIds: string[]): void {
  const keep = new Set(keepAssetIds);
  const db = getDb();
  const rows = db.prepare("SELECT asset_id FROM picture_checks WHERE video_id = ? AND kind = ?").all(videoId, kind) as { asset_id: string }[];
  const del = db.prepare("DELETE FROM picture_checks WHERE video_id = ? AND kind = ? AND asset_id = ?");
  for (const r of rows) if (!keep.has(r.asset_id)) del.run(videoId, kind, r.asset_id);
}
