import { swapAssetSource } from "../../../shared/asset-source.js";
import { applyRealBackgrounds, chooseRealPlaces, realBackgroundShareOf } from "../../../shared/real-backgrounds.js";
import { applyRealItems, chooseRealItems } from "../../../shared/real-items.js";
import type {
  AssetSourceSwapRequest,
  AssetSourceSwapResponse,
  RealBackgroundsApplyRequest,
  RealBackgroundsApplyResponse,
  ScriptAnalysisRecord,
  ScriptScene,
  User,
  VisualPlan,
} from "../../../shared/types.js";
import { clearSceneResources, listSceneResources } from "../assets/repo.js";
import { videoRealBackgroundShareFor, videoRealBackgroundsFor, videoRealItemsFor } from "./context-loader.js";
import { getScriptAnalysisById, setVisualPlan, updateAnalyzedScenes } from "./repo.js";

type Caller = Pick<User, "id" | "role">;

/** The names of the characters of a version: a picture naming one has a person drawn into it. */
export const peopleNamesOf = (version: Pick<ScriptAnalysisRecord, "characterRoster">): string[] =>
  (version.characterRoster ?? []).map((c) => c.name);

/** One switch's setting: on or off, and the share (0–1) it aims at. */
export interface RealSwitch {
  enabled: boolean;
  share: number;
}

export interface RealPhotosResult {
  scenes: ScriptScene[];
  plan: VisualPlan | undefined;
  /** Ids of the backgrounds and items that went back to drawn: their picked photo must go. */
  reverted: string[];
  places: string[];
  realPictures: number;
  totalPictures: number;
  skippedWithPictures: string[];
  realItems: number;
  totalItems: number;
  itemsSkippedWithPictures: number;
}

/**
 * The scenes with the video's two switches applied. "Nền ảnh thật": on — places chosen (those already chosen stay), their
 * wide/medium backgrounds become real photos; off — every background is drawn again. "Item ảnh thật": on — small
 * items that are physical objects become real photos with the background removed, up to the share; off — drawn again.
 * Pictures that need words or a sign drawn into them are never changed. The picks of what went back to drawn are to be
 * cleared (a real photo isn't a drawn picture's pick). The visual plan keeps both choices across planning batches.
 * Nothing is saved: the caller does (and clears the picks).
 */
export function realBackgroundsFor(
  backgrounds: RealSwitch,
  version: Pick<ScriptAnalysisRecord, "scenes" | "visualPlan" | "characterRoster">,
  pickedAssetIds: ReadonlySet<string>,
  items: RealSwitch = { enabled: false, share: realBackgroundShareOf(undefined) },
): RealPhotosResult {
  const plan = version.visualPlan;
  const peopleNames = peopleNamesOf(version);
  const chosen = backgrounds.enabled
    ? chooseRealPlaces({ scenes: version.scenes, plan, peopleNames, pickedAssetIds, current: plan?.realPlaces ?? [], share: backgrounds.share })
    : { places: [] as string[], realPictures: 0, totalPictures: 0, skippedWithPictures: [] as string[] };
  const appliedBackgrounds = applyRealBackgrounds(version.scenes, chosen.places, plan, peopleNames);
  const choice = items.enabled
    ? chooseRealItems({ scenes: appliedBackgrounds.scenes, peopleNames, pickedAssetIds, current: plan?.realItems ?? [], share: items.share })
    : { keys: [] as string[], realPictures: 0, totalPictures: 0, skippedWithPictures: 0 };
  const appliedItems = applyRealItems(appliedBackgrounds.scenes, choice.keys, peopleNames);
  return {
    scenes: appliedItems.scenes,
    plan: plan ? { ...plan, realPlaces: chosen.places, realItems: choice.keys } : plan,
    reverted: [...appliedBackgrounds.reverted, ...appliedItems.reverted],
    places: chosen.places,
    realPictures: chosen.realPictures,
    totalPictures: chosen.totalPictures,
    skippedWithPictures: chosen.skippedWithPictures,
    realItems: choice.realPictures,
    totalItems: choice.totalPictures,
    itemsSkippedWithPictures: choice.skippedWithPictures,
  };
}

/** The assets of a video that have a picture picked. */
export const pickedAssetIdsOf = (videoId: string): Set<string> => new Set(listSceneResources(videoId).map((r) => r.assetId));

/** The video's two switches as saved on it. */
export function realSwitchesOf(caller: Caller, videoId: string): { backgrounds: RealSwitch; items: RealSwitch } {
  return {
    backgrounds: { enabled: videoRealBackgroundsFor(caller, videoId), share: videoRealBackgroundShareFor(caller, videoId) },
    items: videoRealItemsFor(caller, videoId),
  };
}

/** POST /api/script/apply-real-backgrounds: the video's switches (already saved) applied to the scenes planned so far. */
export function applyRealBackgroundsForVideo(caller: Caller, req: RealBackgroundsApplyRequest): RealBackgroundsApplyResponse {
  const admin = caller.role === "admin";
  const version = getScriptAnalysisById(caller.id, admin, req.versionId);
  if (!version || version.videoId !== req.videoId || version.kind !== "analyzed") throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const { backgrounds, items } = realSwitchesOf(caller, req.videoId);
  const result = realBackgroundsFor(backgrounds, version, pickedAssetIdsOf(req.videoId), items);
  const saved = updateAnalyzedScenes(caller.id, admin, version.id, result.scenes);
  if (result.plan) setVisualPlan(caller.id, admin, version.id, result.plan);
  clearSceneResources(req.videoId, result.reverted);
  return {
    version: saved ?? version,
    enabled: backgrounds.enabled,
    percent: Math.round(backgrounds.share * 100),
    places: result.places,
    realPictures: result.realPictures,
    totalPictures: result.totalPictures,
    skippedWithPictures: result.skippedWithPictures,
    clearedPicks: result.reverted.length,
    itemsEnabled: items.enabled,
    itemPercent: Math.round(items.share * 100),
    realItems: result.realItems,
    totalItems: result.totalItems,
    itemsSkippedWithPictures: result.itemsSkippedWithPictures,
  };
}

/**
 * POST /api/script/swap-asset-source: one picture (and every slot that shows the same one) becomes a real photo or an
 * AI-made picture by the user's hand, pinned so the switches and planning again leave it. A source that changed loses
 * its picked picture: a drawn picture is not a real photo's pick, nor the other way round.
 */
export function swapAssetSourceForVideo(caller: Caller, req: AssetSourceSwapRequest): AssetSourceSwapResponse {
  const admin = caller.role === "admin";
  const version = getScriptAnalysisById(caller.id, admin, req.versionId);
  if (!version || version.videoId !== req.videoId || version.kind !== "analyzed") throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const result = swapAssetSource(version.scenes, req.assetId, req.to, version.visualPlan);
  if (!result) throw new Error("Tài nguyên này không đổi được nguồn (nhân vật luôn là ảnh tạo, chữ do bộ dựng viết, nền màu trơn không cần ảnh).");
  const saved = updateAnalyzedScenes(caller.id, admin, version.id, result.scenes);
  clearSceneResources(req.videoId, result.changedIds);
  return { version: saved ?? version, changedIds: result.changedIds };
}
