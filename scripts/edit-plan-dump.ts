// Prints a video's edit plan (Step 3) as text: per scene, every shot's clips
// with timing, placement and size — to check layout problems without CapCut.
//
//   npx tsx scripts/edit-plan-dump.ts <videoId> [fromScene] [toScene] [--json out.json] [--capcut <folderName>]
//
// Reads the data dir in SUNBEE_DATA_DIR (default: ./data). Building the plan
// only reads, apart from caching sprite frames / downloaded picks the app
// would cache anyway.
import { writeFileSync } from "node:fs";
import { getDb } from "../server/services/db/client.js";
import { buildEditedPlan as buildEditPlan } from "../server/modules/edit-plan/overrides-service.js";
import { writeCapcutDraft } from "../server/services/capcut/writer.js";
import { QA_REPORT_FILE, qaReportMarkdown } from "../server/modules/edit-plan/qa-report.js";
import { readyNote, readyRange, skippedScenes } from "../server/modules/edit-plan/export-gate.js";
import { nextDraftVersion, recordDraftVersion, removeOlderDrafts } from "../server/modules/edit-plan/draft-versions.js";
import { versionedDraftName } from "../server/services/capcut/paths.js";

const flagValues = new Set(["--json", "--capcut"].filter((f) => process.argv.includes(f)).map((f) => process.argv[process.argv.indexOf(f) + 1]));
const [videoId, from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--") && !flagValues.has(a));
const jsonAt = process.argv.indexOf("--json");
if (!videoId) throw new Error("usage: edit-plan-dump.ts <videoId> [fromScene] [toScene]");
const owner = getDb().prepare("SELECT u.id, u.role FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ?").get(videoId) as
  | { id: string; role: "admin" | "user" }
  | undefined;
if (!owner) throw new Error("no such video");

const plan = await buildEditPlan(owner, videoId, {
  fromScene: from ? Number(from) : undefined,
  toScene: to ? Number(to) : undefined,
});
if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1]!, JSON.stringify(plan, null, 2));
const s = (ms: number) => (ms / 1000).toFixed(2);
const mediaById = new Map(plan.timeline.media.map((m) => [m.id, m]));
for (const scene of plan.scenes) {
  console.log(`\n== scene ${scene.sceneIndex}  ${s(scene.startMs)}–${s(scene.startMs + scene.durationMs)}s  shots ${scene.shots}`);
  const clips = plan.timeline.visual.filter((c) => c.origin?.sceneIndex === scene.sceneIndex && !/-\d+$/.test(c.id.replace(/-1$/, "")));
  for (const c of clips) {
    const m = mediaById.get(c.mediaId);
    const t = c.transform;
    console.log(
      `  ${c.id.padEnd(16)} L${c.layer} ${c.role.padEnd(10)} ${s(c.startMs)}+${s(c.durationMs)} x=${t.x.toFixed(2)} y=${t.y.toFixed(2)} sc=${t.scale.toFixed(2)} ${m?.width}x${m?.height}${c.capcutIntro ? " intro=" + c.capcutIntro.key : ""}  ${(m?.path ?? "").split(/[\\/]/).pop()}`,
    );
  }
}
console.log("\ntransitions:", (plan.timeline.transitions ?? []).map((t) => `${t.ref.name} after ${t.afterClipId}`).join(", "));
console.log("effects:", (plan.timeline.effects ?? []).map((e) => `${e.ref.name}@${s(e.startMs)}`).join(", "));
console.log("sfx:", plan.timeline.audio.map((a) => `${s(a.startMs)}(${s(a.durationMs)})`).join(" "));
console.log("\nwarnings:", plan.warnings.map((w) => `${w.code}@${w.sceneIndex ?? ""}`).join(" "));
const open = plan.diagnostics.filter((d) => !d.autoFixed);
console.log("\ndiagnostics:", open.length, "open,", plan.diagnostics.length - open.length, "auto-fixed");
for (const d of open) console.log(`  [${d.severity}] ${d.ruleId} s${d.sceneIndex ?? "-"}/${d.shotOrder ?? "-"} → ${d.owner}: ${d.message}`);
const capcutAt = process.argv.indexOf("--capcut");
if (capcutAt > 0) {
  // Only ready scenes are exported (as the app does); --force exports the range as asked.
  const ready = process.argv.includes("--force") ? null : readyRange(plan);
  if (!ready && !process.argv.includes("--force")) {
    console.error("\nNot exported to CapCut: no scene is ready (a picture for every shot).");
    process.exit(2);
  }
  const note = ready ? readyNote(plan, ready) : "";
  if (note) console.log(`\n${note}`);
  const exported = ready && skippedScenes(plan, ready).length > 0 ? await buildEditPlan(owner, videoId, ready) : plan;
  // Named like the app's export ("V3_canh1-5_<video>", the video's next version) unless a name is given;
  // then, as the app does, the video's older versions go (never one with hand changes not pulled in).
  const given = process.argv[capcutAt + 1];
  const named = given && !given.startsWith("--") ? given : undefined;
  const version = named ? 0 : await nextDraftVersion(videoId);
  const scenes = exported.scenes.length ? { from: exported.scenes[0]!.sceneIndex, to: exported.scenes.at(-1)!.sceneIndex } : undefined;
  const draft = await writeCapcutDraft(exported.timeline, { folderName: named ?? versionedDraftName(exported.timeline.name, version, scenes) });
  if (!named) await recordDraftVersion(videoId, version);
  writeFileSync(`${draft.folderPath}/${QA_REPORT_FILE}`, qaReportMarkdown(exported, { folderName: draft.folderName, builtAt: new Date() }));
  if (!named) {
    const cleanup = await removeOlderDrafts(videoId, draft.folderName);
    console.log(`Older versions removed: ${cleanup.removed.length}${cleanup.kept.length ? `; kept (hand edits / open): ${cleanup.kept.join(", ")}` : ""}`);
  }
  console.log(`\nCapCut draft: ${draft.folderPath}`);
}
