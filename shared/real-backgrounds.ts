import { isSpriteSheetText } from "./prompt-lock.js";
import {
  isRealBackground,
  solidBackdropColor,
  type RequiredAsset,
  type ScriptScene,
  type VisualPlan,
} from "./types.js";

/**
 * "Nền ảnh thật": a switch per video that makes some of its BACKGROUNDS real photos (found by search or bulk import)
 * instead of drawn pictures. THE RULE (the user, 22/11/2026): a place that has to look the same — seen in more than one
 * scene, or from more than one angle — is DRAWN once by AI and reused, because two photos of one room never match (and
 * one of them carries someone else's logo); a place that appears ONCE, in one scene from one angle, is the one that may
 * be a real photo. Only backgrounds of a PLACE seen wide or medium qualify, and a place changes as a whole.
 * Close-ups on a blurred background, backgrounds with people drawn into them, app screens and paper cards stay drawn.
 * Pure functions: the server plans with them, the Assets step lists the pictures with them.
 */

/** The share of the video's distinct backgrounds the switch aims at, unless the video sets its own percentage. */
export const REAL_BACKGROUND_SHARE = 0.5;
/** The default percentage, and the bounds of the one a video may set. */
export const DEFAULT_REAL_BACKGROUND_PERCENT = 50;

/** A video's percentage as a share (0–1), clamped; the default when it has none. */
export function realBackgroundShareOf(percent: number | undefined): number {
  const value =
    typeof percent === "number" && Number.isFinite(percent)
      ? percent
      : DEFAULT_REAL_BACKGROUND_PERCENT;
  return Math.min(100, Math.max(0, Math.round(value))) / 100;
}
/** What a background's description starts with once it is a real photo (`isRealBackground`). */
export const REAL_BACKGROUND_PREFIX = "Ảnh thật (nền): ";

export const descriptionKey = (text: string) =>
  text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

const isSheet = (asset: RequiredAsset) => isSpriteSheetText(asset.description);
/** Framings a place is shown in (a close-up is a blurred backdrop for a sprite: it stays drawn). */
const PLACE_SIZES = new Set(["wide", "extremeWide", "medium"]);
/** Angles that are inserts (what a hand holds, a surface from above), not a place. */
const INSERT_ANGLES = new Set(["pov", "topDown"]);
/** Words of a screen, a card or an icon: a picture that isn't a place. */
const NOT_A_PLACE =
  /màn hình|ứng dụng|\bapp\b|thẻ|giấy da|nền giấy|icon|bong bóng|biểu đồ|logo/i;
/** A background that says nobody is in it. */
const EMPTY_OF_PEOPLE =
  /không (?:có )?(?:người|nhân vật)|không người|\b0 người\b|trống hoàn toàn/i;
const SIZE_WORDS: Record<string, string> = {
  wide: "toàn cảnh",
  extremeWide: "viễn cảnh",
  medium: "trung cảnh",
};

/**
 * A picture that must have words, a sign, a screen or a label DRAWN INTO it ("…chữ 'Tổng: 0 lần'…", a notification, a
 * shop sign, a label): a photograph can't be drawn into, so it stays an AI-made picture whatever the switch says.
 * (The user, 21/11/2026: "nếu chèn thêm text hoặc gì đó thì dùng ảnh AI tạo".) The scene analysis writes the words
 * to draw in quotes inside the description, so quotes are the main sign.
 */
const QUOTED_TEXT = /["“”«»‘’'][^"“”«»‘’']{2,}["“”«»‘’']/;
const DRAWN_INTO =
  /(?:dòng |chữ )?chữ|nhãn|biển hiệu|bảng hiệu|tiêu đề|logo|thông báo|tin nhắn|giao diện|tem|hộp thư|thực đơn|menu|poster|áp phích|banner/i;
export function needsDrawnContent(description: string): boolean {
  return QUOTED_TEXT.test(description) || DRAWN_INTO.test(description);
}

/** Any background picture (a whole frame that needs an image): drawn or already a real photo. */
export function isBackgroundPicture(asset: RequiredAsset): boolean {
  if (asset.type !== "image" || asset.layer !== "scene" || isSheet(asset))
    return false;
  return (
    solidBackdropColor({
      type: asset.type,
      layer: asset.layer,
      description: asset.description,
    }) === null
  );
}

