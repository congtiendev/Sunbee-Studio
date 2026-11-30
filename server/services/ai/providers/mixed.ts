import { tierOf } from "../queue-repo.js";
import { createDesktopQueueProvider } from "./desktop-queue.js";
import { createProvider } from "./index.js";
import type { LlmProvider, ProviderKey } from "./types.js";

/**
 * AI source "mixed": the heavy work (the model Sunbee sets to Opus — scripts, scenes, edit plan, picture review) goes to the
 * queue Claude Desktop / Claude Code answers, so it costs plan usage instead of credit; the lighter work (Sonnet) calls the
 * API directly — quick and cheap per token, and it skips the overhead of a chat agent reading each request.
 * Without an API key the light work goes to the queue too. Web search and image search need the API provider's tools, so
 * they use it when there is a key.
 */
export function createMixedProvider(userId: string, key: ProviderKey, apiKey: string | undefined): LlmProvider {
  const queue = createDesktopQueueProvider(userId, key);
  const api = apiKey ? createProvider(key, apiKey) : null;
  const pick = (model: string): LlmProvider => (!api || tierOf(model) === "opus" ? queue : api);

  return {
    key,
    capabilities: api?.capabilities ?? queue.capabilities,
    generateText: (req) => pick(req.model).generateText(req),
    generateStructured: (req) => pick(req.model).generateStructured(req),
    webSearch: (req) => (api ?? queue).webSearch(req),
    ...(api?.findImages ? { findImages: api.findImages.bind(api) } : {}),
    ...(api?.generateWithSkill ? { generateWithSkill: api.generateWithSkill.bind(api) } : {}),
  };
}
