import { createHash, randomUUID } from "node:crypto";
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
  ScriptPlanSharedRequest,
  ScriptPlanShotsRequest,
  ScriptPlanShotsResponse,
  ScriptScene,
  User,
  VisualPlan,
} from "../../../shared/types.js";
import { isAmbient } from "../../../shared/types.js";
import {
  faceSheetDescription,
  isFaceSheet,
  puppetBodyDescription,
  type CharacterStyle,
  type EyeKind,
  type FaceMode,
  type Mood,
} from "../../../shared/puppet.js";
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
  settingDocumentFor,
  videoFrameRatioFor,
  videoGenreWordsFor,
  visualStyleFor,
} from "./context-loader.js";
import { editSkillRules } from "./edit-skill-rules.js";
import { furnitureFaultText, furnitureFaults } from "./furniture-check.js";
import { detachedHandsFaults, detachedHandsText, limbBesideBodyFaults, limbBesideBodyText } from "./hands-check.js";
import { planEditForVideo } from "./plan-edit-service.js";
import { planAmbienceForScenes } from "./ambience-service.js";
import {
  getScriptAnalysisById,
  mergeAnalyzedScenes,
  setVisualPlan,
} from "./repo.js";
import { insertProductPhotos } from "../assets/product-photo-insert.js";
import { planReuseTask } from "./tasks/plan-reuse.js";
import {
  pickedAssetIdsOf,
  realBackgroundsFor,
  realSwitchesOf,
} from "./real-backgrounds-service.js";
import { planShotsTask } from "./tasks/plan-shots.js";
import { pickSettingDetailsTask } from "./tasks/pick-setting-details.js";
import { holdReactionOrder, type HoldShotLike } from "../../../shared/hold-reaction.js";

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

/** The planner's extra words on an asset in the puppet style, before they are turned into the asset's own fields. */
type PlannedPuppetAsset = RequiredAsset & { face?: string; mood?: Mood; eyes?: EyeKind };

/** A person picture the planner marked to animate: a single cutout, not a sheet. */
function animatedFace(asset: PlannedPuppetAsset): boolean {
  return (asset.face === "talk" || asset.face === "react") && asset.type === "image" && asset.layer === "cutout" && !isSheet(asset);
}

/** What a puppet plan must not do, in words to ask again with. */
function puppetFaults(assets: PlannedPuppetAsset[]): string[] {
  return assets
    .filter((a) => (a.face === "talk" || a.face === "react") && isSheet(a))
    .map(
      (a) =>
        `kiểu "thân cố định + mặt rời": người nói hoặc phản ứng tại chỗ đang là sprite sheet ("${a.description.slice(0, 100)}") → MỘT ảnh cutout đơn một tư thế (miệng và mắt app tự ghép)`,
    );
}

/**
 * A plan's people in their puppet form: the planner's `face`/`mood`/`eyes` become `RequiredAsset.puppet` and the body's
 * words say the face is free and how it looks. In the frames style (and for every other asset) the extra words go.
 */
function puppetBodies(assets: PlannedPuppetAsset[], style: CharacterStyle): RequiredAsset[] {
  return assets.map((planned) => {
    const { face, mood, eyes, ...asset } = planned;
    if (style !== "puppet" || !animatedFace(planned)) return asset;
    const puppet = {
      face: face as FaceMode,
      mood: mood ?? "neutral",
      // Teeth and talking don't mix.
      eyes: eyes === "grimace" && face === "talk" ? ("shock" as const) : (eyes ?? "blink"),
    };
    return { ...asset, puppet, description: puppetBodyDescription(asset.description, puppet.mood) };
  });
}

