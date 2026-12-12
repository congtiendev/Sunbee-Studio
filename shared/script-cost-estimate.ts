export type AnalyzeProvider = "openai" | "claude";

export interface AnalyzeModel {
  id: string;
  label: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
}

// Approximate list pricing per provider's pricing page; re-check there if this
// drifts (GPT-5.6 Luna/Terra promotional pricing in particular may change).
export const ANALYZE_MODELS: Record<AnalyzeProvider, AnalyzeModel[]> = {
  openai: [
    {
      id: "gpt-4.1",
      label: "GPT-4.1",
      inputPricePer1M: 2.0,
      outputPricePer1M: 8.0,
    },
    {
      id: "gpt-5.6-sol",
      label: "GPT-5.6 Sol",
      inputPricePer1M: 4.0,
      outputPricePer1M: 20.0,
    },
    {
      id: "gpt-5.6-terra",
      label: "GPT-5.6 Terra",
      inputPricePer1M: 2.0,
      outputPricePer1M: 12.0,
    },
    {
      id: "gpt-5.6-luna",
      label: "GPT-5.6 Luna",
      inputPricePer1M: 0.2,
      outputPricePer1M: 1.2,
    },
  ],
  claude: [
    {
      id: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      inputPricePer1M: 2.0,
      outputPricePer1M: 10.0,
    },
    {
      id: "claude-opus-5-5",
      label: "Claude Opus 5.5",
      inputPricePer1M: 4.0,
      outputPricePer1M: 20.0,
    },
    {
      id: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      inputPricePer1M: 0.1,
      outputPricePer1M: 0.5,
    },
  ],
};

export const GPT_4_1_MODEL = ANALYZE_MODELS.openai[0]!.id;
export const CLAUDE_SONNET_MODEL = ANALYZE_MODELS.claude[0]!.id;

/**
 * How much spoken text a video of this length needs. Measured 20/11/2026 on the "Adam bựa" voice (9 scenes, 616
 * characters): 17.7 characters a second (~1,060 a minute) of pure speech. The target length is a MINIMUM ("set
 * 10 minutes: it must run over, never under"): the narration alone must last the target — the pauses at cuts and
 * the pictures held a moment longer are on top of it. Counted on what is READ ALOUD only, never the [..] picture
 * notes or the headings. (The old "180 words a minute" made a 10-minute target come out as 6.3 minutes of voice.)
 */
export const SPOKEN_CHARS_PER_SECOND = 17.7;
/** How far over the minimum a script may run before it is too long. */
export const SPOKEN_MAX_OVER = 1.2;
/**
 * A script this much over the maximum is still kept: writing it again costs a whole script, and a little too long is
 * trimmed in a minute. Too SHORT has no such room — "it must run over, never under".
 */
export const SPOKEN_OVER_TOLERANCE = 1.1;

/**
 * The window a script's narration must land in, for a target length: `min` (never under), `max` (the ask), `limit`
 * (the most that is still kept without writing again) and `aim` (what the AI is told to aim at). The AI counts
 * characters by feel and runs 10–30% over what it aims at (V4 26/11: asked for 1,100–1,300, wrote 1,346, 1,527,
 * 1,589), so it is told to aim at the minimum, not at the middle or the top of the window.
 */
export function spokenWindowFor(seconds: number) {
  const min = spokenCharsFor(seconds);
  const max = Math.round((min * SPOKEN_MAX_OVER) / 100) * 100;
  return { min, max, limit: Math.round(max * SPOKEN_OVER_TOLERANCE), aim: min };
}

/** The fewest characters of narration a video of this length needs, rounded up to a hundred. */
export function spokenCharsFor(seconds: number): number {
  return Math.ceil((seconds * SPOKEN_CHARS_PER_SECOND) / 100) * 100;
}

/** The narration of a script: what is read aloud — without the [..] picture notes and the headings. */
export function spokenCharsOf(scriptText: string): number {
  return scriptText
    .replace(/\[[^\]]*\]/g, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() && !/^\s*\*\*.*\*\*\s*$/.test(line))
    .join(" ").length;
}

