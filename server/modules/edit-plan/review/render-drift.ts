import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { EditPlanResponse } from "../../../../shared/edit-plan.js";
import { dataDir } from "../../../env.js";
import { getDb } from "../../../services/db/client.js";
import { logger } from "../../../services/logger.js";
import { writeFrame } from "./export-media.js";
import { renderFrame } from "./frames.js";
import { shotsOf } from "./review-loop.js";
import { movingWindows, settledMs } from "./sampling.js";

/**
 * Does the video CapCut rendered look like the plan? (plan "tối ưu quy trình", giai đoạn 6, 29/11/2026.) The builder
 * checks its plan; what people watch is CapCut's render, and it differed (words bigger, a dim layer lighter, sounds
 * louder) without anything saying so until someone looked. After an MP4 export each shot is taken at a settled moment
 * twice — drawn from the plan (`renderFrame`) and cut from the MP4 — and compared by ffmpeg's SSIM. The plan's drawing is
 * not CapCut's (its own font, no effects), so a shot is called off only against the video's own level: far below the
 * median of its shots, or very low. No AI, no credit.
 */

export interface DriftSample {
  shot: string;
  sec: number;
  ssim: number;
}

export interface RenderDrift {
  /** The MP4 compared, and when. */
  file: string;
  measuredAt: string;
  /** The build it was compared with. */
  builtAt?: string;
  median: number;
  samples: DriftSample[];
  /** Shots whose render is far from the plan. */
  drifting: DriftSample[];
}

/** Shots compared at most (spread over the video). */
const MAX_SAMPLES = 60;
/** Off: this far below the video's median, or under the floor whatever the median. */
const BELOW_MEDIAN = 0.2;
const SSIM_FLOOR = 0.45;
/**
 * A render matching its plan scores ~0.93 at the median (V39 against its build); one of another build ~0.56 (V17). Under
 * this median the whole render is off — every shot under it is called off, not only the worst.
 */
const WHOLE_FLOOR = 0.75;
/** The pictures are compared this wide (enough for layout, little for fonts). */
const COMPARE_PX = 480;

/** ffmpeg's `ssim` filter summary: "SSIM Y:… All:0.873 (9.0)". */
export function parseSsim(report: string): number | null {
  const m = [...report.matchAll(/All:\s*([\d.]+)/g)].at(-1);
  return m ? Number(m[1]) : null;
}

/** The shots far from the plan, against the video's own level (pure). */
export function driftingShots(samples: DriftSample[]): { median: number; drifting: DriftSample[] } {
  if (samples.length === 0) return { median: 1, drifting: [] };
  const sorted = [...samples].map((s) => s.ssim).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const limit = median < WHOLE_FLOOR ? WHOLE_FLOOR : Math.max(SSIM_FLOOR, median - BELOW_MEDIAN);
  return {
    median: Math.round(median * 1000) / 1000,
    drifting: samples.filter((s) => s.ssim < limit).sort((a, b) => a.ssim - b.ssim),
  };
}

function ssimOf(a: string, b: string): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-hide_banner",
      "-i",
      a,
      "-i",
      b,
      "-lavfi",
      `[0:v]scale=${COMPARE_PX}:-2,format=gray[x];[1:v]scale=${COMPARE_PX}:-2,format=gray[y];[x][y]scale2ref[x2][y2];[x2][y2]ssim`,
      "-f",
      "null",
      "-",
    ]);
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", () => resolve(null));
    child.on("close", () => resolve(parseSsim(err)));
  });
}

const driftFile = (videoId: string) => join(dataDir(), "cache", "render-drift", `${videoId.replace(/[^\w-]/g, "")}.json`);

/** Compares the exported MP4 with the plan, shot by shot, and keeps the result (with the build's score). */
export async function measureRenderDrift(videoId: string, plan: EditPlanResponse, mp4: string): Promise<RenderDrift> {
  const moving = movingWindows(plan.timeline);
  const shots = shotsOf(plan);
  const step = Math.max(1, Math.ceil(shots.length / MAX_SAMPLES));
  const dir = join(dataDir(), "cache", "render-drift", "frames", videoId.replace(/[^\w-]/g, ""));
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  await mkdir(dir, { recursive: true });
  const samples: DriftSample[] = [];
  for (let i = 0; i < shots.length; i += step) {
    const g = shots[i]!;
    const length = g.endMs - g.startMs;
    const ms = settledMs(moving, g.startMs + Math.max(0, Math.min(length * 0.6, length - 200)), g.startMs, g.endMs);
    const planned = join(dir, `${i}-plan.jpg`);
    const rendered = join(dir, `${i}-mp4.jpg`);
    if (!(await renderFrame(plan.timeline, ms, planned)) || !(await writeFrame(mp4, ms / 1000, rendered))) continue;
    const ssim = await ssimOf(planned, rendered);
    if (ssim !== null) samples.push({ shot: `s${g.sceneIndex}/${g.shotOrder}`, sec: Math.round(ms / 100) / 10, ssim: Math.round(ssim * 1000) / 1000 });
  }
  const { median, drifting } = driftingShots(samples);
  const drift: RenderDrift = {
    file: mp4,
    measuredAt: new Date().toISOString(),
    ...(plan.builtAt ? { builtAt: plan.builtAt } : {}),
    median,
    samples,
    drifting,
  };
  await mkdir(dirname(driftFile(videoId)), { recursive: true });
  await writeFile(driftFile(videoId), JSON.stringify(drift));
  attachToScore(videoId, drift);
  return drift;
}

/** The last comparison of this video's export with its plan (null: none yet). */
export async function lastRenderDrift(videoId: string): Promise<RenderDrift | null> {
  try {
    return JSON.parse(await readFile(driftFile(videoId), "utf8")) as RenderDrift;
  } catch {
    return null;
  }
}

/** The comparison joins the score of the build it was made from (the newest score, else none). */
function attachToScore(videoId: string, drift: RenderDrift): void {
  const row = getDb()
    .prepare("SELECT id, metrics_json FROM build_scores WHERE video_id = ? ORDER BY built_at DESC LIMIT 1")
    .get(videoId) as { id: string; metrics_json: string } | undefined;
  if (!row) return;
  const metrics = JSON.parse(row.metrics_json) as Record<string, unknown>;
  metrics.renderDrift = {
    matching: drift.samples.length - drift.drifting.length,
    total: drift.samples.length,
    median: drift.median,
    worst: drift.drifting.slice(0, 5).map((d) => `${d.shot} (${d.ssim.toFixed(2)})`),
  };
  getDb().prepare("UPDATE build_scores SET metrics_json = ? WHERE id = ?").run(JSON.stringify(metrics), row.id);
}

/** Runs the comparison without holding the caller up; a failure is only logged. */
export function measureRenderDriftLater(videoId: string, plan: EditPlanResponse, mp4: string): void {
  void measureRenderDrift(videoId, plan, mp4)
    .then((d) => logger.info("render drift", { videoId, median: d.median, drifting: d.drifting.length, samples: d.samples.length }))
    .catch((err) => logger.warn("render drift", { videoId, error: err instanceof Error ? err.message : String(err) }));
}
