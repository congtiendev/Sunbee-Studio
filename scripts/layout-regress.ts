// Regression build (plan "tối ưu quy trình", giai đoạn 0, 28/11/2026): builds a video on a frozen data snapshot
// (scripts/regress-snapshot.ts) with the AI switched off — only cached answers, nothing paid — and records, per shot,
// where each picture was laid and whether it was mirrored, the diagnostics per owner and the golden-frame score.
// With --compare it lists what moved since an earlier run: a rule change that moves shots it was not meant for shows here.
//
//   npx tsx scripts/layout-regress.ts --label v57 [--video <id>] [--data data/scratch/regress-data] [--compare v56]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const dataDirArg = resolve(arg("data") ?? "data/scratch/regress-data");
if (!dataDirArg.includes(join("data", "scratch"))) throw new Error("Regression builds run on a snapshot under data/scratch only.");
// Before any module reads them.
process.env.SUNBEE_DATA_DIR = dataDirArg;
// --online: AI requests go out — only to the Claude Desktop queue (checked below), never on the gate's own snapshot (what
// gets answered is cached in the data folder and would change the baseline).
const online = process.argv.includes("--online");
if (online && dataDirArg === resolve("data/scratch/regress-data")) throw new Error("--online runs on a copy of the snapshot, not on it.");
if (!online) process.env.SUNBEE_AI_OFFLINE = "1";
process.env.SUNBEE_BACKGROUND_JOBS = "0";
// The skills as they were when the snapshot was taken: the AI answers cached then were keyed on those rules, and a
// regression tests the builder's code, not new rules (giai đoạn 8 rewrote the skills).
if (existsSync(join(dataDirArg, "skills"))) process.env.SUNBEE_SKILLS_DIR = join(dataDirArg, "skills");

const videoId = arg("video") ?? "8cdc921a-73f7-4b6e-b096-0088c8c6ca5a";
const label = arg("label") ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const outDir = resolve("data/scratch/regress");
mkdirSync(outDir, { recursive: true });

const { getDb } = await import("../server/services/db/client.js");
const { getUserById } = await import("../server/services/db/users-repo.js");
const { buildEditPlan } = await import("../server/modules/edit-plan/build-plan.js");
const { loadPlanSetup } = await import("../server/modules/edit-plan/plan-setup.js");
const { compareWithGolden, laidLayersOf } = await import("../server/modules/edit-plan/golden-frames.js");
const { BUILD_RULES_VERSION } = await import("../server/modules/edit-plan/build-inputs.js");

const row = getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as { user_id: string } | undefined;
if (!row) throw new Error("No such video in the snapshot.");
const user = getUserById(row.user_id)!;
if (online) {
  const { taskContextFor } = await import("../server/services/ai/task.js");
  const source = taskContextFor(user.id).aiSource;
  if (source !== "desktop") throw new Error(`--online needs the AI source "desktop" (the queue, no credit); this copy has "${source}".`);
}
const started = Date.now();
const plan = await buildEditPlan(user, videoId, {});
const { version } = loadPlanSetup(user, videoId);

const shots = new Map<string, ReturnType<typeof laidLayersOf>>();
for (const clip of plan.timeline.visual) {
  const o = clip.origin;
  if (!o) continue;
  const key = `${o.sceneIndex}/${o.shotOrder ?? 1}`;
  if (!shots.has(key)) shots.set(key, laidLayersOf(plan, version.scenes, o.sceneIndex, o.shotOrder ?? 1));
}
const byOwner: Record<string, number> = {};
const byRule: Record<string, number> = {};
for (const d of plan.diagnostics) {
  const owner = `${d.owner ?? "?"}${d.autoFixed ? ":auto" : ""}`;
  byOwner[owner] = (byOwner[owner] ?? 0) + 1;
  byRule[d.ruleId] = (byRule[d.ruleId] ?? 0) + 1;
}
const golden = await compareWithGolden(videoId, plan, version.scenes);
const result = {
  label,
  rulesVersion: BUILD_RULES_VERSION,
  videoId,
  builtMs: Date.now() - started,
  durationMs: plan.timeline.durationMs,
  // Each scene's length (a held reaction or a pace rule shows here).
  sceneMs: Object.fromEntries(plan.scenes.map((s) => [s.sceneIndex, s.durationMs])),
  goldenScore: golden.find((d) => d.ruleId === "QA_GOLDEN_SCORE")?.message ?? "(chưa có khung chuẩn)",
  goldenDrift: golden.filter((d) => d.ruleId === "QA_GOLDEN_DRIFT").map((d) => `s${d.sceneIndex}/${d.shotOrder}: ${d.message}`),
  aiMisses: plan.diagnostics.filter((d) => /SUNBEE_AI_OFFLINE|AI tắt/.test(d.message)).length,
  byOwner,
  byRule,
  // What the layout ledger saw (conflicts always; every change with SUNBEE_LEDGER_DUMP=1).
  ledger: plan.diagnostics
    .filter((d) => d.ruleId === "QA_RULE_CONFLICT" || d.ruleId === "QA_RULE_LEDGER")
    .map((d) => `${d.ruleId === "QA_RULE_CONFLICT" ? "VA" : "  "} s${d.sceneIndex}/${d.shotOrder}: ${d.message}`),
  // The layers of thumbnail shots: measured on the scene thumbnail (drawing vs laid, off by) or why they could not be.
  drawing: (plan.layoutTrace ?? [])
    .filter((t) => t.drawing || t.notMeasured)
    .map((t) => ({ layer: t.layerId, ...(t.drawing ? { drawing: t.drawing, laid: t.laid, laidFlipped: t.laidFlipped, offBy: t.offBy } : { notMeasured: t.notMeasured }) })),
  shots: Object.fromEntries([...shots].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))),
};
writeFileSync(join(outDir, `${label}.json`), JSON.stringify(result, null, 1));
console.log(`${label}: v${BUILD_RULES_VERSION}, ${shots.size} shot, ${Math.round(result.builtMs / 1000)} s, ${result.goldenScore}`);
console.log("diagnostics by owner:", JSON.stringify(byOwner));

