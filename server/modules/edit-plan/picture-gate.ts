import { needsImage, type ScriptScene } from "../../../shared/types.js";
import { listSceneResources } from "../assets/repo.js";
import { loadPlanSetup, type Caller } from "./plan-setup.js";

/**
 * The video is made IN ORDER: a scene enters the plan (and a CapCut export) only when it and every scene before it
 * have their shots planned and a picture picked for every image they need. The plan then goes from the first scene
 * to the last of that unbroken run — never a later scene across a gap.
 */

/** A scene whose shots are planned and whose every image (not editor text / a plain colour) has a pick. */
export function hasAllPictures(
  scene: ScriptScene,
  picked: ReadonlySet<string>,
): boolean {
  if ((scene.shots?.length ?? 0) === 0) return false;
  return scene.requiredAssets.every(
    (asset) =>
      !(asset.type === "image" || asset.type === "graphic") ||
      !needsImage(asset) ||
      // An ambient sprite brings a background to life; without it the background still stands.
      Boolean(asset.ambientOf) ||
      picked.has(asset.id),
  );
}

/** The last scene of the unbroken run of ready scenes from the first one, the first scene, and the next not-ready scene. */
export function picturesReadyThrough(
  scenes: ScriptScene[],
  picked: ReadonlySet<string>,
): { first: number; through: number | null; next: number | null } {
  const ordered = [...scenes].sort((a, b) => a.index - b.index);
  let through: number | null = null;
  for (const scene of ordered) {
    if (!hasAllPictures(scene, picked))
      return { first: ordered[0]?.index ?? 1, through, next: scene.index };
    through = scene.index;
  }
  return { first: ordered[0]?.index ?? 1, through, next: null };
}

export class PicturesNotReadyError extends Error {}

/**
 * The scene range a plan may be built for: what was asked, cut to the ready run. Throws `PicturesNotReadyError`
 * when the asked start lies beyond it (scenes are made one after another) or no scene is ready yet.
 */
export function pictureGatedRange(
  caller: Caller,
  videoId: string,
  asked: { fromScene?: number; toScene?: number },
): { range: { fromScene: number; toScene: number }; nextScene: number | null } {
  const { version, video } = loadPlanSetup(caller, videoId);
  if (video.videoFormat === "code") {
    // A code video has no pictures to pick: its film is its pictures, and its builder stops at the first scene the film
    // hasn't made (`buildCodePlan`, warning `notRendered`).
    const indexes = version.scenes.map((s) => s.index);
    const first = Math.min(...indexes);
    const last = Math.max(...indexes);
    return { range: { fromScene: Math.max(first, asked.fromScene ?? first), toScene: Math.min(last, asked.toScene ?? last) }, nextScene: null };
  }
  const picked = new Set(
    listSceneResources(videoId).map((pick) => pick.assetId),
  );
  const { first, through, next } = picturesReadyThrough(version.scenes, picked);
  if (through === null) {
    throw new PicturesNotReadyError(
      `Cảnh ${next ?? first} chưa đủ ảnh — video được làm lần lượt từ cảnh ${first}: lên shot và chọn đủ ảnh cho cảnh này ở bước Tài nguyên trước.`,
    );
  }
  const fromScene = asked.fromScene ?? first;
  if (fromScene > through) {
    throw new PicturesNotReadyError(
      `Chưa dựng được từ cảnh ${fromScene}: cảnh ${next} chưa đủ ảnh. Video được làm lần lượt — hiện chỉ dựng được tới cảnh ${through}.`,
    );
  }
  const toScene = Math.min(asked.toScene ?? through, through);
  return { range: { fromScene, toScene }, nextScene: next };
}
