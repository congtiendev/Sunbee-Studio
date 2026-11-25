import { digestSourceTask } from "./digest-source.js";
import { learnPromptLessonTask } from "./learn-prompt-lesson.js";
import { trainEditingStyleTask } from "./train-editing-style.js";
import { trainGraphicsStyleTask } from "./train-graphics-style.js";
import { trainSkillTask } from "./train-skill.js";

/** Every AI task of AI training (drives its tab in Settings → Prompts). */
export const trainingTasks = [
  trainSkillTask,
  trainEditingStyleTask,
  trainGraphicsStyleTask,
  digestSourceTask,
  learnPromptLessonTask,
];

export {
  digestSourceTask,
  learnPromptLessonTask,
  trainEditingStyleTask,
  trainGraphicsStyleTask,
  trainSkillTask,
};