// What moved since an earlier run.
const against = arg("compare");
if (against) {
  const before = JSON.parse(readFileSync(join(outDir, `${against}.json`), "utf8")) as typeof result;
  const moved: string[] = [];
  for (const [shot, layers] of Object.entries(result.shots)) {
    const old = new Map((before.shots[shot] ?? []).map((l) => [l.assetId, l]));
    for (const l of layers) {
      const o = old.get(l.assetId);
      if (!o) {
        moved.push(`${shot} + ${l.what}`);
        continue;
      }
      const d = Math.max(...l.laid.map((v, i) => Math.abs(v - o.laid[i]!)));
      if (d > 0.01 || l.flipped !== o.flipped)
        moved.push(`${shot} ${l.what.slice(0, 30)}: lệch ${Math.round(d * 100)}%${l.flipped !== o.flipped ? ", đổi hướng" : ""}`);
    }
    for (const o of before.shots[shot] ?? []) if (!layers.some((l) => l.assetId === o.assetId)) moved.push(`${shot} − ${o.what}`);
  }
  const rules = new Set([...Object.keys(result.byRule), ...Object.keys(before.byRule)]);
  const ruleDiff = [...rules]
    .map((r) => [r, (result.byRule[r] ?? 0) - (before.byRule[r] ?? 0)] as const)
    .filter(([, d]) => d !== 0)
    .map(([r, d]) => `${r} ${d > 0 ? "+" : ""}${d}`);
  console.log(`\nso với ${against}: ${moved.length} lớp đổi`);
  for (const line of moved.slice(0, 80)) console.log("  " + line);
  console.log(`luật báo khác: ${ruleDiff.join(", ") || "không"}`);
  console.log(`khung chuẩn: ${before.goldenScore} → ${result.goldenScore}`);
  // --gate (run by `npm run prod:deploy`): a release that made the build worse doesn't go out. Layers that moved are
  // listed, not refused — a rule changed on purpose moves them; fewer golden shots matching, more shots where rules
  // fight, or a fight nobody ordered, is refused.
  if (process.argv.includes("--gate")) {
    const matching = (score: string) => Number(/(\d+)\/\d+/.exec(score)?.[1] ?? NaN);
    const refused: string[] = [];
    if (matching(result.goldenScore) < matching(before.goldenScore))
      refused.push(`khớp khung chuẩn giảm: ${before.goldenScore} → ${result.goldenScore}`);
    const count = (r: typeof result, id: string) => r.byRule[id] ?? 0;
    if (count(result, "QA_RULE_CONFLICT") > count(before, "QA_RULE_CONFLICT"))
      refused.push(`shot có luật đè nhau tăng: ${count(before, "QA_RULE_CONFLICT")} → ${count(result, "QA_RULE_CONFLICT")}`);
    // A layer measured on its scene thumbnail and laid off it (2/12/2026): never let through.
    if (count(result, "LAY_OFF_DRAWING") > 0) refused.push(`${count(result, "LAY_OFF_DRAWING")} lớp lệch bản vẽ (ảnh cảnh mẫu): LAY_OFF_DRAWING`);
    if (count(result, "QA_RULE_UNDECLARED") > 0) refused.push(`${count(result, "QA_RULE_UNDECLARED")} shot có luật đè nhau chưa khai thứ tự`);
    if (refused.length) {
      console.error(`\n✗ hồi quy kém đi so với ${against}:\n  ${refused.join("\n  ")}`);
      process.exit(2);
    }
    console.log(`\n✓ hồi quy không kém đi so với ${against}${moved.length ? ` (${moved.length} lớp dời — xem danh sách trên)` : ""}`);
  }
}
process.exit(0);
