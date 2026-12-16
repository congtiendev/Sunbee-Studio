import type { RequiredAsset, SceneResource, ScriptScene } from "../../../shared/types.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { addToItemCache, itemKey, readItemCache } from "./item-cache.js";
import { pickFillerTask, type FillerShot } from "./tasks/pick-filler.js";

/**
 * Bare shots (V4 s22/1, 27/11/2026: a chapter card "HẸN HÒ" with one small heart on empty paper; user: "nếu AI check được
 * có thể lục trong thư viện để lấy sprite phù hợp mà minh hoạ"): the AI picks ONE picture the video already has, drawn
 * in its own style, to put on the shot. No picture is made, the script is not changed: the picture joins the shot at
 * build time as an extra layer. One small call for all the bare shots, cached.
 */

const CACHE_DIR = "fillers";
const FILLER_VERSION = 1;
/** A shot whose pictures (not words) cover less than this share of the frame is bare. */
const BARE_AREA = 0.12;
/** At most this many shots are filled in a video. */
const MAX_FILLED = 6;
const CANDIDATES_PER_SHOT = 30;
/** A backdrop that is only paper or a flat colour. */
const PLAIN_BACKDROP = /^\s*(?:ảnh\s+)?nền\s+(?:giấy|màu)|texture\s+giấy|nền\s+giấy/i;

type Caller = { id: string; role: "user" | "admin" };

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .toLowerCase();
const wordsOf = (text: string) => new Set(fold(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3));

export interface FillerResult {
  /** Extra layers per scene index (ids "filler:<scene>:<shot>"). */
  assets: Map<number, RequiredAsset[]>;
  /** Their picks, to add to the build's picks. */
  resources: SceneResource[];
  note: string;
}

