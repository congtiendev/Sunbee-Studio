import { createHash } from "node:crypto";
import type { ProductPhotoPlan } from "../../../shared/product-images.js";
import type { ScriptScene, User, Video } from "../../../shared/types.js";
import {
  MissingApiKeyError,
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { saveProductPhotoPlan } from "../../services/db/product-images-repo.js";
import { productPhotoPlanTask } from "./tasks/product-photo-plan.js";

type Caller = Pick<User, "id" | "role">;
type SceneText = Pick<ScriptScene, "index" | "narration" | "visualDescription">;

/** What a plan was made from: the scenes' words and pictures (an approved copy of the same scenes keeps its plan). */
export function scriptKeyOf(scenes: SceneText[]): string {
  const text = JSON.stringify(
    scenes.map((s) => [s.index, s.narration ?? "", s.visualDescription]),
  );
  return createHash("sha1").update(text).digest("hex");
}

/** Reads a sales video's analyzed scenes and keeps how many product photos they ask for (and for which scenes). */
export async function makeProductPhotoPlan(
  caller: Caller,
  video: Pick<Video, "id" | "name">,
  version: {
    scenes: SceneText[];
    objectRoster?: { name: string; appearance: string }[];
  },
): Promise<ProductPhotoPlan> {
  const provider = "claude" as const;
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, provider)) throw new MissingApiKeyError(provider);
  const photos = await runTask(
    productPhotoPlanTask,
    {
      videoName: video.name,
      scenes: version.scenes.map((s) => ({
        index: s.index,
        narration: s.narration ?? "",
        visualDescription: s.visualDescription,
      })),
      objects: (version.objectRoster ?? []).map(
        (o) => `${o.name} — ${o.appearance}`,
      ),
      provider,
    },
    ctx,
  );
  return saveProductPhotoPlan(video.id, scriptKeyOf(version.scenes), photos);
}

/** The recurring object the product is: the one shown in the most scenes the plan lists (those are the scenes where the product shows). */
export function productObjectOf(
  plan: ProductPhotoPlan,
  version: {
    scenes: SceneText[];
    objectRoster?: { name: string; appearance: string }[];
  },
): { name: string; appearance: string } | null {
  const shown = new Set(plan.photos.flatMap((p) => p.scenes));
  const texts = version.scenes
    .filter((s) => shown.has(s.index))
    .map((s) => s.visualDescription);
  let best: { name: string; appearance: string } | null = null;
  let bestCount = 0;
  for (const object of version.objectRoster ?? []) {
    const count = texts.filter((t) => t.includes(object.name)).length;
    if (count > bestCount) {
      best = object;
      bestCount = count;
    }
  }
  return best;
}

/** The product as the script describes it, as "name: look"; the video's name when no object is named in those scenes. */
export function productOf(
  videoName: string,
  plan: ProductPhotoPlan,
  version: {
    scenes: SceneText[];
    objectRoster?: { name: string; appearance: string }[];
  },
): string {
  const object = productObjectOf(plan, version);
  return object ? `${object.name}: ${object.appearance}` : videoName;
}
