import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AssetBox, RequiredAsset } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { thumbnailDataUrl } from "../assets/thumbnails.js";
import { isFreshBuild } from "./fresh-build.js";
import { thumbnailOf } from "./layer-boxes.js";
import { placeAmbientTask } from "./tasks/place-ambient.js";
import type { PickedPicture } from "./thumbnail-locate.js";

/** Where the AI read each sprite on its background: background picture + sprite picture + prompt → box (null: not there). */
const cacheFile = () => join(dataDir(), "cache", "ambient-boxes", "boxes.json");

async function readCache(): Promise<Record<string, AssetBox | null>> {
  try {
    return JSON.parse(await readFile(cacheFile(), "utf8")) as Record<string, AssetBox | null>;
  } catch {
    // none yet
    return {};
  }
}

/**
 * Where each ambient sprite goes on this background, in shares of the background picture (`editPlan.placeAmbient`).
 * Asked once per pair of pictures: a new or changed background (or sprite) is read again. Answers by asset id — null when
 * the thing can't be told apart there, absent when it couldn't be asked (no key, the AI failed).
 */
export async function ambientBoxes(
  caller: { id: string },
  background: PickedPicture,
  sprites: { asset: RequiredAsset; picture: PickedPicture }[],
): Promise<Map<string, AssetBox | null>> {
  const ctx = taskContextFor(caller.id);
  const prompt = promptOf(ctx, placeAmbientTask, "system");
  const keyOf = (picture: PickedPicture) =>
    createHash("sha1")
      .update(JSON.stringify([background.fileId, background.path, picture.fileId, picture.path, prompt]))
      .digest("hex")
      .slice(0, 20);
  const cache = await readCache();
  const out = new Map<string, AssetBox | null>();
  const ask: typeof sprites = [];
  for (const sprite of sprites) {
    const key = keyOf(sprite.picture);
    if (!isFreshBuild() && key in cache) out.set(sprite.asset.id, cache[key]!);
    else ask.push(sprite);
  }
  if (ask.length === 0 || !hasProviderKey(ctx, "claude")) return out;
  try {
    const scene = await thumbnailDataUrl(background);
    const looks = await Promise.all(ask.map((s) => thumbnailOf(s.picture, s.asset)));
    if (!scene || looks.some((l) => !l)) return out;
    const answer = await runTask(
      placeAmbientTask,
      {
        things: ask.map((s, i) => ({ key: `s${i + 1}`, words: s.asset.description.slice(0, 300) })),
        images: [scene, ...looks.map((l) => l!.dataUrl)],
        provider: "claude",
      },
      ctx,
    );
    const read: Record<string, AssetBox | null> = {};
    ask.forEach((sprite, i) => {
      const box = answer.things.find((t) => t.key === `s${i + 1}`)?.box ?? null;
      read[keyOf(sprite.picture)] = box;
      out.set(sprite.asset.id, box);
    });
    await mkdir(dirname(cacheFile()), { recursive: true });
    await writeFile(cacheFile(), JSON.stringify({ ...(await readCache()), ...read }));
  } catch (err) {
    logger.warn("ambient sprites not placed", { error: err instanceof Error ? err.message : String(err) });
  }
  return out;
}
