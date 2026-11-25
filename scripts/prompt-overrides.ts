// Read only: whether a task's prompt is overridden (by the user or globally) — an override wins over the default the
// code ships, so a rule changed in the default does nothing while an override exists.
//
//   npx tsx scripts/prompt-overrides.ts --task editPlan.reviewVideo [--user <id>]
import { findPromptOverride } from "../server/services/db/prompt-overrides-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const task = arg("task");
if (!task)
  throw new Error(
    "usage: prompt-overrides.ts --task <key> [--user <id>] [--slot system]",
  );
const slot = arg("slot") ?? "system";
const user = arg("user");
const mine = user ? findPromptOverride("user", user, task, slot) : null;
const global = findPromptOverride("global", "", task, slot);
console.log(
  `${task}/${slot}: user override ${mine ? `YES (${mine.content.length} chars)` : "no"} · global override ${global ? `YES (${global.content.length} chars)` : "no"}`,
);
