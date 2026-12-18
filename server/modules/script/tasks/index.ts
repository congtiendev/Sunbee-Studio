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
import { pickSettingDetailsTask } from "./pick-setting-details.js";
import { planAmbienceTask } from "./plan-ambience.js";
import { captionScriptTask } from "./caption.js";
import { packageScriptTask } from "./package.js";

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
  pickSettingDetailsTask,
  planShotsTask,
  planAmbienceTask,
  planEditTask,
  extractNarrationTask,
  packageScriptTask,
  captionScriptTask,
];

export {
  analyzeScriptTask,
  captionScriptTask,
  cleanCaptionsTask,
  describeFramesTask,
  extractCharactersTask,
  extractNarrationTask,
  packageScriptTask,
  planEditTask,
  scriptFromDocumentTask,
  scriptFromIdeaTask,
  scriptFromTemplateTask,
  verifyTranscriptTask,
};
