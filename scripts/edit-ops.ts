// Read only: the edit operations kept for a video (hand edits and the AI review's fixes), optionally of one scene.
//
//   npx tsx scripts/edit-ops.ts --video <id> [--scene 8]
import { listEditOps } from "../server/modules/edit-plan/overrides-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId) throw new Error("usage: edit-ops.ts --video <id> [--scene n]");
const scene = arg("scene") ? Number(arg("scene")) : undefined;
for (const op of listEditOps(videoId)) {
  const s = (op as { sceneIndex?: number }).sceneIndex;
  if (scene !== undefined && s !== scene) continue;
  console.log(
    `${op.createdAt} ${op.source} ${JSON.stringify(op).slice(0, 260)}`,
  );
}
