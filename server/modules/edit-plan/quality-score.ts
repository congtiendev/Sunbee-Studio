import { randomUUID } from "node:crypto";
import { filmFaultsOf, type FilmCriterion } from "../../../shared/film-standard.js";
import { fixStepOf, type EditPlanResponse, type FixStep } from "../../../shared/edit-plan.js";
import { getDb } from "../../services/db/client.js";

/**
 * A score per build, and the gate before a build is handed over (plan "tối ưu quy trình", giai đoạn 6, 29/11/2026).
 * A month of versions went out with nothing saying whether one was better than the last; the score is that number, kept
 * per build. The gate stops a CapCut export when the build got worse (fewer golden shots matching than the last build),
 * when an edit fault is still an error, or when rules fight in a way the registry doesn't order — the person can still
 * hand it over, knowing why it was stopped.
 */

export interface BuildScore {
  builtAt: string;
  rulesVersion: number;
  /** Golden shots matching / golden shots in the build (absent: no golden shot). */
  golden?: { matching: number; total: number };
  /** Open faults (warnings and errors not fixed on their own), per step that owns them. */
  openByStep: Record<FixStep, number>;
  /** Edit faults that are errors (not warnings). */
  editErrors: number;
  /** Shots where two rules changed one layer property (`QA_RULE_CONFLICT`), and fights the registry doesn't order. */
  ruleConflicts: number;
  undeclaredConflicts: number;
  /** Layers measured on their scene thumbnail that ended off it (`LAY_OFF_DRAWING`, 2/12/2026; absent in older scores). */
  offDrawing?: number;
  /** Things the builder fixed on its own. */
  autoFixes: number;
  /** Open builder faults per "chuẩn phim" criterion (`shared/film-standard.ts`; absent in older scores). */
  film?: Record<FilmCriterion, number>;
  /** The MP4 CapCut rendered from this build against the plan, shot by shot (`review/render-drift.ts`; absent: not exported). */
  renderDrift?: { matching: number; total: number; median: number; worst: string[] };
}

export function scoreOf(plan: EditPlanResponse, rulesVersion: number): BuildScore {
  const openByStep: Record<FixStep, number> = { script: 0, shots: 0, picture: 0, edit: 0 };
  let editErrors = 0;
  let autoFixes = 0;
  for (const d of plan.diagnostics) {
    if (d.autoFixed) {
      autoFixes += 1;
      continue;
    }
    if (d.severity === "info") continue;
    const step = fixStepOf(d.owner);
    openByStep[step] += 1;
    if (step === "edit" && d.severity === "error") editErrors += 1;
  }
  const goldenLine = plan.diagnostics.find((d) => d.ruleId === "QA_GOLDEN_SCORE")?.message;
  const golden = goldenLine ? /(\d+)\/(\d+)/.exec(goldenLine) : null;
  return {
    builtAt: plan.builtAt ?? new Date().toISOString(),
    rulesVersion,
    ...(golden ? { golden: { matching: Number(golden[1]), total: Number(golden[2]) } } : {}),
    openByStep,
    editErrors,
    ruleConflicts: plan.diagnostics.filter((d) => d.ruleId === "QA_RULE_CONFLICT").length,
    undeclaredConflicts: plan.diagnostics.filter((d) => d.ruleId === "QA_RULE_UNDECLARED").length,
    offDrawing: plan.diagnostics.filter((d) => d.ruleId === "LAY_OFF_DRAWING").length,
    autoFixes,
    film: filmFaultsOf(plan.diagnostics),
  };
}

export function saveScore(videoId: string, score: BuildScore): void {
  getDb()
    .prepare("INSERT INTO build_scores (id, video_id, rules_version, built_at, metrics_json) VALUES (?, ?, ?, ?, ?)")
    .run(randomUUID(), videoId, score.rulesVersion, score.builtAt, JSON.stringify(score));
}

/** The video's scores, newest first. */
export function listScores(videoId: string, limit = 20): BuildScore[] {
  const rows = getDb()
    .prepare("SELECT metrics_json FROM build_scores WHERE video_id = ? ORDER BY built_at DESC LIMIT ?")
    .all(videoId, limit) as { metrics_json: string }[];
  return rows.map((r) => JSON.parse(r.metrics_json) as BuildScore);
}

/** Why this build should not be handed over (empty: it may go). `previous`: the build before it. */
export function handoverBlockers(current: BuildScore, previous?: BuildScore): string[] {
  const out: string[] = [];
  if (current.golden && previous?.golden && current.golden.matching < previous.golden.matching)
    out.push(
      `Khớp khung chuẩn giảm: ${previous.golden.matching}/${previous.golden.total} → ${current.golden.matching}/${current.golden.total} (bản này kém bản trước ở các shot anh đã duyệt).`,
    );
  if (current.editErrors > 0) out.push(`Còn ${current.editErrors} lỗi dựng nghiêm trọng bộ dựng chưa sửa được.`);
  // The scene thumbnail is the drawing (2/12/2026): a layer measured on it and laid elsewhere is a builder rule moving a
  // locked layer — not handed over until that rule leaves it alone.
  if ((current.offDrawing ?? 0) > 0)
    out.push(`${current.offDrawing} lớp lệch bản vẽ (ảnh cảnh mẫu) — một luật dựng đã dời lớp đã đo, xem LAY_OFF_DRAWING.`);
  if (current.undeclaredConflicts > 0)
    out.push(`${current.undeclaredConflicts} shot có luật dựng đè nhau chưa được khai thứ tự (một luật mới đang phá luật cũ).`);
  return out;
}