/** A place's name without its parenthesis: "Phòng khách nhà Linh (đèn vàng ấm)" → "phòng khách nhà linh". */
const baseOf = (name: string) =>
  name
    .normalize("NFC")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * The place a background shows: the entry of the visual plan's places its `sets` names — exactly, or by the name
 * without its parenthesis (the plan is rebuilt when shots are planned again and its places get new qualifiers —
 * "(đèn vàng ấm)" for "(chiều tối, đèn vàng)" — while pictures planned earlier keep the old ones).
 */
function placeOf(
  asset: RequiredAsset,
  plan: VisualPlan | undefined,
): string | null {
  if (!plan) return null;
  const sets = asset.sets ?? [];
  const exact = plan.locations.find((l) => sets.includes(l.name));
  if (exact) return exact.name;
  const bases = sets.map(baseOf).filter((b) => b.length >= 4);
  return (
    plan.locations.find((l) => bases.includes(baseOf(l.name)))?.name ?? null
  );
}

/**
 * The place a background shows, by name: its entry of the visual plan's places, else the first name of its `sets` (a place
 * seen once is not in the plan, which lists only places that come back). null: nothing says which place it is.
 */
function placeNameOf(
  asset: RequiredAsset,
  plan: VisualPlan | undefined,
): string | null {
  return (
    placeOf(asset, plan) ??
    (asset.sets ?? [])
      .map((name) => name.trim())
      .find((name) => name.length > 0) ??
    null
  );
}

/**
 * The places that must look the same wherever they show — kept drawn, never a photo: every place of the visual plan
 * (they come back by definition), and any place that has more than one scene or more than one distinct background. By the
 * place's name without its parenthesis, like `placeOf`.
 */
export function sharedPlaces(
  scenes: ScriptScene[],
  plan: VisualPlan | undefined,
): Set<string> {
  const shared = new Set((plan?.locations ?? []).map((l) => baseOf(l.name)));
  const seen = new Map<
    string,
    { scenes: Set<number>; pictures: Set<string> }
  >();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets) {
      if (!isBackgroundPicture(asset)) continue;
      const name = placeNameOf(asset, plan);
      if (!name) continue;
      // Only a view of the place itself counts: the blurred backdrop of a close-up, or a screen, is not "the room again".
      const shot = (scene.shots ?? []).find((s) => s.order === asset.shot);
      if (
        !shot ||
        !PLACE_SIZES.has(shot.shotSize ?? "") ||
        INSERT_ANGLES.has(shot.angle ?? "")
      )
        continue;
      const entry = seen.get(baseOf(name)) ?? {
        scenes: new Set<number>(),
        pictures: new Set<string>(),
      };
      entry.scenes.add(scene.index);
      entry.pictures.add(
        descriptionKey(asset.drawnDescription ?? asset.description),
      );
      seen.set(baseOf(name), entry);
    }
  }
  for (const [key, entry] of seen)
    if (entry.scenes.size > 1 || entry.pictures.size > 1) shared.add(key);
  return shared;
}

/** The camera angle written in a drawn background's description ("…, góc máy: chính diện"), if any. */
function angleOf(text: string): string | undefined {
  return /góc máy:\s*((?:[^,.;()]|\([^)]*\))+)/i.exec(text)?.[1]?.trim();
}

/**
 * Whether this background can be a real photo: a place that appears only once (not one of the `shared` places, which
 * must look the same everywhere and stay drawn), seen wide/medium, with no people drawn into it (sprites go over it, or
 * it says it's empty) and that isn't a screen, a card or an icon.
 */
export function eligibleBackground(
  asset: RequiredAsset,
  scene: Pick<ScriptScene, "shots" | "requiredAssets">,
  plan: VisualPlan | undefined,
  peopleNames: string[],
  shared: ReadonlySet<string>,
): boolean {
  const place = placeNameOf(asset, plan);
  if (
    asset.sourceLock ||
    !isBackgroundPicture(asset) ||
    place === null ||
    shared.has(baseOf(place))
  )
    return false;
  const shot = (scene.shots ?? []).find((s) => s.order === asset.shot);
  if (
    !shot ||
    !PLACE_SIZES.has(shot.shotSize ?? "") ||
    INSERT_ANGLES.has(shot.angle ?? "")
  )
    return false;
  const text = asset.drawnDescription ?? asset.description;
  if (NOT_A_PLACE.test(text) || needsDrawnContent(text)) return false;
  // "không người": the names left in the text are camera cues or the place's name ("nhà Linh"), not people drawn in.
  // Otherwise a character's name means that character is drawn into the background ("Tùng vẽ sẵn ngồi…").
  const empty = EMPTY_OF_PEOPLE.test(text);
  if (!empty) {
    const bare = [...(asset.sets ?? []), place]
      .reduce((t, place) => t.split(place).join(" "), text)
      .replace(/nhà(?: của)?\s+\p{L}+/giu, " ");
    if (peopleNames.some((name) => name.length > 1 && bare.includes(name)))
      return false;
  }
  const hasSprite = scene.requiredAssets.some(
    (a) => a.shot === asset.shot && a.layer === "cutout" && a.type === "image",
  );
  return hasSprite || empty;
}

