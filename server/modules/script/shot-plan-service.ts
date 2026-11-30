import { randomUUID } from "node:crypto";
import {
  SPOKEN_CHARS_PER_SECOND,
  defaultModelFor,
} from "../../../shared/script-cost-estimate.js";
import {
  shotDesignProblems,
  shotsVoiceCarries,
  type ReviewShot,
} from "./shot-design-review.js";
import { descriptionKey } from "../../../shared/real-backgrounds.js";
import { isSpriteSheetText } from "../../../shared/prompt-lock.js";
import { drawsLargeObject } from "../../../shared/real-items.js";
import type {
  RequiredAsset,
  ScriptAnalysisRecord,
  ScriptPlanShotsRequest,
  ScriptPlanShotsResponse,
  ScriptScene,
  User,
  VisualPlan,
} from "../../../shared/types.js";
import {
  MissingApiKeyError,
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { getTemplateById } from "../../services/db/style-templates-repo.js";
import { ensureRecentPickBackup } from "../../services/db/pick-backups.js";
import { logger } from "../../services/logger.js";
import { clearSceneResources } from "../assets/repo.js";
import { resolvePictureIssuesOfScenes } from "../edit-plan/review/issues-repo.js";
import {
  videoFrameRatioFor,
  videoGenreWordsFor,
  visualStyleFor,
} from "./context-loader.js";
import { editSkillRules } from "./edit-skill-rules.js";
import { furnitureFaultText, furnitureFaults } from "./furniture-check.js";
import { detachedHandsFaults, detachedHandsText } from "./hands-check.js";
import { planEditForVideo } from "./plan-edit-service.js";
import {
  getScriptAnalysisById,
  mergeAnalyzedScenes,
  setVisualPlan,
} from "./repo.js";
import { planReuseTask } from "./tasks/plan-reuse.js";
import {
  pickedAssetIdsOf,
  realBackgroundsFor,
  realSwitchesOf,
} from "./real-backgrounds-service.js";
import { planShotsTask } from "./tasks/plan-shots.js";

type Caller = Pick<User, "id" | "role">;

/** Scenes in one planning call: each scene's answer is long (shots + images per shot), and a small batch stays focused. */
export const PLAN_SHOTS_BATCH = 4;
/** At most this many already-planned pictures shown for reuse (the nearest scenes first). */
const LIBRARY_ITEMS = 60;

const isSheet = (asset: RequiredAsset) => isSpriteSheetText(asset.description);
const needsPicture = (asset: RequiredAsset) =>
  asset.type === "image" || asset.type === "graphic";

/**
 * Gives each re-planned asset the id of the old asset it is (same type and description, each old one used
 * once), so its pick survives; genuinely new assets keep the fresh id the plan gave them. A background made a real
 * photo is the same asset as its drawn description ("nền ảnh thật" keeps it in `drawnDescription`).
 */
function keepAssetIds(
  before: RequiredAsset[],
  after: RequiredAsset[],
): RequiredAsset[] {
  const unused = [...before];
  return after.map((asset) => {
    const i = unused.findIndex(
      (old) =>
        old.type === asset.type &&
        descriptionKey(old.drawnDescription ?? old.description) ===
          descriptionKey(asset.description),
    );
    if (i === -1) return asset;
    const [match] = unused.splice(i, 1);
    // A picture the user pinned as real or drawn by hand stays so after planning again.
    if (match!.sourceLock) {
      return {
        ...asset,
        id: match!.id,
        description: match!.description,
        sourceLock: match!.sourceLock,
        ...(match!.drawnDescription !== undefined
          ? { drawnDescription: match!.drawnDescription }
          : {}),
      };
    }
    return { ...asset, id: match!.id };
  });
}

/** The pictures of a planned scene that break "the background stays, the subject moves" — a sprite sheet that draws the whole frame. */
function fullFrameSheets(scene: {
  requiredAssets: RequiredAsset[];
}): RequiredAsset[] {
  return scene.requiredAssets.filter(
    (a) =>
      isSheet(a) &&
      (a.layer === "scene" ||
        /khung hình (hoàn chỉnh|đầy đủ)/i.test(a.description)),
  );
}

/** A soft thing a character can be inside of (a sprite laid over it shows the seam). */
const SOFT_THING =
  /trên giường|trong chăn|dưới chăn|nửa người trong chăn|lọt (?:trong )?sofa|trong bồn tắm/i;
/** Framings where a body cut at the frame's bottom edge hides the contact. */
const CLOSE = new Set(["closeUp", "extremeCloseUp"]);

/** Cutouts of a named character inside a soft thing (in bed, in the duvet…) on a shot that isn't a close-up. */
function softSprites(
  scene: {
    shots: { order: number; shotSize?: string }[];
    requiredAssets: RequiredAsset[];
  },
  names: string[],
): RequiredAsset[] {
  return scene.requiredAssets.filter((a) => {
    if (
      a.layer !== "cutout" ||
      !needsPicture(a) ||
      !SOFT_THING.test(a.description)
    )
      return false;
    if (!names.some((n) => a.description.includes(n))) return false;
    const shot = scene.shots.find((s) => s.order === a.shot);
    return !shot || !CLOSE.has(shot.shotSize ?? "");
  });
}

/** Close-up shots whose character cutout sits on a background that isn't a soft-focus one made for the close-up. */
function closeOnSharp(
  scene: {
    shots: { order: number; shotSize?: string }[];
    requiredAssets: RequiredAsset[];
  },
  names: string[],
): number[] {
  return scene.shots
    .filter((shot) => CLOSE.has(shot.shotSize ?? ""))
    .filter((shot) => {
      const own = scene.requiredAssets.filter((a) => a.shot === shot.order);
      const person = own.some(
        (a) =>
          a.layer === "cutout" &&
          needsPicture(a) &&
          names.some((n) => a.description.includes(n)),
      );
      const bg = own.find((a) => a.layer === "scene" && needsPicture(a));
      return (
        person &&
        bg !== undefined &&
        !/xoá phông|xóa phông|bokeh|mờ mạnh|hậu cảnh mờ/i.test(
          `${bg.description} ${bg.placement ?? ""}`,
        )
      );
    })
    .map((shot) => shot.order);
}

/** Sprite sheets with more frames than their shot can play (≈ 8 frames per 1.5 s). */
function denseSprites(scene: {
  shots: { order: number; durationSec?: number }[];
  requiredAssets: RequiredAsset[];
}) {
  return scene.requiredAssets.flatMap((asset) => {
    if (!isSheet(asset)) return [];
    const frames = Number(/(\d+)\s*khung/i.exec(asset.description)?.[1] ?? 0);
    const sec =
      scene.shots.find((s) => s.order === asset.shot)?.durationSec ?? 0;
    return frames > 0 && sec > 0 && frames > Math.ceil((8 * sec) / 1.5)
      ? [{ asset, frames, sec }]
      : [];
  });
}

/** A scene of 6 s or more told in one shot (one long take, one angle). */
function singleShotScene(
  scene: { shots: unknown[] },
  sceneSec: number,
): boolean {
  return scene.shots.length === 1 && sceneSec >= 6;
}

/** The shared-pictures plan entries that touch these scenes, in words. */
function sharedPlanFor(
  plan: VisualPlan | undefined,
  indices: number[],
): string | undefined {
  if (!plan) return undefined;
  const touches = (scenes: number[]) => scenes.some((i) => indices.includes(i));
  const lines = [
    ...plan.locations
      .filter((l) => touches(l.scenes))
      .map(
        (l) =>
          `- NƠI \"${l.name}\" (cảnh ${l.scenes.join(", ")}) — nền không người: \"${l.description}\". Mỗi góc là một ảnh riêng, mô tả = mô tả nơi + \", góc máy: <góc>\"; các góc: ${l.angles.map((a) => `\"${a}\"`).join(" / ") || "tuỳ"}`,
      ),
    ...plan.sprites
      .filter((s) => touches(s.scenes))
      .map(
        (s) =>
          `- SPRITE ${s.character} — ${s.pose}, ${s.motion} (cảnh ${s.scenes.join(", ")}): mô tả giống hệt nhau ở mọi cảnh này`,
      ),
    ...(plan.notes ? [`Lưu ý: ${plan.notes}`] : []),
  ];
  return lines.length ? lines.join("\n") : undefined;
}

/** Pictures already planned in other scenes — backgrounds and sprites first, nearest scenes first — with where and how often. */
function libraryFor(
  scenes: ScriptScene[],
  indices: number[],
): string | undefined {
  const byKey = new Map<
    string,
    { description: string; kind: string; scenes: number[] }
  >();
  // The set names other scenes already use: a set seen again is named the same, so its pictures share a reference.
  const setNames = new Set<string>();
  for (const scene of scenes) {
    if (indices.includes(scene.index)) continue;
    for (const asset of scene.requiredAssets) {
      if (!needsPicture(asset)) continue;
      for (const name of asset.sets ?? []) setNames.add(name);
      const kind = isSheet(asset)
        ? "sprite"
        : asset.layer === "scene"
          ? "nền"
          : "cutout";
      const key = descriptionKey(asset.description);
      const entry = byKey.get(key) ?? {
        description: asset.description,
        kind,
        scenes: [],
      };
      entry.scenes.push(scene.index);
      byKey.set(key, entry);
    }
  }
  const from = Math.min(...indices);
  const distance = (e: { scenes: number[] }) =>
    Math.min(...e.scenes.map((i) => Math.abs(i - from)));
  const rank = (kind: string) => (kind === "cutout" ? 1 : 0);
  const items = [...byKey.values()]
    .sort((a, b) => rank(a.kind) - rank(b.kind) || distance(a) - distance(b))
    .slice(0, LIBRARY_ITEMS);
  if (items.length === 0) return undefined;
  const lines = items.map(
    (e) =>
      `- \"${e.description}\" | ${e.kind} | cảnh ${[...new Set(e.scenes)].join(", ")} (${e.scenes.length} lần)`,
  );
  if (setNames.size)
    lines.push(
      `Tên BỘ đã dùng (\`sets\` — ảnh thấy lại bộ nào thì ghi ĐÚNG tên đó): ${[...setNames].join("; ")}`,
    );
  return lines.join("\n");
}

/**
 * Plans the shots and pictures of a few scenes of a video's analysis (the prompt step runs this before writing
 * their prompts; the scene breakdown no longer does it). The first call reads the whole breakdown once for what
 * can be shared (`script.planReuse`, kept on the version). A check then catches sprite sheets that draw the
 * whole frame and asks again for those scenes only. Pictures kept keep their picks; the planned scenes get
 * their edit plan right away. Saved in place — no new version.
 */
export async function planShotsForRange(
  caller: Caller,
  req: ScriptPlanShotsRequest,
): Promise<ScriptPlanShotsResponse> {
  // Planning again can drop the pictures picked for assets whose description changes: back the picks up first (once per
  // working session; the app keeps the newest 3).
  try {
    ensureRecentPickBackup("replan");
  } catch (err) {
    logger.warn("pick backup", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  const admin = caller.role === "admin";
  let version: ScriptAnalysisRecord | null = getScriptAnalysisById(
    caller.id,
    admin,
    req.versionId,
  );
  if (
    !version ||
    version.videoId !== req.videoId ||
    version.kind !== "analyzed"
  )
    throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) throw new MissingApiKeyError(provider);
  // A redo from the box of problems runs on Sonnet (the user, 26/11/2026); the planning of the prompt step stays on Opus.
  const model = req.lightModel ? { model: defaultModelFor(provider) } : {};
  // From scratch: the planner doesn't see (and anchor on) the scenes' old shots and pictures.
  const batch = version.scenes
    .filter((s) => s.index >= req.fromScene && s.index <= req.toScene)
    .slice(0, PLAN_SHOTS_BATCH * 2)
    .map((s) => (req.fresh ? { ...s, shots: [], requiredAssets: [] } : s));
  if (batch.length === 0)
    throw new Error("Không có cảnh nào trong khoảng đã chọn.");
  const indices = batch.map((s) => s.index);

  const videoGenre = videoGenreWordsFor(caller, req.videoId);
  const visualStyle = visualStyleFor(caller, req.videoId);
  const frameRatio = videoFrameRatioFor(caller, req.videoId);
  const roster = version.characterRoster ?? [];
  const objects = version.objectRoster ?? [];

  // Read the whole breakdown once for what its pictures can share (later batches reuse the same plan).
  const reuseRules = editSkillRules("reuse");
  let visualPlan = req.rebuildShared ? undefined : version.visualPlan;
  if (!visualPlan) {
    try {
      visualPlan = await runTask(
        planReuseTask,
        {
          scenes: version.scenes,
          rosterNames: [
            ...roster.map((c) => c.name),
            ...objects.map((o) => o.name),
          ],
          ...(videoGenre ? { videoGenre } : {}),
          ...(visualStyle ? { visualStyle } : {}),
          frameRatio,
          ...(reuseRules ? { skillRules: reuseRules } : {}),
          provider,
          ...model,
        },
        ctx,
      );
      setVisualPlan(caller.id, admin, version.id, visualPlan);
    } catch (err) {
      // Without it the batches still reuse what earlier ones planned.
      logger.warn("plan reuse", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const editSkill = version.editingStyleTemplateId
    ? getTemplateById(caller.id, admin, version.editingStyleTemplateId)
    : null;
  const common = {
    knownCharacters:
      roster.map((c) => `${c.name} — ${c.appearance}`).join("\n") || undefined,
    knownObjects:
      objects.map((o) => `${o.name} — ${o.appearance}`).join("\n") || undefined,
    ...(editSkill?.type === "editing" && editSkill.editingStyle
      ? { editingStyle: editSkill.editingStyle }
      : {}),
    ...(videoGenre ? { videoGenre } : {}),
    ...(visualStyle ? { visualStyle } : {}),
    ...(realSwitchesOf(caller, req.videoId).backgrounds.enabled
      ? { realBackgrounds: true }
      : {}),
    frameRatio,
    provider,
    ...model,
  };
  const before = version.scenes.find((s) => s.index === indices[0]! - 1);
  const ask = (scenes: ScriptScene[], fix?: string) =>
    runTask(
      planShotsTask,
      {
        ...common,
        scenes,
        ...(before ? { previousScene: before } : {}),
        sharedPlan: sharedPlanFor(
          visualPlan,
          scenes.map((s) => s.index),
        ),
        library: libraryFor(
          version!.scenes,
          scenes.map((s) => s.index),
        ),
        ...(fix ? { fix } : {}),
      },
      ctx,
    );

  const planned = new Map((await ask(batch)).scenes.map((s) => [s.index, s]));
  // The checks: what a planned scene must never do (each problem in words, to ask again for that scene).
  const names = [
    ...roster.map((c) => c.name),
    ...objects.map((o) => o.name),
  ].filter((n) => n.length > 1);
  const sceneSecOf = (index: number) =>
    batch.find((s) => s.index === index)?.estimatedDurationSec ?? 0;
  const problems = (p: {
    index: number;
    shots: ReviewShot[];
    requiredAssets: RequiredAsset[];
  }) => [
    // Skill shot-design §10: wide shots held too long, three shots alike in a row, a second odd angle, an odd opener with no person.
    ...shotDesignProblems(p, names),
    // The voice carries this many shots; the edit leaves out the rest (pictures made for nothing).
    ...((): string[] => {
      const narration = batch.find((s) => s.index === p.index)?.narration ?? "";
      const room = narration.trim()
        ? shotsVoiceCarries(narration, SPOKEN_CHARS_PER_SECOND)
        : Infinity;
      return p.shots.length > room
        ? [
            `lời đọc của cảnh chỉ khoảng ${(narration.replace(/\s+/g, " ").trim().length / SPOKEN_CHARS_PER_SECOND).toFixed(1)} giây — chỉ đủ cho ${room} shot (mỗi shot ≥ 1,5 giây, bước dựng bỏ các shot thừa) → gộp còn ${room} shot, giữ nhịp quan trọng nhất (thường là phản ứng/câu chốt)`,
          ]
        : [];
    })(),
    ...(singleShotScene(p, sceneSecOf(p.index))
      ? [
          `cảnh dài ${sceneSecOf(p.index)} giây mà chỉ có MỘT shot (một góc máy suốt cảnh) → chia thành các shot khác cỡ hoặc khác góc theo điều người xem cần thấy ở từng nhịp`,
        ]
      : []),
    ...fullFrameSheets(p).map(
      (a) =>
        `sprite sheet vẽ cả bối cảnh trong từng khung (\"${a.description.slice(0, 120)}\") → NỀN không người + sprite CHỈ chủ thể chuyển động (cutout, nền trơn)`,
    ),
    ...softSprites(p, names).map(
      (a) =>
        `nhân vật ở trong chăn/sofa/bồn tắm được ghép bằng cutout ở khung không phải cận (\"${a.description.slice(0, 120)}\") → VẼ SẴN người vào nền; chỉ ở khung cận, cắt ngang ngực đúng mép dưới khung trên nền xoá phông, mới được ghép`,
    ),
    // Furniture drawn both in a sprite and in its background, or a sprite sat on the background's own seat.
    ...furnitureFaults(p, names).map(furnitureFaultText),
    // A person drawn in from behind whose own hands are a separate sprite (V4 s28).
    ...detachedHandsFaults(p, names).map(detachedHandsText),
    ...closeOnSharp(p, names).map(
      (order) =>
        `shot ${order} là khung cận có nhân vật ghép nhưng nền không phải nền XOÁ PHÔNG của khung cận (dùng lại nền trung/toàn cảnh → lệch tỉ lệ, lộ ghép) → tạo nền xoá phông riêng cho khung cận: 2–3 mảng nhận ra được của nơi đó, mờ mạnh`,
    ),
    ...p.requiredAssets
      .filter(drawsLargeObject)
      .map(
        (a) =>
          `ảnh AI vẽ phương tiện/đồ vật lớn (\"${a.description.slice(0, 110)}\") → KHÔNG vẽ: tách thành tài nguyên riêng 'Ảnh thật (tách nền): <vật>, nhìn <góc>' (type image, layer cutout, đặt TRƯỚC sprite trong requiredAssets của shot); sprite người chỉ vẽ dáng ngồi/đứng (yên vô hình) và ghi 'không vẽ xe'`,
      ),
    ...denseSprites(p).map(
      ({ asset, frames, sec }) =>
        `sprite ${frames} khung trong shot ${sec} giây quá dày (\"${asset.description.slice(0, 80)}\") → tối đa ~8 khung mỗi 1,5 giây: bớt khung hoặc kéo dài shot`,
    ),
  ];
  const broken = batch.filter((s) => {
    const p = planned.get(s.index);
    return p && problems(p).length > 0;
  });
  const redone: number[] = [];
  if (broken.length > 0) {
    const fix = broken
      .map(
        (s) =>
          `- cảnh ${s.index}: ${problems(planned.get(s.index)!).join("; ")}.`,
      )
      .join("\n");
    try {
      const again = await ask(
        broken.map((s) => ({
          ...s,
          shots: planned.get(s.index)!.shots,
          requiredAssets: planned.get(s.index)!.requiredAssets,
        })),
        fix,
      );
      for (const scene of again.scenes) {
        const old = planned.get(scene.index);
        if (old && problems(scene).length < problems(old).length) {
          planned.set(scene.index, scene);
          redone.push(scene.index);
        }
      }
    } catch (err) {
      logger.warn("plan shots fix", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const dropped: string[] = [];
  let scenes = version.scenes.map((scene): ScriptScene => {
    const plan = planned.get(scene.index);
    if (!plan) return scene;
    const requiredAssets = keepAssetIds(
      scene.requiredAssets,
      plan.requiredAssets,
    );
    const kept = new Set(requiredAssets.map((a) => a.id));
    dropped.push(
      ...scene.requiredAssets.map((a) => a.id).filter((id) => !kept.has(id)),
    );
    return { ...scene, shots: plan.shots, requiredAssets };
  });
  // The "nền ảnh thật" switch: the planned backgrounds of the chosen places become real photos (the choice is kept
  // on the plan across batches); off, a background that was a real photo is drawn again and its photo pick goes.
  const switches = realSwitchesOf(caller, req.videoId);
  if (
    switches.backgrounds.enabled ||
    switches.items.enabled ||
    version.scenes.some((s) =>
      s.requiredAssets.some((a) => a.drawnDescription !== undefined),
    )
  ) {
    const real = realBackgroundsFor(
      switches.backgrounds,
      {
        scenes,
        visualPlan: visualPlan ?? version.visualPlan,
        characterRoster: roster,
      },
      pickedAssetIdsOf(req.videoId),
      switches.items,
    );
    scenes = real.scenes;
    dropped.push(...real.reverted);
    if (real.plan) {
      visualPlan = real.plan;
      setVisualPlan(caller.id, admin, version.id, real.plan);
    }
  }
  // Only this call's scenes are written, into the version as it is now: other ranges may be planned at the same time.
  version =
    mergeAnalyzedScenes(caller.id, admin, version.id, scenes, indices) ??
    version;
  // The picks dropped with the old pictures are kept as a batch: "Hoàn tác" in step 2 puts them back.
  clearSceneResources(req.videoId, dropped, `replan:${randomUUID()}`);
  // The box of problems about these scenes' old pictures: the pictures are new now.
  resolvePictureIssuesOfScenes(req.videoId, [...planned.keys()]);

  // The planned scenes get their edit plan (transitions, sounds, places) now that they have shots.
  try {
    version = await planEditForVideo(caller, req.videoId, version.id, {
      fromScene: indices[0]!,
      toScene: indices.at(-1)!,
    });
  } catch (err) {
    logger.warn("plan edit after shots", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return {
    version,
    planned: [...planned.keys()].sort((a, b) => a - b),
    redone,
  };
}
