import { analyzeScriptTask } from "./analyze.js";
import { cleanCaptionsTask } from "./clean-captions.js";
import { describeFramesTask } from "./describe-frames.js";
import { describeCharactersTask } from "./describe-characters.js";
import { extractCharactersTask } from "./extract-characters.js";
import { extractNarrationTask } from "./extract-narration.js";
import { scriptFromDocumentTask } from "./from-document.js";
import { scriptFromIdeaTask } from "./from-idea.js";
import { scriptFromTemplateTask } from "./from-template.js";
import { verifyTranscriptTask } from "./verify-transcript.js";
import { planEditTask } from "./plan-edit.js";
import { planReuseTask } from "./plan-reuse.js";
import { planShotsTask } from "./plan-shots.js";

/** Every AI task of the script step, in pipeline order (drives Settings → Prompts). */
export const scriptTasks = [
  cleanCaptionsTask,
  verifyTranscriptTask,
  describeFramesTask,
  scriptFromDocumentTask,
  scriptFromIdeaTask,
  scriptFromTemplateTask,
  extractCharactersTask,
  describeCharactersTask,
  analyzeScriptTask,
  planReuseTask,
  planShotsTask,
  planEditTask,
  extractNarrationTask,
];

export {
  analyzeScriptTask,
  cleanCaptionsTask,
  describeFramesTask,
  extractCharactersTask,
  extractNarrationTask,
  planEditTask,
  scriptFromDocumentTask,
  scriptFromIdeaTask,
  scriptFromTemplateTask,
  verifyTranscriptTask,
};
