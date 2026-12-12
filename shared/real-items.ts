import { descriptionKey, needsDrawnContent } from "./real-backgrounds.js";
import {
  isRealPhoto,
  isRealPhotoItem,
  type RequiredAsset,
  type ScriptScene,
} from "./types.js";

/**
 * "Item ảnh thật": a per-video switch (with its own percentage) that makes some of the small ITEMS — the props that
 * are drawn as "Item: …" and laid on the picture — real photographs of the object with its background removed (a PNG
 * with real transparency), found by search or imported in bulk. Only physical things qualify (a banknote stack, a cup,
 * a phone, a dish, a book); symbols and effects (a cross mark, an arrow, a speech bubble, an emoji, a rain cloud) stay
 * drawn. The asset's description becomes "Ảnh thật (tách nền): <object>" — what the edit already places like any item.
 * Pure functions: the server plans with them, the Assets step lists the pictures with them.
 */

/** What an item's description starts with once it is a real photo (`isRealPhotoItem`). */
export const REAL_ITEM_PREFIX = "Ảnh thật (tách nền): ";
export const DEFAULT_REAL_ITEM_PERCENT = 50;

/** Words of a symbol, a sign or an effect: an "Item:" that isn't a physical object. */
const NOT_AN_OBJECT =
  /dấu|mũi tên|bong bóng|emoji|mặt cười|mặt buồn|mặt giận|icon mặt|biểu tượng cảm xúc|đám mây|giọt|ngôi sao|trái tim|vệt|tia|nét gạch|gạch chéo|vòng khoanh|khung viền|ký hiệu|hiệu ứng|nốt nhạc|bóng đèn ý tưởng|hào quang|chữ|con số|số\s/i;

/** A drawn small item ("Item: …") that could be a real object. */
export function isDrawnItem(asset: RequiredAsset): boolean {
  return (
    asset.type === "image" &&
    asset.layer === "cutout" &&
    !asset.text &&
    /^item\s*:/i.test((asset.drawnDescription ?? asset.description).trim())
  );
}

/** The description the item had as a drawing (kept in `drawnDescription` once it is a real photo). */
const drawnOf = (asset: RequiredAsset) =>
  asset.drawnDescription ?? asset.description;

/** Every small item of the scenes: drawn ones, and the ones already made real photos. */
function isItemPicture(asset: RequiredAsset): boolean {
  return (
    isDrawnItem(asset) ||
    (asset.drawnDescription !== undefined && isRealPhotoItem(asset))
  );
}

/** Whether the drawn item is a physical object a photograph can stand in for (not a symbol, an effect or text). */
export function eligibleItem(
  asset: RequiredAsset,
  peopleNames: string[],
): boolean {
  if (asset.sourceLock || !isItemPicture(asset)) return false;
  const text = drawnOf(asset);
  // A symbol or an effect, or one with words/a label/a screen drawn into it: a photograph can't have those.
  if (NOT_AN_OBJECT.test(text) || needsDrawnContent(text)) return false;
  return !peopleNames.some((name) => name.length > 1 && text.includes(name));
}

/** The object an item shows, in a few words: "Item: icon xấp tiền giấy buộc dây chun, nền trong suốt" → "xấp tiền giấy buộc dây chun". */
export function objectNameOf(description: string): string {
  const body = description
    .replace(/^item\s*:\s*/i, "")
    .replace(/^(?:icon|biểu tượng|hình|đồ vật)\s+/i, "")
    .split(/[,;.]/)[0]!
    .trim();
  return body.slice(0, 90);
}

/** The object's name in two words ("Đĩa quýt (đĩa sứ…)" → "đĩa quýt"), to find it elsewhere in the video. */
export function objectHead(description: string): string {
  return objectNameOf(description)
    .split("(")[0]!
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");
}

/**
 * Items whose object is also seen elsewhere in the video — drawn into a background, or as another picture (V4 22/11/2026:
 * the fruit basket drawn in the living room of scenes 1–5 became a photograph in scene 6; the plate of tangerines drawn in
 * scene 8 and photographed in scene 10). Like a recurring place (`real-backgrounds.ts`), a recurring thing stays drawn:
 * one object, one look. Keys are the items' drawn description keys.
 */
