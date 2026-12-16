import { randomUUID } from "node:crypto";
import { describeShotForAi } from "../../../shared/shots.js";
import {
  livingCandidate,
  type RequiredAsset,
  type ScriptAnalysisRecord,
  type ScriptScene,
  type User,
} from "../../../shared/types.js";
import { hasProviderKey, MissingApiKeyError, runTask, taskContextFor } from "../../services/ai/task.js";
import { getFileForUser } from "../../services/storage/files.js";
import { logger } from "../../services/logger.js";
import { listSceneResources } from "../assets/repo.js";
import { thumbnailDataUrl } from "../assets/thumbnails.js";
import { getScriptAnalysisById, mergeAnalyzedScenes } from "./repo.js";
import { planAmbienceTask, type AmbienceBackground, type AmbienceThing } from "./tasks/plan-ambience.js";

type Caller = Pick<User, "id" | "role">;

/** Backgrounds looked at in one AI call (each may carry its picture). */
const BACKGROUNDS_PER_CALL = 6;

/** The words of an ambient sprite: what to draw, how it loops, and that it is drawn exactly as in its background. */
export function ambientDescription(thing: Pick<AmbienceThing, "what" | "motion">, background: string): string {
  return (
    `Sprite sheet 8 khung (lưới 4×2) lặp — vật chuyển động của nền: ${thing.what}; ${thing.motion}. ` +
    `Vẽ RIÊNG đúng ${thing.what} như trong ảnh nền (cùng hình dạng, màu, nét, góc nhìn và cỡ), không vẽ thứ gì khác của nền; ` +
    // The still parts stay the background's: drawn again, a few pixels off, they show as two (14/12/2026: a fan's pole).
    `CHỈ vẽ phần thật sự chuyển động, KHÔNG vẽ phần đứng yên gắn với nó (cột, chân đế, hộp nút, thanh treo, chậu, thân cây, nồi, cốc) vì nền đã có; ` +
    `mọi khung cùng chỗ, cùng cỡ, chỉ phần chuyển động thay đổi, khung 8 nối liền về khung 1. ` +
    `Ảnh nền: ${background.replace(/\s+/g, " ").trim().slice(0, 240)}`
  );
}

/** The moving things already named for a background, by its words (the first scene that has them). */
export function ambientByWords(scenes: readonly ScriptScene[]) {
  const known = new Map<string, Pick<RequiredAsset, "description" | "placement" | "box">[]>();
  for (const scene of scenes) {
    for (const bg of scene.requiredAssets) {
      const words = bg.description.trim();
      const sprites = scene.requiredAssets.filter((a) => a.ambientOf === bg.id);
      if (sprites.length === 0 || known.has(words)) continue;
      known.set(words, sprites.map(({ description, placement, box }) => ({ description, placement, box })));
    }
  }
  return known;
}

/**
 * Gives the backgrounds of scenes `indices` their ambient sprites (`RequiredAsset.ambientOf`), without touching the
 * shots or any other picture: the same picture (same words) is looked at once and gets the same sprites in every shot.
 * Backgrounds that already have theirs are skipped, and one whose words already have sprites in ANOTHER scene takes
 * those (the same drawing, never looked at and drawn again). Answers the version as saved and how many were added.
 */