/** The target-length line of a script-writing request: a minimum in seconds and in spoken characters. */
export function targetLengthLine(seconds: number): string {
  const { min, max, aim } = spokenWindowFor(seconds);
  const minutes = (seconds / 60).toFixed(1).replace(/\.0$/, "");
  return (
    `Thời lượng: TỐI THIỂU ${seconds} giây (${minutes} phút) — kịch bản phải dài HƠN hoặc BẰNG mức đó, không bao giờ ngắn hơn. Lời đọc phải có từ ${min} đến ${max} ký tự (chỉ tính phần được đọc thành tiếng; KHÔNG tính ghi chú hình [..] và tiêu đề đoạn). Dưới ${min} ký tự lời đọc là thiếu và sẽ bị yêu cầu viết lại.\n` +
    `Mục tiêu khi viết: khoảng ${aim} ký tự lời đọc, sát mức tối thiểu. Bạn có xu hướng viết DƯ 10–30% so với con số mình nhắm, nên hãy nhắm vào mức tối thiểu chứ không phải giữa hay đầu trên của khoảng; viết gọn, mỗi ý một lần, không kéo dài câu cho đủ chữ.`
  );
}

/** The everyday model of a provider (Sonnet for Claude): picks, tagging, prompts, descriptions… */
export function defaultModelFor(provider: AnalyzeProvider): string {
  return ANALYZE_MODELS[provider][0]!.id;
}

/**
 * The model that WRITES the script and breaks it into scenes (and plans the edit): the work every later step
 * builds on, so the strongest one — Opus for Claude (at medium effort, the tasks' default). Everything else
 * stays on `defaultModelFor`.
 */
export function writingModelFor(provider: AnalyzeProvider): string {
  return (
    ANALYZE_MODELS[provider].find((m) => m.id.startsWith("claude-opus"))?.id ??
    defaultModelFor(provider)
  );
}

function findModel(provider: AnalyzeProvider, modelId?: string): AnalyzeModel {
  const models = ANALYZE_MODELS[provider];
  return models.find((m) => m.id === modelId) ?? models[0]!;
}

// Rough chars-per-token heuristic; the structured scenes/resources/style JSON
// typically runs a bit larger than the input script, hence the multiplier —
// bumped up since scenes now ask for much more detailed visualDescription prose.
const CHARS_PER_TOKEN = 4;
// Scenes now carry a shot list and layered images per shot as well.
const OUTPUT_TOKEN_MULTIPLIER = 4;

// Rough flat per-image token cost (every model's vision tokenization isn't
// purely linear — this is a ballpark for the UI estimate, not a bill).
// OpenAI frames are sent at "high" detail (tiled, ~255-425 tokens/image
// depending on size) rather than "low" (flat 85 tokens); Claude has no
// detail toggle and always processes at full resolution.
const TOKENS_PER_IMAGE = 350;

export interface ScriptCostEstimate {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  confidence: "low" | "medium" | "high";
}

/** Claude caps a single request at 100 images — longer videos get sampled
 * densely and the frames split across this many requests instead. */
export const FRAMES_PER_ANALYZE_REQUEST = 100;

export function chunkCountForFrames(frameCount: number): number {
  return Math.max(1, Math.ceil(frameCount / FRAMES_PER_ANALYZE_REQUEST));
}

/**
 * Longest script passage analyzed in one request. The scenes JSON repeats the
 * passage (each scene's `content`) plus visual notes, a shot list and layered
 * images per shot, so a long script — scripts run up to ~30k characters — must
 * be split for every response to fit.
 */
export const SCRIPT_CHARS_PER_ANALYZE_REQUEST = 4_000;

/** How many requests one analysis takes: enough for both the frames and the text. */
export function analyzeChunkCount(
  scriptChars: number,
  frameCount: number,
): number {
  return Math.max(
    chunkCountForFrames(frameCount),
    Math.ceil(scriptChars / SCRIPT_CHARS_PER_ANALYZE_REQUEST),
    1,
  );
}

export function estimateAnalyzeScriptCost(
  scriptText: string,
  frameCount = 0,
  provider: AnalyzeProvider = "openai",
  modelId?: string,
): ScriptCostEstimate {
  const model = findModel(provider, modelId);
  // The script and frames are split across the requests (each gets its own
  // passage and the frames of that part of the video), so each is sent once.
  const scriptTokens = Math.ceil(scriptText.length / CHARS_PER_TOKEN);
  const estimatedInputTokens = scriptTokens + frameCount * TOKENS_PER_IMAGE;
  const estimatedOutputTokens = Math.ceil(
    (scriptTokens + frameCount * TOKENS_PER_IMAGE) * OUTPUT_TOKEN_MULTIPLIER,
  );
  const estimatedCostUsd =
    (estimatedInputTokens / 1_000_000) * model.inputPricePer1M +
    (estimatedOutputTokens / 1_000_000) * model.outputPricePer1M;

  const confidence: ScriptCostEstimate["confidence"] =
    scriptText.length < 500
      ? "low"
      : scriptText.length < 5000
        ? "medium"
        : "high";

  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostUsd,
    confidence,
  };
}