export function recurringItemKeys(scenes: ScriptScene[]): Set<string> {
  const texts: { key: string; text: string }[] = [];
  for (const scene of scenes)
    for (const asset of scene.requiredAssets)
      texts.push({
        key: descriptionKey(drawnOf(asset)),
        text: drawnOf(asset).toLowerCase(),
      });
  const out = new Set<string>();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets) {
      if (!isItemPicture(asset)) continue;
      const key = descriptionKey(drawnOf(asset));
      const head = objectHead(drawnOf(asset));
      if (head.length < 3) continue;
      // Whole words only: "đĩa quýt" is found in "… một đĩa quýt …", not inside another word.
      const at = (text: string) => {
        for (
          let i = text.indexOf(head);
          i >= 0;
          i = text.indexOf(head, i + 1)
        ) {
          const before = text[i - 1] ?? " ";
          const after = text[i + head.length] ?? " ";
          if (!/\p{L}/u.test(before) && !/\p{L}/u.test(after)) return true;
        }
        return false;
      };
      if (texts.some((t) => t.key !== key && at(t.text))) out.add(key);
    }
  }
  return out;
}

/** A stable number from a text, to spread the choice of items over the video instead of taking the first ones. */
function spread(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export interface RealItemsInput {
  scenes: ScriptScene[];
  peopleNames: string[];
  /** Assets that already have a picture picked: a DRAWN item with one is left alone (the work is done). */
  pickedAssetIds: ReadonlySet<string>;
  /** Items already chosen (their drawn description keys): they stay unless the share is over the target. */
  current: string[];
  /** 0–1. */
  share: number;
}

export interface RealItemsResult {
  /** Description keys (of the drawn descriptions) of the items that are real photos. */
  keys: string[];
  realPictures: number;
  totalPictures: number;
  skippedWithPictures: number;
}

/** Which small items become real photos so their share lands on the target (rounded to a whole item). */
export function chooseRealItems({
  scenes,
  peopleNames,
  pickedAssetIds,
  current,
  share,
}: RealItemsInput): RealItemsResult {
  const total = new Set<string>();
  const recurring = recurringItemKeys(scenes);
  const eligible = new Map<string, { picked: boolean; realPicked: boolean }>();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets) {
      if (!isItemPicture(asset)) continue;
      const key = descriptionKey(drawnOf(asset));
      total.add(key);
      if (!eligibleItem(asset, peopleNames) || recurring.has(key)) continue;
      const entry = eligible.get(key) ?? { picked: false, realPicked: false };
      if (pickedAssetIds.has(asset.id)) {
        if (isRealPhotoItem(asset)) entry.realPicked = true;
        else entry.picked = true;
      }
      eligible.set(key, entry);
    }
  }
  const target = Math.round(Math.min(1, Math.max(0, share)) * total.size);
  const chosen = new Set(current.filter((key) => eligible.has(key)));
  // Over the target (a lowered percentage): drop the ones without a found photo first, in a stable order.
  const droppable = [...chosen].sort(
    (a, b) =>
      Number(eligible.get(a)!.realPicked) -
        Number(eligible.get(b)!.realPicked) || spread(b) - spread(a),
  );
  for (const key of droppable) {
    if (chosen.size <= target) break;
    chosen.delete(key);
  }
  // Under it: add, spread over the video, never an item whose drawn picture is already made.
  const candidates = [...eligible.entries()]
    .filter(([key, entry]) => !chosen.has(key) && !entry.picked)
    .sort((a, b) => spread(a[0]) - spread(b[0]));
  for (const [key] of candidates) {
    if (chosen.size >= target) break;
    chosen.add(key);
  }
  return {
    keys: [...chosen],
    realPictures: chosen.size,
    totalPictures: total.size,
    skippedWithPictures: [...eligible.entries()].filter(
      ([key, entry]) => entry.picked && !chosen.has(key),
    ).length,
  };
}

export interface AppliedItems {
  scenes: ScriptScene[];
  converted: number;
  /** Ids of the items that were real and are drawn again: their picked photo must go. */
  reverted: string[];
}

/** The scenes with the chosen items as real photos ("Ảnh thật (tách nền): <object>", the drawing kept in `drawnDescription`) and every other item drawn. */
export function applyRealItems(
  scenes: ScriptScene[],
  keys: Iterable<string>,
  peopleNames: string[],
): AppliedItems {
  const chosen = new Set(keys);
  const recurring = recurringItemKeys(scenes);
  let converted = 0;
  const reverted: string[] = [];
  const next = scenes.map((scene): ScriptScene => {
    let changed = false;
    const requiredAssets = scene.requiredAssets.map((asset) => {
      // A picture the user pinned as real or drawn by hand is never changed by the switch.
      if (!isItemPicture(asset) || asset.sourceLock) return asset;
      const real =
        chosen.has(descriptionKey(drawnOf(asset))) &&
        eligibleItem(asset, peopleNames) &&
        !recurring.has(descriptionKey(drawnOf(asset)));
      if (!real) {
        if (asset.drawnDescription === undefined) return asset;
        changed = true;
        reverted.push(asset.id);
        const { drawnDescription, ...rest } = asset;
        return { ...rest, description: drawnDescription };
      }
      const drawn = drawnOf(asset);
      const description = `${REAL_ITEM_PREFIX}${objectNameOf(drawn)}`;
      if (asset.description === description && asset.drawnDescription === drawn)
        return asset;
      changed = true;
      if (asset.drawnDescription === undefined) converted += 1;
      return { ...asset, description, drawnDescription: drawn };
    });
    return changed ? { ...scene, requiredAssets } : scene;
  });
  return { scenes: next, converted, reverted };
}

