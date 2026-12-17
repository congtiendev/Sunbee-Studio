import { randomUUID } from "node:crypto";
import type { EditReviewIssue } from "../../../../shared/edit-plan.js";
import { getDb } from "../../../services/db/client.js";
import { loadedPath, storedPath } from "../../../services/storage/portable-path.js";
import { redoMarksOf, setRedoMarks } from "./redo-marks-repo.js";

/**
 * The box of problems the AI's look at a build could not put right (user 23/11/2026: "hộp lỗi AI chưa sửa được"): one
 * row per problem (found again = `occurrences` + 1), with the evidence — what was tried, the builder's rules that
 * touched the shot, the shot's frame — so a person (or a Claude Code session) can fix the rule without asking the user
 * to describe the error again.
 */

interface Row {
  id: string;
  key: string;
  kind: EditReviewIssue["kind"];
  scene_index: number | null;
  shot_order: number | null;
  problem: string;
  tried: string;
  rules_json: string;
  frame_path: string | null;
  status: "open" | "resolved";
  occurrences: number;
  created_at: string;
  updated_at: string;
}

const COLUMNS =
  "id, key, kind, scene_index, shot_order, problem, tried, rules_json, frame_path, status, occurrences, created_at, updated_at";

/** A problem the user marked done, kept with the marks of the pictures to make (`picture_redo_marks`). */
export const issueMarkKey = (key: string) => `issue|${key}`;

/** The user marked these problems done (true) or opened them again (false): later looks leave the marked ones closed. */
export function markIssuesByUser(videoId: string, ids: string[], resolved: boolean, skipped = false): void {
  if (ids.length === 0) return;
  const keyOf = getDb().prepare("SELECT key FROM review_issues WHERE video_id = ? AND id = ?");
  const keys = ids.flatMap((id) => {
    const row = keyOf.get(videoId, id) as { key: string } | undefined;
    return row ? [issueMarkKey(row.key)] : [];
  });
  setRedoMarks(videoId, keys, resolved ? (skipped ? "skipped" : "done") : null);
}

/** The problems the user marked done — told to the AI's looks so they are not raised again, in whatever words. */
export function issuesHandledByUser(videoId: string): { sceneIndex?: number; shotOrder?: number; problem: string; kind: string }[] {
  const marks = redoMarksOf(videoId);
  const rows = getDb()
    .prepare("SELECT key, kind, scene_index, shot_order, problem FROM review_issues WHERE video_id = ?")
    .all(videoId) as Pick<Row, "key" | "kind" | "scene_index" | "shot_order" | "problem">[];
  return rows
    .filter((r) => marks.has(issueMarkKey(r.key)))
    .map((r) => ({
      ...(r.scene_index !== null ? { sceneIndex: r.scene_index } : {}),
      ...(r.shot_order !== null ? { shotOrder: r.shot_order } : {}),
      problem: r.problem,
      kind: r.kind,
    }));
}

/**
 * Whether a new picture can put the problem right: the AI saw a person or thing placed wrongly and moving its box did
 * not settle it (`persists`), or the build had no way to fix what was seen (`unfixed`), or it was seen in the exported
 * video — and is not about the sound. A fix the builder overrode (`fix-ignored`) or could not apply (`not-applied`)
 * is the builder's rule to put right, not the picture's.
 */
export function isPictureIssue(key: string): boolean {
  if (key.startsWith("persists|") || key.startsWith("unfixed|")) return true;
  return key.startsWith("export|") && !key.startsWith("export|audio-");
}