/** Each puppet body with its face sheet after it; an old sheet of the same body and words keeps its id (and its pick). */
function withFaceSheets(assets: RequiredAsset[], old: RequiredAsset[]): RequiredAsset[] {
  return assets.flatMap((body) => {
    if (!body.puppet) return [body];
    const description = faceSheetDescription(body.description, body.puppet.mood, body.puppet.eyes);
    const same = old.find((a) => a.faceOf === body.id && a.description === description);
    const sheet: RequiredAsset = {
      id: same?.id ?? randomUUID(),
      type: "image",
      source: "generate",
      layer: "cutout",
      description,
      placement: "Không đặt lên hình: tấm mặt để app ghép miệng và mắt lên thân",
      ...(body.shot !== undefined ? { shot: body.shot } : {}),
      faceOf: body.id,
    };
    return [body, sheet];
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

/**
 * A background with no depth to blur: plain paper/colour, a screen filling the frame. A close-up on it needs no
 * soft-focus copy (1/12/2026: flagged anyway, the planner "fixed" it by relabelling the close-up a medium shot).
 */
const FLAT_BACKGROUND =
  /nền (?:giấy|trơn|màu|phẳng)|giấy be|giấy kraft|màu trơn|trơn, không đồ vật|màn hình (?:điện thoại )?phóng to|chỉ một màu/i;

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
        !FLAT_BACKGROUND.test(bg.description) &&
        !/xoá phông|xóa phông|bokeh|mờ mạnh|hậu cảnh mờ/i.test(
          `${bg.description} ${bg.placement ?? ""}`,
        )
      );
    })
    .map((shot) => shot.order);
}

/**
 * Shots of a redo that only changed their size label to slip past a size-based check (1/12/2026: a close-up on a sharp
 * background came back as "medium" with the very same pictures). A shot flagged by such a check must be fixed in its
 * pictures; the same pictures under a new label still count as the fault.
 */
function relabelledShots(
  before: { shots: { order: number; shotSize?: string }[]; requiredAssets: RequiredAsset[] },
  after: { shots: { order: number; shotSize?: string }[]; requiredAssets: RequiredAsset[] },
  flagged: readonly number[],
): number[] {
  const picturesOf = (s: typeof before, order: number) =>
    s.requiredAssets
      .filter((a) => a.shot === order)
      .map((a) => `${a.layer}|${a.description}`)
      .sort()
      .join("\n");
  return flagged.filter((order) => {
    const was = before.shots.find((s) => s.order === order);
    const now = after.shots.find((s) => s.order === order);
    return (
      was !== undefined &&
      now !== undefined &&
      was.shotSize !== now.shotSize &&
      picturesOf(before, order) === picturesOf(after, order)
    );
  });
}

/** Words that are the viewer/narrator, not a character to draw ("bạn" in "cuộc đời bạn sẽ ra sao?"). */
const PRONOUN_NAMES = new Set(["bạn", "tôi", "mình", "chúng ta", "các bạn"]);

/**
 * Characters the scene's narration names whom no picture of the scene draws (1/12/2026, "Nếu - Thì" s3: "gánh xôi
 * của mẹ ở đầu ngõ" planned with the stall and no mother — the breakdown read it as an object). Shown or said absent:
 * a shot whose subject says the person is away passes.
 */
