import { randomUUID } from "node:crypto";
import type { PromptLessonSource, PromptLessonVersion } from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";

interface Row {
  id: string;
  lessons_json: string;
  summary: string;
  source_json: string;
  created_at: string;
  version: number;
}

const SELECT = `SELECT id, lessons_json, summary, source_json, created_at,
  ROW_NUMBER() OVER (ORDER BY created_at, rowid) AS version
  FROM prompt_lesson_versions WHERE user_id = ?`;

function toVersion(row: Row): PromptLessonVersion {
  return {
    id: row.id,
    version: row.version,
    lessons: JSON.parse(row.lessons_json) as string[],
    summary: row.summary,
    source: JSON.parse(row.source_json) as PromptLessonSource,
    createdAt: row.created_at,
  };
}

/** Every version of the user's image-prompt lessons, newest first. */
export function listPromptLessonVersions(userId: string): PromptLessonVersion[] {
  const rows = getDb()
    .prepare(`SELECT * FROM (${SELECT}) ORDER BY version DESC`)
    .all(userId) as Row[];
  return rows.map(toVersion);
}

/** The lessons the image-prompt writer follows now (empty before anything was learned). */
export function currentPromptLessons(userId: string): string[] {
  const row = getDb()
    .prepare(
      `SELECT lessons_json FROM prompt_lesson_versions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(userId) as { lessons_json: string } | undefined;
  return row ? (JSON.parse(row.lessons_json) as string[]) : [];
}

export function getPromptLessonVersion(
  userId: string,
  id: string,
): PromptLessonVersion | null {
  const row = getDb()
    .prepare(`SELECT * FROM (${SELECT}) WHERE id = ?`)
    .get(userId, id) as Row | undefined;
  return row ? toVersion(row) : null;
}

export function savePromptLessonVersion(
  userId: string,
  input: { lessons: string[]; summary: string; source: PromptLessonSource },
): PromptLessonVersion {
  const id = randomUUID();
  const lessons = input.lessons.map((l) => l.trim()).filter(Boolean);
  getDb()
    .prepare(
      `INSERT INTO prompt_lesson_versions (id, user_id, lessons_json, summary, source_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      JSON.stringify(lessons),
      input.summary.trim(),
      JSON.stringify(input.source),
      new Date().toISOString(),
    );
  return getPromptLessonVersion(userId, id)!;
}
