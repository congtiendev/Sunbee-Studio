import {
  photosBySlot,
  needsProductImages,
  type ProductPhotoNeed,
  type VideoProductImage,
} from "../../../shared/product-images.js";
import { swapAssetSource } from "../../../shared/asset-source.js";
import type {
  AssetCandidate,
  ScriptAnalysisRecord,
  ScriptScene,
  User,
} from "../../../shared/types.js";
import {
  getProductPhotoPlan,
  listProductImages,
} from "../../services/db/product-images-repo.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { getScriptAnalysisById, updateAnalyzedScenes } from "../script/repo.js";
import { productObjectOf } from "./product-photo-plan-service.js";
import {
  clearSceneResources,
  createLibraryAsset,
  libraryAssetsOfFile,
  setSceneResource,
} from "./repo.js";

type Caller = Pick<User, "id" | "role">;

/** The pictures of the scenes that show the product: where the planned shots draw it, by its name. */
function productAssetIds(
  scenes: ScriptScene[],
  need: ProductPhotoNeed,
  name: string,
): string[] {
  const wanted = name.toLowerCase();
  return scenes
    .filter((scene) => need.scenes.includes(scene.index))
    .flatMap((scene) => scene.requiredAssets)
    .filter(
      (asset) =>
        asset.type === "image" &&
        asset.sourceLock !== "drawn" &&
        (asset.drawnDescription ?? asset.description)
          .toLowerCase()
          .includes(wanted),
    )
    .map((asset) => asset.id);
}

/**
 * The product photos of a sales video, laid into the planned shots as if the code had made those pictures: every picture
 * that draws the product in the scenes of a place of the photo plan becomes a real photo (the app's "ảnh thật" source,
 * pinned so) whose pick is the photo added for that place. Nothing is drawn for them. Returns the version as it is after.
 */
export function insertProductPhotos(
  caller: Caller,
  videoId: string,
  versionId: string,
): { version: ScriptAnalysisRecord; inserted: number } | null {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  const version = getScriptAnalysisById(caller.id, admin, versionId);
  if (!video || !version || !needsProductImages(video.videoGenre)) return null;
  const plan = getProductPhotoPlan(videoId);
  const object = plan ? productObjectOf(plan, version) : null;
  if (!plan || !object) return null;

  const photos = photosBySlot(listProductImages(videoId), plan.photos.length);
  let scenes = version.scenes;
  const photoOf = new Map<string, VideoProductImage>();
  const changed: string[] = [];
  plan.photos.forEach((need, i) => {
    const photo = photos[i];
    if (!photo) return;
    for (const id of productAssetIds(scenes, need, object.name)) {
      if (photoOf.has(id)) continue;
      const swapped = swapAssetSource(scenes, id, "real", version.visualPlan);
      if (!swapped) continue;
      scenes = swapped.scenes;
      changed.push(...swapped.changedIds);
      for (const slot of swapped.slotIds)
        if (!photoOf.has(slot)) photoOf.set(slot, photo);
    }
  });
  if (photoOf.size === 0) return { version, inserted: 0 };

  const saved =
    updateAnalyzedScenes(caller.id, admin, version.id, scenes) ?? version;
  // The drawn pictures' picks go; the product photo is each one's pick now.
  clearSceneResources(videoId, changed);
  const candidates = new Map<string, AssetCandidate>();
  for (const photo of new Set(photoOf.values())) {
    const libraryId =
      libraryAssetsOfFile(caller.id, admin, photo.fileId)[0]?.id ??
      createLibraryAsset(caller.id, {
        fileId: photo.fileId,
        mediaType: "image",
        name: photo.name,
        tags: ["anh-san-pham"],
        description: `Ảnh sản phẩm: ${object.name}`,
      });
    const url = `/api/files/${photo.fileId}`;
    candidates.set(photo.id, {
      sourceKey: "library",
      externalId: libraryId,
      mediaType: "image",
      title: photo.name,
      previewUrl: url,
      url,
      description: `Ảnh sản phẩm: ${object.name}`,
    });
  }
  const assets = new Map(
    saved.scenes.flatMap((s) => s.requiredAssets).map((a) => [a.id, a]),
  );
  for (const [assetId, photo] of photoOf) {
    const asset = assets.get(assetId);
    if (asset)
      setSceneResource(caller.id, {
        videoId,
        assetId,
        assetDescription: asset.description,
        candidate: candidates.get(photo.id)!,
      });
  }
  return { version: saved, inserted: photoOf.size };
}
