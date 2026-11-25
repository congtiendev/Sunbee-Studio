// Leaves one item (a picture over a background, not the shot) out of a video — the same edit as step 3's "Bỏ chi tiết
// này" button (`layer.drop`). Without --asset it lists the pictures the check still finds wrong, with their ids.
//
//   npx tsx scripts/drop-item.ts --video <id>                              list (only reads)
//   npx tsx scripts/drop-item.ts --video <id> --scene <n> --asset <assetId> leave it out
import { pictureCheckProblems } from "../server/modules/assets/picture-check.js";
import { addEditOps } from "../server/modules/edit-plan/overrides-repo.js";
import { parseOps } from "../server/modules/edit-plan/overrides-service.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId) throw new Error("usage: drop-item.ts --video <id> [--scene <n> --asset <assetId>]");
const owner = (getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as { user_id: string } | undefined)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");

const assetId = arg("asset");
if (assetId) {
  const [op] = parseOps([{ kind: "layer.drop", sceneIndex: Number(arg("scene")), assetId }]);
  const [saved] = addEditOps(user.id, videoId, [op!], "sunbee");
  console.log(`left out: ${assetId} (edit ${saved!.id})`);
}
console.log("pictures the check still finds wrong:");
for (const item of pictureCheckProblems(user, videoId))
  console.log(`  ${item.assetId}  s${item.sceneIndex}/${item.shotOrder ?? "-"}${item.dropAdvised ? " (leave out?)" : ""} :: ${item.description.slice(0, 90)}`);
