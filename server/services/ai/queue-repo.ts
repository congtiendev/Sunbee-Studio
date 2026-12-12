import type { AnswerCheck } from "./answer-checks.js";
import { randomUUID } from "node:crypto";
import { getDb } from "../db/client.js";

/**
 * The AI calls waiting for Claude Desktop. With Settings → "AI source" on "desktop", `providerFor` hands tasks a provider
 * that puts each request here (instead of calling the API) and waits; the MCP tools (`server/mcp/tools/ai-queue.ts`) give
 * the request to Claude Desktop and take its answer back. The request is exactly what the API call would have carried.
 */

export type QueueKind = "text" | "structured";
export type QueueStatus = "pending" | "claimed" | "done" | "failed" | "cancelled";

export interface QueueRequest {
  /** What the API call would have used; Claude Desktop answers with whatever model the person picked there. */
  model: string;
  system: string;
  text: string;
  /** Data URLs. */
  images?: string[];
  imageLabels?: string[];
  imagesFirst?: boolean;
  /** The reasoning effort the API call would have used (low … max). */
  effort?: string;
  /** Present for kind "structured": the JSON schema the answer must follow. */
  schema?: Record<string, unknown>;
  schemaName?: string;
  /** Short note on what the task is, for the person watching Claude Desktop. */
  note?: string;
  /** A check of the answer's meaning, run at submit (`answer-checks.ts`). */
  check?: AnswerCheck;
}

export interface QueueRow {
  id: string;
  userId: string;
  kind: QueueKind;
  status: QueueStatus;
  request: QueueRequest;
  resultText: string | null;
  error: string | null;
  modelUsed: string | null;
  createdAt: string;
  claimedAt: string | null;
  doneAt: string | null;
}

interface RawRow {
  id: string;
  user_id: string;
  kind: QueueKind;
  status: QueueStatus;
  request_json: string;
  result_text: string | null;
  error: string | null;
  model_used: string | null;
  created_at: string;
  claimed_at: string | null;
  done_at: string | null;
}

/** Which worker should take a request: the strongest model Sunbee set for the task ("opus"), or everything else ("sonnet"). */
export type ModelTier = "opus" | "sonnet";

export function tierOf(model: string): ModelTier {
  return /opus/i.test(model) ? "opus" : "sonnet";
}

/**
 * A claimed request nobody answered within this long goes back to the queue (Claude Desktop closed, chat stopped). Long
 * enough for the longest answer: a world painted and tried on the painter took a worker 20–25 min, and at 15 min it went
 * back and a second worker painted it again.
 */
export const CLAIM_TIMEOUT_MS = 45 * 60_000;

function toRow(raw: RawRow): QueueRow {
  return {
    id: raw.id,
    userId: raw.user_id,
    kind: raw.kind,
    status: raw.status,
    request: JSON.parse(raw.request_json) as QueueRequest,
    resultText: raw.result_text,
    error: raw.error,
    modelUsed: raw.model_used,
    createdAt: raw.created_at,
    claimedAt: raw.claimed_at,
    doneAt: raw.done_at,
  };
}

export function enqueue(userId: string, kind: QueueKind, request: QueueRequest): string {
  const id = randomUUID();
  getDb()
    .prepare(
      "INSERT INTO ai_queue (id, user_id, kind, status, request_json, created_at, owner_pid) VALUES (?, ?, ?, 'pending', ?, ?, ?)",
    )
    .run(id, userId, kind, JSON.stringify(request), new Date().toISOString(), process.pid);
  return id;
}

export function getQueueRow(id: string): QueueRow | undefined {
  const raw = getDb().prepare("SELECT * FROM ai_queue WHERE id = ?").get(id) as RawRow | undefined;
  return raw ? toRow(raw) : undefined;
}

/** Requests claimed too long ago go back to "pending". */
function releaseStale(userId: string): void {
  const before = new Date(Date.now() - CLAIM_TIMEOUT_MS).toISOString();
  getDb()
    .prepare("UPDATE ai_queue SET status = 'pending', claimed_at = NULL WHERE user_id = ? AND status = 'claimed' AND claimed_at < ?")
    .run(userId, before);
}

