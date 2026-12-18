import type {
  ScriptCaptionRequest,
  VideoCaption,
  VideoCaptionsResponse,
} from "../../../shared/types.js";
import {
  hasProviderKey,
  MissingApiKeyError,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { getDb } from "../../services/db/client.js";
import { registerBusyCounter } from "../../services/busy.js";
import { logger } from "../../services/logger.js";
import { canAccessVideo, getVideo } from "../../services/db/videos-repo.js";
import type { Caller } from "../../services/skills/skills.js";
import { videoGenreWordsFor } from "./context-loader.js";
import { getScriptAnalysisById, listVersionsForVideo } from "./repo.js";
import { captionScriptTask } from "./tasks/caption.js";

/** "Caption + hashtag": the post text of a video, one saved per video (migration 91); a re-run replaces it. */

interface Row {
  video_id: string;
  version_id: string;
  result_json: string;
  created_at: string;
}

/** The video's latest caption, or null. The caller checked access to the video. */
export function getCaption(videoId: string): VideoCaption | null {
  const row = getDb()
    .prepare("SELECT * FROM video_captions WHERE video_id = ?")
    .get(videoId) as Row | undefined;
  if (!row) return null;
  return {
    ...(JSON.parse(row.result_json) as Pick<
      VideoCaption,
      "caption" | "hashtags"
    >),
    videoId: row.video_id,
    versionId: row.version_id,
    createdAt: row.created_at,
  };
}

/** Reads the video's script (the live version unless one is named) whole, writes its caption and hashtags; saves and returns them. */
export async function captionVideo(
  caller: Caller,
  req: ScriptCaptionRequest,
): Promise<VideoCaption> {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, req.videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  const wanted = req.versionId ?? video.scriptVersionId;
  const pointed = wanted
    ? getScriptAnalysisById(caller.id, admin, wanted)
    : null;
  const version = pointed?.scriptText.trim()
    ? pointed
    : listVersionsForVideo(caller.id, admin, req.videoId).find((v) =>
        v.scriptText.trim(),
      );
  if (!version) throw new Error("Video chưa có kịch bản để viết caption.");
  const provider = req.provider ?? "claude";
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, provider)) throw new MissingApiKeyError(provider);

  const result = await runTask(
    captionScriptTask,
    {
      scriptText: version.scriptText.trim(),
      videoGenre: videoGenreWordsFor(caller, req.videoId),
      language: version.language ?? "vi",
      provider,
    },
    ctx,
  );
  const createdAt = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO video_captions (video_id, version_id, result_json, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(video_id) DO UPDATE SET version_id = excluded.version_id, result_json = excluded.result_json, created_at = excluded.created_at`,
    )
    .run(req.videoId, version.id, JSON.stringify(result), createdAt);
  return { ...result, videoId: req.videoId, versionId: version.id, createdAt };
}

/** Videos whose caption is waiting or being written, in this process. */
const writing = new Set<string>();
/** A video whose last try failed (no script, no key…): not tried again for a while, so a page polling does not loop. */
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 10 * 60_000;
let chain: Promise<void> = Promise.resolve();
registerBusyCounter(() => writing.size);

/**
 * The saved captions of these videos (the ones the caller may open). A video with a script and no caption gets one
 * written in the background, one video after another; its id is in `pending` until it is saved.
 */
export function captionsFor(
  caller: Caller,
  videoIds: string[],
): VideoCaptionsResponse {
  const admin = caller.role === "admin";
  const captions: Record<string, VideoCaption> = {};
  const pending: string[] = [];
  for (const id of new Set(videoIds)) {
    if (!canAccessVideo(caller.id, admin, id)) continue;
    const saved = getCaption(id);
    if (saved) {
      captions[id] = saved;
      continue;
    }
    if (!writing.has(id)) {
      const failed = failedAt.get(id);
      if (failed !== undefined && Date.now() - failed < RETRY_AFTER_MS)
        continue;
      writing.add(id);
      chain = chain.then(async () => {
        try {
          await captionVideo(caller, { videoId: id });
          failedAt.delete(id);
        } catch (err) {
          failedAt.set(id, Date.now());
          logger.info("caption not written", {
            videoId: id,
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          writing.delete(id);
        }
      });
    }
    pending.push(id);
  }
  return { captions, pending };
}
