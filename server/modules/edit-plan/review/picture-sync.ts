import type { User } from "../../../../shared/types.js";
import { listSceneResources } from "../../assets/repo.js";
import { loadPlanSetup } from "../plan-setup.js";
import { resolvePictureIssuesOfScenes } from "./issues-repo.js";
import { sceneHasMissing } from "./pictures-to-redo.js";

/**
 * A picture was just picked for an asset (the user brought back what was missing): when that completes its SHOT —
 * every drawn picture of the shot has an image now — the open picture problems of that shot close by themselves (user
 * 23/11/2026: supplying the missing pictures clears the box). Only that shot: a problem about another shot's picture
 * stays. One closed too early comes back on the next build (its review finds it again).
 */
export function settlePictureIssues(
  caller: Pick<User, "id" | "role">,
  videoId: string,
  assetId: string,
): void {
  try {
    const { version } = loadPlanSetup(caller, videoId);
    const scene = version.scenes.find((s) =>
      s.requiredAssets.some((a) => a.id === assetId),
    );
    if (!scene) return;
    const shot = scene.requiredAssets.find((a) => a.id === assetId)?.shot;
    const picked = new Map(
      listSceneResources(videoId).map(
        (r) => [r.assetId, r.candidate.url] as const,
      ),
    );
    if (!sceneHasMissing(scene, picked, shot))
      resolvePictureIssuesOfScenes(videoId, [scene.index], shot);
  } catch {
    // No analysed script or the video is gone: nothing to settle.
  }
}
