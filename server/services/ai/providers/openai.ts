import OpenAI from "openai";
import { liveSink } from "../../live-writing.js";
import type {
  AiRequest,
  AiStructuredRequest,
  AiWebSearchResult,
  LlmProvider,
  WebSearchSource,
} from "./types.js";

// gpt-4.1 isn't a reasoning model and rejects reasoning_effort outright, so
// only the gpt-5.6-* family gets it sent.
const REASONING_MODEL_PREFIX = "gpt-5.6-";

type OpenAiEffort = "low" | "medium" | "high";

function toOpenAiEffort(effort: AiRequest["effort"]): OpenAiEffort {
  if (effort === "xhigh" || effort === "max") return "high";
  return effort ?? "medium";
}

function buildUserContent(req: AiRequest) {
  const images = req.images ?? [];
  if (images.length === 0) return req.text;
  const textPart = { type: "text" as const, text: req.text };
  const imageParts = images.map((url) => ({
    type: "image_url" as const,
    image_url: { url, detail: "high" as const },
  }));
  return req.imagesFirst ? [...imageParts, textPart] : [textPart, ...imageParts];
}

/** Never hand back a cut-off result (e.g. a long script truncated by the output limit). */
function assertComplete(finishReason: string | null | undefined): void {
  if (finishReason === "length") {
    throw new Error(
      "OpenAI dừng giữa chừng vì kết quả dài hơn giới hạn đầu ra của model, nên kết quả bị bỏ để không lưu nội dung bị cắt cụt. Hãy thử model khác hoặc nội dung ngắn hơn.",
    );
  }
  if (finishReason === "content_filter") {
    throw new Error("OpenAI từ chối xử lý nội dung này.");
  }
}

export function createOpenAiProvider(apiKey: string): LlmProvider {
  const client = new OpenAI({ apiKey });

  return {
    key: "openai",
    capabilities: { vision: true, webSearch: true, imageSearch: false, skills: false },

    async generateText(req) {
      const params = {
        model: req.model,
        ...(req.model.startsWith(REASONING_MODEL_PREFIX)
          ? { reasoning_effort: toOpenAiEffort(req.effort) }
          : {}),
        messages: [
          { role: "system" as const, content: req.system },
          { role: "user" as const, content: buildUserContent(req) },
        ],
      };
      // A page watching this call (a script being written) gets the text as it arrives.
      const sink = liveSink();
      if (sink) {
        sink.begin();
        const stream = await client.chat.completions.create({
          ...params,
          stream: true,
        });
        let text = "";
        let finish: string | null | undefined;
        for await (const chunk of stream) {
          const choice = chunk.choices[0];
          const delta = choice?.delta?.content;
          if (delta) {
            text += delta;
            sink.push(delta);
          }
          if (choice?.finish_reason) finish = choice.finish_reason;
        }
        assertComplete(finish);
        return text.trim();
      }
      const response = await client.chat.completions.create(params);
      assertComplete(response.choices[0]?.finish_reason);
      return response.choices[0]?.message?.content?.trim() ?? "";
    },

    async generateStructured<T>(req: AiStructuredRequest): Promise<T | null> {
      const params = {
        model: req.model,
        ...(req.model.startsWith(REASONING_MODEL_PREFIX)
          ? { reasoning_effort: toOpenAiEffort(req.effort) }
          : {}),
        messages: [
          { role: "system" as const, content: req.system },
          { role: "user" as const, content: buildUserContent(req) },
        ],
        response_format: {
          type: "json_schema" as const,
          json_schema: { name: req.schemaName, schema: req.schema, strict: true },
        },
      };
      // A page watching this call (scenes being made) gets the JSON as it arrives.
      const sink = liveSink();
      if (sink) {
        sink.begin();
        const stream = await client.chat.completions.create({ ...params, stream: true });
        let raw = "";
        let finish: string | null | undefined;
        for await (const chunk of stream) {
          const choice = chunk.choices[0];
          const delta = choice?.delta?.content;
          if (delta) {
            raw += delta;
            sink.push(delta);
          }
          if (choice?.finish_reason) finish = choice.finish_reason;
        }
        assertComplete(finish);
        return raw ? (JSON.parse(raw) as T) : null;
      }
      const response = await client.chat.completions.create(params);
      assertComplete(response.choices[0]?.finish_reason);
      const raw = response.choices[0]?.message?.content;
      return raw ? (JSON.parse(raw) as T) : null;
    },

    async webSearch(req): Promise<AiWebSearchResult> {
      const response = await client.responses.create({
        model: req.model,
        instructions: req.system,
        input: req.text,
        tools: [{ type: "web_search" }],
      });

      const sources: WebSearchSource[] = [];
      for (const item of response.output) {
        if (item.type !== "message") continue;
        for (const part of item.content) {
          if (part.type !== "output_text") continue;
          for (const annotation of part.annotations) {
            if (annotation.type === "url_citation") {
              sources.push({ title: annotation.title, url: annotation.url });
            }
          }
        }
      }
      return { text: response.output_text.trim(), sources: dedupeSources(sources) };
    },
  };
}

export function dedupeSources(sources: WebSearchSource[]): WebSearchSource[] {
  const seen = new Set<string>();
  return sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
}
