import { logger } from "../../logger.js";
import { cancelRow, enqueue, getQueueRow, type QueueRequest } from "../queue-repo.js";
import { checkAgainstSchema, extractJson } from "../schema-check.js";
import type {
  AiRequest,
  AiStructuredRequest,
  AiWebSearchResult,
  LlmProvider,
  ProviderKey,
} from "./types.js";

/** How long a task waits for Claude Desktop to pick its request up and answer. */
const WAIT_LIMIT_MS = 3 * 3_600_000;
const POLL_MS = 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * An `LlmProvider` that calls no API: each request goes to the queue (`queue-repo.ts`) and is answered by Claude Desktop
 * through the MCP tools. The request is the one the API call would have carried (same system prompt, same text and images,
 * same schema) — only who answers changes. Costs no API credit; uses the plan Claude Desktop is signed in with.
 */
export function createDesktopQueueProvider(userId: string, key: ProviderKey): LlmProvider {
  async function ask(kind: "text" | "structured", request: QueueRequest): Promise<string> {
    const id = enqueue(userId, kind, request);
    const startedAt = Date.now();
    logger.info("ai queue: waiting for Claude Desktop", { id, kind, note: request.note });
    try {
      for (;;) {
        const row = getQueueRow(id);
        if (!row) throw new Error("Yêu cầu AI đã biến mất khỏi hàng đợi.");
        if (row.status === "done") {
          logger.info("ai queue: answered", { id, modelUsed: row.modelUsed, waitedMs: Date.now() - startedAt });
          return row.resultText ?? "";
        }
        if (row.status === "failed") throw new Error(row.error || "Claude Desktop báo không làm được việc này.");
        if (row.status === "cancelled") throw new Error("Yêu cầu AI đã bị huỷ (máy chủ khởi động lại).");
        if (Date.now() - startedAt > WAIT_LIMIT_MS) {
          throw new Error(
            "Chờ Claude Desktop quá lâu (3 giờ). Mở Claude Desktop và bảo nó xử lý hàng đợi Sunbee, hoặc đổi Nguồn AI sang API trong Cài đặt.",
          );
        }
        await sleep(POLL_MS);
      }
    } catch (err) {
      cancelRow(id);
      throw err;
    }
  }

  const base = (req: AiRequest): QueueRequest => ({
    model: req.model,
    system: req.system,
    text: req.text,
    ...(req.effort ? { effort: req.effort } : {}),
    ...(req.images?.length ? { images: req.images } : {}),
    ...(req.imageLabels?.length ? { imageLabels: req.imageLabels } : {}),
    ...(req.imagesFirst ? { imagesFirst: true } : {}),
  });

  return {
    key,
    // Claude Desktop reads pictures; it searches the web with its own tools; it has no skill sandbox or image search.
    capabilities: { vision: true, webSearch: true, imageSearch: false, skills: false },

    generateText(req) {
      return ask("text", base(req));
    },

    async generateStructured<T>(req: AiStructuredRequest): Promise<T | null> {
      const text = await ask("structured", {
        ...base(req),
        schema: req.schema,
        schemaName: req.schemaName,
        ...(req.check ? { check: req.check } : {}),
      });
      // The submit tool already checked it; the same check again guards a row written some other way.
      const value = extractJson(text);
      const problem = checkAgainstSchema(value, req.schema);
      if (problem) throw new Error(`Câu trả lời của Claude Desktop sai dạng: ${problem}`);
      return value as T;
    },

    async webSearch(req): Promise<AiWebSearchResult> {
      const schema = {
        type: "object",
        required: ["text", "sources"],
        properties: {
          text: { type: "string" },
          sources: {
            type: "array",
            items: {
              type: "object",
              required: ["title", "url"],
              properties: { title: { type: "string" }, url: { type: "string" } },
            },
          },
        },
      };
      const text = await ask("structured", {
        ...base(req),
        system: `${req.system}\n\nDÙNG công cụ tìm kiếm web của bạn để trả lời; ghi đủ nguồn đã dùng (tiêu đề + đường dẫn) vào "sources".`,
        schema,
        schemaName: "web_search_answer",
        note: "tìm web",
      });
      const value = extractJson(text) as AiWebSearchResult;
      const problem = checkAgainstSchema(value, schema);
      if (problem) throw new Error(`Câu trả lời tìm web sai dạng: ${problem}`);
      return value;
    },
  };
}
