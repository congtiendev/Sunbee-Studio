import { getSettings } from "../../settings-store.js";
import { logger } from "../logger.js";
import { resolvePrompt } from "./prompts.js";
import { createDesktopQueueProvider } from "./providers/desktop-queue.js";
import { createProvider, type LlmProvider, type ProviderKey } from "./providers/index.js";
import { createMixedProvider } from "./providers/mixed.js";
import type { AiSource, LocalizedText } from "../../../shared/types.js";

/**
 * An editable prompt fragment of a task. Overrides are stored per
 * `taskKey` + `slot.key`, so a task can expose several independent parts
 * (e.g. the base instructions and an extra hint used only with frames).
 */
export interface PromptSlot {
  key: string;
  label: LocalizedText;
  description?: LocalizedText;
  default: string;
}

export interface AiTaskDefinition {
  /** Stable id, e.g. `script.analyze`. Never rename: prompt overrides key on it. */
  key: string;
  /** The Video Studio step module that owns the task (`script`, `assets`, ...). */
  module: string;
  /**
   * Where in the step the task runs (e.g. the script source "upload"), so
   * Settings → Prompts can file it under the matching tab. Omitted: one tab per task.
   */
  group?: string;
  label: LocalizedText;
  description: LocalizedText;
  prompts: PromptSlot[];
}

export interface TaskContext {
  userId: string;
  keys: { openai?: string; anthropic?: string };
  /**
   * Who answers the AI calls: "api" = the vendors' APIs with the keys above (costs credit); "desktop" = Claude Desktop /
   * Claude Code through the MCP queue (`providers/desktop-queue.ts`; no API call, no credit); "mixed" = Opus-set tasks to
   * the queue, the rest to the API (`providers/mixed.ts`).
   */
  aiSource: AiSource;
}

export interface AiTask<I, O> extends AiTaskDefinition {
  run(input: I, ctx: TaskContext): Promise<O>;
}

export function defineTask<I, O>(task: AiTask<I, O>): AiTask<I, O> {
  return task;
}

export class MissingApiKeyError extends Error {
  constructor(provider: ProviderKey) {
    super(
      provider === "claude"
        ? "Chưa thiết lập Anthropic API key. Vào Settings để nhập key trước."
        : "Chưa thiết lập OpenAI API key. Vào Settings để nhập key trước.",
    );
    this.name = "MissingApiKeyError";
  }
}

/** Off by default: the API costs credit, so it runs only when the person switches it on in Settings. */
export const DEFAULT_AI_SOURCE: AiSource = "desktop";

export function taskContextFor(userId: string): TaskContext {
  const settings = getSettings(userId);
  return {
    userId,
    keys: { openai: settings.openaiApiKey, anthropic: settings.anthropicApiKey },
    aiSource: settings.aiSource ?? DEFAULT_AI_SOURCE,
  };
}

export function hasProviderKey(ctx: TaskContext, provider: ProviderKey): boolean {
  if (ctx.aiSource === "desktop" || ctx.aiSource === "mixed") return true;
  return Boolean(provider === "claude" ? ctx.keys.anthropic : ctx.keys.openai);
}

/** The requested provider when its key is set, else whichever has a key (Claude first), else null. */
export function firstAvailableProvider(
  ctx: TaskContext,
  preferred?: ProviderKey,
): ProviderKey | null {
  if (preferred && hasProviderKey(ctx, preferred)) return preferred;
  if (hasProviderKey(ctx, "claude")) return "claude";
  if (hasProviderKey(ctx, "openai")) return "openai";
  return null;
}

/** Thrown instead of calling an AI when `SUNBEE_AI_OFFLINE` is set (a regression run must cost nothing). */
export class AiOfflineError extends Error {
  constructor() {
    super("AI tắt (SUNBEE_AI_OFFLINE): chỉ dùng kết quả đã lưu.");
  }
}

export function providerFor(ctx: TaskContext, provider: ProviderKey): LlmProvider {
  // A regression run (scripts/layout-regress.ts) builds from cached answers only: a miss is a failure the step falls
  // back from, never a paid call or a queued request.
  if (process.env.SUNBEE_AI_OFFLINE === "1") throw new AiOfflineError();
  const apiKey = provider === "claude" ? ctx.keys.anthropic : ctx.keys.openai;
  if (ctx.aiSource === "desktop") return createDesktopQueueProvider(ctx.userId, provider);
  if (ctx.aiSource === "mixed") return createMixedProvider(ctx.userId, provider, apiKey);
  if (!apiKey) throw new MissingApiKeyError(provider);
  return createProvider(provider, apiKey);
}

/** The effective text of one prompt slot: user override, then global override, then default. */
export function promptOf(
  ctx: TaskContext,
  task: AiTaskDefinition,
  slotKey: string,
): string {
  const slot = task.prompts.find((p) => p.key === slotKey);
  if (!slot) throw new Error(`Unknown prompt slot ${task.key}.${slotKey}`);
  return resolvePrompt(ctx.userId, task.key, slot.key, slot.default);
}

export async function runTask<I, O>(
  task: AiTask<I, O>,
  input: I,
  ctx: TaskContext,
): Promise<O> {
  const startedAt = Date.now();
  try {
    return await task.run(input, ctx);
  } catch (err) {
    logger.warn("ai task failed", {
      task: task.key,
      userId: ctx.userId,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  } finally {
    logger.info("ai task", {
      task: task.key,
      userId: ctx.userId,
      durationMs: Date.now() - startedAt,
    });
  }
}
