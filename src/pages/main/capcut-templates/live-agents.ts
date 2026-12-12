import type { LiveAgent } from "@/pages/main/studio/steps/script/live-cursors";
import {
  TEMPLATE_JOB_STEPS,
  type CapcutTemplateJob,
  type CapcutTemplateLive,
  type CapcutTemplateLiveStep,
  type CapcutTemplateStepKey,
} from "@shared/capcut-templates";

/** The agents of a template job and how far it is (the page's live view; see `live-steps.tsx`). */

/** Each step's agent: its job, named in English, one job each. */
const AGENT: Record<
  CapcutTemplateJob,
  Partial<Record<CapcutTemplateStepKey, string>>
> = {
  add: {
    resolve: "Resolver",
    page: "Reader",
    edit: "Unpacker",
    preview: "Downloader",
    sound: "Mixer",
    package: "Fetcher",
    cache: "Scout",
    save: "Archivist",
  },
  build: {
    package: "Fetcher",
    cache: "Scout",
    slots: "Framer",
    clips: "Collector",
    sound: "Mixer",
    voice: "Narrator",
    effects: "Linker",
    write: "Writer",
    open: "Launcher",
  },
  update: {
    pull: "Syncer",
    package: "Fetcher",
    cache: "Scout",
    slots: "Framer",
    clips: "Collector",
    sound: "Mixer",
    voice: "Narrator",
    effects: "Linker",
    write: "Writer",
  },
  check: { export: "Exporter", compare: "Comparer" },
  auto: {
    beats: "Listener",
    plan: "Choreographer",
    write: "Writer",
    export: "Exporter",
  },
  render: {
    pull: "Syncer",
    package: "Fetcher",
    cache: "Scout",
    slots: "Framer",
    clips: "Collector",
    sound: "Mixer",
    voice: "Narrator",
    effects: "Linker",
    write: "Writer",
    export: "Exporter",
    compare: "Comparer",
  },
};
/** Steps whose work is the video itself: their agent stands on the phone's screen. */
const ON_PHONE = new Set<CapcutTemplateStepKey>([
  "preview",
  "compare",
  "export",
]);

/** The job's steps: the server's report, or all waiting before the first one comes. */
export function stepsOf(
  job: CapcutTemplateJob,
  live: CapcutTemplateLive | null,
): CapcutTemplateLiveStep[] {
  return live && live.job === job
    ? live.steps
    : TEMPLATE_JOB_STEPS[job].map((key) => ({
        key,
        state: "waiting" as const,
      }));
}

/** The agents of the steps under way (none once the job is over). */
export function agentsOf(
  job: CapcutTemplateJob,
  steps: CapcutTemplateLiveStep[],
  ended: boolean,
): LiveAgent[] {
  if (ended) return [];
  return steps
    .map((step, i) => ({ step, i }))
    .filter(({ step }) => step.state === "working")
    .map(({ step, i }) => ({
      id: step.key,
      name: AGENT[job][step.key] ?? "Agent",
      member: i,
      targets: ON_PHONE.has(step.key)
        ? ["[data-live-phone]", `[data-step="${step.key}"]`]
        : [
            `[data-step="${step.key}"] [data-step-label]`,
            `[data-step="${step.key}"]`,
          ],
      roam: ["[data-step]", "[data-live-phone]", "[data-template-row]"],
    }));
}

export function teamOf(
  job: CapcutTemplateJob,
): { name: string; member: number }[] {
  return TEMPLATE_JOB_STEPS[job].map((key, i) => ({
    name: AGENT[job][key] ?? "Agent",
    member: i,
  }));
}

/** How far the job is (0–1). */
export function shareOf(
  steps: CapcutTemplateLiveStep[],
  ended: boolean,
  failed: boolean,
): number {
  if (ended && !failed) return 1;
  const settled = steps.filter(
    (s) => s.state !== "waiting" && s.state !== "working",
  ).length;
  return Math.max(0.04, settled / steps.length);
}
