import type { AiTaskDefinition } from "../services/ai/task.js";
import { assetsModule } from "./assets/index.js";
import { capcutTemplatesModule } from "./capcut-templates/index.js";
import { codeVideoModule } from "./code-video/index.js";
import { editPlanModule } from "./edit-plan/index.js";
import { imageToolsModule } from "./image-tools/index.js";
import { renderModule } from "./render/index.js";
import { retentionModule } from "./retention/index.js";
import { scriptModule } from "./script/index.js";
import { threadsVideoModule } from "./threads-video/index.js";
import { trainingModule } from "./training/index.js";
import { voiceoverModule } from "./voiceover/index.js";
import type { FeatureModule, StepModule } from "./types.js";

/** Every Video Studio step, in pipeline order. */
export const stepModules: StepModule[] = [scriptModule, assetsModule, editPlanModule, renderModule];

/** Features outside the pipeline, each with its own API and AI tasks. */
export const featureModules: FeatureModule[] = [trainingModule, voiceoverModule, imageToolsModule, threadsVideoModule, retentionModule, capcutTemplatesModule, codeVideoModule];

/** All AI tasks: steps in pipeline order, then features. */
export function allAiTasks(): AiTaskDefinition[] {
  return [...stepModules, ...featureModules].flatMap((module) => module.tasks);
}

export function findAiTask(key: string): AiTaskDefinition | undefined {
  return allAiTasks().find((task) => task.key === key);
}
