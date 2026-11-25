// Read only: for some scenes of a video, each picture's description and the file of the image picked for it — to look
// at the image beside its words. With --copy <dir>, the image files are copied there as <scene>-<shot>-<n>.<ext>.
//
//   npx tsx scripts/picks-of-scenes.ts --video <id> --scenes 1-5 [--copy <dir>]
import { copyFileSync, mkdirSync } from "node:fs";
import { extname, join } from "node:path";
import { listSceneResources } from "../server/modules/assets/repo.js";
import { loadPlanSetup } from "../server/modules/edit-plan/plan-setup.js";
import { getDb } from "../server/services/db/client.js";
import { getFileForUser } from "../server/services/storage/files.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
const range = /^(\d+)-(\d+)$/.exec(arg("scenes") ?? "");
if (!videoId || !range)
  throw new Error("usage: picks-of-scenes.ts --video <id> --scenes a-b [--copy dir]");
const [lo, hi] = [Number(range[1]), Number(range[2])];
const copyTo = arg("copy");
const owner = (
  getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as
    | { user_id: string }
    | undefined
)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");
const { version } = loadPlanSetup(user, videoId);
const picks = new Map(listSceneResources(videoId).map((r) => [r.assetId, r]));
if (copyTo) mkdirSync(copyTo, { recursive: true });
let n = 0;
for (const scene of version.scenes.filter((s) => s.index >= lo && s.index <= hi)) {
  for (const a of scene.requiredAssets) {
    if (a.type !== "image" && a.type !== "graphic") continue;
    n += 1;
    const pick = picks.get(a.id);
    const fileId = pick ? /\/api\/files\/([^/?#]+)/.exec(pick.candidate.url)?.[1] : undefined;
    const file = fileId ? getFileForUser(user.id, true, fileId) : null;
    const name = `${scene.index}-${a.shot ?? 0}-${n}${file ? extname(file.originalName ?? "") || ".png" : ""}`;
    if (copyTo && file) copyFileSync(file.absolutePath, join(copyTo, name));
    console.log(`${name} | s${scene.index}/${a.shot ?? "-"} ${a.layer ?? a.type} | ${file ? "picked" : "NO PICK"}\n    ${a.description}`);
  }
}
