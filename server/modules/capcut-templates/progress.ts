import {
  TEMPLATE_JOB_STEPS,
  type CapcutTemplateJob,
  type CapcutTemplateLive,
  type CapcutTemplateLiveStep,
  type CapcutTemplateStepKey,
} from "../../../shared/capcut-templates.js";

/**
 * What each user's template job is doing right now, step by step (kept in memory; `GET /live` reads it while the page
 * waits). Only real work is reported: a step turns "working" when the code starts it and "done" when it ends.
 */

/** An ended job stays readable this long, so the page sees its last step land. */
const KEEP_ENDED_MS = 60_000;

const jobs = new Map<
  string,
  { live: CapcutTemplateLive; endedAt: number | null }
>();

export function liveOf(userId: string): CapcutTemplateLive | null {
  const job = jobs.get(userId);
  if (!job) return null;
  if (job.endedAt !== null && Date.now() - job.endedAt > KEEP_ENDED_MS) {
    jobs.delete(userId);
    return null;
  }
  return job.live;
}

export interface Progress {
  step(
    key: CapcutTemplateStepKey,
    state: CapcutTemplateLiveStep["state"],
    detail?: string,
  ): void;
  name(title: string, templateRowId?: string): void;
  end(error?: string): void;
}

/** Starts a job for the user (replacing any older one) and hands back its reporter. */
export function startJob(
  userId: string,
  job: CapcutTemplateJob,
  title = "",
  templateRowId: string | null = null,
): Progress {
  const live: CapcutTemplateLive = {
    job,
    templateRowId,
    title,
    steps: TEMPLATE_JOB_STEPS[job].map((key) => ({ key, state: "waiting" })),
    done: false,
    startedAt: new Date().toISOString(),
  };
  const entry = { live, endedAt: null as number | null };
  jobs.set(userId, entry);
  return {
    step(key, state, detail) {
      const step = live.steps.find((s) => s.key === key);
      if (!step) return;
      step.state = state;
      if (detail !== undefined) step.detail = detail;
      else if (state === "working") delete step.detail;
    },
    name(title, rowId) {
      live.title = title;
      if (rowId) live.templateRowId = rowId;
    },
    end(error) {
      live.done = true;
      if (error) {
        live.error = error;
        for (const s of live.steps)
          if (s.state === "working") s.state = "failed";
      }
      entry.endedAt = Date.now();
    },
  };
}

/** A reporter that reports nothing (scripts, tests). */
export const silentProgress: Progress = { step() {}, name() {}, end() {} };
