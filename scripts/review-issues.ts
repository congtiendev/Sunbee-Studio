// Prints the box of problems the AI's review could not put right (open ones) as a report: what it saw, what was tried,
// the builder's rules that touched the shot and the shot's frame. For whoever fixes the builder's rules.
//
//   npx tsx scripts/review-issues.ts                 every video with open problems
//   npx tsx scripts/review-issues.ts --video <id>    one video
//
// Reads SUNBEE_DATA_DIR like the app (default: ./data). Only reads.
import { issuesMarkdown, listIssues } from "../server/modules/edit-plan/review/issues-repo.js";
import { getDb } from "../server/services/db/client.js";

const at = process.argv.indexOf("--video");
const ids =
  at > 0 && process.argv[at + 1]
    ? [process.argv[at + 1]!]
    : (getDb().prepare("SELECT DISTINCT video_id FROM review_issues WHERE status = 'open' ORDER BY video_id").all() as { video_id: string }[]).map((row) => row.video_id);

if (ids.length === 0) console.log("Không có lỗi nào đang mở.");
for (const id of ids) console.log(issuesMarkdown(id, listIssues(id)));
