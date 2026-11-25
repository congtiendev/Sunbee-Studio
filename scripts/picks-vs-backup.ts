// Read only: which pictures of a video differ from a backup (the app's own diff, as the restore dialog shows it), and
// when the picture picked now was uploaded — to tell an import that went to the wrong pictures from a wanted change.
//
//   npx tsx scripts/picks-vs-backup.ts --video <id> [--backup <name part>]
//
// Reads SUNBEE_DATA_DIR like the app (default ./data). Changes nothing.
import { diffPicksAgainstBackup } from "../server/modules/assets/pick-restore.js";
import { loadPlanSetup } from "../server/modules/edit-plan/plan-setup.js";
import { getDb } from "../server/services/db/client.js";
import { listPickBackups } from "../server/services/db/pick-backups.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId)
  throw new Error(
    "usage: picks-vs-backup.ts --video <id> [--backup <name part>]",
  );
const db = getDb();
const owner = (
  db.prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as
    { user_id: string } | undefined
)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");

const backups = listPickBackups();
console.log(
  "backups:\n" +
    backups.map((b) => `  ${b.name} · ${b.kind} · ${b.createdAt}`).join("\n"),
);
const part = arg("backup");
const backup = part ? backups.find((b) => b.name.includes(part)) : backups[0];
if (!backup) throw new Error("no such backup in the listing");
console.log(`comparing with ${backup.name}`);

const { version } = loadPlanSetup(user, videoId);
const items =
  diffPicksAgainstBackup(videoId, backup.name, version.scenes) ?? [];
const uploadedAt = db.prepare(
  "SELECT created_at, name FROM assets WHERE file_id = ? OR id = ?",
);
for (const item of items) {
  const fileId =
    /\/api\/files\/([^/?#]+)/.exec(item.currentUrl ?? "")?.[1] ?? "";
  const asset = fileId
    ? (uploadedAt.get(fileId, fileId) as
        { created_at: string; name: string } | undefined)
    : undefined;
  console.log(
    `s${item.sceneIndex}/${item.shotOrder ?? "-"} ${item.assetId} now=${item.currentUrl ?? "none"} uploaded=${asset?.created_at ?? "?"} :: ${item.description.slice(0, 70)}`,
  );
}
console.log(`${items.length} differ`);
