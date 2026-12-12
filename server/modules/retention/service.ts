import { randomUUID } from "node:crypto";
import type {
  RetentionDiagnosis,
  RetentionPoint,
  RetentionReport,
  RetentionReportSummary,
  RetentionScene,
  RetentionUploadRequest,
} from "../../../shared/retention.js";
import type { ScriptAnalysisRecord } from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";
import { getVideo } from "../../services/db/videos-repo.js";
import type { Caller } from "../../services/skills/skills.js";
import { loadSavedPlan } from "../edit-plan/saved-plans.js";
import { getScriptAnalysisById, listVersionsForVideo } from "../script/repo.js";
import { diagnoseRetention } from "./diagnose.js";
import { parseRetentionCsv, RetentionCsvError, toPoints } from "./parse.js";

/** Reports kept per video (migration 72); the caller checked access to the video. */

interface Row {
  id: string;
  video_id: string;
  file_name: string;
  duration_sec: number;
  points_json: string;
  report_json: string;
  created_at: string;
}

/** A CSV bigger than this is not a retention export (YouTube's is ~100 rows). */
const MAX_CSV_CHARS = 2_000_000;
/** The build's scene times are scaled to the report's length when they differ by more than this. */
const SCALE_TOLERANCE = 0.02;

/** The video's working analysis (as the edit builds from it), for the scenes' words. */
function workingVersion(caller: Caller, videoId: string): ScriptAnalysisRecord | null {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  const pointed = video?.scriptVersionId ? getScriptAnalysisById(caller.id, admin, video.scriptVersionId) : null;
  if (pointed?.kind === "analyzed") return pointed;
  return listVersionsForVideo(caller.id, admin, videoId).find((v) => v.kind === "analyzed" && v.scenes.length > 0) ?? null;
}

/** The last build's length and scenes (seconds), with each scene's words; null when never built. */
async function builtScenes(caller: Caller, videoId: string): Promise<{ durationSec: number; scenes: RetentionScene[] } | null> {
  const saved = await loadSavedPlan(videoId);
  if (!saved) return null;
  const words = new Map((workingVersion(caller, videoId)?.scenes ?? []).map((s) => [s.index, (s.narration ?? s.content ?? "").trim()]));
  const scenes = saved.plan.scenes.map((s) => ({
    sceneIndex: s.sceneIndex,
    startSec: s.startMs / 1000,
    durationSec: s.durationMs / 1000,
    narration: words.get(s.sceneIndex) ?? "",
  }));
  const durationSec = saved.plan.timeline.durationMs / 1000;
  return durationSec > 0 ? { durationSec, scenes } : null;
}

export async function planDurationSec(caller: Caller, videoId: string): Promise<number | null> {
  return (await builtScenes(caller, videoId))?.durationSec ?? null;
}

const toReport = (row: Row): RetentionReport => ({
  ...(JSON.parse(row.report_json) as Omit<RetentionReport, "id" | "videoId" | "fileName" | "durationSec" | "points" | "createdAt">),
  id: row.id,
  videoId: row.video_id,
  fileName: row.file_name,
  durationSec: row.duration_sec,
  points: JSON.parse(row.points_json) as RetentionPoint[],
  createdAt: row.created_at,
});

export function listReports(videoId: string): RetentionReportSummary[] {
  const rows = getDb()
    .prepare("SELECT id, file_name, created_at, report_json FROM retention_reports WHERE video_id = ? ORDER BY created_at DESC")
    .all(videoId) as Pick<Row, "id" | "file_name" | "created_at" | "report_json">[];
  return rows.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    createdAt: r.created_at,
    problem: (JSON.parse(r.report_json) as { diagnosis: RetentionDiagnosis }).diagnosis.problem,
  }));
}

export function getReport(videoId: string, id: string): RetentionReport | null {
  const row = getDb().prepare("SELECT * FROM retention_reports WHERE id = ? AND video_id = ?").get(id, videoId) as Row | undefined;
  return row ? toReport(row) : null;
}

export function deleteReport(videoId: string, id: string): boolean {
  return getDb().prepare("DELETE FROM retention_reports WHERE id = ? AND video_id = ?").run(id, videoId).changes > 0;
}

/** Reads the CSV, finds the video's length and scenes, diagnoses and saves. Throws `RetentionCsvError` on a bad file. */
export async function createReport(caller: Caller, req: RetentionUploadRequest): Promise<RetentionReport> {
  if (typeof req.csv !== "string" || !req.csv.trim()) throw new RetentionCsvError("Chưa có nội dung file CSV.");
  if (req.csv.length > MAX_CSV_CHARS) throw new RetentionCsvError("File quá lớn — file giữ chân của YouTube Studio chỉ khoảng 100 dòng.");
  const parsed = parseRetentionCsv(req.csv);
  const built = await builtScenes(caller, req.videoId);
  const typed = typeof req.durationSec === "number" && req.durationSec > 0 ? req.durationSec : null;

  let durationSec: number;
  let durationFrom: RetentionReport["durationFrom"];
  if (typed) {
    durationSec = typed;
    durationFrom = "user";
  } else if (parsed.unit === "sec") {
    durationSec = Math.max(...parsed.rows.map((r) => r.at));
    durationFrom = "csv";
  } else if (built) {
    durationSec = built.durationSec;
    durationFrom = "plan";
  } else {
    throw new RetentionCsvError("File chỉ có vị trí theo phần trăm và video chưa được dựng: nhập độ dài video (giây) rồi tải lại.");
  }
  if (!(durationSec > 0)) throw new RetentionCsvError("Không tính được độ dài video từ file.");
  if (parsed.unit === "sec" && Math.max(...parsed.rows.map((r) => r.at)) > durationSec * 1.05)
    throw new RetentionCsvError("Vị trí trong file vượt quá độ dài video đã nhập.");

  const points = toPoints(parsed, durationSec);
  let scenes = built?.scenes ?? [];
  let scenesScaled = false;
  if (built && Math.abs(durationSec / built.durationSec - 1) > SCALE_TOLERANCE) {
    const k = durationSec / built.durationSec;
    scenes = scenes.map((s) => ({ ...s, startSec: s.startSec * k, durationSec: s.durationSec * k }));
    scenesScaled = true;
  }
  scenes = scenes.map((s) => ({ ...s, startSec: Math.round(s.startSec * 100) / 100, durationSec: Math.round(s.durationSec * 100) / 100 }));
  const diagnosis = diagnoseRetention(points, durationSec, scenes);

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const fileName = (req.fileName || "retention.csv").slice(0, 200);
  const body = {
    durationFrom,
    ...(scenesScaled ? { scenesScaled } : {}),
    scenes,
    diagnosis,
    readNotes: parsed.notes,
  };
  getDb()
    .prepare(
      "INSERT INTO retention_reports (id, video_id, file_name, duration_sec, points_json, report_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(id, req.videoId, fileName, durationSec, JSON.stringify(points), JSON.stringify(body), createdAt);
  return { id, videoId: req.videoId, fileName, durationSec, points, createdAt, ...body };
}
