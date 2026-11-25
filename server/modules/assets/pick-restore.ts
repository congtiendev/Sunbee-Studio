import { randomUUID } from "node:crypto";
import type {
  AssetCandidate,
  PickRestoreItem,
  ScriptScene,
} from "../../../shared/types.js";
import {
  ensureRecentPickBackup,
  readBackupPicks,
} from "../../services/db/pick-backups.js";
import { listSceneResources, setSceneResource } from "./repo.js";

/**
 * Which pictures a backup picked differently from now — the ones a wrong import or a re-plan changed — so the user can
 * put chosen ones back. Only assets that still exist in the video's scenes count (the picture of an asset a re-plan
 * dropped has nothing to be put back on).
 */
export function diffPicksAgainstBackup(
  videoId: string,
  name: string,
  scenes: ScriptScene[],
): PickRestoreItem[] | null {
  const backed = readBackupPicks(name, videoId);
  if (!backed) return null;
  const where = new Map<
    string,
    { sceneIndex: number; shotOrder?: number; description: string }
  >();
  for (const scene of scenes)
    for (const asset of scene.requiredAssets)
      where.set(asset.id, {
        sceneIndex: scene.index,
        ...(asset.shot !== undefined ? { shotOrder: asset.shot } : {}),
        description: asset.description,
      });
  const now = new Map(
    listSceneResources(videoId).map((r) => [r.assetId, r.candidate]),
  );
  const items: PickRestoreItem[] = [];
  for (const pick of backed) {
    const place = where.get(pick.assetId);
    if (!place) continue;
    let before: AssetCandidate;
    try {
      before = JSON.parse(pick.candidateJson) as AssetCandidate;
    } catch {
      continue;
    }
    const current = now.get(pick.assetId);
    if (current && current.url === before.url) continue;
    items.push({
      assetId: pick.assetId,
      sceneIndex: place.sceneIndex,
      ...(place.shotOrder !== undefined ? { shotOrder: place.shotOrder } : {}),
      description: place.description.replace(/\s+/g, " ").trim().slice(0, 110),
      backupUrl: before.previewUrl ?? before.url,
      ...(current ? { currentUrl: current.previewUrl ?? current.url } : {}),
    });
  }
  return items.sort(
    (a, b) =>
      a.sceneIndex - b.sceneIndex || (a.shotOrder ?? 0) - (b.shotOrder ?? 0),
  );
}

/**
 * Puts the chosen pictures back as the backup had them. It is itself a batch, so "Hoàn tác lần nhập" undoes a restore
 * too; a backup of the current picks is made first (when none is recent).
 */
export function restorePicksFromBackup(
  userId: string,
  videoId: string,
  name: string,
  assetIds: string[],
  scenes: ScriptScene[],
): { restored: number; batchId: string } | null {
  const items = diffPicksAgainstBackup(videoId, name, scenes);
  if (!items) return null;
  const backed = new Map(
    (readBackupPicks(name, videoId) ?? []).map((p) => [p.assetId, p]),
  );
  ensureRecentPickBackup("restore");
  const batchId = `restore:${randomUUID()}`;
  let restored = 0;
  for (const item of items) {
    if (!assetIds.includes(item.assetId)) continue;
    const pick = backed.get(item.assetId);
    if (!pick) continue;
    setSceneResource(userId, {
      videoId,
      assetId: item.assetId,
      assetDescription: pick.assetDescription,
      candidate: JSON.parse(pick.candidateJson) as AssetCandidate,
      batchId,
    });
    restored += 1;
  }
  return { restored, batchId };
}
