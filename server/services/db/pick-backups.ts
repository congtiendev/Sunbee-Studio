import Database from "better-sqlite3";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { PickBackupInfo } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { getDb } from "./client.js";

/**
 * Backups of which picture is picked for each required asset (`scene_resources`), so a wrong import or re-plan can be
 * undone from the app (user 23/11/2026: "khôi phục từ bản sao lưu… tối đa 3 bản, tự động xóa tránh phình bộ nhớ").
 *
 * Two kinds are listed, newest first, at most `KEEP` in all:
 *  - "picks": made by the app — only the picks (a few hundred KB), in `data/backups/`; the app keeps the newest
 *    `KEEP` of them and deletes older ones by itself;
 *  - "full": whole-database copies older sessions left beside the database (`sunbee.before-*.db`, ~600 MB each —
 *    23 GB for 38 of them). They are only read, and removed on request ("dọn dẹp"), never silently.
 */

export const KEEP_BACKUPS = 3;

/** A backup file: `name` is the only thing a client may name — it is looked up in the listing, never used as a path. */
export type PickBackupFile = PickBackupInfo;

const backupsDir = () => join(dataDir(), "backups");
const LEGACY = /^sunbee\.before-.+\.db$/;
const PICKS = /^picks-(\d+)-([\w-]*)\.db$/;

function describe(
  dir: string,
  name: string,
  kind: PickBackupFile["kind"],
): PickBackupFile | null {
  try {
    const stat = statSync(join(dir, name));
    return {
      name,
      kind,
      createdAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
      label: kind === "picks" ? (PICKS.exec(name)?.[2] ?? "") : "",
    };
  } catch {
    return null;
  }
}

function allBackups(): PickBackupFile[] {
  const out: PickBackupFile[] = [];
  if (existsSync(backupsDir()))
    for (const name of readdirSync(backupsDir()))
      if (PICKS.test(name)) {
        const file = describe(backupsDir(), name, "picks");
        if (file) out.push(file);
      }
  if (existsSync(dataDir()))
    for (const name of readdirSync(dataDir()))
      if (LEGACY.test(name)) {
        const file = describe(dataDir(), name, "full");
        if (file) out.push(file);
      }
  return out.sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name),
  );
}

/** The backups the user can restore from: the newest `KEEP` of both kinds. */
export function listPickBackups(): PickBackupFile[] {
  return allBackups().slice(0, KEEP_BACKUPS);
}

/** The full copies beyond the newest `KEEP` backups: what "dọn dẹp" would delete. */
export function olderFullBackups(): { count: number; sizeBytes: number } {
  const keep = new Set(listPickBackups().map((b) => b.name));
  const old = allBackups().filter(
    (b) => b.kind === "full" && !keep.has(b.name),
  );
  return {
    count: old.length,
    sizeBytes: old.reduce((sum, b) => sum + b.sizeBytes, 0),
  };
}

/** Deletes the full copies beyond the newest `KEEP` backups (and their -wal/-shm). Returns what was freed. */
export function cleanOlderFullBackups(): {
  deleted: number;
  freedBytes: number;
} {
  const keep = new Set(listPickBackups().map((b) => b.name));
  let deleted = 0;
  let freedBytes = 0;
  for (const b of allBackups().filter(
    (x) => x.kind === "full" && !keep.has(x.name),
  )) {
    for (const suffix of ["", "-wal", "-shm"]) {
      const file = join(dataDir(), b.name + suffix);
      try {
        const size = statSync(file).size;
        rmSync(file, { force: true });
        if (suffix === "") deleted += 1;
        freedBytes += size;
      } catch {
        // Not there (no -wal/-shm beside it).
      }
    }
  }
  return { deleted, freedBytes };
}

/** Keeps the newest `KEEP` backups the app made; older ones go. */
function pruneOwnBackups(): void {
  const own = allBackups().filter((b) => b.kind === "picks");
  for (const b of own.slice(KEEP_BACKUPS))
    rmSync(join(backupsDir(), b.name), { force: true });
}

/** Makes a backup of every pick now (`label`: what it is made before). Returns its listing entry. */
export function createPickBackup(label: string): PickBackupFile {
  const dir = backupsDir();
  mkdirSync(dir, { recursive: true });
  const safe = label.replace(/[^\w-]/g, "").slice(0, 24) || "manual";
  const name = `picks-${Date.now()}-${safe}.db`;
  const backup = new Database(join(dir, name));
  try {
    backup.exec(`CREATE TABLE scene_resources (
      id TEXT PRIMARY KEY, user_id TEXT, video_id TEXT NOT NULL, asset_id TEXT NOT NULL,
      asset_description TEXT, source_key TEXT, candidate_json TEXT NOT NULL, created_at TEXT
    )`);
    const rows = getDb()
      .prepare(
        "SELECT id, user_id, video_id, asset_id, asset_description, source_key, candidate_json, created_at FROM scene_resources",
      )
      .all() as Record<string, string | null>[];
    const insert = backup.prepare(
      "INSERT INTO scene_resources (id, user_id, video_id, asset_id, asset_description, source_key, candidate_json, created_at) VALUES (@id, @user_id, @video_id, @asset_id, @asset_description, @source_key, @candidate_json, @created_at)",
    );
    backup.transaction(() => {
      for (const row of rows) insert.run(row);
    })();
  } finally {
    backup.close();
  }
  pruneOwnBackups();
  return describe(dir, name, "picks")!;
}

/** A backup made within the last `maxAgeMs` is enough: one per working session, not one per click. */
export function ensureRecentPickBackup(
  label: string,
  maxAgeMs = 30 * 60 * 1000,
): void {
  const newest = allBackups().find((b) => b.kind === "picks");
  if (newest && Date.now() - new Date(newest.createdAt).getTime() < maxAgeMs)
    return;
  createPickBackup(label);
}

export interface BackedUpPick {
  assetId: string;
  assetDescription: string;
  sourceKey: string;
  candidateJson: string;
}

/** The picks of one video as a listed backup holds them (read only). Null when the backup is not one of the listed. */
export function readBackupPicks(
  name: string,
  videoId: string,
): BackedUpPick[] | null {
  const file = listPickBackups().find((b) => b.name === name);
  if (!file) return null;
  const path = join(
    file.kind === "picks" ? backupsDir() : dataDir(),
    file.name,
  );
  const backup = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const rows = backup
      .prepare(
        "SELECT asset_id, asset_description, source_key, candidate_json FROM scene_resources WHERE video_id = ?",
      )
      .all(videoId) as {
      asset_id: string;
      asset_description: string | null;
      source_key: string | null;
      candidate_json: string;
    }[];
    return rows.map((r) => ({
      assetId: r.asset_id,
      assetDescription: r.asset_description ?? "",
      sourceKey: r.source_key ?? "library",
      candidateJson: r.candidate_json,
    }));
  } finally {
    backup.close();
  }
}