const toIssue = (row: Row): EditReviewIssue => ({
  id: row.id,
  kind: row.kind,
  picture: isPictureIssue(row.key),
  ...(row.scene_index !== null ? { sceneIndex: row.scene_index } : {}),
  ...(row.shot_order !== null ? { shotOrder: row.shot_order } : {}),
  problem: row.problem,
  tried: row.tried,
  rules: JSON.parse(row.rules_json) as string[],
  ...(row.frame_path ? { framePath: loadedPath(row.frame_path) } : {}),
  status: row.status,
  occurrences: row.occurrences,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export interface NewIssue {
  /** The same problem found again has the same key (`kind|…`). */
  key: string;
  kind: EditReviewIssue["kind"];
  sceneIndex?: number;
  shotOrder?: number;
  problem: string;
  tried: string;
  rules: string[];
  framePath?: string;
}

/** Saves a problem; found again, it counts again (and a resolved one opens again: it came back). */
export function upsertIssue(
  userId: string,
  videoId: string,
  issue: NewIssue,
  rulesVersion: number,
): void {
  // Marked done by the user: not opened again by a later look (user 26/11/2026: "đánh dấu bỏ qua hoặc đã sửa thì không
  // quét lại lỗi đó nữa").
  if (redoMarksOf(videoId).has(issueMarkKey(issue.key))) return;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO review_issues (id, video_id, user_id, key, kind, scene_index, shot_order, problem, tried, rules_json, frame_path, status, occurrences, rules_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, ?, ?)
       ON CONFLICT (video_id, key) DO UPDATE SET
         kind = excluded.kind,
         problem = excluded.problem,
         tried = excluded.tried,
         rules_json = excluded.rules_json,
         frame_path = COALESCE(excluded.frame_path, review_issues.frame_path),
         status = 'open',
         resolved_at = NULL,
         occurrences = review_issues.occurrences + 1,
         rules_version = excluded.rules_version,
         updated_at = excluded.updated_at`,
    )
    .run(
      randomUUID(),
      videoId,
      userId,
      issue.key,
      issue.kind,
      issue.sceneIndex ?? null,
      issue.shotOrder ?? null,
      issue.problem,
      issue.tried,
      JSON.stringify(issue.rules),
      issue.framePath ? storedPath(issue.framePath) : null,
      rulesVersion,
      now,
      now,
    );
}

/** A video's problems, open ones first (then the newest). `all`: the resolved ones too. */
export function listIssues(videoId: string, all = false): EditReviewIssue[] {
  const rows = getDb()
    .prepare(
      `SELECT ${COLUMNS} FROM review_issues WHERE video_id = ? ${all ? "" : "AND status = 'open'"} ORDER BY status = 'resolved', scene_index, shot_order, updated_at DESC`,
    )
    .all(videoId) as Row[];
  return rows.map(toIssue);
}

/** Marks problems done (or open again); only this video's. Returns how many changed. */
export function resolveIssues(
  videoId: string,
  ids: string[],
  resolved: boolean,
): number {
  if (ids.length === 0) return 0;
  const now = new Date().toISOString();
  const mark = getDb().prepare(
    "UPDATE review_issues SET status = ?, resolved_at = ?, updated_at = ? WHERE video_id = ? AND id = ? AND status != ?",
  );
  const status = resolved ? "resolved" : "open";
  return getDb().transaction(() =>
    ids.reduce(
      (sum, id) =>
        sum +
        mark.run(status, resolved ? now : null, now, videoId, id, status)
          .changes,
      0,
    ),
  )();
}

/**
 * The scenes were planned again (their shots and pictures are new): the open problems about their old pictures — the
 * box moved twice and still wrong, seen but no fix — no longer describe anything. Returns how many were closed.
 */
export function resolvePictureIssuesOfScenes(
  videoId: string,
  sceneIndexes: number[],
  /** Only this shot's problems (a picture of that shot was just made). */
  shotOrder?: number,
): number {
  if (sceneIndexes.length === 0) return 0;
  const rows = getDb()
    .prepare(
      "SELECT id, key, shot_order FROM review_issues WHERE video_id = ? AND status = 'open' AND scene_index IN (" +
        sceneIndexes.map(() => "?").join(",") +
        ")",
    )
    .all(videoId, ...sceneIndexes) as {
    id: string;
    key: string;
    shot_order: number | null;
  }[];
  // A problem closed too early comes back: the next build's review finds it again and opens it again (upsertIssue).
  const ids = rows
    .filter(
      (r) =>
        isPictureIssue(r.key) &&
        !r.key.startsWith("export|") &&
        (shotOrder === undefined || r.shot_order === shotOrder),
    )
    .map((r) => r.id);
  return resolveIssues(videoId, ids, true);
}

/**
 * The review just looked at these shots again and did not find these problems there: an open "seen but no fix" or
 * "fixed and still wrong" of those shots that it did not raise this time is gone (V4 24/11/2026: four "hidden by someone"
 * problems stayed open after the wrong pictures behind them were put back). Returns how many closed.
 */
export function resolveIssuesNotFoundAgain(
  videoId: string,
  lookedAt: ReadonlySet<string>,
  raisedKeys: ReadonlySet<string>,
): number {
  const rows = getDb()
    .prepare(
      "SELECT id, key, scene_index, shot_order FROM review_issues WHERE video_id = ? AND status = 'open' AND kind IN ('unfixed', 'persists')",
    )
    .all(videoId) as {
    id: string;
    key: string;
    scene_index: number | null;
    shot_order: number | null;
  }[];
  const ids = rows
    .filter(
      (r) =>
        r.scene_index !== null &&
        lookedAt.has(`s${r.scene_index}/${r.shot_order ?? 1}`) &&
        !raisedKeys.has(r.key),
    )
    .map((r) => r.id);
  return resolveIssues(videoId, ids, true);
}

/** Open problems of these keys are done: the thing that failed now holds (the rule was fixed). Returns how many. */
export function resolveByKeys(videoId: string, keys: string[]): number {
  if (keys.length === 0) return 0;
  const now = new Date().toISOString();
  const mark = getDb().prepare(
    "UPDATE review_issues SET status = 'resolved', resolved_at = ?, updated_at = ? WHERE video_id = ? AND key = ? AND status = 'open'",
  );
  return getDb().transaction(() =>
    keys.reduce(
      (sum, key) => sum + mark.run(now, now, videoId, key).changes,
      0,
    ),
  )();
}

/**
 * The problems found in an exported video are those of the LATEST export: a new look at one closes the open ones it
 * did not find again (the export no longer shows them). Returns how many closed.
 */
export function resolveExportIssuesExcept(
  videoId: string,
  keepKeys: string[],
): number {
  const rows = getDb()
    .prepare(
      "SELECT key FROM review_issues WHERE video_id = ? AND kind = 'export' AND status = 'open'",
    )
    .all(videoId) as { key: string }[];
  const keep = new Set(keepKeys);
  return resolveByKeys(
    videoId,
    rows.map((row) => row.key).filter((key) => !keep.has(key)),
  );
}

const KIND_WORDS: Record<EditReviewIssue["kind"], string> = {
  "fix-ignored": "AI sửa nhưng bản dựng không giữ (một luật đã ghi đè)",
  "not-applied": "AI chọn cách sửa nhưng bản dựng không áp dụng được",
  persists: "AI sửa rồi mà vẫn thấy lỗi",
  unfixed: "AI thấy lỗi nhưng không đề ra được cách sửa",
  export: "AI thấy trong video đã xuất",
};

/** The issues as a report to paste to whoever fixes the builder (a Claude Code session): evidence included. */
export function issuesMarkdown(
  videoId: string,
  issues: EditReviewIssue[],
): string {
  // Only what a change to the builder's rules puts right: a problem a new picture fixes is not for whoever fixes rules.
  const open = issues.filter((i) => i.status === "open" && !i.picture);
  if (open.length === 0)
    return `# Lỗi cần sửa luật bộ dựng — video ${videoId}\n\nKhông có lỗi nào đang mở.\n`;
  const lines = [
    `# Lỗi cần sửa luật bộ dựng — video ${videoId}`,
    "",
    `${open.length} lỗi đang mở (ảnh không sai: bản dựng đặt hoặc giữ chưa đúng). Mỗi lỗi: cái AI thấy, cái đã thử, các luật của bộ dựng đã đụng vào shot đó (nơi cần xem), và khung hình lúc đó.`,
    "",
  ];
  open.forEach((issue, i) => {
    const where =
      issue.sceneIndex !== undefined
        ? `Cảnh ${issue.sceneIndex}${issue.shotOrder !== undefined ? ` · shot ${issue.shotOrder}` : ""}`
        : "Cả video";
    lines.push(
      `## ${i + 1}. ${where} — ${KIND_WORDS[issue.kind]}${issue.occurrences > 1 ? ` (gặp ${issue.occurrences} lần)` : ""}`,
    );
    lines.push(`- Lỗi: ${issue.problem}`);
    lines.push(`- Đã thử: ${issue.tried}`);
    if (issue.rules.length)
      lines.push(
        `- Luật của bộ dựng đã đụng vào shot này: ${issue.rules.join(", ")}`,
      );
    if (issue.framePath) lines.push(`- Khung hình: ${issue.framePath}`);
    lines.push("");
  });
  return lines.join("\n");
}

/** The prefix of a picture fault the builder found itself (owner "asset"/"image-prompt"), raised after each build. */
export const BUILD_PICTURE_PREFIX = "unfixed|build|";

/**
 * The picture faults the builder found are those of the LATEST build: the open ones this build did not raise again are
 * done (the picture was made again, or the fault is gone). Returns how many closed.
 */
export function resolveBuildPictureIssuesExcept(videoId: string, keep: string[]): number {
  const rows = getDb()
    .prepare("SELECT key FROM review_issues WHERE video_id = ? AND status = 'open' AND key LIKE ?")
    .all(videoId, `${BUILD_PICTURE_PREFIX}%`) as { key: string }[];
  const keepSet = new Set(keep);
  return resolveByKeys(
    videoId,
    rows.map((r) => r.key).filter((key) => !keepSet.has(key)),
  );
}