export async function planAmbienceForScenes(
  caller: Caller,
  videoId: string,
  versionId: string,
  indices: readonly number[],
): Promise<{ version: ScriptAnalysisRecord | null; added: number }> {
  const admin = caller.role === "admin";
  const version = getScriptAnalysisById(caller.id, admin, versionId);
  if (!version || version.videoId !== videoId) throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) throw new MissingApiKeyError("claude");
  const wanted = new Set(indices);
  const scenes = version.scenes.filter((s) => wanted.has(s.index));
  const picks = new Map(listSceneResources(videoId).map((r) => [r.assetId, r]));

  // One entry per picture (same words = same picture), with every shot it is the background of.
  const groups = new Map<string, { bg: AmbienceBackground; members: { scene: ScriptScene; asset: RequiredAsset }[] }>();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets.filter(livingCandidate)) {
      if (scene.requiredAssets.some((a) => a.ambientOf === asset.id)) continue;
      const words = asset.description.trim();
      let group = groups.get(words);
      if (!group) {
        const shot = scene.shots?.find((s) => s.order === asset.shot);
        group = {
          bg: {
            key: `n${groups.size + 1}`,
            description: words,
            ...(asset.placement ? { placement: asset.placement } : {}),
            ...(shot ? { shot: describeShotForAi(shot, scene.shots!.length) } : {}),
          },
          members: [],
        };
        groups.set(words, group);
      }
      group.members.push({ scene, asset });
      // The picture: the first pick of these words that is a file of the user's.
      if (!group.bg.image) {
        const pick = picks.get(asset.id);
        const fileId = pick && pick.assetDescription.trim() === words ? /^\/api\/files\/([^/?#]+)$/.exec(pick.candidate.url)?.[1] : undefined;
        const file = fileId ? getFileForUser(caller.id, admin, fileId) : null;
        const image = file && fileId ? await thumbnailDataUrl({ fileId, path: file.absolutePath }).catch(() => null) : null;
        if (image) group.bg.image = image;
      }
    }
  }
  if (groups.size === 0) return { version, added: 0 };

  const known = ambientByWords(version.scenes);
  const all = [...groups.values()].filter((g) => !known.has(g.bg.description));
  const things = new Map<string, AmbienceThing[]>();
  for (let i = 0; i < all.length; i += BACKGROUNDS_PER_CALL) {
    const part = all.slice(i, i + BACKGROUNDS_PER_CALL);
    const out = await runTask(planAmbienceTask, { backgrounds: part.map((g) => g.bg), provider: "claude" }, ctx);
    for (const b of out.backgrounds) things.set(b.key, b.things);
  }

  const additions = new Map<number, RequiredAsset[]>();
  let added = 0;
  for (const group of groups.values()) {
    const sprites =
      known.get(group.bg.description) ??
      (things.get(group.bg.key) ?? []).map((thing) => ({
        description: ambientDescription(thing, group.bg.description),
        placement: `Vật chuyển động của nền, đặt đè đúng chỗ ${thing.what} trong ảnh nền`,
        box: thing.box,
      }));
    for (const sprite of sprites) {
      for (const { scene, asset } of group.members) {
        const list = additions.get(scene.index) ?? [];
        list.push({
          id: randomUUID(),
          type: "image",
          source: "generate",
          layer: "cutout",
          ...sprite,
          ...(asset.shot !== undefined ? { shot: asset.shot } : {}),
          ...(asset.sets?.length ? { sets: asset.sets } : {}),
          ambientOf: asset.id,
        });
        additions.set(scene.index, list);
        added++;
      }
    }
  }
  if (added === 0) return { version, added: 0 };
  // Re-read: another range may have been saved meanwhile; only these scenes are written.
  const fresh = getScriptAnalysisById(caller.id, admin, versionId) ?? version;
  const updated = fresh.scenes.map((scene) => {
    const extra = additions.get(scene.index);
    if (!extra) return scene;
    const have = new Set(scene.requiredAssets.map((a) => a.id));
    const kept = extra.filter((a) => a.ambientOf && have.has(a.ambientOf) && !scene.requiredAssets.some((b) => b.ambientOf === a.ambientOf && b.description === a.description));
    return { ...scene, requiredAssets: [...scene.requiredAssets, ...kept] };
  });
  const saved = mergeAnalyzedScenes(caller.id, admin, versionId, updated, [...additions.keys()]);
  logger.info("ambient sprites planned", { videoId, scenes: [...additions.keys()], added });
  return { version: saved ?? fresh, added };
}
