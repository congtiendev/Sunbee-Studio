import type { ScriptLiveSource } from "../../../shared/types.js";
import type { ContextInput } from "../../services/ai/context.js";
import { liveSources } from "../../services/live-writing.js";

/**
 * Tells the page what the AI is about to write from — the user's own words, then what the task added (the skill it
 * follows, the reference documents, the length asked for, the video's genre) — so the page lists real inputs.
 */
export function announceSources({
  own,
  extra = [],
  context,
  targetDurationSec,
  videoGenre,
}: {
  /** The idea or brief the user typed, or the titles of the documents they picked. */
  own: ScriptLiveSource;
  /** Other inputs of the source itself (the video a script is modelled on). */
  extra?: ScriptLiveSource[];
  context: ContextInput;
  targetDurationSec?: number;
  videoGenre?: string;
}): void {
  const sources: ScriptLiveSource[] = [own, ...extra];
  if (context.skill)
    sources.push({ kind: "skill", detail: context.skill.name });
  const documents = (context.documents ?? []).map((doc) => doc.title);
  if (documents.length)
    sources.push({ kind: "documents", detail: documents.join(" · ") });
  if (targetDurationSec)
    sources.push({
      kind: "length",
      detail: String(Math.round(targetDurationSec / 60)),
    });
  if (videoGenre) sources.push({ kind: "genre", detail: videoGenre });
  liveSources(sources);
}
