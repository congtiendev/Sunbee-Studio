// Read only: what the box of problems in step 3 shows for a video — the pictures to make or check, and the open
// problems (picture or rule) — plus how far a build would reach now. The same functions the page uses.
//
//   npx tsx scripts/video-status.ts --video <id>
import { pictureCheckProblems } from "../server/modules/assets/picture-check.js";
import { earlierPicksOf, listSceneResources } from "../server/modules/assets/repo.js";
import { pictureGatedRange } from "../server/modules/edit-plan/picture-gate.js";
import { loadPlanSetup } from "../server/modules/edit-plan/plan-setup.js";
import { listIssues } from "../server/modules/edit-plan/review/issues-repo.js";
import { picturesToRedo } from "../server/modules/edit-plan/review/pictures-to-redo.js";
import { currentReview } from "../server/modules/edit-plan/review/review-loop.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const i = process.argv.indexOf("--video");
const videoId = i > 0 ? process.argv[i + 1] : undefined;
if (!videoId) throw new Error("usage: video-status.ts --video <id>");
const owner = (
  getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as
    { user_id: string } | undefined
)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");

const { version } = loadPlanSetup(user, videoId);
const picked = new Map(
  listSceneResources(videoId).map(
    (r) => [r.assetId, r.candidate.previewUrl ?? r.candidate.url] as const,
  ),
);
const { pictures } = await currentReview(user, videoId);
const toMake = picturesToRedo(
  version.scenes,
  picked,
  pictures,
  pictureCheckProblems(user, videoId),
  earlierPicksOf(videoId),
  new Set<string>(),
  (version.characterRoster ?? []).map((c) => c.name).filter((n) => n.length > 1),
);
console.log(`pictures to make or check (${toMake.length}):`);
for (const item of toMake)
  console.log(
    `  s${item.sceneIndex}/${item.shotOrder ?? "-"} ${item.reason}${item.tries ? ` (made ${item.tries}×${item.dropAdvised ? ", leave out?" : ""})` : ""} :: ${item.description.slice(0, 80)}`,
  );
const issues = listIssues(videoId);
console.log(`open problems (${issues.length}):`);
for (const issue of issues)
  console.log(
    `  s${issue.sceneIndex ?? "-"}/${issue.shotOrder ?? "-"} ${issue.kind}${issue.picture ? " (picture)" : " (rule)"} :: ${issue.problem.slice(0, 90)}`,
  );
try {
  const gated = pictureGatedRange(user, videoId, {});
  console.log(
    `a build now reaches scenes ${gated.range.fromScene ?? 1}–${gated.range.toScene}${gated.nextScene ? ` (scene ${gated.nextScene} still misses pictures)` : ""}`,
  );
} catch (err) {
  console.log(
    `a build now: ${err instanceof Error ? err.message : String(err)}`,
  );
}
