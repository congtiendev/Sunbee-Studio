// Builds a video exactly as step 3's "Dựng" button does (the same `buildReviewedAndSave`: missing narration read,
// scenes built, the AI's look at the frames with its fixes per the video's "AI tự sửa" switch, the plan saved as what
// the page opens on), then prints what a reviewer needs and writes the plan for `edit-plan-preview.ts`.
//
//   npx tsx scripts/build-video.ts --video <id> [--from <n>] [--to <n>] [--fresh] [--out <dir>]
//
// Reads SUNBEE_DATA_DIR like the app (default ./data): it changes the video like the button does (a new saved build,
// the AI's fixes as edit ops, the box of problems). Used by Claude Code to edit with Sunbee until the video is right.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildReviewedAndSave } from "../server/modules/edit-plan/build-service.js";
import { listIssues } from "../server/modules/edit-plan/review/issues-repo.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId)
  throw new Error(
    "usage: build-video.ts --video <id> [--from n] [--to n] [--fresh] [--out dir]",
  );
const num = (v: string | undefined) =>
  v && /^\d+$/.test(v) ? Number(v) : undefined;
const out = arg("out") ?? "build-out";

const row = getDb()
  .prepare("SELECT user_id FROM videos WHERE id = ?")
  .get(videoId) as { user_id: string | null } | undefined;
const user = row?.user_id ? getUserById(row.user_id) : null;
if (!user) throw new Error("video or its owner not found");

const started = Date.now();
const plan = await buildReviewedAndSave(
  user,
  videoId,
  { fromScene: num(arg("from")), toScene: num(arg("to")) },
  process.argv.includes("--fresh"),
);
const seconds = ((Date.now() - started) / 1000).toFixed(0);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "plan.json"), JSON.stringify(plan, null, 2));

const end = Math.max(
  0,
  ...plan.timeline.visual.map((c) => c.startMs + c.durationMs),
);
const bySeverity = new Map<string, number>();
const byRule = new Map<string, number>();
for (const d of plan.diagnostics) {
  bySeverity.set(d.severity, (bySeverity.get(d.severity) ?? 0) + 1);
  byRule.set(
    `${d.severity}:${d.ruleId}`,
    (byRule.get(`${d.severity}:${d.ruleId}`) ?? 0) + 1,
  );
}
const issues = listIssues(videoId);
const lines = [
  `built in ${seconds}s · scenes ${plan.scenes.map((s) => s.sceneIndex).join(",")} · ${(end / 1000).toFixed(1)} s of video`,
  `diagnostics: ${[...bySeverity].map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`,
  ...[...byRule]
    .filter(([k]) => !k.startsWith("info:"))
    .sort()
    .map(([k, v]) => `  ${k} ×${v}`),
  `review notes: ${
    plan.diagnostics
      .filter((d) => d.ruleId.startsWith("REVIEW_"))
      .map((d) => `${d.ruleId}: ${d.message}`)
      .join(" | ") || "none"
  }`,
  `pictures sent back: ${plan.review?.pictures?.length ?? 0} · proposals waiting: ${plan.review?.proposals?.length ?? 0}`,
  `open issues: ${issues.map((i) => `s${i.sceneIndex ?? "-"}/${i.shotOrder ?? "-"} ${i.kind}${i.picture ? "*" : ""}`).join(", ") || "none"}`,
  `plan written to ${join(out, "plan.json")}`,
];
console.log(lines.join("\n"));