/** One real item to find or import, shared by every scene that shows it. */
export interface RealItemGroup {
  /** i1, i2… in scene then shot order — the code a bulk-imported file is named by. */
  code: string;
  key: string;
  description: string;
  object: string;
  slots: { sceneIndex: number; assetId: string }[];
}

/** The real items of the scenes (made real by the switch, or marked so by the analysis), identical ones together, coded i1, i2…. */
export function realItemGroups(scenes: ScriptScene[]): RealItemGroup[] {
  const groups = new Map<string, RealItemGroup>();
  for (const scene of [...scenes].sort((a, b) => a.index - b.index)) {
    const inShotOrder = scene.requiredAssets
      .map((asset, i) => ({ asset, i }))
      .sort(
        (a, b) =>
          (a.asset.shot ?? Infinity) - (b.asset.shot ?? Infinity) || a.i - b.i,
      );
    for (const { asset } of inShotOrder) {
      if (!isRealPhoto(asset) || !isRealPhotoItem(asset)) continue;
      const key = descriptionKey(asset.description);
      const existing = groups.get(key);
      if (existing) {
        existing.slots.push({ sceneIndex: scene.index, assetId: asset.id });
        continue;
      }
      groups.set(key, {
        code: `i${groups.size + 1}`,
        key,
        description: asset.description,
        object: asset.description
          .replace(/^ảnh thật\s*\(tách nền\)\s*:\s*/i, "")
          .trim(),
        slots: [{ sceneIndex: scene.index, assetId: asset.id }],
      });
    }
  }
  return [...groups.values()];
}

/** How many of the small items (distinct) are real photos, and how many there are in all. */
export function realItemShare(scenes: ScriptScene[]): {
  real: number;
  total: number;
} {
  const all = new Map<string, boolean>();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets) {
      if (isItemPicture(asset))
        all.set(descriptionKey(drawnOf(asset)), isRealPhotoItem(asset));
    }
  }
  return { real: [...all.values()].filter(Boolean).length, total: all.size };
}

/** Safety net only, NOT the rule: common vehicles/big objects whose real shape matters. The planner decides by principle (any real object, vehicles are just one group); this list just catches the usual slips. */
// JS word boundaries ignore accented letters, so the edges are letter look-arounds instead.
const LARGE_REAL_OBJECT =
  /(?<![\p{L}])(?:phương tiện|xe máy|xe gắn máy|xe tay ga|xe số|xe côn|mô tô|xe mô tô|xe đạp|xe đạp điện|xe điện|xe hơi|ô tô|xe ô tô|xe buýt|xe bus|xe khách|xe tải|xe bán tải|xe container|xe ben|xe taxi|taxi|xe ôm|xe cứu thương|xe cứu hỏa|xe cảnh sát|xe lăn|xe ba gác|xe cút kít|xe kéo|xe lu|xe cẩu|máy xúc|xe lửa|thuyền|ghe|ca nô|tàu thủy|tàu hỏa|tàu điện|tàu ngầm|máy bay|trực thăng|khinh khí cầu|drone|máy giặt|tủ lạnh|đàn piano|đàn organ)(?![\p{L}])/iu;
/** A description that says the object is NOT drawn (an invisible saddle, "no motorbike…"): the sprite only poses as if on it. */
const OBJECT_NOT_DRAWN =
  /không (?:vẽ|có) (?:xe|phương tiện|vật)|vô hình|no (?:vehicle|motorbike|bicycle|car)/i;

/** An AI-drawn cutout/sprite that draws a vehicle or a big object (it should be a real PNG item with the sprite laid over it). */
export function drawsLargeObject(asset: RequiredAsset): boolean {
  if (asset.type !== "image" || asset.layer !== "cutout" || isRealPhoto(asset))
    return false;
  return (
    LARGE_REAL_OBJECT.test(asset.description) &&
    !OBJECT_NOT_DRAWN.test(asset.description)
  );
}
