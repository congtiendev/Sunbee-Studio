import type { ScriptFromIdeaRequest } from "../../../../shared/types.js";
import {
  MissingApiKeyError,
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../../services/ai/task.js";
import type { Caller } from "../../../services/skills/skills.js";
import { loadScriptContext, videoGenreWordsFor, visualStyleFor } from "../context-loader.js";
import { announceSources } from "../live-sources.js";
import { writeLongEnough } from "../spoken-length.js";
import { scriptFromIdeaTask } from "../tasks/from-idea.js";

/**
 * Script source "idea": the AI writes a full script from a short idea alone
 * — no reference documents, following the chosen skill if any.
 */
export async function writeScriptFromIdea(
  caller: Caller,
  req: ScriptFromIdeaRequest,
): Promise<{ scriptText: string }> {
  const provider = req.provider ?? "claude";
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, provider)) throw new MissingApiKeyError(provider);

  const idea = req.idea?.trim();
  if (!idea) throw new Error("Vui lòng nhập ý tưởng.");

  const context = loadScriptContext(caller, {
    skillId: req.styleTemplateId,
    videoId: req.videoId,
    genreType: "script",
    writing: true,
  });

  const videoGenre = videoGenreWordsFor(caller, req.videoId);
  announceSources({
    own: { kind: "idea", detail: idea },
    context,
    targetDurationSec: req.targetDurationSec,
    videoGenre,
  });

  const scriptText = await writeLongEnough(req.targetDurationSec, (lengthNote) =>
    runTask(
      scriptFromIdeaTask,
      {
        idea,
        targetDurationSec: req.targetDurationSec,
        language: req.language ?? "vi",
        provider,
        model: req.model,
        effort: req.effort,
        context,
        videoGenre,
        visualStyle: visualStyleFor(caller, req.videoId),
        ...(lengthNote ? { lengthNote } : {}),
      },
      ctx,
    ),
  );
  return { scriptText };
}