export async function fillersFor(
  caller: Caller,
  videoId: string,
  scenes: ScriptScene[],
  allScenes: ScriptScene[],
  picks: Map<string, SceneResource>,
  isCharacter: (asset: RequiredAsset) => boolean,
  isReadable: (asset: RequiredAsset) => boolean,
  /** A hand or arm cut at the edge: it floats when put in the middle of a frame, so it is never a filler. */
  isLimb: (asset: RequiredAsset) => boolean,
  /** Scenes the user approved: left exactly as they are. */
  approved: ReadonlySet<number>,
): Promise<FillerResult> {
  const empty: FillerResult = { assets: new Map(), resources: [], note: "" };
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) return empty;
  const isPicture = (a: RequiredAsset) => a.layer === "cutout" && a.type === "image" && !a.text && !a.faceOf;
  // The video's own pictures that could illustrate something: single items/icons it already has a pick for.
  const library = allScenes.flatMap((scene) =>
    scene.requiredAssets
      .filter((a) => isPicture(a) && !isReadable(a) && !isLimb(a))
      .flatMap((a) => {
        const pick = picks.get(a.id);
        // A character sprite (a couple for "hẹn hò") is a candidate too, for a chapter card only; the presenter's own sprite
        // (a mic, headphones, a laptop) never.
        const person = isCharacter(a);
        if (person && (/micro|laptop|tai nghe/i.test(a.description) || !/^\s*Sprite sheet/i.test(a.description))) return [];
        return pick ? [{ asset: a, pick, person }] : [];
      }),
  );
  const seenUrl = new Set<string>();
  const uniqueLibrary = library.filter(({ pick }) => (seenUrl.has(pick.candidate.url) ? false : (seenUrl.add(pick.candidate.url), true)));

  const bare: { scene: ScriptScene; shot: number; fillerShot: FillerShot }[] = [];
  for (const scene of scenes) {
    if (approved.has(scene.index)) continue;
    const orders = [...new Set((scene.shots ?? []).map((s) => s.order))];
    for (const order of orders) {
      const here = scene.requiredAssets.filter((a) => a.shot === order && a.layer === "cutout" && !a.faceOf && (a.type === "image" || a.type === "graphic"));
      if (here.some((a) => isCharacter(a) || isReadable(a))) continue;
      // Only a shot on a PLAIN backdrop (bare paper, a flat colour): a picture of a room or a street is not "bare".
      const backdrop = scene.requiredAssets.find((a) => a.shot === order && a.layer !== "cutout" && a.type === "image");
      if (!backdrop || !PLAIN_BACKDROP.test(backdrop.description)) continue;
      const pictures = here.filter((a) => a.type === "image");
      const area = pictures.reduce((sum, a) => sum + (a.box ? a.box.width * a.box.height : 0.05), 0);
      if (area >= BARE_AREA || pictures.length > 2) continue;
      const title = here.filter((a) => a.text).map((a) => a.text!).join(" ");
      const said = scene.narration ?? "";
      const shotWords = wordsOf(`${title} ${said}`);
      const onShot = new Set(here.map((a) => pick(picks, a)));
      const chapter = scene.narrativeRole === "transition";
      const candidates = uniqueLibrary
        .filter(({ pick: p, person }) => !onShot.has(p.candidate.url) && (chapter || !person))
        .map(({ asset, person }) => ({
          id: asset.id,
          label: `${person ? "[nhân vật] " : ""}${asset.description.replace(/^\s*(?:Item|Icon):\s*/i, "").slice(0, 150)}`,
          score: [...wordsOf(asset.description)].filter((w) => shotWords.has(w)).length,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, CANDIDATES_PER_SHOT)
        .map(({ id, label }) => ({ id, label }));
      if (candidates.length === 0) continue;
      bare.push({
        scene,
        shot: order,
        fillerShot: {
          id: `${scene.index}/${order}`,
          said: said.slice(0, 300),
          title,
          role: scene.narrativeRole ?? "",
          present: here.map((a) => ({
            what: (a.text ? `chữ "${a.text}"` : a.description).slice(0, 80),
            box: a.box ? [a.box.left, a.box.top, a.box.width, a.box.height] : null,
          })),
          candidates,
        },
      });
    }
  }
  if (bare.length === 0) return empty;
  const todo = bare.slice(0, MAX_FILLED);

  const promptKey = itemKey(promptOf(ctx, pickFillerTask, "system") + (editSkillRules("layout") ?? ""));
  const keyOf = (s: FillerShot) => itemKey([FILLER_VERSION, promptKey, s]);
  const cache = await readItemCache<{ assetId: string; box: [number, number, number, number]; why: string } | "none">(CACHE_DIR);
  const ask = todo.filter((b) => !(keyOf(b.fillerShot) in cache));
  if (ask.length > 0) {
    try {
      const out = await runTask(pickFillerTask, { shots: ask.map((b) => b.fillerShot), provider: "claude" }, ctx);
      logger.info("pick filler", { asked: ask.map((b) => b.fillerShot.id), answered: out.picks.map((p) => `${p.shot} → ${p.assetId.slice(0, 8)} ${p.why.slice(0, 80)}`) });
      const byShot = new Map(out.picks.map((p) => [p.shot, p]));
      const added: Record<string, { assetId: string; box: [number, number, number, number]; why: string } | "none"> = {};
      for (const b of ask) {
        const p = byShot.get(b.fillerShot.id);
        added[keyOf(b.fillerShot)] =
          p && p.assetId !== "none" && b.fillerShot.candidates.some((c) => c.id === p.assetId)
            ? { assetId: p.assetId, box: sane([p.left, p.top, p.width, p.height]), why: p.why }
            : "none";
      }
      Object.assign(cache, added);
      await addToItemCache(CACHE_DIR, added);
    } catch (err) {
      logger.warn("pick filler", { error: err instanceof Error ? err.message : String(err) });
      return { ...empty, note: `AI chưa chọn được hình điền shot trơn (${err instanceof Error ? err.message : String(err)}).` };
    }
  }

  const assets = new Map<number, RequiredAsset[]>();
  const resources: SceneResource[] = [];
  const notes: string[] = [];
  for (const b of todo) {
    const answer = cache[keyOf(b.fillerShot)];
    if (!answer || answer === "none") continue;
    const source = uniqueLibrary.find((l) => l.asset.id === answer.assetId);
    if (!source) continue;
    const id = `filler:${b.scene.index}:${b.shot}`;
    const [left, top, width, height] = answer.box;
    const asset: RequiredAsset = {
      id,
      type: "image",
      source: "provided",
      layer: "cutout",
      shot: b.shot,
      description: source.person ? source.asset.description : `Item: ${source.asset.description.replace(/^\s*(?:Item|Icon):\s*/i, "")}`,
      box: { left, top, width, height },
    };
    assets.set(b.scene.index, [...(assets.get(b.scene.index) ?? []), asset]);
    resources.push({
      id,
      videoId,
      assetId: id,
      assetDescription: asset.description,
      candidate: source.pick.candidate,
      createdAt: new Date().toISOString(),
    });
    notes.push(`cảnh ${b.fillerShot.id}: ${answer.why}`);
  }
  return {
    assets,
    resources,
    note: resources.length ? `Điền ${resources.length} shot trơn bằng hình có sẵn trong thư viện (${notes.join("; ")}).` : "",
  };
}

const pick = (picks: Map<string, SceneResource>, a: RequiredAsset) => picks.get(a.id)?.candidate.url ?? "";

/**
 * A filler's box: centred across the frame, big enough to read (a filler that came out small and low sat over the
 * subtitles, V4 s22/1 test 27/11/2026), between the title and the subtitle band (y from 0.3 to 0.74).
 */
function sane(box: number[]): [number, number, number, number] {
  const [, t = 0.4, w = 0.3, h = 0.4] = box;
  const width = Math.min(0.6, Math.max(0.28, w));
  const height = Math.min(0.48, Math.max(0.36, h));
  const top = Math.min(0.74 - height, Math.max(0.3, t));
  return [0.5 - width / 2, top, width, height];
}
