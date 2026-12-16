import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ScriptAnalysisRecord } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { isFreshBuild } from "./fresh-build.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { SOUND_MEANINGS, type SoundMeaning } from "./sound-library.js";
import { tagElementsTask, type ElementInput, type ElementTagOut, type ShotInput, type ShotTagOut } from "./tasks/tag-elements.js";

type Caller = { id: string; role: string };
type Scene = ScriptAnalysisRecord["scenes"][number];

/** Bump when what's cached changes. */
const TAGS_VERSION = 7;
/** Scenes tagged per AI call (a long video is read in parts). */
const SCENES_PER_CALL = 10;

export type ElementTag = Omit<ElementTagOut, "id" | "sound"> & { sound: SoundMeaning | null };
export type ShotTag = Omit<ShotTagOut, "id" | "comedy"> & { comedy: SoundMeaning | null };

/** The key a shot's sticker (from "enrich shots") is tagged under. */
export function stickerKey(sceneIndex: number, shotOrder: number, sheetAssetId: string, cell: number): string {
  return `k:${sceneIndex}:${shotOrder}:${sheetAssetId}:${cell}`;
}

const meaningOf = (key: string): SoundMeaning | null => (key in SOUND_MEANINGS ? (key as SoundMeaning) : null);
/** Meanings of a moment or a scene, never of one element. */
const SCENE_LEVEL = new Set<string>(["riser", "drone", "braam"]);

/** Where tags are kept: one file, by element / shot (so editing one picture re-tags only that picture). */
const ITEMS_FILE = "items.json";
/** The AI answered for at least this share of what it was asked (else it's tried again, and nothing is cached). */
const MIN_COVERAGE = 0.9;

const hashOf = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);

/** What the tagging task is given for one scene: its pictures, texts and stickers, and its shots. */
export function tagInputsOf(scene: Scene): { elements: ElementInput[]; shots: ShotInput[] } {
  const elements: ElementInput[] = [];
  const shots: ShotInput[] = [];
  for (const shot of scene.shots ?? []) {
    shots.push({
      id: `${scene.index}/${shot.order}`,
      shotSize: shot.shotSize,
      subject: shot.subject,
      purpose: shot.purpose,
      technique: shot.technique ?? "",
      // Whole: each picture's `cue` is copied from it word for word.
      narration: scene.narration ?? "",
    });
    for (const sticker of shot.stickers ?? []) {
      elements.push({
        id: stickerKey(scene.index, shot.order, sticker.sheetAssetId, sticker.cell),
        shot: `${scene.index}/${shot.order}`,
        type: "sticker",
        layer: "cutout",
        description: sticker.label,
        placement: sticker.placement ?? "",
        text: "",
      });
    }
  }
  for (const asset of scene.requiredAssets) {
    // (A background's ambient sprite is part of its background: nothing to tag.)
    if (asset.ambientOf || asset.faceOf) continue;
    elements.push({
      id: asset.id,
      shot: `${scene.index}/${asset.shot ?? 0}`,
      type: asset.type,
      layer: asset.layer ?? "",
      description: asset.description.slice(0, 800),
      placement: (asset.placement ?? "").slice(0, 600),
      text: asset.text ?? "",
    });
  }
  return { elements, shots };
}

/** The cache keys of one element / shot: what it says, who the characters are, and the task's prompt. */
export function tagKeys(characters: string[], prompt: string) {
  const promptHash = hashOf(prompt);
  return {
    // An element's `cue` is words of its scene's narration: new words, new tag.
    element: (e: ElementInput, said = "") => `e:${hashOf([TAGS_VERSION, characters, e, said, promptHash])}`,
    shot: (s: ShotInput) => `s:${hashOf([TAGS_VERSION, characters, s, promptHash])}`,
  };
}

export const tagCacheFile = () => join(dataDir(), "cache", "element-tags", ITEMS_FILE);

