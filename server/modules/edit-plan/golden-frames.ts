import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EditPlanDiagnostic, EditPlanResponse } from "../../../shared/edit-plan.js";
import { DECOR_LAYER } from "../../../shared/timeline.js";
import type { ScriptScene } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { renderFrame } from "./review/frames.js";

/**
 * GOLDEN FRAMES ("khung hình chuẩn", 28/11/2026): shots the user approved, kept as the measure every later build is
 * compared with. A month of rules added after each report did not make V4 steadily better — a rule fixing one shot broke
 * another, and nothing said whether a build was better or worse than the last. A golden shot keeps where each of its
 * pictures was laid (`origin.laid`, by the picture's id so a rebuild still finds it), which way it faced, and a frame of
 * it; after each build the shots that moved away from it are listed, with a score (shots matching / golden shots).
 */

export interface GoldenLayer {
  assetId: string;
  /** What it is (the start of its description), for the report. */
  what: string;
  /** Where it was laid: left, top, width, height as shares of the frame. */
  laid: [number, number, number, number];
  flipped: boolean;
}

export interface GoldenShot {
  /** "scene/shot". */
  shot: string;
  /** Where it came from ("V39, duyệt 28/11"). */
  source: string;
  capturedAt: string;
  /** A frame of it (JPEG on disk), to look at beside a new build. */
  frame?: string;
  layers: GoldenLayer[];
}

export interface GoldenSet {
  videoId: string;
  shots: GoldenShot[];
}

/** A layer whose middle moved further than this from its golden place (share of the frame) is off. */
const GOLDEN_MOVE = 0.04;
/** …or whose size changed by more than this share. */
const GOLDEN_SIZE = 0.15;

const dirOf = (videoId: string) => join(dataDir(), "golden-frames", videoId.replace(/[^\w-]/g, ""));
const fileOf = (videoId: string) => join(dirOf(videoId), "golden.json");

export async function readGolden(videoId: string): Promise<GoldenSet> {
  try {
    return JSON.parse(await readFile(fileOf(videoId), "utf8")) as GoldenSet;
  } catch {
    return { videoId, shots: [] };
  }
}

async function writeGolden(set: GoldenSet): Promise<void> {
  await mkdir(dirOf(set.videoId), { recursive: true });
  await writeFile(fileOf(set.videoId), JSON.stringify(set, null, 1));
}

type Clip = EditPlanResponse["timeline"]["visual"][number];

/** The pictures of one shot as built: by picture id, where each was laid and whether it was mirrored (backgrounds and decor left out). */
export function laidLayersOf(
  plan: EditPlanResponse,
  scenes: ScriptScene[],
  sceneIndex: number,
  shotOrder: number,
): GoldenLayer[] {
  const scene = scenes.find((s) => s.index === sceneIndex);
  if (!scene) return [];
  const byAsset = new Map<string, GoldenLayer>();
  for (const clip of plan.timeline.visual as Clip[]) {
    const o = clip.origin;
    if (!o || o.sceneIndex !== sceneIndex || (o.shotOrder ?? 1) !== shotOrder) continue;
    if (clip.role === "background" || clip.layer >= DECOR_LAYER || !o.laid || o.assetIndex === undefined) continue;
    const asset = scene.requiredAssets[o.assetIndex];
    if (!asset || byAsset.has(asset.id)) continue;
    byAsset.set(asset.id, {
      assetId: asset.id,
      what: asset.description.slice(0, 60),
      laid: o.laid,
      flipped: clip.flip?.horizontal === true,
    });
  }
  return [...byAsset.values()];
}

/** The middle of a shot in the plan (ms), for its golden frame. */
function shotMiddle(plan: EditPlanResponse, sceneIndex: number, shotOrder: number): number | null {
  const clips = (plan.timeline.visual as Clip[]).filter(
    (c) => c.origin?.sceneIndex === sceneIndex && (c.origin?.shotOrder ?? 1) === shotOrder && c.layer < DECOR_LAYER,
  );
  if (clips.length === 0) return null;
  const from = Math.min(...clips.map((c) => c.startMs));
  const to = Math.max(...clips.map((c) => c.startMs + c.durationMs));
  return Math.round((from + to) / 2);
}

