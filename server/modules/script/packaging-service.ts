import type { ScriptPackageRequest, VideoPackaging } from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";
import { hasProviderKey, MissingApiKeyError, runTask, taskContextFor } from "../../services/ai/task.js";
import type { Caller } from "../../services/skills/skills.js";
import { loadScriptContext, videoGenreWordsFor } from "./context-loader.js";
import { getScriptAnalysisById } from "./repo.js";
import { packageScriptTask } from "./tasks/package.js";

/**
 * "Đóng gói" (step 1): titles + thumbnail briefs of a video's script, one saved per video (migration 71) — a re-run
 * replaces it.
 */

interface Row {
  video_id: string;
  version_id: string;
  result_json: string;
  created_at: string;
}

/** The video's latest packaging, or null. The caller checked access to the video. */
export function getPackaging(videoId: string): VideoPackaging | null {
  const row = getDb().prepare("SELECT * FROM video_packaging WHERE video_id = ?").get(videoId) as Row | undefined;
  if (!row) return null;
  return {
    ...(JSON.parse(row.result_json) as Omit<VideoPackaging, "videoId" | "versionId" | "createdAt">),
    videoId: row.video_id,
    versionId: row.version_id,
    createdAt: row.created_at,
  };
}

/** Reads the version's whole script and packages it; saves and returns the result. */
export async function packageVideo(caller: Caller, req: ScriptPackageRequest): Promise<VideoPackaging> {
  const version = getScriptAnalysisById(caller.id, caller.role === "admin", req.versionId);
  if (!version || (version.videoId && version.videoId !== req.videoId)) throw new Error("Không tìm thấy phiên bản kịch bản này.");
  const scriptText = version.scriptText.trim();
  if (!scriptText) throw new Error("Phiên bản này chưa có kịch bản để đóng gói.");
  const provider = req.provider ?? "claude";
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, provider)) throw new MissingApiKeyError(provider);

  // Only the script skill's style and instructions: no sample scripts, examples or documents (not writing a script).
  const { skill } = loadScriptContext(caller, { skillId: version.styleTemplateId, videoId: req.videoId, genreType: "script" });
  const result = await runTask(
    packageScriptTask,
    {
      scriptText,
      videoGenre: videoGenreWordsFor(caller, req.videoId),
      context: skill ? { skill } : {},
      language: version.language ?? "vi",
      provider,
    },
    ctx,
  );
  const createdAt = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO video_packaging (video_id, version_id, result_json, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(video_id) DO UPDATE SET version_id = excluded.version_id, result_json = excluded.result_json, created_at = excluded.created_at`,
    )
    .run(req.videoId, version.id, JSON.stringify(result), createdAt);
  return { ...result, videoId: req.videoId, versionId: version.id, createdAt };
}
