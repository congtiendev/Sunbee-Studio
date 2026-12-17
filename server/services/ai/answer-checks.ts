/**
 * Checks of what an answer MEANS, beyond its schema (plan "tối ưu quy trình", giai đoạn 7, 29/11/2026). A task can send
 * one with its request (`AiStructuredRequest.check`): a queue worker's answer is then refused at submit time with the
 * reasons — every layer answered, the thumbnail answer fitting the shot — and fixed there, instead of being taken and
 * thrown away by the task afterwards (workers were seen skimming the instructions after their first request). The task
 * still checks the answer itself, so an API answer is held to the same rules.
 */

/** A check sent with a request: the kind of check (registered by the task's module) and the data it needs. */
export interface AnswerCheck {
  kind: string;
  data: unknown;
}

type CheckFn = (data: unknown, value: unknown) => string[];

const checks = new Map<string, CheckFn>();

/** Registers a check by kind (a module does this when it loads). */
export function registerAnswerCheck(kind: string, fn: CheckFn): void {
  checks.set(kind, fn);
}

/** Why the answer can't be taken (empty: it can, or no check of that kind is known). */
export function answerProblems(check: AnswerCheck | undefined, value: unknown): string[] {
  const fn = check ? checks.get(check.kind) : undefined;
  if (!fn) return [];
  try {
    return fn(check!.data, value);
  } catch (err) {
    return [`không kiểm được câu trả lời (${err instanceof Error ? err.message : String(err)})`];
  }
}

/**
 * A check that has to DO something with the answer — run a scene in a browser, render a picture — and can hand pictures
 * back to the worker, who then looks at them and sends the answer again (a program written blind was the costliest fault
 * of the paper films: 7 of 11 scenes came back broken). Refused answers carry `problems`; `images` are shown to the worker
 * either way. An API answer never goes through it (the task's own loop looks at the result and mends).
 */
export interface ReviewImage {
  label: string;
  /** base64 */
  data: string;
  mimeType: string;
}

export interface AnswerReview {
  problems: string[];
  images?: ReviewImage[];
  /** What the worker does next, when there are problems (default: fix it and send it again). */
  hint?: string;
}

type ReviewFn = (data: unknown, value: unknown, rowId: string) => Promise<AnswerReview>;

const reviews = new Map<string, ReviewFn>();

export function registerAnswerReview(kind: string, fn: ReviewFn): void {
  reviews.set(kind, fn);
}

/** The review of a queue worker's answer (no problems and no pictures when no review of that kind is known). */
export async function answerReview(check: AnswerCheck | undefined, value: unknown, rowId: string): Promise<AnswerReview> {
  const fn = check ? reviews.get(check.kind) : undefined;
  if (!fn) return { problems: [] };
  try {
    return await fn(check!.data, value, rowId);
  } catch {
    // A review that can't run never blocks an answer: the task still checks it itself.
    return { problems: [] };
  }
}