/** Keeps these shots of a build as golden (each replaces its earlier golden), with a frame of each. */
export async function captureGolden(
  videoId: string,
  plan: EditPlanResponse,
  scenes: ScriptScene[],
  shots: string[],
  source: string,
): Promise<{ kept: string[]; missing: string[] }> {
  const set = await readGolden(videoId);
  const kept: string[] = [];
  const missing: string[] = [];
  await mkdir(dirOf(videoId), { recursive: true });
  for (const shot of shots) {
    const [sceneIndex, shotOrder] = shot.split("/").map(Number);
    if (!sceneIndex || !shotOrder) {
      missing.push(shot);
      continue;
    }
    const layers = laidLayersOf(plan, scenes, sceneIndex, shotOrder);
    const middle = shotMiddle(plan, sceneIndex, shotOrder);
    if (middle === null) {
      missing.push(shot);
      continue;
    }
    const frame = join(dirOf(videoId), `${sceneIndex}-${shotOrder}.jpg`);
    const drawn = await renderFrame(plan.timeline, middle, frame).catch(() => false);
    set.shots = set.shots.filter((s) => s.shot !== shot);
    set.shots.push({ shot, source, capturedAt: new Date().toISOString(), ...(drawn ? { frame } : {}), layers });
    kept.push(shot);
  }
  set.shots.sort((a, b) => a.shot.localeCompare(b.shot, undefined, { numeric: true }));
  await writeGolden(set);
  return { kept, missing };
}

export async function removeGolden(videoId: string, shots: string[]): Promise<number> {
  const set = await readGolden(videoId);
  const before = set.shots.length;
  set.shots = set.shots.filter((s) => !shots.includes(s.shot));
  await writeGolden(set);
  return before - set.shots.length;
}

/** How a built shot differs from its golden one: a line per layer that moved, changed size, turned round or is gone. */
export function goldenDrift(golden: GoldenShot, now: GoldenLayer[]): string[] {
  const byId = new Map(now.map((l) => [l.assetId, l]));
  const out: string[] = [];
  for (const g of golden.layers) {
    const n = byId.get(g.assetId);
    if (!n) {
      out.push(`mất "${g.what}"`);
      continue;
    }
    const mid = (b: [number, number, number, number]) => [b[0] + b[2] / 2, b[1] + b[3] / 2] as const;
    const [gx, gy] = mid(g.laid);
    const [nx, ny] = mid(n.laid);
    const move = Math.max(Math.abs(gx - nx), Math.abs(gy - ny));
    const size = n.laid[3] / Math.max(0.001, g.laid[3]);
    const bits: string[] = [];
    if (move > GOLDEN_MOVE) bits.push(`lệch ${Math.round(move * 100)}% khung`);
    if (Math.abs(size - 1) > GOLDEN_SIZE) bits.push(`cỡ ×${size.toFixed(2)}`);
    if (g.flipped !== n.flipped) bits.push("quay ngược hướng");
    if (bits.length) out.push(`"${g.what}" ${bits.join(", ")}`);
  }
  return out;
}

/**
 * A build against the video's golden shots: a warning per shot that drifted (what moved, how far), and the score —
 * golden shots still matching / golden shots in the build's range. Nothing when the video has no golden shot.
 */
export async function compareWithGolden(
  videoId: string,
  plan: EditPlanResponse,
  scenes: ScriptScene[],
): Promise<EditPlanDiagnostic[]> {
  const set = await readGolden(videoId);
  if (set.shots.length === 0) return [];
  const built = new Set(
    (plan.timeline.visual as Clip[]).flatMap((c) => (c.origin ? [`${c.origin.sceneIndex}/${c.origin.shotOrder ?? 1}`] : [])),
  );
  const inRange = set.shots.filter((g) => built.has(g.shot));
  if (inRange.length === 0) return [];
  const out: EditPlanDiagnostic[] = [];
  let matching = 0;
  for (const g of inRange) {
    const [sceneIndex, shotOrder] = g.shot.split("/").map(Number);
    const drift = goldenDrift(g, laidLayersOf(plan, scenes, sceneIndex!, shotOrder!));
    if (drift.length === 0) {
      matching += 1;
      continue;
    }
    out.push({
      ruleId: "QA_GOLDEN_DRIFT",
      severity: "warning",
      sceneIndex,
      shotOrder,
      message: `Khác khung chuẩn (${g.source}): ${drift.join("; ")}.`,
      owner: "builder",
      autoFixed: false,
    });
  }
  out.unshift({
    ruleId: "QA_GOLDEN_SCORE",
    severity: matching === inRange.length ? "info" : "warning",
    message: `Khớp khung chuẩn: ${matching}/${inRange.length} shot${matching < inRange.length ? ` — ${inRange.length - matching} shot lệch, xem các dòng QA_GOLDEN_DRIFT` : ""}.`,
    owner: "builder",
    autoFixed: false,
  });
  return out;
}