export interface RealPlacesInput {
  scenes: ScriptScene[];
  plan: VisualPlan | undefined;
  /** The characters' names: a background naming one has a person drawn into it. */
  peopleNames: string[];
  /** Assets that already have a picture picked: a place with a DRAWN one picked is left alone (the work is done). */
  pickedAssetIds: ReadonlySet<string>;
  /** Places already chosen (they stay: the choice is kept across planning batches). */
  current: string[];
  share?: number;
}

export interface RealPlacesResult {
  places: string[];
  /** Distinct backgrounds that are real photos with these places, and all distinct backgrounds planned. */
  realPictures: number;
  totalPictures: number;
  /** Places that qualify but were left drawn because a drawn picture of theirs is already made. */
  skippedWithPictures: string[];
}

/**
 * Which places become real photos, so the share of real backgrounds lands as close to the target as places allow:
 * places already chosen stay unless the share is over the target (then the ones without a photo yet, and the
 * smallest, go first while that brings it closer), then places are added while that brings it closer.
 */
export function chooseRealPlaces({
  scenes,
  plan,
  peopleNames,
  pickedAssetIds,
  current,
  share = REAL_BACKGROUND_SHARE,
}: RealPlacesInput): RealPlacesResult {
  const total = new Set<string>();
  const shared = sharedPlaces(scenes, plan);
  const byPlace = new Map<
    string,
    { keys: Set<string>; picked: boolean; realPicked: boolean }
  >();
  for (const scene of scenes) {
    for (const asset of scene.requiredAssets) {
      if (!isBackgroundPicture(asset)) continue;
      const key = descriptionKey(asset.drawnDescription ?? asset.description);
      total.add(key);
      const place = placeNameOf(asset, plan);
      if (
        !place ||
        !eligibleBackground(asset, scene, plan, peopleNames, shared)
      )
        continue;
      const entry = byPlace.get(place) ?? {
        keys: new Set<string>(),
        picked: false,
        realPicked: false,
      };
      entry.keys.add(key);
      if (pickedAssetIds.has(asset.id)) {
        if (isRealBackground(asset)) entry.realPicked = true;
        else entry.picked = true;
      }
      byPlace.set(place, entry);
    }
  }
  const chosen = new Set(current.filter((place) => byPlace.has(place)));
  const count = (places: Iterable<string>) =>
    [...places].reduce(
      (n, place) => n + (byPlace.get(place)?.keys.size ?? 0),
      0,
    );
  let real = count(chosen);
  const away = (n: number) =>
    total.size === 0 ? 0 : Math.abs(n / total.size - share);
  // Over the target (a lowered percentage): drop places, those without a found photo first, then the smallest.
  const droppable = [...chosen].sort(
    (a, b) =>
      Number(byPlace.get(a)!.realPicked) - Number(byPlace.get(b)!.realPicked) ||
      byPlace.get(a)!.keys.size - byPlace.get(b)!.keys.size ||
      a.localeCompare(b),
  );
  for (const place of droppable) {
    const n = byPlace.get(place)!.keys.size;
    if (away(real - n) < away(real)) {
      chosen.delete(place);
      real -= n;
    }
  }
  const candidates = [...byPlace.entries()]
    .filter(([place, entry]) => !chosen.has(place) && !entry.picked)
    .sort(
      (a, b) => b[1].keys.size - a[1].keys.size || a[0].localeCompare(b[0]),
    );
  for (const [place, entry] of candidates) {
    if (total.size === 0) break;
    if (!(away(real + entry.keys.size) < away(real))) continue;
    chosen.add(place);
    real += entry.keys.size;
  }
  return {
    places: [...chosen],
    realPictures: real,
    totalPictures: total.size,
    skippedWithPictures: [...byPlace.entries()]
      .filter(([place, entry]) => entry.picked && !chosen.has(place))
      .map(([place]) => place),
  };
}

