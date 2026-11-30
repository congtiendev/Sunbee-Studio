import { McpServer } from "@modelcontextprotocol/server";
import { registerAiQueueTools } from "./tools/ai-queue.js";
import { registerScriptTools } from "./tools/script.js";
import { registerTemplateTools } from "./tools/templates.js";

/** Sent to every client when it connects, so a new session knows the workflow without being told. */
const INSTRUCTIONS = [
  "Sunbee is an AI video production app. When its AI source is set to Claude Desktop, every AI step of Sunbee waits in a queue for you instead of calling the API.",
  "To work the queue: call sunbee_ai_next_task; do exactly the task it hands over (its instructions, content and pictures are complete — do not look for other skills first); give the answer with sunbee_ai_submit (JSON tasks: plain JSON that follows the schema; if it reports a problem, fix it and submit again); call sunbee_ai_fail with a reason when you cannot; repeat until the queue is empty.",
  "Sunbee sets one model per feature and puts it (and the reasoning effort) at the top of each task: Opus for writing scripts, breaking them into scenes and planning the edit, Sonnet for everything else. Do each task as carefully as that model/effort calls for. If you can run several workers, give each `model: \"opus\"` or `model: \"sonnet\"` on sunbee_ai_next_task so it takes only its own tier.",
  "Answer only what the task asks for — no preface or commentary. Use sunbee_list_skills / sunbee_read_skill only to look a detail up.",
  "Start working the queue when the person asks you to handle Sunbee's queue or Sunbee's waiting AI work.",
].join("\n");

export function createServer(): McpServer {
  const server = new McpServer({ name: "sunbee-editor", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  registerScriptTools(server);
  registerTemplateTools(server);
  registerAiQueueTools(server);
  return server;
}
