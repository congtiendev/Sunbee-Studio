import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod-mcp";
import { checkAgainstSchema, extractJson } from "../../services/ai/schema-check.js";
import { answerProblems, answerReview } from "../../services/ai/answer-checks.js";
import { claimNext, completeRow, failRow, getQueueRow, queueCounts, type ModelTier, type QueueRow } from "../../services/ai/queue-repo.js";
import { requireMcpUser } from "../context.js";

/**
 * The tools Claude Desktop uses to be Sunbee's AI (Settings → AI source = "desktop"). `sunbee_ai_next_task` hands over the
 * request exactly as the API call would have carried it (system prompt with the skill rules, text, pictures, schema);
 * `sunbee_ai_submit` takes the answer back, checks it against the schema and tells Claude what is wrong so it can fix it
 * there and then. The skill files are readable too, for looking something up — the task already carries what it needs.
 */

const SKILLS_DIR = () => resolve(process.cwd(), ".claude", "skills");
const MAX_WAIT_SECONDS = 50;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

function imageContent(dataUrl: string): Content | null {
  const match = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(dataUrl);
  return match ? { type: "image", mimeType: match[1]!, data: match[2]! } : null;
}

function describeTask(row: QueueRow): Content[] {
  const { request } = row;
  const structured = row.kind === "structured";
  const head = [
    `# Việc Sunbee #${row.id}`,
    request.note ? `Việc: ${request.note}` : null,
    `Kiểu: ${structured ? "trả về JSON đúng schema" : "trả về văn bản"}. (Sunbee đặt cho việc này model ${request.model}${request.effort ? `, mức suy nghĩ ${request.effort}` : ""}; làm kỹ ở mức đó.)`,
    "",
    "Hãy làm đúng như người được giao việc trong phần HƯỚNG DẪN dưới đây, dựa trên NỘI DUNG và ảnh đính kèm. Không thêm lời dẫn, không giải thích ngoài kết quả.",
    "Đọc HẾT phần HƯỚNG DẪN ở MỌI việc, kể cả khi vừa làm một việc cùng loại: hướng dẫn và luật có thể khác, và câu trả lời bị kiểm theo đúng từng điều trong đó.",
    structured
      ? "Khi xong gọi `sunbee_ai_submit` với `id` trên và `result` là JSON thuần (không rào ```), đúng schema ở cuối. Nếu tool báo sai dạng, sửa theo thông báo rồi nộp lại."
      : "Khi xong gọi `sunbee_ai_submit` với `id` trên và `result` là đúng văn bản kết quả.",
    "Nộp xong thì gọi lại `sunbee_ai_next_task` cho đến khi hàng đợi hết việc. Không làm được thì gọi `sunbee_ai_fail` kèm lý do (đừng bỏ lửng).",
    "",
    "## HƯỚNG DẪN (system)",
    request.system,
    "",
    "## NỘI DUNG",
  ].filter((line): line is string => line !== null);

  const out: Content[] = [{ type: "text", text: head.join("\n") }];
  const images = request.images ?? [];
  const pushImages = () => {
    images.forEach((url, i) => {
      const label = request.imageLabels?.[i];
      if (label) out.push({ type: "text", text: label });
      const image = imageContent(url);
      if (image) out.push(image);
    });
  };
  if (request.imagesFirst) pushImages();
  out.push({ type: "text", text: request.text });
  if (!request.imagesFirst) pushImages();
  if (structured && request.schema) {
    out.push({
      type: "text",
      text: `\n## SCHEMA của kết quả (${request.schemaName ?? "result"})\n${JSON.stringify(request.schema)}`,
    });
  }
  return out;
}

function skillFile(skill: string, file: string): string | null {
  if (!/^[\w-]+$/.test(skill)) return null;
  const root = resolve(SKILLS_DIR(), skill);
  const full = resolve(root, file);
  if (!(full + sep).startsWith(root + sep) && full !== root) return null;
  if (!/\.(md|txt)$/i.test(full) || !existsSync(full) || !statSync(full).isFile()) return null;
  return full;
}

