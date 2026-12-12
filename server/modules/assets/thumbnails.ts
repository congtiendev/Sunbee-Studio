import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "../../env.js";
import type { SceneResource, ScriptScene, User } from "../../../shared/types.js";
import { thumbnailsOf } from "../../../shared/shot-thumbnail.js";
import { getFileForUser } from "../../services/storage/files.js";

/** A shot's scene thumbnail that has a picture on disk (`shared/shot-thumbnail.ts`). */
export interface PickedThumbnail {
  sceneIndex: number;
  shotOrder: number;
  /** The thumbnail's slot id. */
  id: string;
  fileId: string;
  path: string;
  /** The pick (its file) — what a stored result made with it must match to still count. */
  url: string;
  /** The URL the page shows it from. */
  previewUrl: string;
}

export const thumbnailKey = (sceneIndex: number, shotOrder: number) => `${sceneIndex}/${shotOrder}`;

/**
 * The scene thumbnails of these scenes that are picked and still hold: picked for the shot's words as they are now (a
 * thumbnail drawn for other pictures shows another shot — it is not used, the shot is made and built as before).
 */
export function pickedThumbnails(
  caller: Pick<User, "id" | "role">,
  picks: ReadonlyMap<string, SceneResource>,
  scenes: ScriptScene[],
): Map<string, PickedThumbnail> {
  const admin = caller.role === "admin";
  const out = new Map<string, PickedThumbnail>();
  for (const { scene, shot, id, description } of thumbnailsOf(scenes)) {
    const pick = picks.get(id);
    if (!pick || pick.assetDescription.trim() !== description.trim()) continue;
    const fileId = /^\/api\/files\/([^/?#]+)$/.exec(pick.candidate.url)?.[1];
    const file = fileId ? getFileForUser(caller.id, admin, fileId) : null;
    if (!fileId || !file) continue;
    out.set(thumbnailKey(scene.index, shot.order), {
      sceneIndex: scene.index,
      shotOrder: shot.order,
      id,
      fileId,
      path: file.absolutePath,
      url: pick.candidate.url,
      previewUrl: pick.candidate.previewUrl ?? pick.candidate.url,
    });
  }
  return out;
}

/** A JPEG of a scene thumbnail small enough to send to an AI (the whole frame), cached by file. */
export async function thumbnailDataUrl(thumbnail: Pick<PickedThumbnail, "fileId" | "path">, px = 768): Promise<string | null> {
  const out = join(dataDir(), "cache", "scene-thumbnails", `${thumbnail.fileId}_${px}.jpg`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-i",
        thumbnail.path,
        "-vf",
        `scale=${px}:${px}:force_original_aspect_ratio=decrease`,
        "-frames:v",
        "1",
        "-q:v",
        "3",
        out,
      ]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (!ok) return null;
  }
  return `data:image/jpeg;base64,${(await readFile(out)).toString("base64")}`;
}
