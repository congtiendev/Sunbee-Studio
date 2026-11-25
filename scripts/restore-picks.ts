// Puts pictures back from a backup with the app's own restore (as the "Khôi phục ảnh từ sao lưu" dialog does): the
// differing pictures of the given scenes, optionally only those whose current picture was uploaded in a time window
// (the wrong import). Without --apply it only lists. The restore is a batch: "Hoàn tác lần nhập" undoes it.
//
//   npx tsx scripts/restore-picks.ts --video <id> --backup <name part> --scenes 1-5 [--uploaded-from <iso> --uploaded-to <iso>] [--apply]
import {
  diffPicksAgainstBackup,
  restorePicksFromBackup,
} from "../server/modules/assets/pick-restore.js";
import { loadPlanSetup } from "../server/modules/edit-plan/plan-setup.js";
import { getDb } from "../server/services/db/client.js";
import { listPickBackups } from "../server/services/db/pick-backups.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
const part = arg("backup");
const scenes = /^(\d+)-(\d+)$/.exec(arg("scenes") ?? "");
if (!videoId || !part || !scenes)
  throw new Error(
    "usage: restore-picks.ts --video <id> --backup <name part> --scenes a-b [--uploaded-from iso --uploaded-to iso] [--apply]",
  );
const [lo, hi] = [Number(scenes[1]), Number(scenes[2])];
const from = arg("uploaded-from");
const to = arg("uploaded-to");

const db = getDb();
const owner = (
  db.prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as
    { user_id: string } | undefined
)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");
const backup = listPickBackups().find((b) => b.name.includes(part));
if (!backup) throw new Error("no such backup in the listing");

const { version } = loadPlanSetup(user, videoId);
const uploadedAt = db.prepare(
  "SELECT created_at FROM assets WHERE file_id = ? OR id = ?",
);
const chosen = (
  diffPicksAgainstBackup(videoId, backup.name, version.scenes) ?? []
).filter((item) => {
  if (item.sceneIndex < lo || item.sceneIndex > hi) return false;
  if (!from && !to) return true;
  const fileId =
    /\/api\/files\/([^/?#]+)/.exec(item.currentUrl ?? "")?.[1] ?? "";
  const at = (
    uploadedAt.get(fileId, fileId) as { created_at: string } | undefined
  )?.created_at;
  return Boolean(at && (!from || at >= from) && (!to || at <= to));
});
for (const item of chosen)
  console.log(
    `s${item.sceneIndex}/${item.shotOrder ?? "-"} ${item.assetId} ${item.currentUrl ?? "none"} → ${item.backupUrl}`,
  );
if (!process.argv.includes("--apply")) {
  console.log(`${chosen.length} would be restored (add --apply)`);
} else {
  const done = restorePicksFromBackup(
    user.id,
    videoId,
    backup.name,
    chosen.map((i) => i.assetId),
    version.scenes,
  );
  console.log(
    done
      ? `restored ${done.restored} · batch ${done.batchId} (undo: "Hoàn tác lần nhập")`
      : "backup not found",
  );
}
