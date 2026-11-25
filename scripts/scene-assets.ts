// Read only: the pictures planned for some scenes of a video — layer, shot, description, placement, box — as the
// builder reads them.
//
//   npx tsx scripts/scene-assets.ts --video <id> --scenes 6,10
import { loadPlanSetup } from "../server/modules/edit-plan/plan-setup.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
const scenes = (arg("scenes") ?? "").split(",").map(Number).filter(Boolean);
if (!videoId || scenes.length === 0)
  throw new Error("usage: scene-assets.ts --video <id> --scenes 6,10");
const owner = (
  getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as
    { user_id: string } | undefined
)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");
const { version } = loadPlanSetup(user, videoId);
for (const scene of version.scenes.filter((s) => scenes.includes(s.index))) {
  console.log(`=== scene ${scene.index}`);
  for (const a of scene.requiredAssets)
    console.log(
      `  [${a.shot ?? "-"}] ${a.layer ?? a.type} :: ${a.description.slice(0, 90)}\n      placement: ${a.placement ?? "-"}\n      box: ${a.box ? JSON.stringify(a.box) : "-"}`,
    );
}