/** The description of a background as a real photo: "Ảnh thật (nền): <place>, góc máy: <angle>". */
export function realBackgroundDescription(
  asset: RequiredAsset,
  scene: Pick<ScriptScene, "shots">,
  plan: VisualPlan | undefined,
  place: string | null = placeNameOf(asset, plan),
): string {
  const drawn = asset.drawnDescription ?? asset.description;
  const name = place ?? asset.sets?.[0] ?? drawn.split(/[,;.]/)[0]!.trim();
  const shot = (scene.shots ?? []).find((s) => s.order === asset.shot);
  const angle = angleOf(drawn) ?? SIZE_WORDS[shot?.shotSize ?? ""];
  return `${REAL_BACKGROUND_PREFIX}${name}${angle ? `, góc máy: ${angle}` : ""}`;
}

/** A real background asset back to the drawn picture it was. */
function drawnAgain(asset: RequiredAsset): RequiredAsset {
  if (asset.drawnDescription === undefined) return asset;
  const { drawnDescription, ...rest } = asset;
  return { ...rest, description: drawnDescription };
}

export interface AppliedBackgrounds {
  scenes: ScriptScene[];
  /** Backgrounds made real now / given back to drawn now. */
  converted: number;
  /** Ids of the assets that were real and are drawn again: their picked photo must go. */
  reverted: string[];
}

/**
 * The scenes with the chosen places' eligible backgrounds as real photos ("Ảnh thật (nền): <place>, góc máy: …",
 * the drawn description kept in `drawnDescription`) and every other background drawn. Same ids, shots, sets, layers.
 */
export function applyRealBackgrounds(
  scenes: ScriptScene[],
  places: Iterable<string>,
  plan: VisualPlan | undefined,
  peopleNames: string[],
): AppliedBackgrounds {
  const chosen = new Set(places);
  const shared = sharedPlaces(scenes, plan);
  let converted = 0;
  const reverted: string[] = [];
  const next = scenes.map((scene): ScriptScene => {
    let changed = false;
    const requiredAssets = scene.requiredAssets.map((asset) => {
      // A picture the user pinned as real or drawn by hand is never changed by the switch.
      if (!isBackgroundPicture(asset) || asset.sourceLock) return asset;
      const place = placeNameOf(asset, plan);
      const real =
        place !== null &&
        chosen.has(place) &&
        eligibleBackground(asset, scene, plan, peopleNames, shared);
      if (!real) {
        if (asset.drawnDescription === undefined) {
          if (!isRealBackground(asset)) return asset;
          // Planned as a real photo from the start (no drawn description kept): it keeps what it says, without the
          // "real photo" label, as the description of the picture to draw.
          changed = true;
          reverted.push(asset.id);
          return {
            ...asset,
            description: asset.description
              .replace(/^ảnh thật\s*\(nền\)\s*:\s*/i, "")
              .trim(),
          };
        }
        changed = true;
        reverted.push(asset.id);
        return drawnAgain(asset);
      }
      const drawn = asset.drawnDescription ?? asset.description;
      const description = realBackgroundDescription(asset, scene, plan, place);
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

/** One real background to find or import, shared by every scene that shows it. */
export interface RealBackgroundGroup {
  /** r1, r2… in scene then shot order — the code a bulk-imported file is named by. */
  code: string;
  key: string;
  description: string;
  place: string;
  angle?: string;
  slots: { sceneIndex: number; assetId: string }[];
}

/** The real backgrounds of the scenes, identical descriptions together, coded r1, r2… in making order. */
export function realBackgroundGroups(
  scenes: ScriptScene[],
): RealBackgroundGroup[] {
  const groups = new Map<string, RealBackgroundGroup>();
  for (const scene of [...scenes].sort((a, b) => a.index - b.index)) {
    const inShotOrder = scene.requiredAssets
      .map((asset, i) => ({ asset, i }))
      .sort(
        (a, b) =>
          (a.asset.shot ?? Infinity) - (b.asset.shot ?? Infinity) || a.i - b.i,
      );
    for (const { asset } of inShotOrder) {
      if (!isRealBackground(asset)) continue;
      const key = descriptionKey(asset.description);
      const existing = groups.get(key);
      if (existing) {
        existing.slots.push({ sceneIndex: scene.index, assetId: asset.id });
        continue;
      }
      const body = asset.description.replace(/^ảnh thật\s*\(nền\)\s*:\s*/i, "");
      const angle = angleOf(body);
      groups.set(key, {
        code: `r${groups.size + 1}`,
        key,
        description: asset.description,
        place: body.replace(/,\s*góc máy:.*$/i, "").trim(),
        ...(angle ? { angle } : {}),
        slots: [{ sceneIndex: scene.index, assetId: asset.id }],
      });
    }
  }
  return [...groups.values()];
}