/** The oldest waiting request of this user (of one model tier, when given), marked as claimed. */
/** Takes the oldest waiting request (of one tier, and of some kinds by their schema name, when given). */
export function claimNext(userId: string, tier?: ModelTier, kinds?: readonly string[]): QueueRow | undefined {
  releaseStale(userId);
  const db = getDb();
  return db.transaction(() => {
    const waiting = db
      .prepare("SELECT * FROM ai_queue WHERE user_id = ? AND status = 'pending' ORDER BY created_at")
      .all(userId) as RawRow[];
    const raw = waiting.find((row) => {
      const request = JSON.parse(row.request_json) as QueueRequest & { schemaName?: string };
      if (tier && tierOf(request.model) !== tier) return false;
      // A worker that answers only some kinds (one session for the Threads module, 1/12/2026).
      return !kinds?.length || kinds.includes(request.schemaName ?? "");
    });
    if (!raw) return undefined;
    db.prepare("UPDATE ai_queue SET status = 'claimed', claimed_at = ? WHERE id = ?").run(new Date().toISOString(), raw.id);
    return toRow({ ...raw, status: "claimed" });
  })();
}

export function completeRow(id: string, userId: string, resultText: string, modelUsed?: string): boolean {
  const info = getDb()
    .prepare(
      "UPDATE ai_queue SET status = 'done', result_text = ?, model_used = ?, done_at = ? WHERE id = ? AND user_id = ? AND status IN ('pending','claimed')",
    )
    .run(resultText, modelUsed ?? null, new Date().toISOString(), id, userId);
  return info.changes > 0;
}

export function failRow(id: string, userId: string, error: string): boolean {
  const info = getDb()
    .prepare(
      "UPDATE ai_queue SET status = 'failed', error = ?, done_at = ? WHERE id = ? AND user_id = ? AND status IN ('pending','claimed')",
    )
    .run(error, new Date().toISOString(), id, userId);
  return info.changes > 0;
}

export function cancelRow(id: string): void {
  getDb()
    .prepare("UPDATE ai_queue SET status = 'cancelled', done_at = ? WHERE id = ? AND status IN ('pending','claimed')")
    .run(new Date().toISOString(), id);
}

export interface QueueCounts {
  /** Waiting requests by the model tier Sunbee set for them (who should answer). */
  pendingByTier: Record<ModelTier, number>;
  pending: number;
  claimed: number;
  doneToday: number;
  /** How long the oldest request no worker has taken has waited, in seconds (0: none waits). Long: no worker is running. */
  oldestWaitingSeconds: number;
}

export function queueCounts(userId: string): QueueCounts {
  releaseStale(userId);
  const db = getDb();
  const count = (status: QueueStatus) =>
    (db.prepare("SELECT COUNT(*) AS n FROM ai_queue WHERE user_id = ? AND status = ?").get(userId, status) as { n: number }).n;
  const pendingByTier: Record<ModelTier, number> = { opus: 0, sonnet: 0 };
  for (const row of db.prepare("SELECT request_json FROM ai_queue WHERE user_id = ? AND status = 'pending'").all(userId) as { request_json: string }[]) {
    pendingByTier[tierOf((JSON.parse(row.request_json) as QueueRequest).model)]++;
  }
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const doneToday = (
    db.prepare("SELECT COUNT(*) AS n FROM ai_queue WHERE user_id = ? AND status = 'done' AND done_at > ?").get(userId, since) as {
      n: number;
    }
  ).n;
  const oldest = (
    db.prepare("SELECT MIN(created_at) AS t FROM ai_queue WHERE user_id = ? AND status = 'pending'").get(userId) as { t: string | null }
  ).t;
  const oldestWaitingSeconds = oldest ? Math.max(0, Math.round((Date.now() - Date.parse(oldest)) / 1000)) : 0;
  return { pending: count("pending"), pendingByTier, claimed: count("claimed"), doneToday, oldestWaitingSeconds };
}

/** The server restarted: nobody is waiting for the open requests any more. Old finished rows are dropped after a week. */
export function sweepQueueOnStart(): void {
  const db = getDb();
  const now = new Date().toISOString();
  // Only the requests whose waiting process is gone (V4 28/11/2026: the dev server restarting cancelled the pick-sounds and
  // review requests of a build running in another server on the same data — the video came out with neither).
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === "EPERM";
    }
  };
  const open = db.prepare("SELECT id, owner_pid FROM ai_queue WHERE status IN ('pending','claimed')").all() as { id: string; owner_pid: number | null }[];
  const cancel = db.prepare("UPDATE ai_queue SET status = 'cancelled', done_at = ? WHERE id = ?");
  for (const row of open) if (row.owner_pid === null || row.owner_pid === process.pid || !alive(row.owner_pid)) cancel.run(now, row.id);
  db.prepare("DELETE FROM ai_queue WHERE done_at IS NOT NULL AND done_at < ?").run(new Date(Date.now() - 7 * 86_400_000).toISOString());
}