/** The character names the builder tags with (`build-timeline.ts`): the roster's and every scene's, lowercased, once each. */
export function tagCharacterNames(version: Pick<ScriptAnalysisRecord, "characterRoster" | "scenes">): string[] {
  return [
    ...new Set(
      [...(version.characterRoster ?? []).map((c) => c.name), ...version.scenes.flatMap((s) => (s.characters ?? []).map((c) => c.name))]
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/**
 * The tags the builder already has for these scenes' elements, read from its cache only (no AI call): step 2's picture
 * check reads the same "readable" and role the builder lays layers by. Missing where no build has tagged them yet.
 */
export async function storedElementTags(userId: string, scenes: Scene[], characters: string[]): Promise<Map<string, ElementTag>> {
  const out = new Map<string, ElementTag>();
  const keys = tagKeys(characters, promptOf(taskContextFor(userId), tagElementsTask, "system"));
  let items: Record<string, Omit<ElementTagOut, "id">> = {};
  try {
    items = JSON.parse(await readFile(tagCacheFile(), "utf8")) as typeof items;
  } catch {
    return out;
  }
  for (const scene of scenes)
    for (const e of tagInputsOf(scene).elements) {
      const tag = items[keys.element(e, scene.narration ?? "")];
      if (tag) out.set(e.id, { ...tag, sound: meaningOf(tag.sound) });
    }
  return out;
}

/**
 * What every picture, text and shot of the scenes IS — read by AI from what they say, not from
 * keyword lists — for laying them out, moving them and giving them a sound: by asset id (stickers
 * by {@link stickerKey}) and by "scene/shot". Cached per element and per shot, so a change to one
 * picture re-tags only it (the rest of the video keeps its layout). An AI answer missing tags is
 * tried again and never cached. Empty where there's no key or the AI fails (the word lists apply).
 */
export async function elementTagsFor(
  caller: Caller,
  scenes: Scene[],
  characters: string[],
): Promise<{ elements: Map<string, ElementTag>; shots: Map<string, ShotTag>; note: string; partial: boolean }> {
  const elements = new Map<string, ElementTag>();
  const shots = new Map<string, ShotTag>();
  if (scenes.length === 0) return { elements, shots, note: "", partial: false };
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) {
    return { elements, shots, note: "Chưa có API key Claude để AI gắn nhãn hình — dùng danh sách từ khoá dự phòng.", partial: true };
  }
  // A thing appearing never carries a lead-in riser, a scene bed or a trailer braam: those belong to the
  // moment and the scene (chosen in `editPlan.pickSounds`), not to a picture.
  const meanings = Object.entries(SOUND_MEANINGS)
    .filter(([key]) => !SCENE_LEVEL.has(key))
    .map(([key, m]) => ({ key, vi: m.vi }));
  const keys = tagKeys(characters, promptOf(ctx, tagElementsTask, "system"));
  const file = tagCacheFile();
  let items: Record<string, Omit<ElementTagOut, "id"> | Omit<ShotTagOut, "id">> = {};
  try {
    items = JSON.parse(await readFile(file, "utf8")) as typeof items;
  } catch {
    // none yet
  }
  let dirty = false;
  const failures: string[] = [];
  let asked = 0;
  for (let from = 0; from < scenes.length; from += SCENES_PER_CALL) {
    const partScenes = scenes.slice(from, from + SCENES_PER_CALL);
    const part = partScenes.map(tagInputsOf);
    const inputs = part.flatMap((p) => p.elements);
    const saidOf = new Map(partScenes.map((s) => [String(s.index), s.narration ?? ""]));
    const elementKey = (e: ElementInput) => keys.element(e, saidOf.get(e.shot.split("/")[0]!) ?? "");
    const shotInputs = part.flatMap((p) => p.shots);
    const newElements = inputs.filter((e) => isFreshBuild() || !(elementKey(e) in items));
    const newShots = shotInputs.filter((s) => isFreshBuild() || !(keys.shot(s) in items));
    if (newElements.length + newShots.length > 0) {
      // The whole part goes to the AI (context), but only what's new is taken from its answer.
      let last = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const out = await runTask(tagElementsTask, { characters, elements: inputs, shots: shotInputs, meanings, provider }, ctx);
          asked++;
          const gotElements = new Map(out.elements.map(({ id, ...tag }) => [id, tag]));
          const gotShots = new Map(out.shots.map(({ id, ...tag }) => [id, tag]));
          const covered = newElements.filter((e) => gotElements.has(e.id)).length + newShots.filter((sh) => gotShots.has(sh.id)).length;
          if (covered < (newElements.length + newShots.length) * MIN_COVERAGE) {
            last = `AI chỉ gắn nhãn ${covered}/${newElements.length + newShots.length}`;
            continue;
          }
          for (const e of newElements) {
            const tag = gotElements.get(e.id);
            if (tag) items[elementKey(e)] = tag;
          }
          for (const sh of newShots) {
            const tag = gotShots.get(sh.id);
            if (tag) items[keys.shot(sh)] = tag;
          }
          dirty = true;
          last = "";
          break;
        } catch (err) {
          last = err instanceof Error ? err.message : String(err);
          logger.warn("element tags", { error: last });
        }
      }
      if (last) failures.push(last);
    }
    for (const e of inputs) {
      const tag = items[elementKey(e)] as Omit<ElementTagOut, "id"> | undefined;
      if (tag) elements.set(e.id, { ...tag, sound: meaningOf(tag.sound) });
    }
    for (const sh of shotInputs) {
      const tag = items[keys.shot(sh)] as Omit<ShotTagOut, "id"> | undefined;
      if (tag) shots.set(sh.id, { ...tag, comedy: meaningOf(tag.comedy) });
    }
  }
  if (dirty) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(items));
  }
  const note = failures.length
    ? `AI chưa gắn nhãn được một phần video (${failures[0]}) — phần đó dùng danh sách từ khoá dự phòng.`
    : `AI gắn nhãn ${elements.size} hình/chữ và ${shots.size} shot theo nghĩa${asked ? ` (gọi AI ${asked} lần cho phần mới/đổi)` : " (từ bộ nhớ đệm)"}.`;
  return { elements, shots, note, partial: failures.length > 0 };
}