function namedButNotDrawn(
  scene: { shots: readonly object[]; requiredAssets: RequiredAsset[] },
  narration: string,
  characters: readonly string[],
): string[] {
  const said = (text: string, name: string) =>
    new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu").test(text);
  const drawn = scene.requiredAssets
    .filter((a) => a.type === "image" || a.type === "graphic")
    .map((a) => a.description)
    .join("\n");
  return characters.filter(
    (name) =>
      !PRONOUN_NAMES.has(name.toLowerCase()) &&
      said(narration, name) &&
      // "Gánh xôi của mẹ", "Điện thoại của mẹ" name a thing of hers, not her: those don't count as drawing her.
      !said(drawn.replace(new RegExp(`của\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "giu"), ""), name) &&
      !scene.shots.some((shot) => {
        // The planned shot's own words (the plan-shots schema has a subject; the review type doesn't carry it).
        const raw = (shot as { subject?: unknown }).subject;
        const subject = typeof raw === "string" ? raw : "";
        return said(subject, name) && /vắng|không có mặt|đi vắng|không xuất hiện/i.test(subject);
      }),
  );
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
    ...settingLinesFor(plan, touches),
  ];
  return lines.length ? lines.join("\n") : undefined;
}

/**
 * The setting's details of the places these scenes happen in: drawn into their backgrounds (the same ones for every
 * picture of one place), only where they fit the shot.
 */
function settingLinesFor(
  plan: VisualPlan,
  touches: (scenes: number[]) => boolean,
): string[] {
  const places = (plan.setting?.places ?? []).filter(
    (p) => p.details.length > 0 && touches(p.scenes),
  );
  if (places.length === 0) return [];
  return [
    `CHI TIẾT BỐI CẢNH "${plan.setting!.title}" — vẽ vào NỀN (và đồ vật đứng yên) của đúng nơi đó, cùng các chi tiết ở mọi ảnh của nơi đó; chỉ những chi tiết hợp với góc máy của shot, không nhồi hết vào một khung, không thêm chi tiết bối cảnh nào ngoài danh sách:`,
    ...places.map(
      (p) =>
        `- NƠI "${p.place}" (cảnh ${p.scenes.join(", ")}): ${p.details.join("; ")}`,
    ),
  ];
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
      if (!needsPicture(asset) || isFaceSheet(asset)) continue;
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
 * The pictures shared across the whole breakdown (`script.planReuse`) and the setting details of each place
 * (`script.pickSettingDetails`), made once and kept on the version. The prompt step asks for them on their own first
 * (POST /api/script/plan-shared), so every range of scenes can then be planned at the same time; a range planned
 * without them makes them first.
 */
async function ensureSharedPlan(
  caller: Caller,
  videoId: string,
  version: ScriptAnalysisRecord,
  opts: { rebuild?: boolean; lightModel?: boolean },
): Promise<VisualPlan | undefined> {
  const admin = caller.role === "admin";
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  const model = opts.lightModel ? { model: defaultModelFor(provider) } : {};
  const videoGenre = videoGenreWordsFor(caller, videoId);
  const visualStyle = visualStyleFor(caller, videoId);
  const frameRatio = videoFrameRatioFor(caller, videoId);
  const roster = version.characterRoster ?? [];
  const objects = version.objectRoster ?? [];
  // Read the whole breakdown once for what its pictures can share (later batches reuse the same plan).
  const reuseRules = editSkillRules("reuse");
  let visualPlan = opts.rebuild ? undefined : version.visualPlan;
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

  // The video's setting (a document of things typical of Vietnam…): a few of its details picked once for each place,
  // kept with the shared plan; another or an edited document is picked again.
  if (visualPlan) {
    const document = settingDocumentFor(caller, videoId);
    if (!document) {
      if (visualPlan.setting) {
        const { setting: _dropped, ...rest } = visualPlan;
        visualPlan = rest;
        setVisualPlan(caller.id, admin, version.id, visualPlan);
      }
    } else {
      const key = `${document.id}:${createHash("sha256").update(document.textContent).digest("hex").slice(0, 16)}`;
      if (visualPlan.setting?.key !== key) {
        try {
          const picked = await runTask(
            pickSettingDetailsTask,
            {
              scenes: version.scenes,
              knownPlaces: visualPlan.locations.map((l) => l.name),
              settingTitle: document.title,
              settingText: document.textContent,
              ...(videoGenre ? { videoGenre } : {}),
              provider,
            },
            ctx,
          );
          visualPlan = { ...visualPlan, setting: { key, title: document.title, places: picked.places } };
          setVisualPlan(caller.id, admin, version.id, visualPlan);
        } catch (err) {
          // Shots are still planned, only without the setting's details.
          logger.warn("setting details", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  }
  return visualPlan;
}

/** POST /api/script/plan-shared: makes the shared plan of a breakdown (see `ensureSharedPlan`) before its ranges. */
export async function planSharedForVersion(
  caller: Caller,
  req: ScriptPlanSharedRequest,
): Promise<void> {
  const version = getScriptAnalysisById(caller.id, caller.role === "admin", req.versionId);
  if (!version || version.videoId !== req.videoId || version.kind !== "analyzed")
    throw new Error("Không tìm thấy bản phân cảnh của video này.");
  if (!hasProviderKey(taskContextFor(caller.id), "claude")) throw new MissingApiKeyError("claude");
  await ensureSharedPlan(caller, req.videoId, version, { rebuild: req.rebuild === true });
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
    .map((s) =>
      req.fresh
        ? { ...s, shots: [], requiredAssets: [] }
        : // (The ambient sprites are not the planner's: they are kept below with their background.)
          // (A face sheet is the app's own too: made again from the new plan below.)
          { ...s, requiredAssets: s.requiredAssets.filter((a) => !isAmbient(a) && !isFaceSheet(a)) },
    );
  if (batch.length === 0)
    throw new Error("Không có cảnh nào trong khoảng đã chọn.");
  const indices = batch.map((s) => s.index);

  const videoGenre = videoGenreWordsFor(caller, req.videoId);
  const visualStyle = visualStyleFor(caller, req.videoId);
  const frameRatio = videoFrameRatioFor(caller, req.videoId);
  const roster = version.characterRoster ?? [];
  const objects = version.objectRoster ?? [];

  let visualPlan = await ensureSharedPlan(caller, req.videoId, version, {
    rebuild: req.rebuildShared === true,
    lightModel: req.lightModel === true,
  });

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
  /** How a scene's people are animated: what was asked, else what it was planned with. */
  const styleOf = (index: number): CharacterStyle =>
    req.characterStyle ?? version!.scenes.find((s) => s.index === index)?.characterStyle ?? "frames";
  const askStyle = (scenes: ScriptScene[], style: CharacterStyle, fix?: string) =>
    runTask(
      planShotsTask,
      {
        ...common,
        ...(style === "puppet" ? { characterStyle: style } : {}),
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
  // One call plans one style; a redo over scenes of both (no style asked: each keeps its own) asks once per style.
  const ask = async (scenes: ScriptScene[], fix?: string) => {
    const styles = [...new Set(scenes.map((s) => styleOf(s.index)))];
    const answers = [];
    for (const style of styles) answers.push(await askStyle(scenes.filter((s) => styleOf(s.index) === style), style, fix));
    return { scenes: answers.flatMap((a) => a.scenes) };
  };

  const planned = new Map((await ask(batch)).scenes.map((s) => [s.index, s]));
  // The checks: what a planned scene must never do (each problem in words, to ask again for that scene).
  const names = [
    ...roster.map((c) => c.name),
    ...objects.map((o) => o.name),
  ].filter((n) => n.length > 1);
  /** People only (the narration-vs-pictures and hands checks). */
  const characters = roster.map((c) => c.name).filter((n) => n.length > 1);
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
      const source = batch.find((s) => s.index === p.index);
      const narration = source?.narration ?? "";
      const room = narration.trim()
        ? shotsVoiceCarries(narration, SPOKEN_CHARS_PER_SECOND)
        : Infinity;
      // The scene's held reaction (the last shot, after the punchline/shock, `shared/hold-reaction.ts`) plays after the
      // words: it is not one of the shots the voice carries — exactly one may be added on top (the builder keeps it).
      const held = source ? holdReactionOrder(source, p.shots as HoldShotLike[]) !== undefined : false;
      const counted = p.shots.length - (held ? 1 : 0);
      return counted > room
        ? [
            `lời đọc của cảnh chỉ khoảng ${(narration.replace(/\s+/g, " ").trim().length / SPOKEN_CHARS_PER_SECOND).toFixed(1)} giây — chỉ đủ cho ${room} shot (mỗi shot ≥ 1,5 giây, bước dựng bỏ các shot thừa) → gộp còn ${room} shot, giữ nhịp quan trọng nhất (thường là phản ứng/câu chốt)${held ? "; shot cuối giữ phản ứng (holdReaction) không tính vào số này" : "; được thêm ĐÚNG MỘT shot cuối giữ phản ứng sau câu chốt/cú sốc (đánh dấu holdReaction: true, purpose \"Phản ứng — giữ …\") ngoài số shot này"}`,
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
    // A person's hand as its own layer beside that same person drawn whole (three hands).
    ...limbBesideBodyFaults(p, characters).map(limbBesideBodyText),
    // Someone the narration names whom no picture draws (the owner missing from her own stall).
    ...namedButNotDrawn(p, batch.find((s) => s.index === p.index)?.narration ?? "", characters).map(
      (name) =>
        `lời đọc nhắc ${name} mà không ảnh nào của cảnh có ${name} → nếu ${name} có mặt ở đó (vd. đang trông gánh, quầy, nhà của chính mình) thì vẽ ${name} vào; nếu ${name} thật sự vắng thì ghi rõ trong subject của shot "${name} vắng mặt"`,
    ),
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
    // A puppet-style person who talks or reacts is one picture, never a sheet.
    ...(styleOf(p.index) === "puppet" ? puppetFaults(p.requiredAssets) : []),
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
    const fix =
      broken
        .map(
          (s) =>
            `- cảnh ${s.index}: ${problems(planned.get(s.index)!).join("; ")}.`,
        )
        .join("\n") +
      "\nSửa đúng điều được nêu, trong chính các ảnh của shot. Không đổi cỡ cảnh, góc máy hay tên gọi của shot chỉ để lọt kiểm tra: cùng những ảnh ấy dưới nhãn khác vẫn bị tính là lỗi.";
    /** Size-keyed checks of the first plan: their shots must change pictures, not labels. */
    const sizeFlagged = (scene: Parameters<typeof problems>[0]) => [
      ...closeOnSharp(scene, names),
      ...softSprites(scene, names).flatMap((a) => (a.shot === undefined ? [] : [a.shot])),
    ];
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
        const dodged = old ? relabelledShots(old, scene, sizeFlagged(old)) : [];
        if (dodged.length > 0)
          logger.warn("plan shots fix relabelled", { scene: scene.index, shots: dodged });
        if (old && problems(scene).length + dodged.length < problems(old).length) {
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
    const style = styleOf(scene.index);
    const keptPlan = keepAssetIds(
      scene.requiredAssets.filter((a) => !isAmbient(a) && !isFaceSheet(a)),
      puppetBodies(plan.requiredAssets, style),
    );
    // A background kept (same words, same id) keeps its ambient sprites and their picks.
    const backgrounds = new Set(keptPlan.map((a) => a.id));
    const requiredAssets = [
      // Each puppet body is followed by its face sheet (the old one, with its pick, when its words are the same).
      ...withFaceSheets(keptPlan, scene.requiredAssets.filter(isFaceSheet)),
      ...scene.requiredAssets.filter((a) => a.ambientOf && backgrounds.has(a.ambientOf)),
    ];
    const kept = new Set(requiredAssets.map((a) => a.id));
    dropped.push(
      ...scene.requiredAssets.map((a) => a.id).filter((id) => !kept.has(id)),
    );
    return { ...scene, shots: plan.shots, requiredAssets, characterStyle: style };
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

  // RULE (13/12/2026, the user: "lần sau tạo bg có cảnh vật thì ít nhất chúng cần chuyển động"): the planned backgrounds
  // get their ambient sprites — the things in them that move in life, each a looping sprite over its own spot.
  try {
    version = (await planAmbienceForScenes(caller, req.videoId, version.id, indices)).version ?? version;
  } catch (err) {
    logger.warn("ambient sprites after shots", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  // A sales video's product photos go into the planned shots as real photos, so nothing is drawn for the product.
  try {
    version = insertProductPhotos(caller, req.videoId, version.id)?.version ?? version;
  } catch (err) {
    logger.warn("product photos after shots", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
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