export function registerAiQueueTools(server: McpServer) {
  server.registerTool(
    "sunbee_ai_queue_status",
    {
      title: "AI Queue Status",
      description: "How many AI requests from Sunbee are waiting for Claude Desktop (pending), being worked on (claimed), and done in the last 24 h.",
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async (ctx) => {
      const counts = queueCounts(requireMcpUser(ctx).id);
      return { content: [{ type: "text", text: JSON.stringify(counts) }], structuredContent: { ...counts } };
    },
  );

  server.registerTool(
    "sunbee_ai_next_task",
    {
      title: "Next Sunbee AI Task",
      description:
        "Take the next AI request Sunbee is waiting on (oldest first). The result carries the instructions (with Sunbee's skill rules), the content, any pictures and, for JSON tasks, the schema. Do the task, then call sunbee_ai_submit. Waits a little for a request to appear when the queue is empty; when it says the queue is empty, stop.",
      inputSchema: {
        wait_seconds: z.number().min(0).max(MAX_WAIT_SECONDS).default(20).describe("How long to wait for a request when none is waiting"),
        model: z
          .enum(["any", "opus", "sonnet"])
          .default("any")
          .describe("Take only requests Sunbee set to this model tier: opus = the strongest (script, scenes, edit plan), sonnet = everything else; any = the oldest request"),
        kinds: z
          .array(z.string())
          .optional()
          .describe("Take only requests of these kinds (their JSON schema names, e.g. speech_text, meme_picks); omitted = any kind"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ wait_seconds, model, kinds }, ctx) => {
      const user = requireMcpUser(ctx);
      const until = Date.now() + (wait_seconds ?? 20) * 1000;
      for (;;) {
        const row = claimNext(user.id, model && model !== "any" ? (model as ModelTier) : undefined, kinds);
        if (row) return { content: describeTask(row) };
        if (Date.now() >= until) break;
        await sleep(1000);
      }
      return { content: [{ type: "text", text: "Hàng đợi Sunbee trống — không còn việc. Dừng ở đây." }] };
    },
  );

  server.registerTool(
    "sunbee_ai_submit",
    {
      title: "Submit Sunbee AI Result",
      description:
        "Give Sunbee the answer to a task taken with sunbee_ai_next_task. For JSON tasks `result` must be the JSON text and is checked against the schema; a mismatch is reported back so you can fix and submit again.",
      inputSchema: {
        id: z.string().min(1).describe("The task id from sunbee_ai_next_task"),
        result: z.string().describe("The answer: plain text, or the JSON text for a JSON task"),
        model: z.string().optional().describe("The model that wrote the answer, e.g. claude-opus-5-5"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ id, result, model }, ctx) => {
      const user = requireMcpUser(ctx);
      const row = getQueueRow(id);
      if (!row || row.userId !== user.id) return { isError: true, content: [{ type: "text", text: "Không có việc này trong hàng đợi của bạn." }] };
      if (row.status === "done") return { isError: true, content: [{ type: "text", text: "Việc này đã có kết quả rồi." }] };
      if (row.status === "cancelled") {
        return { isError: true, content: [{ type: "text", text: "Việc này đã bị huỷ (Sunbee khởi động lại hoặc đã bỏ chờ). Gọi sunbee_ai_next_task để lấy việc khác." }] };
      }
      let answer = result;
      if (row.kind === "structured" && row.request.schema) {
        let value: unknown;
        try {
          value = extractJson(result);
        } catch (err) {
          return { isError: true, content: [{ type: "text", text: `Kết quả không phải JSON hợp lệ (${err instanceof Error ? err.message : String(err)}). Sửa rồi nộp lại.` }] };
        }
        const problem = checkAgainstSchema(value, row.request.schema);
        if (problem) return { isError: true, content: [{ type: "text", text: `Kết quả sai dạng: ${problem}. Sửa rồi nộp lại.` }] };
        // What it means, beyond the schema (every layer answered, …): refused here so it is fixed here.
        const problems = answerProblems(row.request.check, value);
        if (problems.length)
          return { isError: true, content: [{ type: "text", text: `Kết quả chưa nhận được: ${problems.join("; ")}. Đọc lại HƯỚNG DẪN của việc này, sửa rồi nộp lại.` }] };
        // A check that runs something (a scene in a browser): its pictures come back with the refusal.
        const review = await answerReview(row.request.check, value, id);
        if (review.problems.length) {
          const pictures = (review.images ?? []).flatMap((image): Content[] => [
            { type: "text", text: image.label },
            { type: "image", data: image.data, mimeType: image.mimeType },
          ]);
          return { isError: true, content: [{ type: "text", text: `Kết quả chưa nhận được: ${review.problems.join("; ")}. ${review.hint ?? "Sửa rồi nộp lại."}` }, ...pictures] };
        }
        answer = JSON.stringify(value);
      }
      const saved = completeRow(id, user.id, answer, model);
      return { content: [{ type: "text", text: saved ? "Đã nhận. Gọi sunbee_ai_next_task để lấy việc tiếp theo." : "Không lưu được (việc đã đổi trạng thái)." }] };
    },
  );

  server.registerTool(
    "sunbee_ai_fail",
    {
      title: "Fail Sunbee AI Task",
      description: "Tell Sunbee a task cannot be done (and why), instead of leaving it hanging.",
      inputSchema: {
        id: z.string().min(1).describe("The task id from sunbee_ai_next_task"),
        reason: z.string().min(1).describe("Why it cannot be done"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    ({ id, reason }, ctx) => {
      const user = requireMcpUser(ctx);
      const ok = failRow(id, user.id, reason);
      return { content: [{ type: "text", text: ok ? "Đã báo cho Sunbee." : "Không có việc đang mở với id này." }] };
    },
  );

  server.registerTool(
    "sunbee_list_skills",
    {
      title: "List Sunbee Skills",
      description: "List Sunbee's rule books (skills) and their files. Each AI task already carries the rules it needs; read these only to look something up.",
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    () => {
      const root = SKILLS_DIR();
      const skills = existsSync(root)
        ? readdirSync(root, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => ({
              skill: entry.name,
              files: readdirSync(join(root, entry.name)).filter((name) => /\.(md|txt)$/i.test(name)),
            }))
        : [];
      return { content: [{ type: "text", text: JSON.stringify(skills, null, 2) }], structuredContent: { skills } };
    },
  );

  server.registerTool(
    "sunbee_read_skill",
    {
      title: "Read Sunbee Skill File",
      description: "Read one file of a Sunbee skill whole (default rules.md, the short rulebook; SKILL.md is its index, notes.md the history), e.g. skill 'video-craft' (shared editing rules), 'audio-mix' (sound and voice), 'capcut-editing' (image videos only; file 'text.md' for its detail on words).",
      inputSchema: {
        skill: z.string().min(1).describe("Skill folder name, e.g. video-craft, audio-mix, capcut-editing, shot-design, image-assets"),
        file: z.string().default("rules.md").describe("File inside the skill folder"),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    ({ skill, file }) => {
      const path = skillFile(skill, file ?? "rules.md");
      if (!path) return { isError: true, content: [{ type: "text", text: "Không có file skill này (xem sunbee_list_skills)." }] };
      return { content: [{ type: "text", text: readFileSync(path, "utf8") }] };
    },
  );
}
